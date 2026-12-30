'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Ban,
  CheckCircle2,
  Eye,
  Loader2,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { getAdCardImage } from '@/lib/utils';
import {
  assertOk,
  formatDate,
  formatDateTime,
  formatMoney,
  getErrorMessage,
  getInitials,
  slugify,
} from '@/lib/admin-utils';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FieldLabel,
  Modal,
  PageHeader,
  Pagination,
  RowActions,
  StatusBadge,
  TableSkeleton,
  inputClass,
  selectClass,
  type PaginationMeta,
  type RowAction,
} from '@/components/admin/AdminUI';
import toast from 'react-hot-toast';

interface AdminUser {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role?: string;
  status?: string;
  verified?: boolean;
  email_verified_at?: string | null;
  avatar?: string | null;
  avatar_url?: string | null;
  full_avatar_url?: string | null;
  ads_count?: number;
  created_at?: string;
  suspended_at?: string | null;
  banned_at?: string | null;
  ban_reason?: string | null;
}

const STATUS_TABS = [
  { key: 'all', label: 'All Users' },
  { key: 'active', label: 'Active' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'banned', label: 'Banned' },
];

function UsersPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-36 animate-pulse rounded bg-slate-200" />
        <div className="h-4 w-72 animate-pulse rounded bg-slate-200/70" />
      </div>
      <div className="h-10 w-full max-w-xl animate-pulse rounded-xl bg-slate-200" />
      <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200/70" />
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <TableSkeleton rows={6} cols={6} />
      </div>
    </div>
  );
}

function UserAvatar({ user }: { user: AdminUser }) {
  const avatar = user.full_avatar_url || user.avatar_url || user.avatar;
  if (avatar) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={avatar} alt="" className="h-10 w-10 flex-shrink-0 rounded-full object-cover" loading="lazy" />
    );
  }
  return (
    <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-semibold text-primary-700">
      {getInitials(user.name)}
    </span>
  );
}

