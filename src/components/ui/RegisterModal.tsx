'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { X, Mail, Lock, Eye, EyeOff, CheckCircle, Loader2, Search, Plus, Shield } from 'lucide-react';
import { useUIStore, useAuthStore } from '@/lib/store';
import { authApi } from '@/lib/api';
import { API_URL } from '@/lib/config';
import toast from 'react-hot-toast';

export default function RegisterModal() {
  const { isRegisterModalOpen, toggleLoginModal, closeAllModals } = useUIStore();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!firstName.trim()) {
      setError('Please enter your first name');
      return;
    }

    if (!lastName.trim()) {
      setError('Please enter your last name');
      return;
    }

    if (!email) {
      setError('Please enter your email address');
      return;
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError('Please enter a valid email address');
      return;
    }

    if (!password || !confirmPassword) {
      setError('Please fill in all required fields');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    if (!agreeTerms) {
      setError('Please agree to the terms and conditions');
      return;
    }

    setIsSubmitting(true);

    try {
      if (typeof window !== 'undefined') {
        sessionStorage.clear();
      }
      const displayName = `${firstName.trim()} ${lastName.trim()}`.trim() || 'User';
      const result = await authApi.registerLaravel(displayName, email, password, undefined, firstName.trim(), lastName.trim());
      const regData: any = result?.data?.data;

      if (regData?.requires_verification) {
        const verifiedEmail = regData?.email || email;
        sessionStorage.setItem('pendingOtpEmail', verifiedEmail);
        toast.success('Account created! Enter your 6-digit verification code to continue.');
        closeAllModals();
        resetForm();
        window.location.href = `/auth/verify?email=${encodeURIComponent(verifiedEmail)}`;
        return;
      }

      if (regData?.user && (regData?.session || regData?.token)) {
        const token = regData?.session?.access_token || regData?.token;
        useAuthStore.getState().login(
          {
            ...(regData.user as any),
            name: regData.user.name || regData.user.email?.split('@')[0] || 'User',
          } as any,
          token,
        );
        toast.success(regData?.message || 'Account created successfully!');
        closeAllModals();
        resetForm();
      } else {
        throw new Error('Registration failed. Please try again.');
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Registration failed. Please try again.';
      setError(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setFirstName('');
    setLastName('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setAgreeTerms(false);
    setError('');
  };

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_URL}/auth/google`, { credentials: 'include' });
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.message || 'Unable to start Google sign up.');
      window.location.href = data.url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google sign up failed. Please try again.');
      setGoogleLoading(false);
    }
  };

  const handleClose = () => {
    closeAllModals();
    resetForm();
  };

  if (!isRegisterModalOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-gradient-to-br from-primary-50 to-primary-100 z-[200] flex items-center justify-center p-0"
      onClick={handleClose}
    >
      <div
        className="w-full h-[100dvh] flex flex-col lg:flex-row z-[201] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Branding Panel - Desktop (lg+) */}
        <div className="hidden lg:flex lg:w-2/5 bg-gradient-to-br from-primary-600 via-primary-700 to-primary-800 p-8 flex-col justify-between">
          <div>
            <Link href="/" onClick={handleClose} className="hover:opacity-80 transition-opacity cursor-pointer">
              <Image src="/icons/iList-white.png" alt="iList" width={70} height={22} className="h-6 w-auto" priority />
            </Link>
            <h3 className="text-white font-bold text-2xl mt-8">Join iList Today</h3>
            <p className="text-primary-100 text-sm mt-2 leading-relaxed">
              Create your free account and start buying and selling on Nigeria&apos;s trusted marketplace.
            </p>
          </div>

          <div className="space-y-5 mt-8">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-white/15 rounded-lg flex items-center justify-center shrink-0">
                <Search className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="text-white text-sm font-medium">Find Anything</p>
                <p className="text-primary-200 text-xs">Browse millions of listings near you</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-white/15 rounded-lg flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="text-white text-sm font-medium">Sell Everything</p>
                <p className="text-primary-200 text-xs">Post free ads and reach buyers instantly</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-white/15 rounded-lg flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="text-white text-sm font-medium">Shop Safely</p>
                <p className="text-primary-200 text-xs">Trusted by thousands of Nigerians</p>
              </div>
            </div>
          </div>
        </div>

        {/* Form Panel */}
        <div className="flex-1 flex flex-col overflow-y-auto min-h-0">
          {/* Branding Strip - Mobile/Tablet */}
          <div className="flex lg:hidden bg-gradient-to-r from-primary-600 to-primary-700 px-5 py-3 items-center gap-5">
            <Link href="/" onClick={handleClose} className="hover:opacity-80 transition-opacity cursor-pointer shrink-0">
              <Image src="/icons/iList-white.png" alt="iList" width={70} height={22} className="h-6 w-auto" priority />
            </Link>
            <div>
              <p className="text-white text-sm font-medium">Nigeria&apos;s Trusted Marketplace</p>
              <p className="text-primary-200 text-xs">Buy &amp; sell locally for free</p>
            </div>
          </div>

          {/* Header */}
          <div className="px-5 pt-5 pb-3 border-b border-gray-100">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Create Account</h2>
                <p className="text-sm text-gray-500 mt-0.5">Start buying &amp; selling on iList</p>
              </div>
              <button
                onClick={handleClose}
                className="p-2 hover:bg-gray-100 rounded-xl transition-colors"
              >
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
          </div>

          <div className="px-5 py-4">
            {error && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-600 rounded-xl text-sm mb-3 flex items-center gap-2">
                <X className="w-4 h-4 flex-shrink-0" />
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5">First Name *</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Enter your first name"
                    className="w-full px-4 py-3 text-sm font-medium border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary-100 focus:border-primary-500 transition-all text-gray-900 placeholder:text-sm placeholder:font-normal placeholder:text-gray-400 bg-white"
                    required
                    autoComplete="given-name"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5">Last Name *</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Enter your last name"
                    className="w-full px-4 py-3 text-sm font-medium border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary-100 focus:border-primary-500 transition-all text-gray-900 placeholder:text-sm placeholder:font-normal placeholder:text-gray-400 bg-white"
                    required
                    autoComplete="family-name"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5">Email Address *</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email"
                      className="w-full pl-10 pr-4 py-3 text-sm font-medium border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary-100 focus:border-primary-500 transition-all text-gray-900 placeholder:text-sm placeholder:font-normal placeholder:text-gray-400 bg-white"
                      required
                      autoComplete="email"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5">Password *</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input type="password" aria-hidden="true" tabIndex={-1} autoComplete="off" className="absolute w-0 h-0 p-0 -z-10" style={{ left: '-9999px', position: 'absolute' }} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full pl-10 pr-10 py-3 text-sm font-medium border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary-100 focus:border-primary-500 transition-all text-gray-900 placeholder:text-sm placeholder:font-normal placeholder:text-gray-400 bg-white"
                      required
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5">Confirm Password *</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm your password"
                      className="w-full pl-10 pr-10 py-3 text-sm font-medium border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary-100 focus:border-primary-500 transition-all text-gray-900 placeholder:text-sm placeholder:font-normal placeholder:text-gray-400 bg-white"
                      required
                      autoComplete="new-password"
                    />
                    {confirmPassword && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        {password === confirmPassword ? (
                          <CheckCircle className="w-4 h-4 text-green-500" />
                        ) : (
                          <X className="w-4 h-4 text-red-400" />
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <label className="flex items-start gap-2 p-2 bg-gray-50 rounded-lg cursor-pointer hover:bg-gray-100 transition-colors text-xs">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    className="w-3.5 h-3.5 mt-0.5 text-primary-600 rounded border-gray-300"
                  />
                  <span className="text-gray-600">
                    I agree to the{' '}
                    <Link href="/terms" className="text-primary-600 font-medium underline">Terms</Link>
                    {' '}and{' '}
                    <Link href="/privacy" className="text-primary-600 font-medium underline">Privacy Policy</Link>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-medium text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      Create Account
                    </>
                  )}
                </button>
              </form>

                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-200"></div>
                  </div>
                  <div className="relative flex justify-center">
                    <span className="px-3 bg-white text-xs text-gray-500">Or continue with</span>
                  </div>
                </div>

                <button
                  onClick={handleGoogleLogin}
                  disabled={googleLoading}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 hover:border-gray-300 transition-all text-sm font-medium text-gray-700 w-full mb-3"
                >
                  {googleLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg viewBox="0 0 24 24" className="w-4 h-4">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/>
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                    </svg>
                  )}
                  Continue with Google
                </button>

                <p className="text-center text-sm text-gray-600">
                  Already have an account?{' '}
                  <button
                    onClick={() => {
                      closeAllModals();
                      toggleLoginModal();
                    }}
                    className="text-primary-600 hover:text-primary-700 font-semibold"
                  >
                    Sign in
                  </button>
                </p>
          </div>
        </div>
      </div>
    </div>
  );
}