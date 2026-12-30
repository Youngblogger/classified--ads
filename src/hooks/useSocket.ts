'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { http } from '@/lib/http-client';

const POLL_INTERVAL = 15000;
const LEADER_LEASE_MS = POLL_INTERVAL * 2 + 5000;
const CHANNEL_PREFIX = 'ilist-notifications-';
const LEADER_KEY_PREFIX = 'ilist-notifications-leader:';
const SYNC_KEY_PREFIX = 'ilist-notifications-sync:';

interface NotificationSyncCallbacks {
  onNotification?: (notification: any) => void;
  onNotificationsSync?: (notifications: any[], count?: number) => void;
  onUnreadCount?: (count: number) => void;
}

function extractUnreadPayload(body: any): { items: any[]; count?: number } {
  const rawItems = Array.isArray(body?.data?.data)
    ? body.data.data
    : Array.isArray(body?.data)
      ? body.data
      : Array.isArray(body)
        ? body
        : [];

  const items = rawItems.filter((item: any) => item && item.id !== undefined && item.id !== null);
  const count = typeof body?.count === 'number'
    ? body.count
    : typeof body?.data?.count === 'number'
      ? body.data.count
      : typeof body?.meta?.total === 'number'
        ? body.meta.total
        : undefined;

  return { items, count };
}

