<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class BroadcastRecipientCountTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();

        $this->admin = User::factory()->create([
            'name' => 'Admin User',
            'email' => 'admin@ilist.ng',
            'password' => Hash::make('Olami123'),
            'role' => 'admin',
            'status' => 'active',
            'email_verified_at' => now(),
        ]);
    }

    private function authHeaders(User $user): array
    {
        return ['Authorization' => 'Bearer ' . $user->createToken('test')->plainTextToken];
    }

    public function test_recipient_counts_endpoint_requires_admin_auth(): void
    {
        $this->getJson('/api/secure-control-9ja/broadcasts/recipient-counts')->assertStatus(401);

        $regular = User::factory()->create([
            'role' => 'user',
            'status' => 'active',
        ]);

        $this->withHeaders($this->authHeaders($regular))
            ->getJson('/api/secure-control-9ja/broadcasts/recipient-counts')
            ->assertStatus(403);
    }

    public function test_recipient_counts_match_broadcast_recipient_resolution_rules(): void
    {
        // Regular verified user (role user, verified)
        User::factory()->create([
            'role' => 'user',
            'status' => 'active',
            'email_verified_at' => now(),
        ]);
        // Regular unverified user
        User::factory()->create([
            'role' => 'user',
            'status' => 'active',
            'email_verified_at' => null,
        ]);
        // Another regular unverified user
        User::factory()->create([
            'role' => 'user',
            'status' => 'active',
            'email_verified_at' => null,
        ]);
        // Verified admin (should count in all/admins/verified, not unverified)
        User::factory()->create([
            'role' => 'admin',
            'status' => 'active',
            'email_verified_at' => now(),
        ]);
        // Unverified admin (should count in all/admins, not unverified, not verified)
        User::factory()->create([
            'role' => 'admin',
            'status' => 'active',
            'email_verified_at' => null,
        ]);

        // setUp admin also exists (verified admin)
        $expectedAll = User::query()->count();
        $expectedVerified = User::query()->whereNotNull('email_verified_at')->count();
        $expectedUnverified = User::query()->whereNull('email_verified_at')->where('role', '!=', 'admin')->count();
        $expectedAdmins = User::query()->where('role', 'admin')->count();

        $response = $this->withHeaders($this->authHeaders($this->admin))
            ->getJson('/api/secure-control-9ja/broadcasts/recipient-counts');

        $response->assertOk();
        $response->assertJsonPath('counts.all', $expectedAll);
        $response->assertJsonPath('counts.verified', $expectedVerified);
        $response->assertJsonPath('counts.unverified', $expectedUnverified);
        $response->assertJsonPath('counts.admins', $expectedAdmins);

        // Cross-check with the same rules used by BroadcastController delivery resolution.
        $this->assertSame(User::query()->count(), $response->json('counts.all'));
        $this->assertSame(User::query()->whereNotNull('email_verified_at')->count(), $response->json('counts.verified'));
        $this->assertSame(User::query()->whereNull('email_verified_at')->where('role', '!=', 'admin')->count(), $response->json('counts.unverified'));
        $this->assertSame(User::query()->where('role', 'admin')->count(), $response->json('counts.admins'));
    }
}
