'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Send,
  Trash2,
  Users,
  UserCheck,
  UserX,
  Loader2,
  Megaphone,
  X,
  Info,
  CheckCircle2,
  AlertTriangle,
  Shield,
  Bell,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import toast from 'react-hot-toast';

interface Broadcast {
  id: number;
  title: string;
  message: string;
  recipient_type: string;
  recipientGroup?: string;
  status: string;
  recipients_count?: number;
  sent_count?: number;
  read_count?: number;
  created_at?: string;
  sent_at?: string;
  scheduled_at?: string;
  type?: string;
}

type Audience = 'all' | 'unverified' | 'verified' | 'admins';
type NoticeType = 'info' | 'success' | 'warning';

const AUDIENCE_OPTIONS: Array<{
  value: Audience;
  label: string;
  description: string;
  icon: typeof Users;
}> = [
  { value: 'all', label: 'All Users', description: 'Everyone registered on iList.', icon: Users },
  { value: 'unverified', label: 'Regular Users', description: 'Users who are not verified.', icon: UserX },
  { value: 'verified', label: 'Verified Users', description: 'Accounts with verified status.', icon: UserCheck },
  { value: 'admins', label: 'Administrators', description: 'Users with administrative access.', icon: Shield },
];

const TYPE_OPTIONS: Array<{
  value: NoticeType;
  label: string;
  description: string;
  icon: typeof Info;
  selected: string;
  iconWrap: string;
  dot: string;
}> = [
  {
    value: 'info',
    label: 'Information',
    description: 'General updates and platform news.',
    icon: Info,
    selected: 'border-sky-300 bg-sky-50 ring-1 ring-sky-200',
    iconWrap: 'bg-sky-100 text-sky-700',
    dot: 'bg-sky-500',
  },
  {
    value: 'success',
    label: 'Success',
    description: 'Positive updates and achievements.',
    icon: CheckCircle2,
    selected: 'border-emerald-300 bg-emerald-50 ring-1 ring-emerald-200',
    iconWrap: 'bg-emerald-100 text-emerald-700',
    dot: 'bg-emerald-500',
  },
  {
    value: 'warning',
    label: 'Warning',
    description: 'Important notices requiring attention.',
    icon: AlertTriangle,
    selected: 'border-amber-300 bg-amber-50 ring-1 ring-amber-200',
    iconWrap: 'bg-amber-100 text-amber-700',
    dot: 'bg-amber-500',
  },
];

