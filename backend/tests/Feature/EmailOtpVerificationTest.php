<?php

namespace Tests\Feature;

use App\Mail\OtpVerificationMail;
use App\Models\EmailVerification;
use App\Models\User;
use App\Services\OtpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class EmailOtpVerificationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Mail::fake();
    }

    private function registerViaOtp(string $email = 'otp-user@example.com', string $path = '/api/auth/register-otp'): array
    {
        $response = $this->postJson($path, [
            'first_name' => 'Ada',
            'last_name' => 'Okafor',
            'name' => 'Ada Okafor',
            'email' => $email,
            'password' => 'Password123',
            'password_confirmation' => 'Password123',
        ]);

        $response->assertStatus(201)
            ->assertJson([
                'success' => true,
                'requires_verification' => true,
                'email' => $email,
                'cooldown_remaining' => 30,
            ]);

        $user = User::where('email', $email)->firstOrFail();
        Mail::assertSent(OtpVerificationMail::class, function (OtpVerificationMail $mail) use ($email) {
            return $mail->hasTo($email) && (bool) preg_match('/^\d{6}$/', $mail->otp);
        });

        $mail = collect(Mail::sent(OtpVerificationMail::class)->all())->first();
        $this->assertNotNull($mail);

        return [$user, $mail->otp, $response];
    }

    private function capturedOtpFor(string $email): string
    {
        $mail = collect(Mail::sent(OtpVerificationMail::class)->all())
            ->last(function (OtpVerificationMail $mail) use ($email) {
                return $mail->hasTo($email);
            });

        $this->assertNotNull($mail, 'Expected an OTP email for ' . $email);

        return $mail->otp;
    }

    public function test_registration_creates_unverified_account_and_sends_hashed_otp_without_links(): void
    {
        [$user, $otp, $response] = $this->registerViaOtp('new-user@example.com', '/api/auth/register');

        $this->assertFalse((bool) $user->fresh()->verified);
        $this->assertNull($user->fresh()->email_verified_at);
        $this->assertEquals('Ada', $user->first_name);
        $this->assertEquals('Okafor', $user->last_name);
        $this->assertTrue(Hash::check('Password123', $user->password));

        $verification = EmailVerification::where('user_id', $user->id)->firstOrFail();
        $this->assertFalse(Schema::hasColumn('email_verifications', 'otp'));
        $this->assertNotNull($verification->otp_hash);
        $this->assertSame(64, strlen((string) $verification->otp_hash));
        $this->assertFalse(hash_equals($otp, (string) $verification->otp_hash));
        $this->assertStringNotContainsString($otp, json_encode($verification->toArray()));
        $this->assertStringNotContainsString($otp, $response->getContent());
        $this->assertNull(DB::table('email_verification_tokens')->first());

        $mail = collect(Mail::sent(OtpVerificationMail::class)->all())->last();
        $html = $mail->render();
        $this->assertStringContainsString($otp, $html);
        $this->assertStringContainsString('5 minutes', $html);
        $this->assertStringNotContainsString('/auth/verify-email', $html);
        $this->assertStringNotContainsString('verify-email?token', $html);
    }

    public function test_otp_generation_uses_exactly_six_numeric_digits(): void
    {
        $service = app(OtpService::class);
        for ($i = 0; $i < 50; $i++) {
            $this->assertMatchesRegularExpression('/^\d{6}$/', $service->generateOtp());
        }
    }

    public function test_unverified_user_cannot_login_or_access_verified_routes(): void
    {
        [$user, $otp] = $this->registerViaOtp('unverified@example.com');

        $this->postJson('/api/auth/login', [
            'login' => 'unverified@example.com',
            'password' => 'Password123',
        ])->assertOk()
            ->assertJson(['requires_verification' => true]);

        $token = $user->createToken('test')->plainTextToken;
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson('/api/auth/profile', ['first_name' => 'Changed'])
            ->assertStatus(403)
            ->assertJson(['code' => 'email_not_verified']);

        // Verify then confirm the same token now works.
        $this->postJson('/api/auth/verify-otp', [
            'email' => 'unverified@example.com',
            'otp' => $otp,
        ])->assertOk()->assertJson(['success' => true]);

        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson('/api/auth/profile', ['first_name' => 'Changed'])
            ->assertOk()
            ->assertJson(['success' => true]);
    }

    public function test_verified_user_login_issues_token_without_otp(): void
    {
        $user = User::factory()->create([
            'email' => 'verified@example.com',
            'verified' => true,
            'email_verified_at' => now(),
        ]);

        $this->postJson('/api/auth/login', [
            'login' => 'verified@example.com',
            'password' => 'password',
        ])->assertOk()
            ->assertJsonStructure(['user', 'token', 'token_expires_at'])
            ->assertJsonMissing(['requires_verification' => true]);
    }

    public function test_incorrect_otp_attempts_are_limited_to_five_and_invalidate_code(): void
    {
        [$user, $otp] = $this->registerViaOtp('attempts@example.com');
        $wrongOtp = $otp === '000000' ? '111111' : '000000';

        for ($attempt = 1; $attempt <= 4; $attempt++) {
            $this->postJson('/api/auth/verify-otp', [
                'email' => 'attempts@example.com',
                'otp' => $wrongOtp,
            ])->assertStatus(400)
                ->assertJson([
                    'success' => false,
                    'code' => 'invalid_otp',
                    'remaining_attempts' => 5 - $attempt,
                ]);
        }

        $this->postJson('/api/auth/verify-otp', [
            'email' => 'attempts@example.com',
            'otp' => $wrongOtp,
        ])->assertStatus(400)->assertJson(['code' => 'max_attempts']);

        $this->assertNull($user->emailVerification()->first()->otp_hash);

        // Even the correct code must now be rejected.
        $this->postJson('/api/auth/verify-otp', [
            'email' => 'attempts@example.com',
            'otp' => $otp,
        ])->assertStatus(400)->assertJson(['code' => 'otp_invalidated']);
    }

    public function test_expired_otp_is_rejected_and_invalidated(): void
    {
        [, $otp] = $this->registerViaOtp('expired@example.com');

        $this->travel(6)->minutes();

        $this->postJson('/api/auth/verify-otp', [
            'email' => 'expired@example.com',
            'otp' => $otp,
        ])->assertStatus(400)->assertJson(['code' => 'otp_expired']);
    }

    public function test_used_otp_cannot_be_reused(): void
    {
        [, $otp] = $this->registerViaOtp('reuse@example.com');

        $this->postJson('/api/auth/verify-otp', [
            'email' => 'reuse@example.com',
            'otp' => $otp,
        ])->assertOk()->assertJson(['success' => true]);

        $this->postJson('/api/auth/verify-otp', [
            'email' => 'reuse@example.com',
            'otp' => $otp,
        ])->assertStatus(400)->assertJson(['code' => 'already_verified']);
    }

    public function test_new_otp_invalidates_previous_outstanding_otp(): void
    {
        [, $firstOtp] = $this->registerViaOtp('replace@example.com');

        $this->travel(31)->seconds();

        $this->postJson('/api/auth/resend-otp', ['email' => 'replace@example.com'])
            ->assertOk()->assertJson(['success' => true]);
        $secondOtp = $this->capturedOtpFor('replace@example.com');

        $this->postJson('/api/auth/verify-otp', [
            'email' => 'replace@example.com',
            'otp' => $firstOtp,
        ])->assertStatus(400)->assertJson(['code' => 'invalid_otp']);

        $this->postJson('/api/auth/verify-otp', [
            'email' => 'replace@example.com',
            'otp' => $secondOtp,
        ])->assertOk()->assertJson(['success' => true]);
    }

    public function test_resend_enforces_thirty_second_cooldown_and_five_attempt_lockout_with_reset(): void
    {
        [, $initialOtp] = $this->registerViaOtp('resend@example.com');

        // Immediate resend is blocked by the 30-second cooldown.
        $this->postJson('/api/auth/resend-otp', ['email' => 'resend@example.com'])
            ->assertStatus(429)
            ->assertJson(['code' => 'resend_cooldown']);

        for ($i = 1; $i <= OtpService::MAX_RESENDS; $i++) {
            $this->travel(31)->seconds();
            $this->postJson('/api/auth/resend-otp', ['email' => 'resend@example.com'])
                ->assertOk()
                ->assertJson(['success' => true, 'cooldown_remaining' => 30]);
            $this->assertNotSame($initialOtp, $this->capturedOtpFor('resend@example.com'));
        }

        $this->travel(31)->seconds();
        $locked = $this->postJson('/api/auth/resend-otp', ['email' => 'resend@example.com']);
        $locked->assertStatus(429)->assertJson(['code' => 'resend_locked', 'locked' => true]);
        $this->assertGreaterThanOrEqual(850, (int) $locked->json('cooldown_remaining'));

        // After the 15-minute lockout, counters automatically reset and resend works again.
        $this->travel(901)->seconds();
        $this->postJson('/api/auth/resend-otp', ['email' => 'resend@example.com'])
            ->assertOk()
            ->assertJson(['success' => true]);

        $newOtp = $this->capturedOtpFor('resend@example.com');
        $this->postJson('/api/auth/verify-otp', [
            'email' => 'resend@example.com',
            'otp' => $newOtp,
        ])->assertOk()->assertJson(['success' => true]);
    }

    public function test_resend_and_verify_do_not_disclose_account_existence(): void
    {
        $this->postJson('/api/auth/resend-otp', ['email' => 'unknown@example.com'])
            ->assertOk()
            ->assertJson(['success' => true]);
        Mail::assertNotSent(OtpVerificationMail::class);

        $this->postJson('/api/auth/verify-otp', [
            'email' => 'unknown@example.com',
            'otp' => '123456',
        ])->assertStatus(400)->assertJson(['code' => 'invalid_otp']);
    }

    public function test_legacy_verification_link_endpoints_are_removed(): void
    {
        $this->postJson('/api/email-verification/verify', ['token' => 'anything'])->assertNotFound();
        $this->postJson('/api/email-verification/resend', ['email' => 'x@example.com'])->assertNotFound();
        $this->postJson('/api/email-verification/send', ['email' => 'x@example.com'])->assertNotFound();
    }

    public function test_stale_otp_cannot_be_consumed_after_reissue(): void
    {
        [, $otp] = $this->registerViaOtp('atomic@example.com');
        $user = User::where('email', 'atomic@example.com')->firstOrFail();
        $this->assertNotNull($user->emailVerification->otp_hash);

        // Simulate an outstanding OTP being replaced between read and consume steps.
        EmailVerification::where('user_id', $user->id)
            ->update(['otp_hash' => app(OtpService::class)->hashOtp('999999')]);

        $result = app(OtpService::class)->validateOtp($user, $otp);
        $this->assertFalse($result['success']);
        $this->assertFalse((bool) $user->fresh()->verified);

        // The newly issued code still verifies successfully.
        $this->postJson('/api/auth/verify-otp', [
            'email' => 'atomic@example.com',
            'otp' => '999999',
        ])->assertOk()->assertJson(['success' => true]);
    }
}
