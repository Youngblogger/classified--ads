'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { X, Mic, Square, Play, Pause, Trash2, ImageIcon, Star } from 'lucide-react';
import VerifiedSellerBadge from '@/components/verification/VerifiedSellerBadge';
import Image from 'next/image';
import { useAuthStore } from '@/lib/store';
import { useSocket } from '@/hooks/useSocket';
import { messagesApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { getAdImageUrl } from '@/lib/utils';
import { formatSellerName, getUserInitials } from '@/lib/name-format';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';
const BACKEND_URL = API_URL.replace('/api', '');

function safeParseDate(input: string | number | null | undefined): Date | null {
  if (input == null) return null;
  const ts = typeof input === 'number' ? input : Date.parse(input);
  if (isNaN(ts)) return null;
  return new Date(ts);
}

function formatMsgTime(input: string | number | null | undefined): string {
  const d = safeParseDate(input);
  if (!d) return '';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

function getDateMs(input: string | number | null | undefined): number {
  const d = safeParseDate(input);
  return d ? d.getTime() : 0;
}

// Get image URL - handles all URL formats from backend
function getImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('blob:')) {
    return url;
  }
  return getAdImageUrl(url) || null;
}

// Get audio URL - handles voice messages
function getAudioUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  // Handle blob URLs (temporary recordings)
  if (url.startsWith('blob:')) {
    return url;
  }
  // Return as-is for full URLs
  return url;
}

const SendIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
  </svg>
);

interface Message {
  id: number;
  conversation_id: number;
  sender_id: number;
  content: string;
  message_type?: string;
  attachment_url?: string | null;
  audio_url?: string | null;
  is_read?: boolean;
  read_at?: string | null;
  created_at: string;
  duration?: number;
  status?: 'sending' | 'sent' | 'delivered' | 'seen';
  sender?: {
    id: number;
    name: string;
    avatar?: string | null;
    google_avatar?: string | null;
    avatar_url?: string | null;
    full_avatar_url?: string | null;
  };
}

interface ChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  adId: number;
  adTitle: string;
  sellerId: number | string;
  sellerName: string;
  sellerAvatar?: string;
  sellerVerified?: boolean;
  isVerifiedSeller?: boolean;
  conversationId?: number;
  sellerRating?: number;
  sellerResponseTime?: string;
  sellerTotalSales?: number;
}

