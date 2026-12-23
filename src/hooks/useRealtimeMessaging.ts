'use client';

import { useEffect, useRef, useCallback, useState } from 'react';

const POLL_INTERVAL = 15000;

interface UseRealtimeMessagingOptions {
  userId?: number | string | null;
  conversationId?: string | null;
  onNewMessage?: (message: any) => void;
  onMessageRead?: (data: { messageId: number | string; conversationId: number | string }) => void;
  onUserTyping?: (data: { conversationId: string; userId: number | string }) => void;
  onNotification?: (notification: any) => void;
}

export function useRealtimeMessaging({
  userId,
  conversationId,
  onNewMessage,
  onMessageRead,
  onUserTyping,
  onNotification,
}: UseRealtimeMessagingOptions) {
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const callbacksRef = useRef({ onNewMessage, onMessageRead, onUserTyping, onNotification });
  callbacksRef.current = { onNewMessage, onMessageRead, onUserTyping, onNotification };
  const lastMessageIdRef = useRef<number | null>(null);

  // Poll conversation messages
  useEffect(() => {
    if (!conversationId) return;
    setStatus('connecting');

    const poll = async () => {
      try {
        const res = await fetch(`/api-backend/conversations/${conversationId}/messages`);
        if (!res.ok) return;
        const json = await res.json().catch(() => ({}));
        const msgs = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        if (msgs.length > 0) {
          const latest = msgs[msgs.length - 1];
          if (lastMessageIdRef.current !== null && latest.id !== lastMessageIdRef.current) {
            callbacksRef.current.onNewMessage?.(latest);
          }
          lastMessageIdRef.current = latest.id;
        }
        setStatus('connected');
      } catch {
        setStatus('disconnected');
      }
    };

    poll();
    const interval = setInterval(poll, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [conversationId]);

  // Poll notifications
  useEffect(() => {
    if (!userId) return;
    const poll = async () => {
      try {
        const res = await fetch(`/api-backend/notifications`);
        if (!res.ok) return;
        const json = await res.json().catch(() => ({}));
        const notifs = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        if (notifs.length > 0) {
          callbacksRef.current.onNotification?.(notifs[0]);
        }
      } catch {
        // ignore
      }
    };
    const interval = setInterval(poll, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [userId]);

  const sendTyping = useCallback((_data: { conversationId: string; userId: number | string }) => {
    // no-op: typing indicators not supported via polling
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
    sendTyping,
    stopTyping,
    markRead,
  };
}

export function cleanupAllChannels() {
  // no-op
}
