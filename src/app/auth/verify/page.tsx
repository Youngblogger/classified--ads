'use client';

import { useState, useEffect, useRef, Suspense, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { Mail, ArrowLeft, AlertCircle, CheckCircle, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore, useUIStore } from '@/lib/store';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';
const OTP_LENGTH = 6;

function VerifyPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuthStore();

  const emailFromParams = searchParams.get('email') || '';
  const [email, setEmail] = useState(emailFromParams);
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [lockedRemaining, setLockedRemaining] = useState(0);
  const [expirySeconds, setExpirySeconds] = useState<number | null>(null);
  const [isVerified, setIsVerified] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const submitInFlight = useRef(false);

  useEffect(() => {
    const emailParam = searchParams.get('email') || '';
    const storedEmail = typeof window !== 'undefined' ? sessionStorage.getItem('pendingOtpEmail') : null;
    const resolved = emailParam || storedEmail || '';
    setEmail(resolved);
    if (resolved) {
      sessionStorage.setItem('pendingOtpEmail', resolved);
    }
  }, [searchParams]);

  // Load server-authoritative resend cooldown / lockout / expiry state.
  const loadStatus = useCallback(async (targetEmail: string) => {
    if (!targetEmail) return;
    try {
      const response = await fetch(`${API_URL}/auth/check-otp-status?email=${encodeURIComponent(targetEmail)}`, {
        headers: { Accept: 'application/json' },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) return;

      setResendCooldown(Math.max(0, Number(data.cooldown_remaining) || 0));
      setLockedRemaining(Math.max(0, Number(data.locked_remaining) || (data.locked ? Number(data.cooldown_remaining) || 0 : 0)));

      if (data.expires_at) {
        const remaining = Math.ceil((new Date(data.expires_at).getTime() - Date.now()) / 1000);
        setExpirySeconds(remaining > 0 ? remaining : 0);
      } else if (data.is_expired) {
        setExpirySeconds(0);
      }
    } catch {
      // Status polling is informational; verification still works without it.
    }
  }, []);

  useEffect(() => {
    if (email) loadStatus(email);
  }, [email, loadStatus]);

  useEffect(() => {
    if (resendCooldown <= 0 && lockedRemaining <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      setLockedRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown, lockedRemaining]);

  // Refresh state once a lockout expires so the counter reset is reflected.
  useEffect(() => {
    if (lockedRemaining === 0 && resendCooldown === 0 && email) {
      loadStatus(email);
    }
    // Only run when transitioning out of a locked state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedRemaining]);

  useEffect(() => {
    if (expirySeconds === null || expirySeconds <= 0) return;
    const interval = setInterval(() => {
      setExpirySeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [expirySeconds]);

  useEffect(() => {
    if (email) {
      setTimeout(() => inputRefs.current[0]?.focus(), 120);
    }
  }, [email]);

  const clearOtp = () => {
    setOtpDigits(Array(OTP_LENGTH).fill(''));
    inputRefs.current[0]?.focus();
  };

  const handleVerify = useCallback(async (code: string) => {
    if (submitInFlight.current || isVerified || !email) return;
    if (!/^\d{6}$/.test(code)) {
      setError('Please enter all 6 digits of your verification code.');
      return;
    }

    submitInFlight.current = true;
    setIsLoading(true);
    setError('');
    setStatusMessage('');

    try {
      const response = await fetch(`${API_URL}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, otp: code }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.success) {
        const codeName = data.code || '';
        const message = data.message || 'Invalid or expired verification code. Please try again.';
        setError(message);
        if (codeName === 'max_attempts' || codeName === 'otp_expired' || codeName === 'otp_invalidated' || codeName === 'no_otp') {
          setExpirySeconds(0);
          setStatusMessage('Request a new verification code to continue.');
        }
        clearOtp();
        void loadStatus(email);
        return;
      }

      setIsVerified(true);
      setError('');
      sessionStorage.removeItem('pendingOtpEmail');
      toast.success('Email verified successfully!');

      // Persist auth state before redirecting to the intended destination.
      if (data.token && data.user) {
        localStorage.setItem('authToken', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        localStorage.setItem('user-auth-storage', JSON.stringify({
          state: { token: data.token, user: data.user, isAuthenticated: true, hasHydrated: true },
          version: 0,
        }));
        document.cookie = `token=${data.token};path=/;max-age=${7 * 24 * 60 * 60}`;
        login(data.user, data.token);
      }

      const redirectTo =
        localStorage.getItem('authRedirect') ||
        sessionStorage.getItem('authRedirect') ||
        '/dashboard';
      localStorage.removeItem('authRedirect');
      sessionStorage.removeItem('authRedirect');

      setTimeout(() => {
        window.location.href = redirectTo;
      }, 1800);
    } catch {
      setError('Unable to verify right now. Please check your connection and try again.');
      clearOtp();
    } finally {
      submitInFlight.current = false;
      setIsLoading(false);
    }
  }, [email, isVerified, loadStatus, login]);

  const handleOtpChange = (index: number, rawValue: string) => {
    if (isLoading || isVerified) return;
    const digits = rawValue.replace(/\D/g, '');
    setError('');

    if (!digits) {
      // Clearing a box (e.g. via delete) leaves it empty.
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }

    // Handle multi-character input / autofill / paste into any box.
    const next = [...otpDigits];
    digits.slice(0, OTP_LENGTH - index).split('').forEach((digit, offset) => {
      next[index + offset] = digit;
    });
    setOtpDigits(next);

    const nextIndex = Math.min(index + digits.length, OTP_LENGTH - 1);
    inputRefs.current[nextIndex]?.focus();

    if (next.every((digit) => digit !== '') && next.length === OTP_LENGTH) {
      void handleVerify(next.join(''));
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!digits) return;
    const next = Array(OTP_LENGTH).fill('');
    digits.split('').forEach((digit, i) => { next[i] = digit; });
    setOtpDigits(next);
    setError('');
    inputRefs.current[Math.min(digits.length, OTP_LENGTH - 1)]?.focus();
    if (digits.length === OTP_LENGTH) {
      void handleVerify(digits);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...otpDigits];
      if (next[index]) {
        next[index] = '';
        setOtpDigits(next);
      } else if (index > 0) {
        next[index - 1] = '';
        setOtpDigits(next);
        inputRefs.current[index - 1]?.focus();
      }
      setError('');
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleResend = async () => {
    if (!email || resendCooldown > 0 || lockedRemaining > 0 || isResending) return;
    setIsResending(true);
    setError('');
    setStatusMessage('');

    try {
      const response = await fetch(`${API_URL}/auth/resend-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.success) {
        const cooldown = Math.max(0, Number(data.cooldown_remaining) || Number(data.retry_after) || 0);
        if (data.locked) {
          setLockedRemaining(cooldown || 900);
        }
        if (cooldown > 0) {
          setResendCooldown(cooldown);
        }
        setError(data.message || 'Unable to resend the code right now. Please try again later.');
        return;
      }

      setResendCooldown(Math.max(0, Number(data.cooldown_remaining) || 30));
      setLockedRemaining(0);
      setExpirySeconds(300);
      clearOtp();
      setStatusMessage('A new 6-digit code has been sent to your email.');
      toast.success('New verification code sent!');
    } catch {
      setError('Unable to resend the code right now. Please check your connection and try again.');
    } finally {
      setIsResending(false);
    }
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (isVerified) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <Link href="/" className="inline-flex items-center justify-center">
              <Image src="/icons/iList-logo.png" alt="iList" width={128} height={42} className="h-10 w-auto object-contain" priority />
            </Link>
          </div>
          <div className="bg-white rounded-2xl shadow-xl p-8 text-center">
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <CheckCircle className="w-10 h-10 text-green-600" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Email Verified!</h1>
            <p className="text-gray-500 mb-6">
              Your email has been successfully verified and your iList account is ready.<br />
              Redirecting you to your dashboard...
            </p>
            <button
              onClick={() => { window.location.href = '/dashboard'; }}
              className="w-full py-3 bg-primary-600 text-white rounded-xl font-medium hover:bg-primary-700 transition-colors"
            >
              Continue to Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* iList Branding */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center justify-center">
            <Image src="/icons/iList-logo.png" alt="iList" width={128} height={42} className="h-10 w-auto object-contain" priority />
          </Link>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8">
          <button
            type="button"
            onClick={() => router.push('/')}
            className="flex items-center gap-2 text-gray-500 hover:text-gray-700 text-sm mb-5"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to home
          </button>

          <div className="text-center mb-6">
            <div className="w-16 h-16 bg-primary-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Mail className="w-8 h-8 text-primary-600" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Verify Your Email</h1>
            <p className="text-gray-500 text-sm leading-relaxed">
              Enter the 6-digit verification code sent to<br />
              <span className="font-semibold text-gray-800 break-all">{email || 'your email address'}</span>
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm mb-4 flex items-start gap-2">
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusMessage && !error && (
            <div className="p-3 bg-green-50 border border-green-200 text-green-700 rounded-xl text-sm mb-4 flex items-start gap-2">
              <CheckCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="flex justify-center gap-1.5 sm:gap-2.5 mb-5" onPaste={handlePaste}>
            {otpDigits.map((digit, index) => (
              <input
                key={index}
                ref={(el) => { inputRefs.current[index] = el; }}
                id={`otp-${index}`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                maxLength={1}
                value={digit}
                disabled={isLoading || isVerified}
                onChange={(e) => handleOtpChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                aria-label={`Digit ${index + 1} of 6`}
                className={`w-11 h-14 sm:w-12 sm:h-14 text-center text-xl sm:text-2xl font-bold border-2 rounded-xl transition-all focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 disabled:opacity-60 ${
                  error ? 'border-red-300 bg-red-50' : digit ? 'border-primary-500 bg-primary-50 text-gray-900' : 'border-gray-200 bg-white text-gray-900'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleVerify(otpDigits.join(''))}
            disabled={isLoading || otpDigits.join('').length !== OTP_LENGTH}
            className="w-full py-3 bg-primary-600 text-white rounded-xl font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Verifying...
              </>
            ) : (
              'Verify Email'
            )}
          </button>

          <div className="mt-5 text-center">
            {expirySeconds !== null && expirySeconds > 0 && (
              <p className="text-sm text-gray-500 mb-3">
                Code expires in <span className="font-semibold text-primary-600">{formatTime(expirySeconds)}</span>
              </p>
            )}
            {expirySeconds === 0 && !lockedRemaining && (
              <p className="text-sm text-amber-700 mb-3">Your code has expired. Please request a new one.</p>
            )}
            <button
              type="button"
              onClick={handleResend}
              disabled={isLoading || isResending || resendCooldown > 0 || lockedRemaining > 0 || !email}
              className="text-sm font-medium text-primary-600 hover:text-primary-700 disabled:text-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 mx-auto"
            >
              {isResending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending new code...
                </>
              ) : lockedRemaining > 0 ? (
                `Too many resends — try again in ${formatTime(lockedRemaining)}`
              ) : resendCooldown > 0 ? (
                `Resend code in ${resendCooldown}s`
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Resend verification code
                </>
              )}
            </button>
          </div>

          <div className="mt-6 p-4 bg-amber-50 rounded-xl">
            <div className="flex gap-2 text-amber-800">
              <ShieldCheck className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <p className="text-xs leading-relaxed">
                Didn&apos;t receive the code? Check your spam folder. Never share your verification code with anyone — the iList team will never ask for it.
              </p>
            </div>
          </div>
        </div>

        <div className="text-center mt-6">
          <button
            type="button"
            onClick={() => useUIStore.getState().toggleLoginModal()}
            className="flex items-center justify-center gap-2 text-sm text-gray-600 hover:text-primary-600"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to login
          </button>
        </div>
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
      </div>
    }>
      <VerifyPageContent />
    </Suspense>
  );
}
