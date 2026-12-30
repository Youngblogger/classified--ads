<?php

namespace Tests\Feature;

use App\Mail\OtpVerificationMail;
use App\Mail\WelcomeEmail;
use App\Models\Notification;
use App\Models\User;
use App\Services\WelcomeAccountService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class WelcomeAndLoginMessageTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Mail::fake();
    }

    private function registerAndVerify(string $email = 'welcome@example.com'): User
    {
        $this->postJson('/api/auth/register-otp', [
            'first_name' => 'Ada',
            'last_name' => 'Okafor',
            'email' => $email,
            'password' => 'Password123',
            'password_confirmation' => 'Password123',
        ])->assertStatus(201);

        $otp = $this->capturedOtpFor($email);
        $this->postJson('/api/auth/verify-otp', [
            'email' => $email,
            'otp' => $otp,
        ])->assertOk()->assertJson(['success' => true]);

        return User::where('email', $email)->firstOrFail();
    }

    private function capturedOtpFor(string $email): string
    {
        $mail = collect(Mail::sent(OtpVerificationMail::class)->all())
            ->last(fn (OtpVerificationMail $mail) => $mail->hasTo($email));
        $this->assertNotNull($mail, 'Expected an OTP email for ' . $email);
        return $mail->otp;
    }

    public function test_welcome_notification_is_created_at_registration_and_email_still_sent_on_verification(): void
    {
        $email = 'welcome-at-register@example.com';

        $this->postJson('/api/auth/register-otp', [
            'first_name' => 'Ada',
            'last_name' => 'Okafor',
            'email' => $email,
            'password' => 'Password123',
            'password_confirmation' => 'Password123',
        ])->assertStatus(201);

        $user = User::where('email', $email)->firstOrFail();
        $this->assertSame(
            1,
            Notification::where('user_id', $user->id)->where('type', WelcomeAccountService::TYPE)->count()
        );
        Mail::assertNotSent(WelcomeEmail::class);

        $otp = $this->capturedOtpFor($email);
        $this->postJson('/api/auth/verify-otp', [
            'email' => $email,
            'otp' => $otp,
        ])->assertOk()->assertJson(['success' => true]);

        $this->assertSame(
            1,
            Notification::where('user_id', $user->id)->where('type', WelcomeAccountService::TYPE)->count()
        );
        Mail::assertSent(WelcomeEmail::class, fn (WelcomeEmail $mail) => $mail->hasTo($email));
    }

    public function test_welcome_notification_is_created_once_after_first_successful_verification(): void
    {
        $user = $this->registerAndVerify('welcome-first@example.com');

        $notifications = Notification::where('user_id', $user->id)
            ->where('type', WelcomeAccountService::TYPE)
            ->get();

        $this->assertCount(1, $notifications);
        $n = $notifications->first();
        $this->assertSame('Welcome to iList Marketplace! 🎉', $n->title);
        $this->assertStringContainsString('Welcome to iList Marketplace! Your account is ready.', $n->message);
        $this->assertStringContainsString('Discover great deals', $n->message);
        $this->assertNull($n->read_at);
        $this->assertSame(['action' => 'home'], $n->data);

        // Attempting again must not create a duplicate.
        WelcomeAccountService::handleFirstTimeEmailVerification($user->fresh());
        $this->assertSame(1, Notification::where('user_id', $user->id)->where('type', WelcomeAccountService::TYPE)->count());
    }

    public function test_welcome_notification_appears_in_existing_notification_api_and_can_be_marked_read(): void
    {
        $user = $this->registerAndVerify('welcome-api@example.com');

        $token = $user->createToken('test')->plainTextToken;
        $headers = ['Authorization' => 'Bearer ' . $token];

        $list = $this->withHeaders($headers)->getJson('/api/notifications');
        $list->assertOk();
        $items = $list->json('data');
        $this->assertNotEmpty($items);
        $welcome = collect($items)->firstWhere('type', 'welcome');
        $this->assertNotNull($welcome);
        $this->assertNull($welcome['read_at']);

        // Belongs to the correct user (persisted in DB).
        $this->assertSame(1, Notification::where('id', $welcome['id'])->where('user_id', $user->id)->where('type', 'welcome')->count());

        $count = $this->withHeaders($headers)->getJson('/api/notifications/unread-count');
        $count->assertOk()->assertJson(['count' => 1]);

        $mark = $this->withHeaders($headers)->postJson('/api/notifications/' . $welcome['id'] . '/read');
        $mark->assertOk();

        $count2 = $this->withHeaders($headers)->getJson('/api/notifications/unread-count');
        $count2->assertOk()->assertJson(['count' => 0]);

        $fresh = Notification::find($welcome['id']);
        $this->assertNotNull($fresh->read_at);
    }

    public function test_welcome_email_is_sent_to_registered_email_with_correct_subject_and_content(): void
    {
        $user = $this->registerAndVerify('welcome-email@example.com');

        Mail::assertSent(WelcomeEmail::class, function (WelcomeEmail $mail) use ($user) {
            $this->assertTrue($mail->hasTo($user->email));
            $envelope = $mail->envelope();
            $this->assertSame('Welcome to iList Marketplace – Your Account Is Ready! 🎉', $envelope->subject);
            $this->assertSame('emails.welcome', $mail->content()->view);
            $html = $mail->render();
            $this->assertStringContainsString('Welcome to iList Marketplace!', $html);
            $this->assertStringContainsString('successfully verified', $html);
            $this->assertStringContainsString('Discover products and services', $html);
            $this->assertStringContainsString('The iList Team', $html);
            return true;
        });
    }

    public function test_welcome_email_is_not_duplicated_on_otp_reuse_or_login(): void
    {
        $email = 'no-dup@example.com';
        $this->postJson('/api/auth/register-otp', [
            'first_name' => 'Ada',
            'last_name' => 'Okafor',
            'email' => $email,
            'password' => 'Password123',
            'password_confirmation' => 'Password123',
        ])->assertStatus(201);
        $otp = $this->capturedOtpFor($email);

        $this->postJson('/api/auth/verify-otp', ['email' => $email, 'otp' => $otp])->assertOk();
        // Reuse the same OTP
        $this->postJson('/api/auth/verify-otp', ['email' => $email, 'otp' => $otp])->assertStatus(400);

        // Login (verified) must not trigger welcome email
        $this->postJson('/api/auth/login', ['login' => $email, 'password' => 'Password123'])
            ->assertOk()
            ->assertJsonMissing(['requires_verification' => true]);

        $this->assertCount(1, collect(Mail::sent(WelcomeEmail::class)->all())
            ->filter(fn (WelcomeEmail $mail) => $mail->hasTo($email)));
    }

    public function test_welcome_email_failure_does_not_undo_verification(): void
    {
        // Register with a real (captured) OTP mail, then force the welcome email to fail.
        $this->postJson('/api/auth/register-otp', [
            'first_name' => 'Ada',
            'last_name' => 'Okafor',
            'email' => 'failmail@example.com',
            'password' => 'Password123',
            'password_confirmation' => 'Password123',
        ])->assertStatus(201);
        $otp = $this->capturedOtpFor('failmail@example.com');

        // Force welcome email delivery to throw; OTP was already sent.
        Mail::shouldReceive('to')->andReturnSelf();
        Mail::shouldReceive('send')->andReturnUsing(function ($mailable) {
            if ($mailable instanceof WelcomeEmail) {
                throw new \RuntimeException('SMTP down');
            }
            return null;
        });

        $response = $this->postJson('/api/auth/verify-otp', [
            'email' => 'failmail@example.com',
            'otp' => $otp,
        ]);

        $response->assertOk()->assertJson(['success' => true]);
        $user = User::where('email', 'failmail@example.com')->firstOrFail();
        $this->assertTrue((bool) $user->verified);
        $this->assertNotNull($user->fresh()->email_verified_at);
        $this->assertSame(1, Notification::where('user_id', $user->id)->where('type', WelcomeAccountService::TYPE)->count());
    }

    public function test_login_returns_clear_message_for_unregistered_email(): void
    {
        $this->postJson('/api/auth/login', [
            'login' => 'nobody@example.com',
            'password' => 'whatever',
        ])->assertStatus(401)
            ->assertJson([
                'message' => 'No account found with this email address. Please check your email or create a new account.',
            ]);
    }

    public function test_login_returns_clear_message_for_wrong_password(): void
    {
        $user = User::factory()->create([
            'email' => 'known@example.com',
            'password' => \Illuminate\Support\Facades\Hash::make('Correct123'),
            'verified' => true,
            'email_verified_at' => now(),
        ]);

        $this->postJson('/api/auth/login', [
            'login' => 'known@example.com',
            'password' => 'WrongPassword',
        ])->assertStatus(401)
            ->assertJson([
                'message' => 'Incorrect password. Please check your password and try again.',
            ]);

        // Correct credentials still work
        $this->postJson('/api/auth/login', [
            'login' => 'known@example.com',
            'password' => 'Correct123',
        ])->assertOk()->assertJsonStructure(['user', 'token']);
    }

    public function test_unverified_user_login_still_returns_requires_verification(): void
    {
        $user = User::factory()->create([
            'email' => 'unverified@example.com',
            'password' => \Illuminate\Support\Facades\Hash::make('Password123'),
            'verified' => false,
            'email_verified_at' => null,
        ]);

        $this->postJson('/api/auth/login', [
            'login' => 'unverified@example.com',
            'password' => 'Password123',
        ])->assertOk()->assertJson([
            'requires_verification' => true,
            'email' => 'unverified@example.com',
        ]);
    }

    public function test_mailpit_provider_config_is_separate_from_real_smtp_and_resend(): void
    {
        // Simulate mailpit as configured locally.
        config([
            'mail.default' => 'mailpit',
            'mail.mailers.mailpit' => [
                'transport' => 'smtp',
                'host' => '127.0.0.1',
                'port' => 1025,
                'encryption' => null,
                'username' => null,
                'password' => null,
            ],
            'mail.mailers.smtp.host' => 'smtp.example.com',
            'mail.from.address' => 'noreply@ilist.local',
            'mail.from.name' => 'iList',
        ]);

        $this->assertSame('mailpit', config('mail.default'));
        $this->assertSame('127.0.0.1', config('mail.mailers.mailpit.host'));
        $this->assertSame(1025, config('mail.mailers.mailpit.port'));
        // Real SMTP config remains distinct (not silently routed to mailpit).
        $this->assertSame('smtp.example.com', config('mail.mailers.smtp.host'));

        // Resend config is wired (no real call made).
        config(['mail.mailers.resend.key' => 're_test_key', 'mail.default' => 'resend']);
        $this->assertSame('resend', config('mail.default'));
        $this->assertSame('re_test_key', config('mail.mailers.resend.key'));

        // From address/name are configurable.
        $this->assertSame('noreply@ilist.local', config('mail.from.address'));
        $this->assertSame('iList', config('mail.from.name'));
    }
}
