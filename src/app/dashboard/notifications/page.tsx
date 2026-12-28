'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Legacy route: the notification centre now lives at /notifications
// (with details at /notifications/[id]). This page client-redirects there
// once the dashboard layout's auth gate renders it for a signed-in user;
// signed-out visitors get the layout's sign-in prompt first (and are
// returned here after login via the saved redirect path).
export default function LegacyNotificationsPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/notifications');
  }, [router]);

  return null;
}
