<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class GoogleOAuthFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.google.client_id' => 'test-google-client-id',
            'services.google.client_secret' => 'test-google-client-secret',
            'services.google.redirect_uri' => 'http://localhost:3000/auth/google/callback',
        ]);
    }

    private function startFlow(): array
    {
        $response = $this->getJson('/api/auth/google')->assertOk();
        $url = $response->json('url');
        $params = [];
        parse_str((string) parse_url($url, PHP_URL_QUERY), $params);

        $this->assertSame('http://localhost:3000/auth/google/callback', $params['redirect_uri']);
        $this->assertSame('test-google-client-id', $params['client_id']);
        $this->assertSame($response->json('state'), $params['state']);
        $this->assertNotEmpty($params['state']);

        return [$response->json('state'), $params['redirect_uri']];
    }

    public function test_authorization_request_uses_expected_redirect_uri_and_state(): void
    {
        $this->startFlow();
    }

    public function test_callback_exchanges_code_with_identical_redirect_uri_and_creates_account(): void
    {
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response([
                'access_token' => 'google-access-token',
            ], 200),
            'https://www.googleapis.com/oauth2/v2/userinfo' => Http::response([
                'email' => 'new.google.user@example.com',
                'given_name' => 'Ada',
                'family_name' => 'Lovelace',
                'name' => 'Ada Lovelace',
                'picture' => 'https://lh3.googleusercontent.com/test.jpg',
            ], 200),
        ]);

        [$state, $expectedRedirect] = $this->startFlow();

        $response = $this->postJson('/api/auth/google', [
            'code' => 'auth-code-123',
            'state' => $state,
        ]);

        $response->assertOk()->assertJsonStructure(['user', 'token']);
        $this->assertSame('new.google.user@example.com', $response->json('user.email'));
        $this->assertSame('Ada Lovelace', $response->json('user.name'));
        $this->assertDatabaseHas('users', [
            'email' => 'new.google.user@example.com',
            'verified' => true,
        ]);

        Http::assertSent(function ($request) use ($expectedRedirect) {
            if ($request->url() !== 'https://oauth2.googleapis.com/token') {
                return false;
            }

            $data = $request->data();

            return ($data['redirect_uri'] ?? null) === $expectedRedirect
                && ($data['client_id'] ?? null) === 'test-google-client-id'
                && ($data['client_secret'] ?? null) === 'test-google-client-secret'
                && ($data['code'] ?? null) === 'auth-code-123'
                && ($data['grant_type'] ?? null) === 'authorization_code';
        });
    }

    public function test_callback_authenticates_existing_account_and_returns_working_token(): void
    {
        $user = User::factory()->create([
            'email' => 'existing@example.com',
            'name' => 'Existing User',
            'google_avatar' => null,
            'verified' => false,
            'email_verified_at' => null,
        ]);

        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response([
                'access_token' => 'google-access-token',
            ], 200),
            'https://www.googleapis.com/oauth2/v2/userinfo' => Http::response([
                'email' => 'existing@example.com',
                'given_name' => 'Existing',
                'family_name' => 'User',
                'name' => 'Existing User',
                'picture' => 'https://lh3.googleusercontent.com/existing.jpg',
            ], 200),
        ]);

        [$state] = $this->startFlow();

        $response = $this->postJson('/api/auth/google', [
            'code' => 'auth-code-existing',
            'state' => $state,
        ]);

        $response->assertOk();
        $this->assertSame($user->id, $response->json('user.id'));
        $this->assertDatabaseCount('users', 1);
        $this->assertNotNull($user->fresh()->email_verified_at);
        $this->assertTrue((bool) $user->fresh()->verified);
        $this->assertSame('https://lh3.googleusercontent.com/existing.jpg', $user->fresh()->google_avatar);

        $token = $response->json('token');
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('id', $user->id);
    }

    public function test_callback_rejects_missing_or_invalid_state_without_calling_google(): void
    {
        Http::fake();

        $this->postJson('/api/auth/google', ['code' => 'auth-code'])->assertStatus(400);
        $this->postJson('/api/auth/google', ['code' => 'auth-code', 'state' => 'invalid'])->assertStatus(400);

        Http::assertNothingSent();
    }

    public function test_one_tap_credential_is_verified_with_google_before_creating_account(): void
    {
        Http::fake([
            'https://oauth2.googleapis.com/tokeninfo*' => Http::response([
                'iss' => 'https://accounts.google.com',
                'aud' => 'test-google-client-id',
                'sub' => 'google-subject-123',
                'email' => 'one.tap.user@example.com',
                'email_verified' => 'true',
                'name' => 'Grace Hopper',
                'given_name' => 'Grace',
                'family_name' => 'Hopper',
                'picture' => 'https://lh3.googleusercontent.com/one-tap.jpg',
                'exp' => now()->addHour()->getTimestamp(),
            ], 200),
        ]);

        $response = $this->postJson('/api/auth/google', [
            'credential' => 'header.payload.signature',
        ]);

        $response->assertOk()->assertJsonStructure(['user', 'token']);
        $this->assertSame('one.tap.user@example.com', $response->json('user.email'));
        $this->assertDatabaseHas('users', [
            'email' => 'one.tap.user@example.com',
            'verified' => true,
        ]);

        Http::assertSent(fn ($request) => str_starts_with($request->url(), 'https://oauth2.googleapis.com/tokeninfo')
            && $request->data()['id_token'] === 'header.payload.signature');
    }

    public function test_one_tap_rejects_forged_or_unverifiable_credentials(): void
    {
        Http::fake([
            'https://oauth2.googleapis.com/tokeninfo*' => Http::response([
                'error' => 'invalid_token',
            ], 400),
        ]);

        $this->postJson('/api/auth/google', [
            'credential' => 'header.payload.signature',
        ])->assertStatus(401);

        $this->assertDatabaseCount('users', 0);
    }
}
