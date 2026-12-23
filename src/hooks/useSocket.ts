'use client';

import { useEffect, useRef, useCallback, useState } from 'react';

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
