'use client';

import { useEffect, useRef, useCallback } from 'react';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { mutate as swrMutate } from 'swr';
import { adKeys } from '@/lib/query-keys';
import {
  invalidateListCachesOnly,
  updateAdInSwrCaches,
  removeAdFromSwrCaches,
  updateAdInListCaches,
  removeAdFromListCaches,
  extractAdUpdates,
  invalidateSwrCache,
} from '@/lib/cache-sync';
import { realtimeLogger } from '@/lib/logger';
import { http } from '@/lib/http-client';

const POLL_INTERVAL = 30000;

export function useRealtimeSubscription<T extends Record<string, any> = Record<string, any>>({
  table,
  event = '*',
  filter,
  onInsert,
  onUpdate,
  onDelete,
  onAll,
  enabled = true,
  onReconnect,
}: {
  table: string;
  event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*';
  filter?: string;
  onInsert?: (payload: any) => void;
  onUpdate?: (payload: any) => void;
  onDelete?: (payload: any) => void;
  onAll?: (payload: any) => void;
  enabled?: boolean;
  onReconnect?: () => void;
}) {
  const callbacksRef = useRef({ onInsert, onUpdate, onDelete, onAll });
  callbacksRef.current = { onInsert, onUpdate, onDelete, onAll };

  useEffect(() => {
    if (!enabled) return;
    const interval = setInterval(() => {
      onReconnect?.();
    }, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [enabled, onReconnect]);

  return undefined;
}

function useReconnectStale(queryClient: QueryClient): () => void {
  return useCallback(() => {
    invalidateListCachesOnly(queryClient);
  }, [queryClient]);
}

export function useRealtimeAds() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const interval = setInterval(() => {
      invalidateListCachesOnly(queryClient);
      swrMutate(() => true, undefined, false);
    }, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [queryClient]);
}

export function useRealtimeHomepage() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const interval = setInterval(() => {
      invalidateListCachesOnly(queryClient);
      swrMutate(() => true, undefined, false);
    }, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [queryClient]);
}

interface UseRealtimeNotificationsOptions {
  userId?: string | number | null;
  onNotification?: (notification: any) => void;
}

export function useRealtimeNotifications({ userId, onNotification }: UseRealtimeNotificationsOptions) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;
    const interval = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      invalidateSwrCache('notifications');
    }, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [userId, queryClient]);
}

export function useBoostedListingsRealtime() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const interval = setInterval(() => {
      invalidateListCachesOnly(queryClient);
      swrMutate(() => true, undefined, false);
    }, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [queryClient]);
}

export function cleanupAllRealtimeChannels(): void {
  // no-op: polling intervals are cleaned up on unmount
}