export function useSocket(options: {
  userId?: number | null;
  conversationId?: string | null;
  onNewMessage?: (message: any) => void;
  onMessageRead?: (data: { messageId: number; conversationId: number }) => void;
  onUserTyping?: (data: { conversationId: string; userId: number }) => void;
  onNotification?: (notification: any) => void;
  onNotificationsSync?: (notifications: any[], count?: number) => void;
  onUnreadCount?: (count: number) => void;
}) {
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  useEffect(() => {
    setStatus('connected');
    return () => setStatus('disconnected');
  }, []);

  // Lightweight 15s polling fallback for notification updates when no socket
  // server is configured. Coordination behaviour:
  // - stops when logged out (userId cleared) and pauses while the tab is hidden
  // - only one visible tab per user polls; it broadcasts results to the others
  // - initial unread items are seeded silently so old notifications are not
  //   replayed as new toasts
  // - fresh notification IDs are deduped before notifying the UI
  useEffect(() => {
    const userId = options.userId;
    if (typeof window === 'undefined' || !userId) return;

    const callbacksAtMount = callbacksRef.current;
    const hasConsumer = typeof callbacksAtMount.onNotification === 'function'
      || typeof callbacksAtMount.onNotificationsSync === 'function'
      || typeof callbacksAtMount.onUnreadCount === 'function';
    if (!hasConsumer) return;

    const leaderKey = `${LEADER_KEY_PREFIX}${userId}`;
    const syncKey = `${SYNC_KEY_PREFIX}${userId}`;
    const ownerId = `${userId}-${Math.random().toString(36).slice(2)}-${Date.now()}`;

    let cancelled = false;
    let inFlight = false;
    let isLeader = false;
    let knownIds: Set<string> | null = null;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(`${CHANNEL_PREFIX}${userId}`);
      }
    } catch {
      channel = null;
    }

    const readLease = (): { owner: string; expiresAt: number } | null => {
      try {
        const raw = localStorage.getItem(leaderKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.owner !== 'string' || typeof parsed.expiresAt !== 'number') {
          return null;
        }
        return parsed;
      } catch {
        return null;
      }
    };

    const broadcast = (message: Record<string, any>) => {
      if (channel) {
        try {
          channel.postMessage(message);
          return;
        } catch {
          // Fall through to localStorage broadcast below.
        }
      }
      try {
        localStorage.setItem(syncKey, JSON.stringify({ ...message, nonce: Math.random() }));
      } catch {
        // Cross-tab sync is best-effort.
      }
    };

    const claimLeadership = (): boolean => {
      if (cancelled || document.visibilityState === 'hidden') return false;

      const now = Date.now();
      const lease = readLease();
      if (lease && lease.owner !== ownerId && lease.expiresAt > now) {
        isLeader = false;
        return false;
      }

      try {
        localStorage.setItem(leaderKey, JSON.stringify({
          owner: ownerId,
          expiresAt: now + LEADER_LEASE_MS,
        }));
        const verified = readLease();
        if (verified && verified.owner !== ownerId) {
          isLeader = false;
          return false;
        }
      } catch {
        // Storage may be unavailable (private mode); fall back to polling
        // from this tab rather than disabling notifications entirely.
      }

      if (!isLeader) {
        isLeader = true;
        broadcast({ type: 'leader', owner: ownerId });
      }
      return true;
    };

    const releaseLeadership = () => {
      if (!isLeader) return;
      isLeader = false;
      try {
        const lease = readLease();
        if (lease?.owner === ownerId) {
          localStorage.removeItem(leaderKey);
        }
      } catch {
        // Ignore storage errors during cleanup.
      }
      broadcast({ type: 'leader-release', owner: ownerId });
    };

    const applySync = (items: any[], count?: number) => {
      callbacksRef.current.onNotificationsSync?.(items, count);
      if (typeof count === 'number') {
        callbacksRef.current.onUnreadCount?.(count);
      }
    };

    let poll: () => Promise<void>;

    const handleMessage = (message: any) => {
      if (cancelled || !message || message.owner === ownerId) return;

      if (message.type === 'sync') {
        const items: any[] = Array.isArray(message.items) ? message.items : [];
        const fresh: any[] = Array.isArray(message.fresh) ? message.fresh : [];
        const count = typeof message.count === 'number' ? message.count : undefined;

        const toNotify: any[] = [];
        if (knownIds === null) {
          // First sync for this tab: seed existing unread notifications, but
          // still surface notifications the leader just detected as fresh.
          knownIds = new Set(
            items
              .filter((item: any) => item && item.id !== undefined && item.id !== null)
              .map((item: any) => String(item.id)),
          );
          for (const item of fresh) {
            if (!item || item.id === undefined || item.id === null) continue;
            knownIds.add(String(item.id));
            toNotify.push(item);
          }
        } else {
          for (const item of fresh) {
            if (!item || item.id === undefined || item.id === null) continue;
            const key = String(item.id);
            if (!knownIds.has(key)) {
              knownIds.add(key);
              toNotify.push(item);
            }
          }
          for (const item of items) {
            if (item && item.id !== undefined && item.id !== null) {
              knownIds.add(String(item.id));
            }
          }
        }

        // Keep list/count in sync; only genuinely new notifications toast.
        for (const item of toNotify) {
          callbacksRef.current.onNotification?.(item);
        }
        applySync(items, count);
      } else if (message.type === 'leader') {
        if (isLeader) {
          const lease = readLease();
          if (lease && lease.owner === message.owner && message.owner !== ownerId) {
            isLeader = false;
          }
        }
      } else if (message.type === 'leader-release') {
        if (document.visibilityState !== 'hidden') {
          window.setTimeout(() => {
            if (cancelled || document.visibilityState === 'hidden') return;
            if (claimLeadership()) {
              void poll();
            }
          }, 100);
        }
      }
    };

    poll = async () => {
      if (cancelled || inFlight || document.visibilityState === 'hidden') return;
      if (!claimLeadership()) return;

      inFlight = true;
      try {
        const res = await http.get('/notifications/unread');
        if (cancelled || !isLeader || !res || res.status >= 400) return;

        const { items, count } = extractUnreadPayload(res.data);

        if (knownIds === null) {
          knownIds = new Set(items.map((item: any) => String(item.id)));
          applySync(items, count);
          broadcast({ type: 'sync', owner: ownerId, items, count, fresh: [] });
          return;
        }

        const fresh = items
          .filter((item: any) => !knownIds!.has(String(item.id)))
          .sort((a: any, b: any) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());

        for (const item of fresh) {
          knownIds.add(String(item.id));
        }

        for (const item of fresh) {
          callbacksRef.current.onNotification?.(item);
        }
        applySync(items, count);
        broadcast({ type: 'sync', owner: ownerId, items, count, fresh });
      } catch {
        // Ignore transient polling errors; the next interval retries.
      } finally {
        inFlight = false;
      }
    };

    const stopInterval = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const startInterval = () => {
      if (cancelled || intervalId !== null) return;
      intervalId = setInterval(() => void poll(), POLL_INTERVAL);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        releaseLeadership();
        stopInterval();
      } else {
        startInterval();
        void poll();
      }
    };

    const onChannelMessage = (event: MessageEvent) => handleMessage(event.data);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== syncKey || !event.newValue) return;
      try {
        handleMessage(JSON.parse(event.newValue));
      } catch {
        // Ignore malformed cross-tab payloads.
      }
    };

    if (channel) {
      channel.onmessage = onChannelMessage;
    } else {
      window.addEventListener('storage', onStorage);
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (document.visibilityState !== 'hidden') {
      startInterval();
      void poll();
    }

    return () => {
      cancelled = true;
      stopInterval();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (channel) {
        channel.onmessage = null;
        try {
          channel.close();
        } catch {
          // Ignore close errors.
        }
      } else {
        window.removeEventListener('storage', onStorage);
      }
      releaseLeadership();
    };
  }, [options.userId]);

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
