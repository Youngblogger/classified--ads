<?php
require __DIR__ . '/vendor/autoload.php';
$app = require_once __DIR__ . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Http\Kernel::class)->bootstrap();

use App\Models\User;
$user = User::find(1);
if (!$user) {
    echo "User 1 not found\n";
    exit(1);
}
$token = $user->createToken('test-upload')->plainTextToken;
echo $token . "\n";