export default function BroadcastsPage() {
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [recipientCounts, setRecipientCounts] = useState<Partial<Record<Audience, number>> | null>(null);
  const [countsLoading, setCountsLoading] = useState(false);
  const [countsError, setCountsError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    message: '',
    recipient_type: 'all' as Audience,
    type: 'info' as NoticeType,
  });

  const fetchBroadcasts = async () => {
    try {
      setLoading(true);
      const res = await adminApi.getBroadcasts();
      setBroadcasts((res.data as any)?.data ?? []);
    } catch (error) {
      console.error('Failed to fetch broadcasts:', error);
      toast.error('Failed to load broadcasts');
    } finally {
      setLoading(false);
    }
  };

  const fetchRecipientCounts = async () => {
    try {
      setCountsLoading(true);
      setCountsError(null);
      const res = await adminApi.getBroadcastRecipientCounts();
      if ((res as any)?.error) {
        throw new Error((res as any).error?.message || 'Failed to load recipient estimates');
      }
      const counts = (res as any)?.data?.counts ?? (res as any)?.counts;
      if (!counts || typeof counts !== 'object') {
        throw new Error('Invalid recipient estimate response');
      }
      setRecipientCounts({
        all: Number(counts.all ?? 0),
        unverified: Number(counts.unverified ?? 0),
        verified: Number(counts.verified ?? 0),
        admins: Number(counts.admins ?? 0),
      });
    } catch (error: any) {
      console.error('Failed to fetch recipient counts:', error);
      setRecipientCounts(null);
      setCountsError(error?.message || 'Failed to load recipient estimates');
    } finally {
      setCountsLoading(false);
    }
  };

  useEffect(() => {
    fetchBroadcasts();
  }, []);

  const title = formData.title.trim();
  const message = formData.message.trim();
  const titleLen = formData.title.length;
  const messageLen = formData.message.length;

  const selectedAudience = AUDIENCE_OPTIONS.find((o) => o.value === formData.recipient_type) || AUDIENCE_OPTIONS[0];
  const selectedType = TYPE_OPTIONS.find((o) => o.value === formData.type) || TYPE_OPTIONS[0];
  const selectedRecipientCount = recipientCounts ? recipientCounts[formData.recipient_type] : null;
  const recipientEstimateReady = !countsLoading && !countsError && typeof selectedRecipientCount === 'number';
  const canSend = title.length > 0 && message.length > 0 && messageLen <= 1000 && titleLen <= 255 && !sending && recipientEstimateReady;

  const resetForm = () => {
    setFormData({ title: '', message: '', recipient_type: 'all', type: 'info' });
    setConfirmOpen(false);
  };

  const closeModal = () => {
    if (sending) return;
    setIsModalOpen(false);
    setConfirmOpen(false);
  };

  const openModal = () => {
    resetForm();
    setRecipientCounts(null);
    setCountsError(null);
    setIsModalOpen(true);
    void fetchRecipientCounts();
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !message) {
      toast.error('Title and message are required');
      return;
    }
    if (countsLoading) {
      toast.error('Please wait for recipient estimate to load');
      return;
    }
    if (countsError || !recipientEstimateReady) {
      toast.error('Recipient estimate is unavailable. Please retry.');
      return;
    }
    if (!canSend) return;
    setConfirmOpen(true);
  };

  const confirmSend = async () => {
    if (!canSend) return;
    try {
      setSending(true);
      await adminApi.createBroadcast({
        title,
        message,
        recipient_type: formData.recipient_type,
        type: formData.type,
      });
      toast.success('Announcement sent successfully');
      setIsModalOpen(false);
      resetForm();
      fetchBroadcasts();
    } catch (error: any) {
      console.error('Failed to send broadcast:', error);
      const msg = error?.response?.data?.message || error?.message || 'Failed to send announcement';
      toast.error(msg);
    } finally {
      setSending(false);
      setConfirmOpen(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this broadcast?')) return;
    try {
      await adminApi.deleteBroadcast(id);
      toast.success('Broadcast deleted');
      fetchBroadcasts();
    } catch (error) {
      console.error('Failed to delete broadcast:', error);
      toast.error('Failed to delete broadcast');
    }
  };

  const filteredBroadcasts = broadcasts.filter(bc =>
    (bc.title || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const getRecipientIcon = (group: string) => {
    switch (group) {
      case 'verified': return UserCheck;
      case 'unverified': return UserX;
      case 'admins': return Shield;
      default: return Users;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'sent': return 'bg-green-100 text-green-700';
      case 'scheduled': return 'bg-amber-100 text-amber-700';
      case 'failed': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const previewTypeStyle = useMemo(() => {
    switch (formData.type) {
      case 'success': return { wrap: 'bg-emerald-100 text-emerald-700', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icon: CheckCircle2 };
      case 'warning': return { wrap: 'bg-amber-100 text-amber-700', badge: 'bg-amber-50 text-amber-700 border-amber-200', Icon: AlertTriangle };
      default: return { wrap: 'bg-sky-100 text-sky-700', badge: 'bg-sky-50 text-sky-700 border-sky-200', Icon: Info };
    }
  }, [formData.type]);

  const charCountClass = messageLen > 1000 ? 'text-red-600' : messageLen >= 900 ? 'text-amber-600' : 'text-slate-400';
  const PreviewIcon = previewTypeStyle.Icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-4 justify-between">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search broadcasts..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 pr-4 py-2.5 w-full sm:w-80 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
        <button
          onClick={openModal}
          className="flex items-center gap-2 px-4 py-2.5 bg-sky-600 text-white rounded-lg hover:bg-sky-700"
        >
          <Plus className="w-5 h-5" />
          New Announcement
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4"><div className="h-4 w-16 bg-gray-200 rounded animate-pulse"></div></th>
                  <th className="px-6 py-4"><div className="h-4 w-20 bg-gray-200 rounded animate-pulse"></div></th>
                  <th className="px-6 py-4"><div className="h-4 w-12 bg-gray-200 rounded animate-pulse"></div></th>
                  <th className="px-6 py-4"><div className="h-4 w-16 bg-gray-200 rounded animate-pulse"></div></th>
                  <th className="px-6 py-4"><div className="h-4 w-20 bg-gray-200 rounded animate-pulse"></div></th>
                  <th className="px-6 py-4"><div className="h-4 w-16 bg-gray-200 rounded animate-pulse"></div></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {[1, 2, 3, 4, 5].map((i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-6 py-4">
                      <div className="space-y-2">
                        <div className="h-4 w-32 bg-gray-200 rounded"></div>
                        <div className="h-3 w-48 bg-gray-100 rounded"></div>
                      </div>
                    </td>
                    <td className="px-6 py-4"><div className="h-4 w-20 bg-gray-200 rounded"></div></td>
                    <td className="px-6 py-4"><div className="h-6 w-16 bg-gray-200 rounded-full"></div></td>
                    <td className="px-6 py-4"><div className="h-4 w-12 bg-gray-200 rounded"></div></td>
                    <td className="px-6 py-4"><div className="h-4 w-20 bg-gray-200 rounded"></div></td>
                    <td className="px-6 py-4"><div className="h-8 w-20 bg-gray-200 rounded"></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : filteredBroadcasts.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          No broadcasts found
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4 text-left text-sm font-medium text-gray-500">Title</th>
                  <th className="px-6 py-4 text-left text-sm font-medium text-gray-500">Recipients</th>
                  <th className="px-6 py-4 text-left text-sm font-medium text-gray-500">Status</th>
                  <th className="px-6 py-4 text-left text-sm font-medium text-gray-500">Sent/Read</th>
                  <th className="px-6 py-4 text-left text-sm font-medium text-gray-500">Date</th>
                  <th className="px-6 py-4 text-right text-sm font-medium text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredBroadcasts.map((broadcast) => {
                  const RecipientIcon = getRecipientIcon(broadcast.recipient_type || broadcast.recipientGroup || 'all');
                  return (
                    <tr key={broadcast.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4">
                        <p className="text-sm font-medium text-gray-900">{broadcast.title}</p>
                        <p className="text-xs text-gray-500 truncate max-w-xs">{broadcast.message}</p>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <RecipientIcon className="w-4 h-4 text-gray-400" />
                          <span className="text-sm text-gray-600 capitalize">{broadcast.recipient_type || broadcast.recipientGroup || 'all'}</span>
                          <span className="text-xs text-gray-400">({broadcast.recipients_count || broadcast.sent_count || 0})</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${getStatusBadge(broadcast.status)}`}>
                          {broadcast.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">
                        {broadcast.recipients_count ? `${broadcast.read_count || 0}/${broadcast.recipients_count}` : '-'}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {formatDate(broadcast.sent_at || broadcast.scheduled_at || broadcast.created_at)}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleDelete(broadcast.id)}
                            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-3">
          <div className="absolute inset-0 bg-slate-900/45" onClick={closeModal} />
          <div className="relative flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col overflow-hidden rounded-none border-0 bg-white shadow-2xl sm:h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-1.5rem)] sm:rounded-2xl sm:border sm:border-slate-200">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-100">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-slate-900">Create Announcement</h2>
                  <p className="mt-1 text-sm text-slate-500">Compose and distribute an announcement to your selected audience.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSend} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
                  <div className="space-y-5">
                    <div>
                      <label htmlFor="announcement-title" className="block text-sm font-medium text-slate-700">
                        Announcement Title <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="announcement-title"
                        type="text"
                        maxLength={255}
                        value={formData.title}
                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                        className="mt-1.5 block h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                        placeholder="Enter a clear announcement title"
                      />
                      <p className="mt-1.5 text-xs text-slate-400">Use a short, specific title users can understand at a glance.</p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor="announcement-message" className="block text-sm font-medium text-slate-700">
                          Announcement Message <span className="text-red-500">*</span>
                        </label>
                        <span className={`text-xs font-medium ${charCountClass}`}>{messageLen}/1000</span>
                      </div>
                      <div className="relative mt-1.5">
                        <textarea
                          id="announcement-message"
                          value={formData.message}
                          onChange={(e) => setFormData({ ...formData, message: e.target.value.slice(0, 1000) })}
                          rows={6}
                          maxLength={1000}
                          className="block min-h-[150px] w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm leading-6 text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                          placeholder="Write your announcement here. Share important updates, platform news or information with your audience..."
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-slate-400">This message will be shown in the iList notification centre for the selected audience.</p>
                    </div>

                    <div>
                      <div className="mb-3">
                        <h3 className="text-sm font-medium text-slate-900">Target Audience</h3>
                        <p className="mt-1 text-sm text-slate-500">Choose who should receive this announcement.</p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {AUDIENCE_OPTIONS.map((option) => {
                          const Icon = option.icon;
                          const active = formData.recipient_type === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => setFormData({ ...formData, recipient_type: option.value })}
                              className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition ${
                                active
                                  ? 'border-sky-300 bg-sky-50/70 ring-1 ring-sky-200'
                                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                              }`}
                              aria-pressed={active}
                            >
                              <span className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${active ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}`}>
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-medium text-slate-900">{option.label}</span>
                                  <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${active ? 'border-sky-600 bg-sky-600' : 'border-slate-300 bg-white'}`}>
                                    {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                                  </span>
                                </span>
                                <span className="mt-1 block text-xs leading-5 text-slate-500">{option.description}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-medium text-slate-900">Estimated Recipients</p>
                            <p className="mt-1 text-xs text-slate-500">Users who will receive this announcement.</p>
                          </div>
                          <div className="text-right">
                            {countsLoading ? (
                              <div className="inline-flex items-center gap-2 text-sm text-slate-500">
                                <Loader2 className="h-4 w-4 animate-spin" />
                                <span>Calculating...</span>
                              </div>
                            ) : countsError ? (
                              <div className="text-sm font-medium text-red-600">Unavailable</div>
                            ) : (
                              <div className="text-lg font-semibold tracking-tight text-slate-900">
                                {(selectedRecipientCount ?? 0).toLocaleString()}
                                <span className="ml-1 text-sm font-medium text-slate-500">{(selectedRecipientCount ?? 0) === 1 ? 'user' : 'users'}</span>
                              </div>
                            )}
                          </div>
                        </div>
                        {countsError ? (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-100 bg-red-50 px-3 py-2">
                            <p className="text-xs text-red-700">{countsError}</p>
                            <button
                              type="button"
                              onClick={() => void fetchRecipientCounts()}
                              className="text-xs font-medium text-red-700 underline underline-offset-2 hover:text-red-800"
                            >
                              Retry
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div>
                      <div className="mb-3">
                        <h3 className="text-sm font-medium text-slate-900">Notification Style</h3>
                        <p className="mt-1 text-sm text-slate-500">Choose the visual priority of this announcement.</p>
                      </div>
                      <div className="space-y-3">
                        {TYPE_OPTIONS.map((option) => {
                          const Icon = option.icon;
                          const active = formData.type === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => setFormData({ ...formData, type: option.value })}
                              className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition ${
                                active ? option.selected : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                              }`}
                              aria-pressed={active}
                            >
                              <span className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${option.iconWrap}`}>
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center justify-between gap-3">
                                  <span className="text-sm font-medium text-slate-900">{option.label}</span>
                                  <span className={`h-2.5 w-2.5 rounded-full ${active ? option.dot : 'bg-slate-200'}`} />
                                </span>
                                <span className="mt-1 block text-xs leading-5 text-slate-500">{option.description}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-medium text-slate-900">Preview</h3>
                          <p className="mt-1 text-sm text-slate-500">How this announcement will appear in the notification centre.</p>
                        </div>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                          <div className="flex items-start gap-3">
                            <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${previewTypeStyle.wrap}`}>
                              <PreviewIcon className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${previewTypeStyle.badge}`}>
                                  Announcement
                                </span>
                                <span className="text-[11px] text-slate-400">Just now</span>
                              </div>
                              <p className="mt-2 text-sm font-semibold text-slate-900 break-words">
                                {formData.title.trim() || 'Announcement title'}
                              </p>
                              <p className="mt-1 text-sm leading-6 text-slate-600 whitespace-pre-wrap break-words">
                                {formData.message.trim() || 'Your announcement message will appear here. Use this preview to confirm the tone and clarity before sending.'}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                          <Bell className="h-3.5 w-3.5" />
                          <span>Preview only. No notification is created until you send.</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 bg-slate-50/70 px-6 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-slate-500">
                    Your announcement will be delivered to <span className="font-medium text-slate-700">{selectedAudience.label.toLowerCase()}</span>.
                  </p>
                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={closeModal}
                      disabled={sending}
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!canSend}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {sending ? 'Sending...' : 'Send Announcement'}
                    </button>
                  </div>
                </div>
              </div>
            </form>

            {confirmOpen && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/20 p-4">
                <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-100">
                      <Send className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">Send this announcement?</h3>
                      <p className="mt-1 text-sm leading-6 text-slate-500">
                        <span className="font-medium text-slate-700">{title || 'Untitled announcement'}</span> will be sent to <span className="font-medium text-slate-700">{selectedAudience.label}</span>.
                      </p>
                      <p className="mt-2 text-sm text-slate-500">
                        Estimated recipients: <span className="font-medium text-slate-700">{typeof selectedRecipientCount === 'number' ? selectedRecipientCount.toLocaleString() : 'Unavailable'}</span>
                      </p>
                    </div>
                  </div>
                  <div className="mt-5 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setConfirmOpen(false)}
                      disabled={sending}
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Go Back
                    </button>
                    <button
                      type="button"
                      onClick={confirmSend}
                      disabled={sending || !canSend}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {sending ? 'Sending...' : 'Confirm & Send'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