function UsersContent() {
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();

  const [status, setStatus] = useState('all');
  const [role, setRole] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [currentAdmin, setCurrentAdmin] = useState<{ id?: number; role?: string } | null>(null);

  // Profile modal
  const [profileId, setProfileId] = useState<number | null>(null);
  const [profile, setProfile] = useState<AdminUser | null>(null);
  const [profileAds, setProfileAds] = useState<any[]>([]);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const profileRequestRef = useRef(0);

  // Confirm / modal states
  const [actionUser, setActionUser] = useState<AdminUser | null>(null);
  const [confirm, setConfirm] = useState<{
    type: 'suspend' | 'activate' | 'delete' | 'ban';
    user: AdminUser;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [banReason, setBanReason] = useState('Violation of terms');

  const requestIdRef = useRef(0);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('admin_user');
      if (raw) setCurrentAdmin(JSON.parse(raw));
    } catch {
      setCurrentAdmin(null);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const params = new URLSearchParams(searchParamsString);
    const nextStatus = params.get('status') || 'all';
    if (STATUS_TABS.some((t) => t.key === nextStatus)) setStatus(nextStatus);
    const nextRole = params.get('role') || 'all';
    if (['all', 'user', 'admin', 'moderator'].includes(nextRole)) setRole(nextRole);
    const nextSearch = params.get('search') || '';
    setSearchInput(nextSearch);
    setSearch(nextSearch);
    setPage(1);
    const viewId = params.get('view');
    if (viewId && Number.isFinite(Number(viewId))) {
      openProfile(Number(viewId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParamsString]);

  const loadUsers = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, any> = { page, per_page: 20 };
      if (status !== 'all') params.status = status;
      if (role !== 'all') params.role = role;
      if (search) params.search = search;

      const res = await adminApi.getUsers(params);
      const payload = assertOk(res);
      if (requestId !== requestIdRef.current) return;
      setUsers(Array.isArray(payload?.data) ? payload.data : []);
      setMeta(payload?.meta || null);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(getErrorMessage(err, 'Unable to load users.'));
      setUsers([]);
      setMeta(null);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [page, status, role, search]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openProfile = useCallback(async (id: number) => {
    const requestId = ++profileRequestRef.current;
    setProfileId(id);
    setProfile(null);
    setProfileAds([]);
    setProfileError(null);
    setProfileLoading(true);
    try {
      const res = await adminApi.getUser(id);
      const payload = assertOk(res);
      if (requestId !== profileRequestRef.current) return;
      const user = payload?.user || payload;
      const recentAds = Array.isArray(payload?.recent_ads) ? payload.recent_ads : [];
      setProfile(user);
      setProfileAds(recentAds);
    } catch (err) {
      if (requestId !== profileRequestRef.current) return;
      setProfileError(getErrorMessage(err, 'Unable to load this profile.'));
    } finally {
      if (requestId === profileRequestRef.current) setProfileLoading(false);
    }
  }, []);

  const closeProfile = () => {
    profileRequestRef.current++;
    setProfileId(null);
    setProfile(null);
    setProfileAds([]);
    setProfileError(null);
    setProfileLoading(false);
  };

  const reloadProfileIfOpen = (userId: number) => {
    if (profileId === userId) openProfile(userId);
  };

  const handleConfirm = async () => {
    if (!confirm) return;
    const { type, user } = confirm;
    setConfirmLoading(true);
    try {
      if (type === 'suspend') {
        assertOk(await adminApi.suspendUser(user.id));
        toast.success(`${user.name} has been suspended`);
      } else if (type === 'activate') {
        assertOk(await adminApi.activateUser(user.id));
        toast.success(`${user.name} has been reactivated`);
      } else if (type === 'ban') {
        assertOk(await adminApi.banUser(user.id, banReason.trim() || 'Violation of terms'));
        toast.success(`${user.name} has been banned`);
      } else if (type === 'delete') {
        assertOk(await adminApi.deleteUser(user.id));
        toast.success('User deleted');
        if (profileId === user.id) closeProfile();
      }
      setConfirm(null);
      await loadUsers();
      reloadProfileIfOpen(user.id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Action failed. Please try again.'));
    } finally {
      setConfirmLoading(false);
    }
  };

  const isProtected = (user: AdminUser) => {
    if (currentAdmin?.id && user.id === currentAdmin.id) return true;
    if (user.role === 'admin') return true;
    return false;
  };

  const buildActions = (user: AdminUser): RowAction[] => {
    const protectedUser = isProtected(user);
    const statusValue = user.status || 'active';
    return [
      { label: 'View profile', icon: Eye, onClick: () => openProfile(user.id) },
      {
        label: "View user's ads",
        icon: Megaphone,
        onClick: () =>
          window.location.assign(`/admin/ads?user_id=${user.id}&seller=${encodeURIComponent(user.name || '')}`),
      },
      {
        label: 'Suspend',
        icon: UserX,
        tone: 'warning',
        hidden: statusValue !== 'active',
        disabled: protectedUser,
        onClick: () => setConfirm({ type: 'suspend', user }),
      },
      {
        label: 'Reactivate',
        icon: RotateCcw,
        tone: 'success',
        hidden: statusValue === 'active',
        onClick: () => setConfirm({ type: 'activate', user }),
      },
      {
        label: 'Ban user',
        icon: Ban,
        tone: 'danger',
        hidden: statusValue !== 'active',
        disabled: protectedUser,
        onClick: () => {
          setBanReason('Violation of terms');
          setConfirm({ type: 'ban', user });
        },
      },
      {
        label: 'Delete user',
        icon: Trash2,
        tone: 'danger',
        disabled: protectedUser,
        onClick: () => setConfirm({ type: 'delete', user }),
      },
    ];
  };

  const clearFilters = () => {
    setStatus('all');
    setRole('all');
    setSearchInput('');
    setSearch('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(status !== 'all' || role !== 'all' || search);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users"
        description="View, verify and manage registered iList accounts."
      />

      {/* Status tabs */}
      <div className="overflow-x-auto">
        <div
          className="inline-flex min-w-max gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          role="tablist"
          aria-label="Filter users by status"
        >
          {STATUS_TABS.map((tab) => {
            const active = status === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatus(tab.key);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-primary-500 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, email or phone..."
              aria-label="Search users by name, email or phone"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by role"
              className={`${selectClass} w-full min-w-[140px] sm:w-auto`}
            >
              <option value="all">All roles</option>
              <option value="user">Users</option>
              <option value="moderator">Moderators</option>
              <option value="admin">Admins</option>
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : error ? (
          <div className="p-4">
            <ErrorState message={error} onRetry={loadUsers} />
          </div>
        ) : users.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No users found"
            description={
              hasActiveFilters
                ? 'Try adjusting your search or filters to see more accounts.'
                : 'Registered users will appear here.'
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  Reset filters
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3.5 sm:px-5">User</th>
                    <th className="px-3 py-3.5">Email</th>
                    <th className="px-3 py-3.5">Ads</th>
                    <th className="px-3 py-3.5">Joined</th>
                    <th className="px-3 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right sm:px-5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => (
                    <tr key={user.id} className="text-sm transition hover:bg-slate-50/60">
                      <td className="px-4 py-3.5 sm:px-5">
                        <div className="flex items-center gap-3">
                          <UserAvatar user={user} />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openProfile(user.id)}
                              className="flex items-center gap-1.5 truncate font-medium text-slate-900 hover:text-primary-700"
                            >
                              <span className="max-w-[170px] truncate">{user.name}</span>
                              {user.verified && (
                                <span title="Verified account" className="text-primary-500">
                                  <UserCheck className="h-3.5 w-3.5" />
                                </span>
                              )}
                            </button>
                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                              <span className="capitalize">{user.role || 'user'}</span>
                              <span>·</span>
                              <span>#{user.id}</span>
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[200px] px-3 py-3.5">
                        <p className="truncate text-slate-600" title={user.email}>
                          {user.email}
                        </p>
                        {user.phone && <p className="truncate text-xs text-slate-400">{user.phone}</p>}
                      </td>
                      <td className="px-3 py-3.5">
                        <span className="inline-flex min-w-[28px] items-center justify-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {user.ads_count ?? 0}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-slate-500">{formatDate(user.created_at)}</td>
                      <td className="px-3 py-3.5">
                        <StatusBadge status={user.status || 'active'} />
                      </td>
                      <td className="px-4 py-3.5 text-right sm:px-5">
                        <RowActions
                          actions={buildActions(user)}
                          ariaLabel={`Actions for ${user.name}`}
                          triggerLabel="Action"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={meta} onPageChange={setPage} disabled={loading} />
          </>
        )}
      </div>

      {/* Profile modal */}
      <Modal
        open={profileId !== null}
        onClose={closeProfile}
        title={profile?.name || 'User profile'}
        subtitle={profile ? `Member since ${formatDate(profile.created_at)}` : `User #${profileId}`}
        maxWidth="max-w-3xl"
        footer={
          profile ? (
            <div className="flex w-full flex-wrap items-center gap-2">
              <Link
                href={`/admin/ads?user_id=${profile.id}&seller=${encodeURIComponent(profile.name || '')}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-primary-700"
              >
                <Megaphone className="h-4 w-4" />
                View user&apos;s ads
              </Link>
              {!isProtected(profile) && (profile.status || 'active') === 'active' && (
                <button
                  type="button"
                  onClick={() => setConfirm({ type: 'suspend', user: profile })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3.5 py-2 text-sm font-medium text-amber-700 hover:bg-amber-50"
                >
                  <UserX className="h-4 w-4" />
                  Suspend
                </button>
              )}
              {(profile.status || 'active') !== 'active' && (
                <button
                  type="button"
                  onClick={() => setConfirm({ type: 'activate', user: profile })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3.5 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reactivate
                </button>
              )}
              <button
                type="button"
                onClick={closeProfile}
                className="ml-auto rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          ) : undefined
        }
      >
        {profileLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500">
            <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
            <p className="text-sm">Loading profile...</p>
          </div>
        ) : profileError ? (
          <ErrorState message={profileError} onRetry={() => profileId && openProfile(profileId)} />
        ) : profile ? (
          <div className="space-y-5">
            <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center">
              <UserAvatar user={profile} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold text-slate-900">{profile.name}</h3>
                  <StatusBadge status={profile.status || 'active'} />
                  {profile.role && profile.role !== 'user' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary-50 px-2.5 py-1 text-xs font-medium capitalize text-primary-700 ring-1 ring-inset ring-primary-600/20">
                      <Shield className="h-3 w-3" />
                      {profile.role}
                    </span>
                  )}
                  {profile.verified && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                      <UserCheck className="h-3 w-3" />
                      Verified
                    </span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
                  <p className="truncate">{profile.email}</p>
                  <p>{profile.phone || 'No phone on file'}</p>
                  <p>Joined {formatDate(profile.created_at)}</p>
                  <p>{profile.ads_count ?? profileAds.length} advertisement(s)</p>
                </div>
              </div>
            </div>

            {(profile.ban_reason || profile.suspended_at || profile.banned_at) && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                {profile.banned_at && <p>Suspended/Banned on {formatDateTime(profile.banned_at)}</p>}
                {profile.ban_reason && <p className="mt-1">Reason: {profile.ban_reason}</p>}
              </div>
            )}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">Recent Advertisements</h4>
                <Link
                  href={`/admin/ads?user_id=${profile.id}&seller=${encodeURIComponent(profile.name || '')}`}
                  className="text-xs font-medium text-primary-600 hover:text-primary-700"
                >
                  View all →
                </Link>
              </div>
              {profileAds.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">
                  This user has not posted any advertisements yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {profileAds.map((ad) => {
                    const image = getAdCardImage(ad)?.url || '';
                    return (
                      <li key={ad.id} className="flex items-center gap-3 p-3">
                        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
                          {image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={image} alt="" className="h-full w-full object-cover" loading="lazy" />
                          ) : (
                            <Megaphone className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/admin/ads?view=${ad.id}`}
                            className="block truncate text-sm font-medium text-slate-900 hover:text-primary-700"
                          >
                            {ad.title}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {formatMoney(ad.price, ad.currency)} · {formatDate(ad.created_at)}
                          </p>
                        </div>
                        <StatusBadge status={ad.status} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Confirm dialog */}
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm?.type === 'suspend'
            ? 'Suspend user'
            : confirm?.type === 'activate'
            ? 'Reactivate user'
            : confirm?.type === 'ban'
            ? 'Ban user'
            : 'Delete user'
        }
        description={
          confirm?.type === 'delete' ? (
            <>
              Permanently delete <span className="font-medium text-slate-800">{confirm.user.name}</span>? This cannot
              be undone.
            </>
          ) : confirm?.type === 'suspend' ? (
            <>
              Suspend <span className="font-medium text-slate-800">{confirm.user.name}</span>? They will no longer be
              able to sign in or post ads until reactivated.
            </>
          ) : confirm?.type === 'activate' ? (
            <>
              Reactivate <span className="font-medium text-slate-800">{confirm.user.name}</span>? They will regain
              access to their account.
            </>
          ) : (
            <>
              Ban <span className="font-medium text-slate-800">{confirm?.user.name}</span>? They will be blocked from
              using iList.
            </>
          )
        }
        confirmLabel={
          confirm?.type === 'suspend'
            ? 'Suspend User'
            : confirm?.type === 'activate'
            ? 'Reactivate'
            : confirm?.type === 'ban'
            ? 'Ban User'
            : 'Delete User'
        }
        tone={confirm?.type === 'activate' ? 'primary' : confirm?.type === 'suspend' ? 'warning' : 'danger'}
        loading={confirmLoading}
        onCancel={() => {
          if (!confirmLoading) setConfirm(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirm?.type === 'ban' && (
          <div>
            <FieldLabel htmlFor="ban-reason">Reason for ban</FieldLabel>
            <textarea
              id="ban-reason"
              rows={3}
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              className={inputClass}
              placeholder="Explain why this user is being banned"
            />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<UsersPageSkeleton />}>
      <UsersContent />
    </Suspense>
  );
}
