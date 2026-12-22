'use client';

import Link from 'next/link';

export default function AuthCallbackPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full rounded-2xl bg-white p-8 text-center shadow-card">
        <h1 className="mb-3 text-xl font-bold text-gray-900">OAuth callback</h1>
        <p className="mb-6 text-sm text-gray-500">
          Use the Google or Facebook callback route to complete provider sign-in.
        </p>
        <Link href="/" className="text-primary-600 font-medium hover:underline">
          Return home
        </Link>
      </div>
    </div>
  );
}
