<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Wallet;
use App\Models\Transaction;

use App\Services\FraudDetectionService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class WalletController extends Controller
{
    private function generateReference(string $prefix = 'ILW'): string
    {
        $date = now()->format('dmy');
        $chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        $random = '';
        for ($i = 0; $i < 8; $i++) {
            $random .= $chars[random_int(0, 35)];
        }
        return "{$prefix}-{$date}-{$random}";
    }

    private function resolveUser(Request $request)
    {
        $user = $request->user();
        if ($user) return $user;

        $userId = $request->input('user_id');
        $email = $request->input('email');

        if (!$userId || !$email) {
            $token = $request->bearerToken();
            if (!$token) {
                Log::warning('[Wallet] 401 — no Bearer token provided', [
                    'path' => $request->path(),
                    'method' => $request->method(),
                    'ip' => $request->ip(),
                ]);
            } else {
                $parts = explode('.', $token);
                if (count($parts) !== 3) {
                    Log::warning('[Wallet] 401 — malformed JWT (not 3 parts)', [
                        'path' => $request->path(),
                        'parts_count' => count($parts),
                    ]);
                } else {
                    $payload = json_decode(base64_decode(strtr($parts[1], '-_', '+/')), true);
                    if (!$payload) {
                        Log::warning('[Wallet] 401 — JWT payload decode failed', [
                            'path' => $request->path(),
                        ]);
                    } else {
                        $userId = $payload['sub'] ?? null;
                        $email = $payload['email'] ?? null;

                        if (!$userId || !$email) {
                            Log::warning('[Wallet] 401 — JWT missing sub/email claims', [
                                'path' => $request->path(),
                                'has_sub' => isset($payload['sub']),
                                'has_email' => isset($payload['email']),
                            ]);
                        }
                    }
                }
            }
        }

        if (!$userId || !$email) {
            return null;
        }

        $user = \App\Models\User::where('email', $email)->first();
        if ($user) return $user;

        $user = new \App\Models\User();
        $user->name = explode('@', $email)[0];
        $user->email = $email;
        $user->password = \Illuminate\Support\Facades\Hash::make(\Illuminate\Support\Str::random(32));
        $user->email_verified_at = now();
        $user->save();

        return $user;
    }

    public function index(Request $request)
    {
        $user = $this->resolveUser($request);
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated'], 401);
        }

        $wallet = Wallet::firstOrCreate(
            ['user_id' => $user->id],
            ['balance' => 0, 'pending_balance' => 0, 'currency' => 'NGN']
        );

        $transactions = $user->transactions()
            ->orderBy('created_at', 'desc')
            ->paginate(20);

        return response()->json([
            'wallet' => $wallet,
            'transactions' => $transactions,
        ]);
    }

    public function balance(Request $request)
    {
        $user = $this->resolveUser($request);
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated'], 401);
        }

        $wallet = Wallet::firstOrCreate(
            ['user_id' => $user->id],
            ['balance' => 0, 'pending_balance' => 0, 'currency' => 'NGN']
        );

        return response()->json([
            'balance' => $wallet->balance,
            'available_balance' => $wallet->available_balance,
            'pending_balance' => $wallet->pending_balance,
        ]);
    }

    public function fund(Request $request)
    {
        $validated = $request->validate([
            'amount' => 'required|numeric|min:100',
            'method' => 'required|string|in:paystack,bank_transfer',
        ]);

        $user = $this->resolveUser($request);
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated'], 401);
        }

        $amount = (float) $validated['amount'];
        $method = $validated['method'];

        $wallet = Wallet::firstOrCreate(
            ['user_id' => $user->id],
            ['balance' => 0, 'pending_balance' => 0, 'currency' => 'NGN']
        );

        if ($method === 'paystack') {
            return $this->initiatePaystackPayment($user, $wallet, $amount);
        } elseif ($method === 'bank_transfer') {
            return $this->initiateBankTransfer($user, $wallet, $amount);
        }

        return response()->json(['message' => 'Invalid payment method'], 400);
    }

    protected function initiatePaystackPayment($user, Wallet $wallet, float $amount)
    {
        $reference = $this->generateReference('ILW');
        $amountInKobo = (int) ($amount * 100);

        try {
            $http = Http::withToken(config('services.paystack.secret_key') ?? env('PAYSTACK_SECRET_KEY'));
            if (!config('app.paystack_verify_ssl', true)) {
                $http = $http->withoutVerifying();
            }
            $response = $http->post('https://api.paystack.co/transaction/initialize', [
                    'email' => $user->email,
                    'amount' => $amountInKobo,
                    'reference' => $reference,
                    'callback_url' => config('app.frontend_url', 'http://127.0.0.1:3000') . '/dashboard/wallet?verified=true',
                    'metadata' => [
                        'user_id' => $user->id,
                        'wallet_id' => $wallet->id,
                        'type' => 'wallet_funding',
                    ],
                ]);

            $data = $response->json();

            if (!$data['status']) {
                Log::error('Paystack initialization failed', $data);
                return response()->json([
                    'message' => $data['message'] ?? 'Failed to initialize payment',
                ], 400);
            }

            // Track pending balance
            $wallet->increment('pending_balance', $amount);

            // Create pending transaction with expiry
            $expiresAt = now()->addMinutes(
                (int) config('app.pending_payment_expiry_minutes', 15)
            );
            Transaction::create([
                'user_id' => $user->id,
                'wallet_id' => $wallet->id,
                'type' => 'credit',
                'amount' => $amount,
                'balance_before' => $wallet->balance,
                'balance_after' => $wallet->balance,
                'reference' => $reference,
                'description' => 'Wallet funding - pending',
                'status' => 'pending',
                'payment_method' => 'paystack',
                'expires_at' => $expiresAt,
            ]);

            return response()->json([
                'reference' => $reference,
                'authorization_url' => $data['data']['authorization_url'],
                'amount' => $amount,
            ]);
        } catch (\Exception $e) {
            Log::error('Paystack payment initialization error', ['error' => $e->getMessage()]);
            return response()->json(['message' => 'Failed to initialize payment'], 500);
        }
    }

    protected function initiateBankTransfer($user, Wallet $wallet, float $amount)
    {
        $reference = $this->generateReference('ILW-BT');
        
        // Generate unique account details
        $accountNumber = rand(1000000000, 9999999999);
        
        // Run fraud detection
        $fraudService = new FraudDetectionService();
        $fraudAnalysis = $fraudService->analyze([
            'user_id' => $user->id,
            'amount' => $amount,
            'reference' => $reference,
        ]);
        
        // Create pending transaction
        $transaction = Transaction::create([
            'user_id' => $user->id,
            'wallet_id' => $wallet->id,
            'type' => 'credit',
            'amount' => $amount,
            'balance_before' => $wallet->balance,
            'balance_after' => $wallet->balance,
            'reference' => $reference,
            'description' => 'Bank transfer - pending',
            'status' => 'pending',
            'payment_method' => 'bank_transfer',
            'is_suspicious' => $fraudAnalysis['is_suspicious'],
            'metadata' => json_encode([
                'risk_flags' => $fraudAnalysis['flags'],
                'risk_level' => $fraudAnalysis['risk_level'],
            ]),
        ]);

        return response()->json([
            'reference' => $reference,
            'amount' => $amount,
            'is_suspicious' => $fraudAnalysis['is_suspicious'],
            'warning' => $fraudAnalysis['is_suspicious'] ? 'This transaction has been flagged for review' : null,
            'bank_details' => [
                'bank_name' => 'First Bank of Nigeria',
                'account_number' => $accountNumber,
                'account_name' => 'iList Wallet Funding',
            ],
            'instructions' => [
                '1. Transfer exactly ₦' . number_format($amount, 2) . ' to the account number above',
                '2. Use your email (' . $user->email . ') as the payment reference',
                '3. Upload your payment proof after transfer',
                '4. Your wallet will be credited within 24 hours after verification',
            ],
        ]);
    }

    public function verify(Request $request)
    {
        $validated = $request->validate([
            'reference' => 'required|string',
        ]);

        $reference = $validated['reference'];

        $lockKey = 'wallet_verify:' . $reference;
        $lock = Cache::lock($lockKey, 60);

        if (!$lock->get()) {
            return response()->json(['message' => 'Verification already in progress'], 409);
        }

        try {
            // Lock the row and check status atomically inside a transaction
            $transactionData = DB::transaction(function () use ($reference) {
                $tx = Transaction::where('reference', $reference)
                    ->lockForUpdate()
                    ->first();

                if (!$tx) {
                    return ['error' => 'Transaction not found', 'code' => 404];
                }

                if ($tx->status === 'success') {
                    return ['error' => 'Transaction already processed', 'code' => 200];
                }

                if ($tx->status !== 'pending') {
                    return ['error' => 'Transaction cannot be processed', 'code' => 400];
                }

                return [
                    'transaction' => $tx,
                    'wallet_id' => $tx->wallet_id,
                    'amount' => $tx->amount,
                ];
            });

            if (isset($transactionData['error'])) {
                return response()->json(
                    ['message' => $transactionData['error']],
                    $transactionData['code']
                );
            }

            // Verify with Paystack (outside DB transaction — no long-held locks)
            $http = Http::withToken(config('services.paystack.secret_key') ?? env('PAYSTACK_SECRET_KEY'));
            if (!config('app.paystack_verify_ssl', true)) {
                $http = $http->withoutVerifying();
            }
            $response = $http->get("https://api.paystack.co/transaction/verify/{$reference}");

            $data = $response->json();

            if (!$data['status'] || $data['data']['status'] !== 'success') {
                return response()->json(['message' => 'Payment verification failed'], 400);
            }

            // Re-acquire lock and credit wallet
            $result = DB::transaction(function () use ($reference, $transactionData) {
                $tx = Transaction::where('reference', $reference)
                    ->lockForUpdate()
                    ->first();

                if (!$tx || $tx->status !== 'pending') {
                    return ['error' => 'Transaction already processed', 'code' => 200];
                }

                $wallet = Wallet::lockForUpdate()->find($transactionData['wallet_id']);
                if (!$wallet) {
                    return ['error' => 'Wallet not found', 'code' => 404];
                }

                $balanceBefore = $wallet->balance;
                $wallet->increment('balance', $transactionData['amount']);
                $wallet->decrement('pending_balance', $transactionData['amount']);
                $wallet->refresh();

                $tx->update([
                    'status' => 'success',
                    'balance_before' => $balanceBefore,
                    'balance_after' => $wallet->balance,
                    'processed_at' => now(),
                ]);

                return [
                    'wallet' => $wallet->fresh(),
                    'transaction' => $tx->fresh(),
                ];
            });

            if (isset($result['error'])) {
                return response()->json(
                    ['message' => $result['error']],
                    $result['code']
                );
            }

            return response()->json([
                'message' => 'Wallet funded successfully',
                'wallet' => $result['wallet'],
                'transaction' => $result['transaction'],
            ]);
        } catch (\Exception $e) {
            Log::error('Paystack verification error', ['error' => $e->getMessage()]);
            return response()->json(['message' => 'Verification failed'], 500);
        } finally {
            $lock->release();
        }
    }

    public function bankTransferProof(Request $request)
    {
        $validated = $request->validate([
            'reference' => 'required|string',
            'proof' => 'required|file|mimes:jpg,jpeg,png|max:2048',
        ]);

        $transaction = Transaction::where('reference', $validated['reference'])
            ->where('status', 'pending')
            ->where('payment_method', 'bank_transfer')
            ->first();

        if (!$transaction) {
            return response()->json(['message' => 'Transaction not found'], 404);
        }

          // Store the proof image locally
          $storage = app(\App\Services\ImageStorageService::class);
          $proofFile = $request->file('proof');

          $result = $storage->uploadProof($proofFile, $transaction->user_id);

          if (empty($result['relative'])) {
              return response()->json([
                  'message' => 'Failed to upload proof',
              ], 500);
          }
        
        // Get image hash for fraud detection (use local temp file before upload)
        $fraudService = new FraudDetectionService();
        $proofHash = $fraudService->getImageHash($proofFile);
        
        // Run fraud detection on the proof
        $fraudAnalysis = $fraudService->analyze([
            'user_id' => $transaction->user_id,
            'amount' => $transaction->amount,
            'reference' => $transaction->reference,
            'proof_hash' => $proofHash,
            'filename' => $proofFile->getClientOriginalName(),
        ]);

        $metadata = json_decode($transaction->metadata ?? '{}', true);
          $metadata['proof_path'] = $result['public_id'];
          $metadata['proof_public_id'] = $result['public_id'];
        $metadata['proof_hash'] = $proofHash;
        $metadata['risk_flags'] = array_merge(
            $metadata['risk_flags'] ?? [],
            $fraudAnalysis['flags']
        );
        $metadata['risk_level'] = $fraudAnalysis['risk_level'];

        $transaction->update([
              'proof_image_url' => null,
            'is_suspicious' => $fraudAnalysis['is_suspicious'],
            'metadata' => json_encode($metadata),
        ]);

        return response()->json([
            'message' => 'Payment proof uploaded successfully. Your wallet will be credited after verification.',
            'is_suspicious' => $fraudAnalysis['is_suspicious'],
            'warning' => $fraudAnalysis['is_suspicious'] ? 'This transaction requires manual review' : null,
        ]);
    }

    public function showBankTransferProof(Request $request, string $reference)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated'], 401);
        }

        $transaction = Transaction::where('reference', $reference)
            ->where('payment_method', 'bank_transfer')
            ->first();

        if (!$transaction) {
            return response()->json(['message' => 'Transaction not found'], 404);
        }

        $isAdmin = in_array($user->role ?? '', ['admin', 'moderator'], true);
        if ($transaction->user_id !== $user->id && !$isAdmin) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $metadata = is_array($transaction->metadata) ? $transaction->metadata : (json_decode($transaction->metadata ?? '{}', true) ?: []);
        $proofPath = $metadata['proof_path'] ?? $metadata['proof_public_id'] ?? null;

        $privateDisk = Storage::disk('local');

        if ($proofPath && $privateDisk->exists($proofPath)) {
            $mime = $privateDisk->mimeType($proofPath) ?: 'application/octet-stream';
            $stream = $privateDisk->readStream($proofPath);

            return response()->stream(function () use ($stream) {
                if (is_resource($stream)) {
                    fpassthru($stream);
                    fclose($stream);
                }
            }, 200, [
                'Content-Type' => $mime,
                'X-Content-Type-Options' => 'nosniff',
                'Cache-Control' => 'private, no-store',
            ]);
        }

        // Legacy Cloudinary proof: redirect to stored URL
        if ($transaction->proof_image_url && (str_starts_with($transaction->proof_image_url, 'http://') || str_starts_with($transaction->proof_image_url, 'https://'))) {
            return redirect()->away($transaction->proof_image_url);
        }

        return response()->json(['message' => 'Proof not found'], 404);
    }

    public function checkBalance(Request $request)
    {
        $validated = $request->validate([
            'amount' => 'required|numeric|min:1',
        ]);

        $user = $this->resolveUser($request);
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated'], 401);
        }

        $wallet = Wallet::firstOrCreate(
            ['user_id' => $user->id],
            ['balance' => 0, 'pending_balance' => 0, 'currency' => 'NGN']
        );

        $hasEnough = $wallet->balance >= (float) $validated['amount'];

        return response()->json([
            'has_enough_balance' => $hasEnough,
            'balance' => $wallet->balance,
            'required' => (float) $validated['amount'],
        ]);
    }

    public function transactions(Request $request)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated'], 401);
        }

        $validated = $request->validate([
            'type' => 'nullable|in:credit,debit',
            'status' => 'nullable|string|max:50',
            'per_page' => 'nullable|integer|min:1|max:50',
            'page' => 'nullable|integer|min:1',
        ]);

        $query = Transaction::where('user_id', $user->id)
            ->orderBy('created_at', 'desc');

        if (!empty($validated['type'])) {
            $query->where('type', $validated['type']);
        }
        if (!empty($validated['status'])) {
            $query->where('status', $validated['status']);
        }

        $transactions = $query->paginate($validated['per_page'] ?? 20);

        return response()->json([
            'data' => $transactions->items(),
            'meta' => [
                'total' => $transactions->total(),
                'per_page' => $transactions->perPage(),
                'current_page' => $transactions->currentPage(),
                'last_page' => $transactions->lastPage(),
            ],
        ]);
    }
}
