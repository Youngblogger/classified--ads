<?php

namespace Tests\Feature;

use App\Jobs\RegenerateAllWatermarksJob;
use App\Models\Ad;
use App\Models\AdImage;
use App\Models\Broadcast;
use App\Models\Category;
use App\Models\CategoryField;
use App\Models\Icon;
use App\Models\Location;
use App\Models\Notification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class AdminAuditTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $seller;
    private Category $category;
    private Location $location;
    private array $adminHeaders;

    protected function setUp(): void
    {
        parent::setUp();

        Cache::flush();
        Http::fake();
        Mail::fake();

        $this->category = Category::create([
            'name' => 'Vehicles',
            'slug' => 'vehicles',
            'is_active' => true,
            'sort_order' => 0,
        ]);

        $this->location = Location::create([
            'name' => 'Lagos',
            'slug' => 'lagos',
            'is_active' => true,
        ]);

        $this->admin = User::factory()->create([
            'name' => 'Admin User',
            'email' => 'admin@ilist.ng',
            'password' => Hash::make('Olami123'),
            'role' => 'admin',
            'status' => 'active',
        ]);

        $this->seller = User::factory()->create([
            'name' => 'Seller One',
            'email' => 'seller@example.com',
            'role' => 'user',
            'status' => 'active',
            'verified' => true,
            'email_verified_at' => now(),
        ]);

        DB::table('settings')->insert([
            ['key' => 'auto_approval_enabled', 'value' => '0', 'created_at' => now(), 'updated_at' => now()],
            ['key' => 'approval_duration_minutes', 'value' => '2', 'created_at' => now(), 'updated_at' => now()],
            ['key' => 'max_images_per_ad', 'value' => '6', 'created_at' => now(), 'updated_at' => now()],
            ['key' => 'ad_expiration_days', 'value' => '365', 'created_at' => now(), 'updated_at' => now()],
        ]);

        $this->adminHeaders = $this->authHeaders($this->admin);
    }

    private function authHeaders(User $user, ?string $token = null): array
    {
        $plain = $token ?: $user->createToken('test')->plainTextToken;
        return ['Authorization' => 'Bearer ' . $plain];
    }

    private function createAd(User $owner, array $overrides = []): Ad
    {
        static $counter = 0;
        $counter++;

        return Ad::create(array_merge([
            'user_id' => $owner->id,
            'category_id' => $this->category->id,
            'location_id' => $this->location->id,
            'title' => 'Audit Ad ' . $counter,
            'slug' => 'audit-ad-' . $counter,
            'description' => 'Test description',
            'price' => 1500,
            'currency' => 'NGN',
            'condition' => 'good',
            'status' => 'active',
        ], $overrides));
    }

    private function createAdImage(Ad $ad, array $overrides = []): AdImage
    {
        return $ad->images()->create(array_merge([
            'url' => 'https://example.com/image.jpg',
            'is_primary' => false,
            'sort_order' => 0,
        ], $overrides));
    }

    private function pngUpload(string $name = 'image.png'): UploadedFile
    {
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zf1sAAAAASUVORK5CYII=');
        return UploadedFile::fake()->createWithContent($name, $png);
    }

    public function test_admin_routes_require_authentication_and_admin_role(): void
    {
        $userHeaders = $this->authHeaders($this->seller);

        $this->getJson('/api/secure-control-9ja/dashboard')->assertStatus(401);
        $this->putJson('/api/admin/watermark', ['text' => 'X'])->assertStatus(401);
        $this->postJson('/api/admin/watermark/logo')->assertStatus(401);
        $this->postJson('/api/admin/watermark/regenerate')->assertStatus(401);
        $this->postJson('/api/icons/upload')->assertStatus(401);
        $this->getJson('/api/homepage/clear-cache')->assertStatus(401);
        $this->postJson('/api/secure-control-9ja/category-fields', [])->assertStatus(401);

        $this->flushHeaders();
        $this->withHeaders($userHeaders)->getJson('/api/secure-control-9ja/dashboard')->assertStatus(403);
        $this->withHeaders($userHeaders)->getJson('/api/secure-control-9ja/settings')->assertStatus(403);
        $this->withHeaders($userHeaders)->putJson('/api/secure-control-9ja/watermark', ['text' => 'X'])->assertStatus(403);
        $this->withHeaders($userHeaders)->getJson('/api/secure-control-9ja/category-fields')->assertStatus(403);
        $this->withHeaders($userHeaders)->postJson('/api/secure-control-9ja/category-fields', [])->assertStatus(403);
        $this->withHeaders($userHeaders)->putJson('/api/admin/watermark', ['text' => 'X'])->assertStatus(403);
        $this->withHeaders($userHeaders)->postJson('/api/icons/upload')->assertStatus(403);
        $this->withHeaders($userHeaders)->getJson('/api/homepage/clear-cache')->assertStatus(403);
        $this->withHeaders($userHeaders)->getJson('/api/category-fields')->assertStatus(403);

        $this->flushHeaders();

        // Public watermark GET remains available.
        $this->getJson('/api/admin/watermark')->assertOk();
        $this->getJson('/api/secure-control-9ja/watermark')->assertStatus(401);
    }

    public function test_expired_inactive_suspended_and_logged_out_admin_tokens_are_rejected(): void
    {
        $expiredToken = $this->admin->createToken('expired', ['*'], now()->subMinute())->plainTextToken;
        $this->withHeaders($this->authHeaders($this->admin, $expiredToken))
            ->getJson('/api/secure-control-9ja/dashboard')
            ->assertStatus(401);

        config(['admin.session_timeout' => 30]);
        $inactiveToken = $this->admin->createToken('inactive')->plainTextToken;
        $inactiveModel = PersonalAccessToken::findToken($inactiveToken);
        $inactiveModel->last_used_at = now()->subMinutes(61);
        $inactiveModel->save();
        $this->withHeaders($this->authHeaders($this->admin, $inactiveToken))
            ->getJson('/api/secure-control-9ja/dashboard')
            ->assertStatus(401);

        $suspendedAdmin = User::factory()->create([
            'email' => 'suspended-admin@ilist.ng',
            'role' => 'admin',
            'status' => 'suspended',
            'suspended_at' => now(),
        ]);
        $this->withHeaders($this->authHeaders($suspendedAdmin))
            ->getJson('/api/secure-control-9ja/dashboard')
            ->assertStatus(403);

        $bannedAdmin = User::factory()->create([
            'email' => 'banned-admin@ilist.ng',
            'role' => 'admin',
            'status' => 'banned',
            'banned_at' => now(),
        ]);
        $this->withHeaders($this->authHeaders($bannedAdmin))
            ->getJson('/api/secure-control-9ja/dashboard')
            ->assertStatus(403);

        $logoutToken = $this->admin->createToken('logout')->plainTextToken;
        $logoutHeaders = $this->authHeaders($this->admin, $logoutToken);
        $this->withHeaders($logoutHeaders)->postJson('/api/secure-control-9ja/auth/logout')->assertOk();
        $this->assertSame(0, PersonalAccessToken::where('tokenable_id', $this->admin->id)->count());
        $this->withHeaders($logoutHeaders)->getJson('/api/secure-control-9ja/dashboard')->assertStatus(401);
    }

    public function test_admin_login_accepts_configured_credentials_and_rejects_non_admins(): void
    {
        $response = $this->postJson('/api/secure-control-9ja/auth/login', [
            'login' => 'admin@ilist.ng',
            'password' => 'Olami123',
        ])->assertOk()->assertJsonPath('success', true);

        $this->assertNotEmpty($response->json('token'));
        $this->assertSame('admin@ilist.ng', $response->json('user.email'));

        $this->withHeaders(['Authorization' => 'Bearer ' . $response->json('token')])
            ->getJson('/api/secure-control-9ja/auth/me')
            ->assertOk()
            ->assertJsonPath('user.email', 'admin@ilist.ng');

        Cache::flush();
        $this->postJson('/api/secure-control-9ja/auth/login', [
            'login' => 'admin@ilist.ng',
            'password' => 'wrong-password',
        ])->assertStatus(401);

        Cache::flush();
        $this->postJson('/api/secure-control-9ja/auth/login', [
            'login' => 'seller@example.com',
            'password' => 'password',
        ])->assertStatus(403);
    }

    public function test_rate_limit_ignores_spoofed_forwarded_headers_and_success_clears_budget(): void
    {
        config(['admin.rate_limit.max_attempts' => 3]);

        // Two failures and one success should clear the failed-attempt budget.
        for ($i = 0; $i < 2; $i++) {
            $this->withHeaders(['X-Forwarded-For' => '203.0.113.' . ($i + 1)])
                ->postJson('/api/secure-control-9ja/auth/login', [
                    'login' => 'admin@ilist.ng',
                    'password' => 'bad',
                ])->assertStatus(401);
        }

        $this->withHeaders(['X-Forwarded-For' => '203.0.113.99'])
            ->postJson('/api/secure-control-9ja/auth/login', [
                'login' => 'admin@ilist.ng',
                'password' => 'Olami123',
            ])->assertOk();

        for ($i = 0; $i < 3; $i++) {
            $this->withHeaders(['X-Forwarded-For' => '198.51.100.' . ($i + 1)])
                ->postJson('/api/secure-control-9ja/auth/login', [
                    'login' => 'admin@ilist.ng',
                    'password' => 'bad',
                ])->assertStatus(401);
        }

        // Spoofing different client IPs must not bypass the rate limit.
        $this->withHeaders(['X-Forwarded-For' => '198.51.100.200'])
            ->postJson('/api/secure-control-9ja/auth/login', [
                'login' => 'admin@ilist.ng',
                'password' => 'bad',
            ])->assertStatus(429);
    }

    public function test_admin_user_responses_do_not_expose_sensitive_fields(): void
    {
        $list = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/users')
            ->assertOk();
        $list->assertJsonMissingPath('data.0.password');
        $list->assertJsonMissingPath('data.0.remember_token');
        $this->assertStringNotContainsString('remember_token', $list->getContent());
        $this->assertStringNotContainsString('"password"', $list->getContent());

        $profile = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/users/' . $this->seller->id)
            ->assertOk();
        $profile->assertJsonMissingPath('user.password');
        $profile->assertJsonMissingPath('user.remember_token');
        $this->assertStringNotContainsString('"password"', $profile->getContent());
    }

    public function test_ad_moderation_actions_validate_inputs_and_handle_missing_records(): void
    {
        $pending = $this->createAd($this->seller, ['status' => 'pending', 'title' => 'Pending Ad']);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $pending->id . '/approve')
            ->assertOk()
            ->assertJsonPath('ad.status', 'active');
        $this->assertDatabaseHas('notifications', [
            'user_id' => $this->seller->id,
            'type' => 'ad_approved',
        ]);

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $pending->id . '/reject', ['reason' => str_repeat('x', 1001)])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $pending->id . '/reject', ['reason' => 'Misleading photos'])
            ->assertOk()
            ->assertJsonPath('ad.status', 'rejected')
            ->assertJsonPath('ad.rejection_reason', 'Misleading photos');

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/999999/approve')
            ->assertStatus(404);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/999999/reject')
            ->assertStatus(404);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/999999/deactivate')
            ->assertStatus(404);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/ads/999999')
            ->assertStatus(404);

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $pending->id . '/deactivate')
            ->assertOk()
            ->assertJsonPath('status', 'paused');
        $this->assertSame('paused', $pending->fresh()->status);

        $adToDelete = $this->createAd($this->seller, ['title' => 'Delete Me']);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/ads/' . $adToDelete->id)
            ->assertOk();
        $this->assertDatabaseMissing('ads', ['id' => $adToDelete->id]);

        $bulkA = $this->createAd($this->seller);
        $bulkB = $this->createAd($this->seller);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/bulk-delete', ['ids' => [$bulkA->id, $bulkB->id]])
            ->assertOk()
            ->assertJsonPath('count', 2);
        $this->assertDatabaseMissing('ads', ['id' => $bulkA->id]);
        $this->assertDatabaseMissing('ads', ['id' => $bulkB->id]);
    }

    public function test_ad_update_and_image_management_validate_ownership_and_limits(): void
    {
        $ad = $this->createAd($this->seller, ['title' => 'Original Title']);
        $otherAd = $this->createAd($this->seller, ['title' => 'Other Ad']);
        $otherImage = $this->createAdImage($otherAd, ['url' => 'https://example.com/other.jpg']);
        $imageOne = $this->createAdImage($ad, ['url' => 'https://example.com/one.jpg', 'is_primary' => true]);
        $imageTwo = $this->createAdImage($ad, ['url' => 'https://example.com/two.jpg']);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/ad/' . $ad->id, ['category_id' => 999999])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/ad/' . $ad->id, ['title' => 'Updated Title'])
            ->assertOk()
            ->assertJsonPath('data.title', 'Updated Title');
        $this->assertSame('Updated Title', $ad->fresh()->title);
        $this->assertTrue((bool) $ad->fresh()->edited_by_admin);

        // Browser edit form sends empty state/lga values, which Laravel converts to null.
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/ad/' . $ad->id, [
                'title' => 'Updated Title',
                'description' => 'Test description',
                'price' => 1500,
                'state' => 'Lagos',
                'lga' => '',
                'category_id' => $this->category->id,
            ])
            ->assertOk()
            ->assertJsonPath('data.state', 'Lagos');
        $this->assertNull($ad->fresh()->lga);

        // A foreign image id cannot be reordered under this ad (IDOR protection).
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/ad/' . $ad->id . '/images/order', [
                'image_ids' => [$otherImage->id, $imageOne->id],
            ])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/ad/' . $ad->id . '/images/order', [
                'image_ids' => [$imageTwo->id, $imageOne->id],
            ])
            ->assertOk();
        $this->assertTrue($imageTwo->fresh()->is_primary);
        $this->assertFalse($imageOne->fresh()->is_primary);

        // A foreign image id cannot be deleted through a different ad.
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/ad/' . $ad->id . '/image/' . $otherImage->id)
            ->assertStatus(404);
        $this->assertDatabaseHas('ad_images', ['id' => $otherImage->id]);

        DB::table('settings')->where('key', 'max_images_per_ad')->update(['value' => '1']);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/ad/' . $ad->id . '/images', [
                'images' => [$this->pngUpload('new.jpg')],
            ])
            ->assertStatus(422);
    }

    public function test_user_moderation_actions_protect_admins_and_revoke_tokens(): void
    {
        $sellerToken = $this->seller->createToken('seller')->plainTextToken;
        $this->assertNotNull(PersonalAccessToken::findToken($sellerToken));

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/users/' . $this->seller->id . '/suspend')
            ->assertOk();
        $this->seller->refresh();
        $this->assertSame('suspended', $this->seller->status);
        $this->assertNotNull($this->seller->suspended_at);
        $this->assertNull(PersonalAccessToken::findToken($sellerToken));
        $this->assertDatabaseHas('notifications', [
            'user_id' => $this->seller->id,
            'type' => 'account_suspended',
        ]);

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/users/' . $this->seller->id . '/activate')
            ->assertOk();
        $this->assertSame('active', $this->seller->fresh()->status);
        $this->assertNull($this->seller->fresh()->suspended_at);

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/users/' . $this->seller->id . '/ban', ['reason' => str_repeat('x', 501)])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/users/' . $this->seller->id . '/ban', ['reason' => 'Fraud'])
            ->assertOk();
        $this->seller->refresh();
        $this->assertSame('banned', $this->seller->status);
        $this->assertSame('Fraud', $this->seller->ban_reason);
        $this->assertNotNull($this->seller->banned_at);

        // Self-protection and admin-account protection.
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/users/' . $this->admin->id . '/suspend')
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/users/' . $this->admin->id . '/ban')
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/users/' . $this->admin->id)
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/users/' . $this->seller->id)
            ->assertOk();
        $this->assertDatabaseMissing('users', ['id' => $this->seller->id]);

        $otherAdmin = User::factory()->create([
            'email' => 'second-admin@ilist.ng',
            'role' => 'admin',
            'status' => 'active',
        ]);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/users/' . $otherAdmin->id)
            ->assertStatus(422);
        $this->assertDatabaseHas('users', ['id' => $otherAdmin->id]);

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/users/999999/suspend')
            ->assertStatus(404);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/users/999999/ban')
            ->assertStatus(404);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/users/999999')
            ->assertStatus(404);
    }

    public function test_user_update_validation_and_protections(): void
    {
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/users/' . $this->admin->id, ['role' => 'user'])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/users/' . $this->admin->id, ['status' => 'suspended'])
            ->assertStatus(422);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/users/' . $this->seller->id, ['email' => 'not-an-email'])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/users/' . $this->seller->id, [
                'name' => 'Renamed Seller',
                'verified' => true,
            ])
            ->assertOk()
            ->assertJsonPath('name', 'Renamed Seller');

        $sellerToken = $this->seller->createToken('seller')->plainTextToken;
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/users/' . $this->seller->id, ['status' => 'banned'])
            ->assertOk();
        $this->assertNull(PersonalAccessToken::findToken($sellerToken));

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/users/999999', ['name' => 'Ghost'])
            ->assertStatus(404);
    }

    public function test_report_status_actions_return_not_found_for_missing_records(): void
    {
        foreach (['review', 'resolve', 'dismiss'] as $action) {
            $this->withHeaders($this->adminHeaders)
                ->postJson('/api/secure-control-9ja/reports/999999/' . $action)
                ->assertStatus(404);
        }
    }

    public function test_category_crud_reorder_cycle_guards_and_upload_validation(): void
    {
        Storage::fake('public');

        $created = $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/categories', [
                'name' => 'Phones',
                'slug' => 'phones',
                'is_active' => true,
            ])
            ->assertCreated();
        $phoneId = $created->json('id');

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/categories', [
                'name' => 'Duplicate Phones',
                'slug' => 'phones',
            ])
            ->assertStatus(422);

        $child = Category::create([
            'name' => 'Smartphones',
            'slug' => 'smartphones',
            'parent_id' => $phoneId,
            'is_active' => true,
        ]);
        $grandchild = Category::create([
            'name' => 'Android',
            'slug' => 'android',
            'parent_id' => $child->id,
            'is_active' => true,
        ]);

        // Setting parent to a descendant creates a cycle and must be rejected.
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/categories/' . $phoneId, ['parent_id' => $grandchild->id])
            ->assertStatus(422);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/categories/' . $phoneId, ['name' => 'Mobile Phones', 'is_active' => false])
            ->assertOk()
            ->assertJsonPath('name', 'Mobile Phones')
            ->assertJsonPath('is_active', false);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/categories/' . $phoneId, ['is_active' => true])
            ->assertOk();

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/categories/reorder', [
                'items' => [
                    ['id' => $phoneId, 'sort_order' => 5],
                    ['id' => $this->category->id, 'sort_order' => 1],
                ],
            ])
            ->assertOk();
        $this->assertSame(5, (int) Category::find($phoneId)->sort_order);

        // Categories with children or linked ads cannot be deleted.
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/categories/' . $phoneId)
            ->assertStatus(422);
        $this->createAd($this->seller, ['category_id' => $this->category->id]);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/categories/' . $this->category->id)
            ->assertStatus(422);

        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/categories/' . $grandchild->id)
            ->assertOk();
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/categories/' . $child->id)
            ->assertOk();
        $this->assertDatabaseMissing('categories', ['id' => $child->id]);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/categories/999999', ['name' => 'Ghost'])
            ->assertStatus(404);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/categories/999999')
            ->assertStatus(404);

        // SVG uploads are rejected; raster images are accepted.
        $svg = UploadedFile::fake()->create('category.svg', 10, 'image/svg+xml');
        $this->withHeaders($this->adminHeaders)
            ->post('/api/secure-control-9ja/categories/upload-image', ['image' => $svg])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->post('/api/secure-control-9ja/categories/upload-image', ['image' => $this->pngUpload('category.png')])
            ->assertOk()
            ->assertJsonStructure(['url', 'path']);
    }

    public function test_broadcast_resend_actually_delivers_notifications_and_emails(): void
    {
        $this->seller->update([
            'notification_settings' => [
                'email_notifications' => true,
                'marketing_emails' => true,
            ],
        ]);

        $send = $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/broadcasts', [
                'title' => 'Service Update',
                'message' => 'We have updated the platform.',
                'recipient_type' => 'verified',
                'type' => 'info',
            ])
            ->assertCreated();
        $broadcastId = $send->json('broadcast.id');

        $this->assertSame(2, $send->json('recipient_count'));
        $this->assertNotNull($send->json('broadcast.sent_at'));
        $this->assertSame(2, Notification::where('type', 'broadcast')->count());

        Notification::query()->delete();
        Broadcast::where('id', $broadcastId)->update(['status' => 'draft', 'sent_at' => null, 'recipients_count' => 0]);

        $resend = $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/broadcasts/' . $broadcastId . '/resend')
            ->assertOk();
        $resend->assertJsonPath('recipient_count', 2);
        $resend->assertJsonPath('emails_sent', 1);
        $resend->assertJsonPath('broadcast.status', 'sent');
        $this->assertSame(2, Notification::where('type', 'broadcast')->count());
        $this->assertNotNull(Broadcast::find($broadcastId)->sent_at);

        // Specific audiences only resend to the stored recipients.
        $specific = Broadcast::create([
            'title' => 'Targeted',
            'message' => 'Only one user',
            'type' => 'info',
            'target' => 'specific',
            'target_users' => [$this->seller->id],
            'status' => 'draft',
            'created_by' => $this->admin->id,
        ]);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/broadcasts/' . $specific->id . '/resend')
            ->assertOk()
            ->assertJsonPath('recipient_count', 1);

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/broadcasts', [
                'title' => 'Bad',
                'message' => 'Bad',
                'recipient_type' => 'everyone',
            ])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/broadcasts/999999/resend')
            ->assertStatus(404);

        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/broadcasts/' . $broadcastId)
            ->assertOk();
        $this->assertDatabaseMissing('broadcasts', ['id' => $broadcastId]);
        $this->assertSame(0, Notification::where('type', 'broadcast')->where('data->broadcast_id', $broadcastId)->count());
    }

    public function test_settings_update_whitelists_keys_and_rejects_invalid_values_atomically(): void
    {
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/settings', [
                'auto_approval_enabled' => false,
                'approval_duration_minutes' => 15,
                'max_images_per_ad' => 10,
                'ad_expiration_days' => 30,
                'evil_setting' => 'injected',
            ])
            ->assertOk();

        $this->assertDatabaseHas('settings', ['key' => 'auto_approval_enabled', 'value' => '0']);
        $this->assertDatabaseHas('settings', ['key' => 'approval_duration_minutes', 'value' => '15']);
        $this->assertDatabaseHas('settings', ['key' => 'max_images_per_ad', 'value' => '10']);
        $this->assertDatabaseHas('settings', ['key' => 'ad_expiration_days', 'value' => '30']);
        $this->assertDatabaseMissing('settings', ['key' => 'evil_setting']);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/settings', [
                'max_images_per_ad' => 0,
            ])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/settings', [
                'approval_duration_minutes' => 2000,
            ])
            ->assertStatus(422);
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/settings', [
                'auto_approval_enabled' => 'sometimes',
            ])
            ->assertStatus(422);

        // Valid + invalid keys in one request must not partially persist.
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/settings', [
                'ad_expiration_days' => 90,
                'max_images_per_ad' => 999,
            ])
            ->assertStatus(422);
        $this->assertDatabaseHas('settings', ['key' => 'ad_expiration_days', 'value' => '30']);
        $this->assertDatabaseHas('settings', ['key' => 'max_images_per_ad', 'value' => '10']);
    }

    public function test_watermark_mutations_require_admin_and_regenerate_dispatches_job(): void
    {
        Queue::fake();

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/watermark', [
                'enabled' => true,
                'text' => 'iList Audit',
                'position' => 'bottom_right',
            ])
            ->assertOk()
            ->assertJsonPath('text', 'iList Audit');

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/watermark/regenerate')
            ->assertOk()
            ->assertJsonPath('success', true);
        Queue::assertPushed(RegenerateAllWatermarksJob::class);

        $svg = UploadedFile::fake()->create('logo.svg', 10, 'image/svg+xml');
        $this->withHeaders($this->adminHeaders)
            ->post('/api/secure-control-9ja/watermark/logo', ['logo' => $svg])
            ->assertStatus(422);
    }

    public function test_admin_category_fields_and_custom_icons_management(): void
    {
        Storage::fake('public');

        $create = $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/category-fields', [
                'category_id' => $this->category->id,
                'name' => 'mileage',
                'label' => 'Mileage',
                'type' => 'number',
                'is_required' => false,
                'sort_order' => 1,
            ])
            ->assertCreated();
        $fieldId = $create->json('field.id');

        // Validation failures return 422 instead of 500.
        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/category-fields', [
                'category_id' => 999999,
                'name' => 'Invalid Name!',
                'label' => 'Invalid',
                'type' => 'nonsense',
            ])
            ->assertStatus(422);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/category-fields/' . $fieldId, ['label' => 'Vehicle Mileage'])
            ->assertOk()
            ->assertJsonPath('field.label', 'Vehicle Mileage');

        $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/category-fields')
            ->assertOk()
            ->assertJsonPath('flat.0.label', 'Vehicle Mileage');

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/category-fields/reorder', ['order' => [$fieldId]])
            ->assertOk();

        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/category-fields/' . $fieldId)
            ->assertOk();
        $this->assertDatabaseMissing('category_fields', ['id' => $fieldId]);

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/category-fields', [])
            ->assertStatus(422);

        // Custom icon upload rejects SVG and accepts raster images for admins only.
        $svg = UploadedFile::fake()->create('icon.svg', 10, 'image/svg+xml');
        $this->withHeaders($this->adminHeaders)
            ->post('/api/icons/upload', ['icon' => $svg, 'name' => 'bad-icon'])
            ->assertStatus(422);
        $upload = $this->withHeaders($this->adminHeaders)
            ->post('/api/icons/upload', ['icon' => $this->pngUpload('icon.png'), 'name' => 'audit-icon'])
            ->assertOk()
            ->assertJsonPath('success', true);
        $iconId = $upload->json('icon.id');

        $this->assertDatabaseHas('icons', ['id' => $iconId, 'type' => 'custom']);
        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/icons/custom/' . $iconId)
            ->assertOk();
        $this->assertDatabaseMissing('icons', ['id' => $iconId]);
    }

    public function test_homepage_cache_clear_is_admin_only(): void
    {
        $this->withHeaders($this->adminHeaders)
            ->getJson('/api/homepage/clear-cache')
            ->assertOk()
            ->assertJsonPath('success', true);
    }
}
