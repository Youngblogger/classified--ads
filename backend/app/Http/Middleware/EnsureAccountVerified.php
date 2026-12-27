<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAccountVerified
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (!$user || $user->isVerifiedAccount()) {
            return $next($request);
        }

        if ($request->expectsJson() || $request->is('api/*')) {
            return response()->json([
                'success' => false,
                'message' => 'Please verify your email address to continue.',
                'code' => 'email_not_verified',
            ], 403);
        }

        return redirect()->away(rtrim((string) config('app.frontend_url'), '/') . '/auth/verify');
    }
}
