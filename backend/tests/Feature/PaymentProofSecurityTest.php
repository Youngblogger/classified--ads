<?php

namespace Tests\Feature;

use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class PaymentProofSecurityTest extends TestCase
{
    use RefreshDatabase;

    private function makeUser(string $role = 'user'): User
    {
        return User::factory()->create(['role' => $role]);
    }

    private function makeToken(User $user): string
    {
        return $user->createToken('test')->plainTextToken;
    }

    private function makeTransaction(User $user, array $overrides = []): Transaction
    {
        $wallet = Wallet::firstOrCreate(
            ['user_id' => $user->id],
            ['balance' => 0, 'pending_balance' => 0, 'currency' => 'NGN']
        );

        return Transaction::create(array_merge([
            'user_id' => $user->id,
            'wallet_id' => $wallet->id,
            'type' => 'credit',
            'amount' => 100,
            'balance_before' => 0,
            'balance_after' => 0,
            'reference' => 'REF-' . uniqid(),
            'description' => 'test',
            'status' => 'pending',
            'payment_method' => 'bank_transfer',
            'metadata' => json_encode([]),
        ], $overrides));
    }

    public function test_owner_can_retrieve_private_proof(): void
    {
        Storage::fake('local');

        $owner = $this->makeUser();
        $tx = $this->makeTransaction($owner);
        $path = 'proofs/' . $owner->id . '/proof.jpg';
        Storage::disk('local')->put($path, 'fake-image-bytes');
        $tx->update(['metadata' => json_encode(['proof_path' => $path, 'proof_public_id' => $path])]);

        $token = $this->makeToken($owner);

        $response = $this->getJson('/api/wallet/bank-transfer-proof/' . $tx->reference, [
            'Authorization' => 'Bearer ' . $token,
        ]);

        $response->assertStatus(200);
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
    }

    public function test_admin_can_retrieve_other_users_proof(): void
    {
        Storage::fake('local');

        $owner = $this->makeUser();
        $admin = $this->makeUser('admin');
        $tx = $this->makeTransaction($owner);
        $path = 'proofs/' . $owner->id . '/proof.jpg';
        Storage::disk('local')->put($path, 'fake-image-bytes');
        $tx->update(['metadata' => json_encode(['proof_path' => $path])]);

        $token = $this->makeToken($admin);

        $response = $this->getJson('/api/wallet/bank-transfer-proof/' . $tx->reference, [
            'Authorization' => 'Bearer ' . $token,
        ]);

        $response->assertStatus(200);
    }

    public function test_unauthenticated_rejected(): void
    {
        $owner = $this->makeUser();
        $tx = $this->makeTransaction($owner);

        $response = $this->getJson('/api/wallet/bank-transfer-proof/' . $tx->reference);

        $response->assertStatus(401);
    }

    public function test_unrelated_user_forbidden(): void
    {
        Storage::fake('local');

        $owner = $this->makeUser();
        $other = $this->makeUser();
        $tx = $this->makeTransaction($owner);
        $path = 'proofs/' . $owner->id . '/proof.jpg';
        Storage::disk('local')->put($path, 'fake-image-bytes');
        $tx->update(['metadata' => json_encode(['proof_path' => $path])]);

        $token = $this->makeToken($other);

        $response = $this->getJson('/api/wallet/bank-transfer-proof/' . $tx->reference, [
            'Authorization' => 'Bearer ' . $token,
        ]);

        $response->assertStatus(403);
    }

    public function test_missing_transaction_returns_404(): void
    {
        $user = $this->makeUser();
        $token = $this->makeToken($user);

        $response = $this->getJson('/api/wallet/bank-transfer-proof/DOES-NOT-EXIST', [
            'Authorization' => 'Bearer ' . $token,
        ]);

        $response->assertStatus(404);
    }

    public function test_missing_proof_file_returns_404(): void
    {
        Storage::fake('local');

        $owner = $this->makeUser();
        $tx = $this->makeTransaction($owner);
        $tx->update(['metadata' => json_encode(['proof_path' => 'proofs/' . $owner->id . '/missing.jpg'])]);

        $token = $this->makeToken($owner);

        $response = $this->getJson('/api/wallet/bank-transfer-proof/' . $tx->reference, [
            'Authorization' => 'Bearer ' . $token,
        ]);

        $response->assertStatus(404);
    }

    public function test_new_proof_upload_stored_on_private_disk(): void
    {
        Storage::fake('local');

        $user = $this->makeUser();
        $tx = $this->makeTransaction($user);

        $file = UploadedFile::fake()->image('proof.jpg', 100, 100);

        $response = $this->post('/api/wallet/bank-transfer-proof', [
            'reference' => $tx->reference,
            'proof' => $file,
        ], [
            'Authorization' => 'Bearer ' . $this->makeToken($user),
        ]);

        $tx->refresh();
        $metadata = is_array($tx->metadata) ? $tx->metadata : (json_decode($tx->metadata ?? '{}', true) ?: []);
        $path = $metadata['proof_path'] ?? $metadata['proof_public_id'] ?? null;

        $this->assertNotNull($path);
        $this->assertTrue(Storage::disk('local')->exists($path));
        $this->assertNull($tx->proof_image_url);
    }

    public function test_legacy_cloudinary_proof_compatible(): void
    {
        $owner = $this->makeUser();
        $tx = $this->makeTransaction($owner);
        $tx->update([
            'proof_image_url' => 'https://res.cloudinary.com/demo/image/upload/proof.jpg',
            'metadata' => json_encode(['proof_public_id' => 'classified-ads/bank-proofs/legacy']),
        ]);

        $token = $this->makeToken($owner);

        $response = $this->getJson('/api/wallet/bank-transfer-proof/' . $tx->reference, [
            'Authorization' => 'Bearer ' . $token,
        ]);

        $response->assertStatus(302);
        $response->assertRedirect('https://res.cloudinary.com/demo/image/upload/proof.jpg');
    }
}
