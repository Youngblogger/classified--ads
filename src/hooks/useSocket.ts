'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { http } from '@/lib/http-client';

const POLL_INTERVAL = 15000;

export function useSocket(options: {
  userId?: number | null;
  conversationId?: string | null;
  onNewMessage?: (message: any) => void;
  onMessageRead?: (data: { messageId: number; conversationId: number }) => void;
  onUserTyping?: (data: { conversationId: string; userId: number }) => void;
  onNotification?: (notification: any) => void;
}) {
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  useEffect(() => {
    setStatus('connected');
    return () => setStatus('disconnected');
  }, []);

  // Lightweight polling fallback for notification updates when no socket
  // server is configured. Initial fetch seeds known IDs so existing unread
  // notifications are not replayed as new toasts.
  useEffect(() => {
    const userId = options.userId;
    const hasNotificationHandler = typeof options.onNotification === 'function';
    if (!userId || !hasNotificationHandler) return;

    let cancelled = false;
    let inFlight = false;
    let knownIds: Set<string> | null = null;

    const poll = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const res = await http.get('/notifications/unread');
        if (cancelled || !res || res.status >= 400) return;
        const payload: any = res.data;
        const items: any[] = Array.isArray(payload?.data?.data)
          ? payload.data.data
          : Array.isArray(payload?.data)
            ? payload.data
            : Array.isArray(payload)
              ? payload
              : [];

        if (knownIds === null) {
          knownIds = new Set(items.map((n: any) => String(n.id)));
          return;
        }

        const fresh = items
          .filter((n: any) => n?.id !== undefined && !knownIds!.has(String(n.id)))
          .sort((a: any, b: any) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());

        for (const notification of fresh) {
          knownIds.add(String(notification.id));
          callbacksRef.current.onNotification?.(notification);
        }
      } catch {
        // Ignore transient polling errors; the next interval retries.
      } finally {
        inFlight = false;
      }
    };

    void poll();
    const interval = setInterval(() => void poll(), POLL_INTERVAL);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [options.userId, options.onNotification]);

  const joinConversation = useCallback((_conversationId: string | number) => {
    // polling handles updates; no-op for join
  }, []);

  const leaveConversation = useCallback((_conversationId: string | number) => {
    // no-op
  }, []);

  const sendMessage = useCallback((_data: any) => {
    // messages are sent via REST API
  }, []);

  const sendTyping = useCallback((_data: { conversationId: string; userId: number | string }) => {
    // typing indicators not supported via polling
  }, []);

  const stopTyping = useCallback((_data: { conversationId: string; userId: number | string }) => {
    // no-op
  }, []);

  const markRead = useCallback((_data: { conversationId: string; messageId: number | string }) => {
    // no-op
  }, []);

  return {
    isConnected: status === 'connected',
    onlineUsers: [],
    isUserOnline: useCallback((_userId: number | string) => false, []),
    socketError: null,
    reconnecting: false,
    reconnectAttempt: 0,
    joinConversation,
    leaveConversation,
    sendMessage,
    sendTyping,
    stopTyping,
    markRead,
  };
}