export default function ChatModal({
  isOpen,
  onClose,
  adId,
  adTitle,
  sellerId,
  sellerName,
  sellerAvatar,
  sellerVerified,
  isVerifiedSeller,
  conversationId: initialConversationId,
  sellerRating,
  sellerResponseTime,
  sellerTotalSales,
}: ChatModalProps) {
  const { user, isAuthenticated } = useAuthStore();
  const [conversationId, setConversationId] = useState<number | null>(initialConversationId || null);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSentAtRef = useRef<number>(0);
  const isFetchingRef = useRef(false);
  const isSendingRef = useRef(false);

  // Process seller avatar URL
  const processedSellerAvatar = sellerAvatar ? getImageUrl(sellerAvatar) : null;

  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [typingTimeout, setTypingTimeout] = useState<NodeJS.Timeout | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [playingAudioId, setPlayingAudioId] = useState<number | null>(null);
  const [playbackProgress, setPlaybackProgress] = useState<{ [key: number]: number }>({});
  const [playbackDuration, setPlaybackDuration] = useState<{ [key: number]: number }>({});
  const [playbackSpeed, setPlaybackSpeed] = useState<{ [key: number]: number }>({});
  const audioElementsRef = useRef<{ [key: number]: HTMLAudioElement }>({});
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const currentUserId = user?.id;
  const currentUserIdStr = currentUserId != null ? String(currentUserId) : undefined;
  const isSelfChat = currentUserIdStr != null && String(sellerId) === currentUserIdStr;
  const MAX_RECORDING_DURATION = 60;

  const handleNewMessage = useCallback((message: Message) => {
    if (!message || !message.conversation_id) return;
    
    if (conversationId && message.conversation_id !== conversationId) return;
    
    const senderId = String(message.sender_id).trim();
    if (currentUserIdStr && senderId === currentUserIdStr) {
      setIsTyping(false);
      return;
    }
    
    const msgTime = getDateMs(message.created_at);
    if (msgTime > 0 && msgTime < lastSentAtRef.current) return;
    
    setMessages((prev) => {
      if (message.id > 0) {
        const existsById = prev.some(msg => msg.id === message.id);
        if (existsById) return prev;
      }
      
      const existsByContent = prev.some(
        msg => 
          String(msg.sender_id) === senderId && 
          msg.content === message.content &&
          Math.abs(getDateMs(msg.created_at) - msgTime) < 3000
      );
      if (existsByContent) return prev;
      
      return [...prev, message];
    });
    setIsTyping(false);
  }, [conversationId, currentUserId, currentUserIdStr]);

  const handleTyping = useCallback((data: { conversationId: string; userId: number }) => {
    if (data.conversationId === conversationId?.toString() && data.userId !== currentUserId) {
      setIsTyping(true);
      if (typingTimeout) clearTimeout(typingTimeout);
      const timeout = setTimeout(() => setIsTyping(false), 3000);
      setTypingTimeout(timeout);
    }
  }, [conversationId, currentUserId, typingTimeout]);

  const { joinConversation, leaveConversation, sendMessage, sendTyping } = useSocket({
    userId: currentUserId,
    onNewMessage: handleNewMessage,
    onUserTyping: handleTyping,
  });

  useEffect(() => {
    if (!isOpen || !isAuthenticated || !user || !adId || !sellerId) return;
    
    // Prevent messaging yourself
    if (isSelfChat) return;

    const initConversation = async () => {
      // Don't reinitialize if we already have one
      if (conversationId) return;
      
      setConversationLoading(true);
      try {
        
        // Use POST /messages endpoint which creates conversation (without auto-message)
        const response = await messagesApi.sendMessageNew(
          sellerId,
          adId,
          ''
        );
        setConversationId((response.data as any)?.data?.conversation_id);
      } catch (error: any) {
        console.error('Error creating conversation:', error);
        console.error('Error response data:', error.response?.data);
        console.error('Error status:', error.response?.status);
        toast.error(error.response?.data?.error || error.response?.data?.message || 'Failed to start conversation');
      } finally {
        setConversationLoading(false);
      }
    };

    initConversation();
  }, [isOpen, isAuthenticated, user, adId, sellerId, conversationId, isSelfChat]);

  const fetchMessages = useCallback(async () => {
    if (!conversationId) return;
    if (isFetchingRef.current) return;
    if (isSendingRef.current) return;
    isFetchingRef.current = true;
    setIsLoading(true);
    try {
      const response = await messagesApi.getMessages(conversationId);
      const fetchedMessages = (response.data as any)?.data ?? [];
      
      const deduplicated = fetchedMessages.reduce((acc: Message[], msg: any) => {
        const exists = acc.some(existing => 
          (existing.id && msg.id && existing.id === msg.id) ||
          (String(existing.sender_id) === String(msg.sender_id) && 
           existing.content === msg.content &&
           Math.abs(getDateMs(existing.created_at) - getDateMs(msg.created_at)) < 5000)
        );
        if (!exists) {
          acc.push(msg);
        }
        return acc;
      }, []);
      
      setMessages(prev => {
        if (prev.length === 0) return deduplicated;
        const merged = [...prev];
        for (const msg of deduplicated) {
          const exists = merged.some(m => 
            (m.id && msg.id && m.id === msg.id) ||
            (String(m.sender_id) === String(msg.sender_id) && 
             m.content && msg.content && m.content === msg.content &&
             Math.abs(getDateMs(m.created_at) - getDateMs(msg.created_at)) < 3000)
          );
          if (!exists) merged.push(msg);
        }
        return merged;
      });
    } catch (error) {
      console.error('Error fetching messages:', error);
    } finally {
      setIsLoading(false);
      isFetchingRef.current = false;
    }
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId || !isOpen) return;

    joinConversation(conversationId.toString());
    fetchMessages();

    return () => {
      leaveConversation(conversationId.toString());
    };
  }, [conversationId, isOpen, joinConversation, leaveConversation, fetchMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);
  
  // Deduplicate messages whenever they change
  useEffect(() => {
    if (messages.length <= 1) return;
    if (messages.some(m => m.status === 'sending')) return;
    
    const uniqueMessages = messages.reduce((acc: Message[], msg, index) => {
      const firstIndex = messages.findIndex(m => 
        (m.id && msg.id && m.id === msg.id) ||
        (String(m.sender_id) === String(msg.sender_id) && 
         m.content && msg.content && m.content === msg.content &&
         Math.abs(getDateMs(m.created_at) - getDateMs(msg.created_at)) < 3000)
      );
      
      if (firstIndex === index) {
        acc.push(msg);
      }
      return acc;
    }, []);
    
    if (uniqueMessages.length !== messages.length && uniqueMessages.length > 0) {
      setMessages(uniqueMessages);
    }
  }, [messages]);

  const startRecording = async () => {
    try {
      if (navigator.vibrate) navigator.vibrate(50);
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        stream.getTracks().forEach(track => track.stop());
        setRecordedBlob(blob);
        setRecordedAudioUrl(URL.createObjectURL(blob));
        setIsRecording(false);
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      };

      mediaRecorder.start(100);
      setIsRecording(true);
      setRecordingDuration(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => {
          if (prev >= MAX_RECORDING_DURATION) {
            stopRecording();
            return prev;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (error) {
      console.error('Error starting recording:', error);
      toast.error('Please allow microphone access');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      if (navigator.vibrate) navigator.vibrate(50);
      mediaRecorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    setRecordedBlob(null);
    setRecordedAudioUrl(null);
    setRecordingDuration(0);
    setIsPlayingPreview(false);
  };

  const playPreview = () => {
    if (!recordedAudioUrl) return;
    if (isPlayingPreview && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
      return;
    }
    previewAudioRef.current = new Audio(recordedAudioUrl);
    previewAudioRef.current.play();
    setIsPlayingPreview(true);
    previewAudioRef.current.onended = () => setIsPlayingPreview(false);
  };

  const sendVoiceNote = async () => {
    if (!recordedBlob || !recordedAudioUrl) {
      toast.error('No recording to send');
      return;
    }
    if (isSendingRef.current) return;

    isSendingRef.current = true;

    // Keep a reference to the audio URL for the optimistic message
    const audioUrlToSend = recordedAudioUrl;

    const tempId = Date.now();
    const optimisticMessage: Message = {
      id: tempId,
      conversation_id: conversationId || -1,
      sender_id: currentUserId!,
      content: '',
      message_type: 'voice',
      attachment_url: audioUrlToSend,
      status: 'sending',
      created_at: new Date().toISOString(),
      duration: recordingDuration,
    };

    setMessages(prev => [...prev, optimisticMessage]);
    lastSentAtRef.current = tempId;
    
    // Keep duration before clearing state
    const durationToSend = recordingDuration;
    
    // Clear the recording state AFTER adding the optimistic message
    setRecordedBlob(null);
    setRecordedAudioUrl(null);
    setRecordingDuration(0);
    setIsPlayingPreview(false);
    // Note: Don't revoke the URL yet - the optimistic message needs it

    try {
      // Create a proper File object with extension based on MIME type
      let extension = 'webm';
      const mimeType = recordedBlob.type;
      if (mimeType.includes('mp4') || mimeType.includes('m4a')) {
        extension = 'm4a';
      } else if (mimeType.includes('wav')) {
        extension = 'wav';
      }
      const audioFile = new File([recordedBlob], `voice_${Date.now()}.${extension}`, { type: mimeType });
      
      const response = await messagesApi.sendMessageNew(
        sellerId,
        adId,
        '',
        'voice',
        audioFile,
        durationToSend
      );

      // Now we can safely revoke the blob URL since the message is sent
      URL.revokeObjectURL(audioUrlToSend);

      // Update conversation ID if new
      if (!conversationId && (response.data as any)?.data?.conversation_id) {
        setConversationId((response.data as any)?.data?.conversation_id);
      }


      // Update optimistic message - ensure voice type and audio_url are preserved
      // Remove optimistic message and check for duplicates from socket
      setMessages(prev => {
        // Remove the optimistic message
        const withoutTemp = prev.filter(msg => msg.id !== tempId);
        
        // Check if the real message already exists (from socket)
        const exists = withoutTemp.some(msg => msg.id === (response.data as any)?.data?.id && (response.data as any)?.data?.id > 0);
        if (exists) {
          // Update existing message if needed
          return withoutTemp.map(msg => 
            msg.id === (response.data as any)?.data?.id ? { 
              ...msg, 
              ...(response.data as any)?.data,
              status: 'sent',
              message_type: (response.data as any)?.data?.message_type || 'voice',
              audio_url: (response.data as any)?.data?.audio_url || (response.data as any)?.data?.attachment_url,
              attachment_url: (response.data as any)?.data?.attachment_url || (response.data as any)?.data?.audio_url
            } : msg
          );
        }
        
        // Add the real message
        return [...withoutTemp, { 
          ...(response.data as any)?.data,
          status: 'sent',
          message_type: (response.data as any)?.data?.message_type || 'voice',
          audio_url: (response.data as any)?.data?.audio_url || (response.data as any)?.data?.attachment_url,
          attachment_url: (response.data as any)?.data?.attachment_url || (response.data as any)?.data?.audio_url
        }];
      });

      const convIdForSocket = (response.data as any)?.data?.conversation_id?.toString() || conversationId?.toString() || '-1';
      sendMessage({
        conversationId: convIdForSocket,
        message: response.data,
        receiverId: sellerId,
        senderId: currentUserId!,
      });
    } catch (error: any) {
      console.error('Error sending voice note:', error);
      toast.error(error.response?.data?.message || 'Failed to send voice note');
      // Revoke URL on error too
      URL.revokeObjectURL(audioUrlToSend);
      setMessages(prev => prev.filter(msg => msg.id !== tempId));
    } finally {
      isSendingRef.current = false;
    }
  };

  const playAudio = (msgId: number, url: string) => {
    if (playingAudioId !== null && audioElementsRef.current[playingAudioId]) {
      audioElementsRef.current[playingAudioId].pause();
    }

    if (playingAudioId === msgId) {
      setPlayingAudioId(null);
      setPlaybackProgress(prev => ({ ...prev, [msgId]: 0 }));
      return;
    }

    const audio = new Audio(url);
    audioElementsRef.current[msgId] = audio;
    setPlayingAudioId(msgId);

    const speed = playbackSpeed[msgId] || 1;
    audio.playbackRate = speed;

    audio.onloadedmetadata = () => setPlaybackDuration(prev => ({ ...prev, [msgId]: audio.duration || 0 }));
    audio.ontimeupdate = () => {
      if (!audio.duration || isNaN(audio.duration)) return;
      const progress = (audio.currentTime / audio.duration) * 100;
      if (isNaN(progress) || !isFinite(progress)) return;
      setPlaybackProgress(prev => ({ ...prev, [msgId]: progress }));
    };
    audio.onended = () => {
      setPlayingAudioId(null);
      setPlaybackProgress(prev => ({ ...prev, [msgId]: 0 }));
    };
    audio.onerror = () => {
      setPlayingAudioId(null);
      setPlaybackDuration(prev => ({ ...prev, [msgId]: 0 }));
      toast.error('Failed to play audio');
    };

    audio.play().catch(err => {
      console.error('Playback error:', err);
      setPlayingAudioId(null);
    });
  };

  const stopAudio = (msgId: number) => {
    if (audioElementsRef.current[msgId]) {
      audioElementsRef.current[msgId].pause();
      audioElementsRef.current[msgId].currentTime = 0;
      setPlayingAudioId(null);
      setPlaybackProgress(prev => ({ ...prev, [msgId]: 0 }));
    }
  };

  const seekAudio = (msgId: number, e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioElementsRef.current[msgId];
    const duration = playbackDuration[msgId];
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = x / rect.width;
    audio.currentTime = percentage * duration;
    setPlaybackProgress(prev => ({ ...prev, [msgId]: percentage * 100 }));
  };

  const cyclePlaybackSpeed = (msgId: number) => {
    const speeds = [1, 1.5, 2];
    const currentSpeed = playbackSpeed[msgId] || 1;
    const currentIndex = speeds.indexOf(currentSpeed);
    const nextSpeed = speeds[(currentIndex + 1) % speeds.length];
    setPlaybackSpeed(prev => ({ ...prev, [msgId]: nextSpeed }));
    if (audioElementsRef.current[msgId]) audioElementsRef.current[msgId].playbackRate = nextSpeed;
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim()) return;
    if (isSendingRef.current) return;
    
    // Prevent messaging yourself
    if (isSelfChat) {
      toast.error("You can't chat with yourself");
      return;
    }

    isSendingRef.current = true;
    const tempId = Date.now();
    const tempConversationId = conversationId || -1; // Temporary ID for optimistic message
    
    const optimisticMessage: Message = {
      id: tempId,
      conversation_id: tempConversationId,
      sender_id: currentUserId!,
      content: newMessage.trim(),
      message_type: 'text',
      status: 'sending',
      created_at: new Date().toISOString(),
    };

    setMessages(prev => [...prev, optimisticMessage]);
    setNewMessage('');
    lastSentAtRef.current = tempId;

    // Stop typing indicator
    if (typingTimeout) clearTimeout(typingTimeout);
    setIsTyping(false);

    try {
      // Use POST /messages which creates conversation and sends message
      const response = await messagesApi.sendMessageNew(
        sellerId,
        adId,
        newMessage.trim()
      );


      // Update conversation ID if this was a new conversation
      if (!conversationId && (response.data as any)?.data?.conversation_id) {
        setConversationId((response.data as any)?.data?.conversation_id);
      }

      // Update message with real data and remove any duplicate messages that might have been added by socket
      setMessages(prev => {
        // First, remove the optimistic message
        const withoutTemp = prev.filter(msg => msg.id !== tempId);
        
        // Then check if the real message already exists (from socket)
        const exists = withoutTemp.some(msg => msg.id === (response.data as any)?.data?.id && (response.data as any)?.data?.id > 0);
        if (exists) {
          // Update existing message if needed
          return withoutTemp.map(msg => 
            msg.id === (response.data as any)?.data?.id ? { ...msg, ...(response.data as any)?.data, status: 'sent' } : msg
          );
        }
        
        // Add the real message
        return [...withoutTemp, { ...(response.data as any)?.data, status: 'sent' }];
      });

      // Send socket notification
      const convIdForSocket = (response.data as any)?.data?.conversation_id?.toString() || conversationId?.toString() || '-1';
      sendMessage({
        conversationId: convIdForSocket,
        message: (response.data as any)?.data,
        receiverId: sellerId,
        senderId: currentUserId!,
      });
    } catch (error: any) {
      console.error('Error sending message:', error);
      toast.error(error.response?.data?.message || 'Failed to send message');
      setMessages(prev => prev.filter(msg => msg.id !== tempId));
    } finally {
      isSendingRef.current = false;
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const response = await messagesApi.sendMessageNew(
        sellerId,
        adId,
        '',
        'image',
        file
      );

      // Update conversation ID if new
      if (!conversationId && (response.data as any)?.data?.conversation_id) {
        setConversationId((response.data as any)?.data?.conversation_id);
      }

      // Check for duplicates and add the message
      setMessages(prev => {
        // Check if message already exists (from socket)
        const exists = prev.some(msg => msg.id === (response.data as any)?.data?.id && (response.data as any)?.data?.id > 0);
        if (exists) {
          // Update existing message if needed
          return prev.map(msg => 
            msg.id === (response.data as any)?.data?.id ? { 
              ...msg, 
              ...(response.data as any)?.data,
              message_type: (response.data as any)?.data?.message_type || 'image',
            } : msg
          );
        }
        
        // Add the new message
        const newMessage = {
          ...(response.data as any)?.data,
          message_type: (response.data as any)?.data?.message_type || 'image',
        };
        return [...prev, newMessage];
      });
    } catch (error: any) {
      console.error('Error uploading file:', error);
      const errorMsg = error.response?.data?.message || error.response?.data?.error || 'Failed to upload file';
      toast.error(errorMsg);
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewMessage(e.target.value);
    
    // Send typing indicator
    if (conversationId && currentUserId) {
      sendTyping?.({ conversationId: conversationId.toString(), userId: currentUserId });
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-[#efeae2] overflow-hidden md:bg-black/50 md:flex md:items-center md:justify-center">
      <div className="flex-1 flex flex-col min-h-0 w-full md:max-h-[85vh] xl:max-h-[600px] xl:w-[90%] xl:max-w-[500px] md:mt-8 xl:mt-0 md:rounded-[7px] md:overflow-hidden bg-[#efeae2]">
        {/* Header */}
        <div className="bg-[#f0f2f5] px-3 py-2 sm:px-4 sm:py-3 flex items-center gap-2 border-b border-[#d1d7db] flex-shrink-0 md:rounded-t-[7px]">
          <button onClick={onClose} className="p-1.5 sm:p-1 hover:bg-[#d1d7db] rounded-full transition-colors">
            <X className="w-5 h-5 sm:w-6 sm:h-6 text-[#54656f]" />
          </button>
          <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#dcf8c6] overflow-hidden flex-shrink-0">
            {processedSellerAvatar ? (
              <Image src={processedSellerAvatar} alt={sellerName} fill sizes="40px" className="object-cover" />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-[#54656f] font-medium text-sm sm:text-base">{sellerName[0]?.toUpperCase()}</span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1">
              <h3 className="font-semibold text-[#111b21] text-sm sm:text-base truncate">{sellerName}</h3>
              {(isVerifiedSeller || sellerVerified) && <VerifiedSellerBadge size="sm" />}
            </div>
            <p className="text-xs text-[#667781] truncate">Ad: {adTitle}</p>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-2 sm:p-4 space-y-1 sm:space-y-2 min-h-0">
          {isLoading ? (
            <div className="flex justify-center py-8">
              <div className="w-8 h-8 border-4 border-[#00a884] border-t-transparent rounded-full animate-spin" />
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center py-8 text-[#667781]">
              <p>No messages yet</p>
              <p className="text-sm">Start the conversation!</p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = currentUserIdStr != null && String(msg.sender_id) === currentUserIdStr;
              const senderAvatar = getImageUrl(msg.sender?.full_avatar_url || msg.sender?.avatar_url || msg.sender?.avatar || msg.sender?.google_avatar);

              // Determine message type based on message_type field or content
              const isVoiceMessage = msg.message_type === 'voice' || (msg.audio_url || msg.attachment_url)?.includes('.mp3') || (msg.audio_url || msg.attachment_url)?.includes('.webm');
              const isImageMessage = msg.message_type === 'image' || msg.attachment_url?.match(/\.(jpg|jpeg|png|gif|webp|svg)/i);
              const hasAttachment = msg.attachment_url || msg.audio_url;
              const showImage = isImageMessage && hasAttachment;
              const showVoice = isVoiceMessage && hasAttachment && !showImage;
              
              return (
                <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'} items-end gap-2`}>
                  {!isMe && (
                    <div className="relative w-8 h-8 rounded-full bg-gray-200 flex-shrink-0 overflow-hidden">
                      {senderAvatar ? (
                        <Image src={senderAvatar} alt="" fill sizes="32px" className="object-cover" />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-500 font-medium">
                          {msg.sender ? formatSellerName(msg.sender)[0]?.toUpperCase() || 'U' : 'U'}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Voice message - show if message_type is voice OR URL looks like audio */}
                  {(msg.message_type === 'voice' || (msg.attachment_url && msg.attachment_url.match(/\.(mp3|webm|wav|m4a)$/i))) && msg.attachment_url ? (
                    <div className={`max-w-[75%] px-3 py-2 rounded-2xl ${isMe ? 'bg-[#d9fdd0] text-gray-800 rounded-br-sm' : 'bg-white text-gray-800 rounded-bl-sm border border-gray-200'}`}>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => playingAudioId === msg.id ? stopAudio(msg.id) : playAudio(msg.id, msg.audio_url || msg.attachment_url || '')}
                          className={`w-10 h-10 rounded-full flex items-center justify-center ${isMe ? 'bg-[#00a884] text-white' : 'bg-[#008069] text-white'}`}
                        >
                          {playingAudioId === msg.id ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                        </button>

                        <div className="flex-1 flex items-center gap-[2px] h-10 cursor-pointer" onClick={(e) => seekAudio(msg.id, e)}>
                          {[...Array(30)].map((_, i) => {
                            const heights = [15, 30, 45, 60, 75, 90, 100, 90, 75, 60, 45, 30, 15, 25, 40, 55, 70, 85, 95, 80, 65, 50, 35, 20, 30, 45, 60, 75, 90, 70];
                            const baseHeight = heights[i % heights.length];
                            const progress = playbackProgress[msg.id] || 0;
                            const barProgress = (i / 30) * 100;
                            const isPlayed = barProgress <= progress;
                            return (
                              <div
                                key={i}
                                className={`w-1 rounded-full ${isPlayed ? (isMe ? 'bg-[#00a884]' : 'bg-[#008069]') : (isMe ? 'bg-[#9de9c8]' : 'bg-[#b0bec5]')}`}
                                style={{ height: `${baseHeight}%` }}
                              />
                            );
                          })}
                        </div>

                        <button
                          onClick={() => cyclePlaybackSpeed(msg.id)}
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${isMe ? 'text-[#00a884]' : 'text-[#008069]'}`}
                        >
                          {playbackSpeed[msg.id] || 1}x
                        </button>
                      </div>

                      <div className="flex items-center justify-between mt-1 text-[10px] text-[#667781]">
                        <span>{(() => {
                          const totalDuration = playbackDuration[msg.id] || msg.duration || 0;
                          const progress = playbackProgress[msg.id] || 0;
                          const remaining = totalDuration * (1 - progress / 100);
                          const safeRemaining = isNaN(remaining) || !isFinite(remaining) ? 0 : Math.max(0, remaining);
                          return formatDuration(Math.floor(safeRemaining));
                        })()}</span>
                        <span>{formatMsgTime(msg.created_at)}</span>
                        {isMe && <span className="text-[#53bdeb]">{msg.status === 'seen' ? '✓✓' : '✓'}</span>}
                      </div>
                    </div>
                  ) : (
                    <div className={`max-w-[75%] px-3 py-2 rounded-2xl ${isMe ? 'bg-[#d9fdd0] text-gray-800 rounded-br-sm' : 'bg-white text-gray-800 rounded-bl-sm border border-gray-200'}`}>
                      {/* Image - show if message_type is image OR if attachment URL looks like an image */}
                      {(msg.message_type === 'image' || (msg.attachment_url && !msg.attachment_url.match(/\.(mp3|webm|wav|m4a|pdf|doc|docx|xls|xlsx)$/i))) && msg.attachment_url && (
                        <Image 
                          src={msg.attachment_url} 
                          alt="" 
                          width={200}
                          height={200}
                          className="rounded-lg object-cover mb-2 cursor-pointer hover:opacity-90 transition-opacity w-[200px] h-auto" 
                          onClick={() => msg.attachment_url && setPreviewImage(msg.attachment_url)}
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      )}
                      {/* Text content - hide if there's an attachment */}
                      {!msg.attachment_url && msg.content && (
                        <p className="text-[15px] leading-[19px]">{msg.content}</p>
                      )}
                      <div className={`flex items-center gap-1 mt-0.5 ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <span className={`text-[10px] ${isMe ? 'text-[#6ab383]' : 'text-gray-400'}`}>
                          {formatMsgTime(msg.created_at)}
                        </span>
                        {isMe && <span className="text-[10px] text-[#53bdeb]">{msg.status === 'seen' ? '✓✓' : '✓'}</span>}
                      </div>
                    </div>
                  )}

                  {isMe && (
                    <div className="relative w-8 h-8 rounded-full bg-[#dcf8c6] flex-shrink-0 overflow-hidden">
                      {user?.full_avatar_url || user?.avatar_url || user?.google_avatar ? (
                        <Image src={getImageUrl(user.full_avatar_url || user.avatar_url || user.google_avatar || '') || ''} alt="" fill sizes="32px" className="object-cover" />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center text-xs text-[#00a884] font-medium">
                          {getUserInitials(user) || 'U'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Typing indicator */}
          {isTyping && (
            <div className="flex items-center gap-2">
              <div className="relative w-8 h-8 rounded-full bg-gray-200 flex-shrink-0 overflow-hidden">
                {processedSellerAvatar ? (
                  <Image src={processedSellerAvatar} alt="" fill sizes="32px" className="object-cover" />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-500 font-medium">
                    {sellerName[0]?.toUpperCase() || 'U'}
                  </div>
                )}
              </div>
              <div className="bg-white rounded-2xl rounded-bl-sm px-4 py-3 border border-gray-200">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 bg-[#00a884] rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="w-2 h-2 bg-[#00a884] rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <div className="w-2 h-2 bg-[#00a884] rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <p className="text-xs text-[#667781] mt-1">Typing...</p>
              </div>
            </div>
          )}

          {isRecording && (
            <div className="flex justify-end">
              <div className="flex items-center gap-3 px-4 py-3 bg-[#d9fdd0] rounded-2xl rounded-br-sm">
                <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
                <span className="text-[#54656f] font-medium">{formatDuration(recordingDuration)}</span>
                <div className="flex-1 h-1 bg-[#00a884] rounded-full overflow-hidden">
                  <div className="h-full bg-[#00a884]" style={{ width: `${(recordingDuration / MAX_RECORDING_DURATION) * 100}%` }} />
                </div>
              </div>
            </div>
          )}

          {recordedAudioUrl && !isRecording && (
            <div className="flex justify-end">
              <div className="flex items-center gap-2 px-2 sm:px-3 py-1.5 sm:py-2 bg-[#dcf8c6] rounded-2xl rounded-br-sm border border-[#00a884] max-w-[85%] sm:max-w-[75%]">
                <button onClick={playPreview} className="w-8 h-8 rounded-full bg-[#00a884] text-white flex items-center justify-center flex-shrink-0">
                  {isPlayingPreview ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-[#00a884] font-medium truncate">Voice message</p>
                  <p className="text-xs text-[#00a884]">{formatDuration(recordingDuration)}</p>
                </div>
                <button onClick={sendVoiceNote} className="w-8 h-8 rounded-full bg-[#00a884] text-white flex items-center justify-center hover:bg-[#009977] flex-shrink-0">
                  <SendIcon className="w-4 h-4" />
                </button>
                <button onClick={cancelRecording} className="w-8 h-8 rounded-full bg-red-100 text-red-600 flex items-center justify-center hover:bg-red-200 flex-shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick Messages */}
        {!isSelfChat && (
          <div className="block px-2 py-1.5 bg-[#f0f2f5] border-t border-[#d1d7db]">
            <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
              <button
                onClick={() => {
                  setNewMessage("Is this still available?");
                  inputRef?.current?.focus();
                }}
                className="flex-shrink-0 px-2 py-1 text-xs bg-white border border-[#00a884] text-[#00a884] rounded-full hover:bg-[#dcf8c6] transition-colors whitespace-nowrap"
              >
                Is this still available?
              </button>
              <button
                onClick={() => {
                  setNewMessage("What is your last price?");
                  inputRef?.current?.focus();
                }}
                className="flex-shrink-0 px-2 py-1 text-xs bg-white border border-[#00a884] text-[#00a884] rounded-full hover:bg-[#dcf8c6] transition-colors whitespace-nowrap"
              >
                What is your last price?
              </button>
              <button
                onClick={() => {
                  setNewMessage("Where is the exact location?");
                  inputRef?.current?.focus();
                }}
                className="flex-shrink-0 px-2 py-1 text-xs bg-white border border-[#00a884] text-[#00a884] rounded-full hover:bg-[#dcf8c6] transition-colors whitespace-nowrap"
              >
                Where is the exact location?
              </button>
            </div>
          </div>
        )}

        {isSelfChat && (
          <div className="px-4 py-3 bg-amber-50 border-t border-amber-200 text-center text-sm text-amber-800 flex-shrink-0">
            You can&apos;t chat with yourself.
          </div>
        )}

        {/* Input */}
        <div className="px-2 py-2 sm:px-3 sm:py-3 bg-[#f0f2f5] border-t border-[#d1d7db] flex-shrink-0">
          <div className="flex items-end gap-1 sm:gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
              accept="image/*"
            />

            <button onClick={() => isSelfChat ? toast.error("You can't chat with yourself") : fileInputRef.current?.click()} className="p-2 sm:p-2.5 text-[#54656f] hover:bg-[#dfe5e7] rounded-full transition-colors flex-shrink-0">
              <ImageIcon className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>

            <div className="flex-1 bg-white rounded-[20px] px-3 py-2 sm:px-4 sm:py-2 flex items-center min-w-0">
              {isRecording ? (
                <div className="flex items-center gap-2 sm:gap-3 w-full">
                  <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
                  <span className="text-[#54656f] font-medium text-sm">{formatDuration(recordingDuration)}</span>
                  <div className="flex-1 h-5 sm:h-6 bg-[#dcf8c6] rounded-full overflow-hidden min-w-[50px]">
                    <div className="h-full bg-[#00a884] transition-all" style={{ width: `${(recordingDuration / MAX_RECORDING_DURATION) * 100}%` }} />
                  </div>
                  <span className="text-[10px] text-gray-400 hidden sm:inline">/{MAX_RECORDING_DURATION}s</span>
                  <button onClick={cancelRecording} className="p-1 text-red-500 hover:bg-red-50 rounded-full flex-shrink-0">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <input
                  type="text"
                  ref={inputRef}
                  value={newMessage}
                  onChange={handleInputChange}
                  onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()}
                  placeholder={isSelfChat ? "You can't chat with yourself" : 'Type a message...'}
                  disabled={isSelfChat}
                  className="w-full py-1 bg-transparent text-[15px] text-gray-800 placeholder-gray-400 focus:outline-none min-w-0"
                />
              )}
            </div>

            {isSelfChat ? (
              <button
                onClick={() => toast.error("You can't chat with yourself")}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gray-300 text-white flex items-center justify-center flex-shrink-0"
              >
                <SendIcon className="w-5 h-5" />
              </button>
            ) : newMessage.trim() ? (
              <button
                onClick={handleSendMessage}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#00a884] text-white flex items-center justify-center hover:bg-[#009977] transition-colors shadow-md flex-shrink-0"
              >
                <SendIcon className="w-5 h-5" />
              </button>
              ) : (
              <button
                onMouseDown={startRecording}
                onMouseUp={stopRecording}
                onMouseLeave={isRecording ? stopRecording : undefined}
                onTouchStart={startRecording}
                onTouchEnd={stopRecording}
                onTouchCancel={cancelRecording}
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-all shadow-md flex-shrink-0 ${
                  isRecording ? 'bg-red-500 text-white animate-pulse' : 'bg-[#00a884] text-white hover:bg-[#009977]'
                }`}
              >
                {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-5 h-5" />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Image Preview Modal */}
      {previewImage && (
        <div 
          className="fixed inset-0 bg-black/90 flex items-center justify-center z-[60] p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button 
            className="absolute top-4 right-4 w-10 h-10 bg-white/20 hover:bg-white/30 rounded-full flex items-center justify-center transition-colors"
            onClick={() => setPreviewImage(null)}
          >
            <X className="w-6 h-6 text-white" />
          </button>
          
          <div className="max-w-6xl max-h-[90vh] w-full h-full flex items-center justify-center">
            <Image 
              src={previewImage} 
              alt="Preview" 
              width={800}
              height={600}
              className="max-w-full max-h-full object-contain rounded-lg"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
