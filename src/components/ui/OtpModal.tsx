'use client';

import { useState, useRef, useEffect, KeyboardEvent, ClipboardEvent, ChangeEvent } from 'react';
import { X, Phone, Mail, RefreshCw, CheckCircle, AlertCircle } from 'lucide-react';
import { API_URL } from '@/lib/config';

interface OtpModalProps {
  isOpen: boolean;
  onClose: () => void;
  phone?: string;
  email?: string;
  onVerified: (data?: { token: string; user: any }) => void;
}

export default function OtpModal({ isOpen, onClose, phone = '', email = '', onVerified }: OtpModalProps) {
  const isEmailVerification = !!email;
  const targetValue = email || phone;
  const [otp, setOtp] = useState<string[]>(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [resendTimer, setResendTimer] = useState(30);
  const [resending, setResending] = useState(false);
  
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRefs.current[0]?.focus(), 100);
      setResendTimer(30);
      setError('');
      setSuccess(false);
      setOtp(['', '', '', '', '', '']);
    }
  }, [isOpen]);

  useEffect(() => {
    if (resendTimer > 0 && isOpen) {
      const timer = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendTimer, isOpen]);

  const handleChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;
    
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);
    setError('');

    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    if (newOtp.every(digit => digit !== '') && newOtp.join('').length === 6) {
      verifyOtp(newOtp.join(''));
    }
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    
    if (pastedData.length === 6) {
      const newOtp = pastedData.split('');
      setOtp(newOtp);
      verifyOtp(pastedData);
    }
  };

  const verifyOtp = async (code: string) => {
    setLoading(true);
    setError('');

    try {
      if (!isEmailVerification) {
        throw new Error('Phone OTP verification is not supported in local Laravel auth mode.');
      }

      const response = await fetch(`${API_URL}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ email: targetValue, otp: code }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data?.success) {
        throw new Error(data?.message || 'Invalid code. Please try again.');
      }

      setSuccess(true);
      setTimeout(() => {
        onVerified({ token: data.token, user: data.user });
      }, 500);
    } catch (err: any) {
      setError(err?.message || 'Invalid code. Please try again.');
      setOtp(['', '', '', '', '', '']);
      inputRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const resendOtp = async () => {
    if (resendTimer > 0 || resending) return;
    
    setResending(true);
    setError('');

    try {
      if (!isEmailVerification) {
        throw new Error('Phone OTP resend is not supported in local Laravel auth mode.');
      }

      const response = await fetch(`${API_URL}/auth/resend-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ email: targetValue }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data?.success) {
        throw new Error(data?.message || 'Failed to resend code. Please try again.');
      }

      setResendTimer(data?.cooldown_remaining || data?.retry_after || 60);
      setOtp(['', '', '', '', '', '']);
      inputRefs.current[0]?.focus();
    } catch (err: any) {
      setError(err?.message || 'Failed to resend code. Please try again.');
    } finally {
      setResending(false);
    }
  };

  const handleVerifyClick = () => {
    const code = otp.join('');
    if (code.length !== 6) {
      setError('Please enter the complete 6-digit code');
      return;
    }
    verifyOtp(code);
  };

  if (!isOpen) return null;

  const formatTarget = (value: string) => {
    if (isEmailVerification) return value;
    if (value.startsWith('+234')) {
      return +234   ;
    }
    return value;
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in duration-200">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 hover:bg-gray-100 rounded-full transition-colors"
        >
          <X className="w-5 h-5 text-gray-500" />
        </button>

        <div className="text-center mb-6">
          <div className="w-16 h-16 bg-primary-100 rounded-full flex items-center justify-center mx-auto mb-4">
            {isEmailVerification ? <Mail className="w-8 h-8 text-primary-600" /> : <Phone className="w-8 h-8 text-primary-600" />}
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Verify Your {isEmailVerification ? 'Email' : 'Phone'}</h2>
          <p className="text-gray-500 text-sm">
            We sent a 6-digit code to<br />
            <span className="font-semibold text-gray-700">{formatTarget(targetValue)}</span>
          </p>
        </div>

        <div className="flex justify-center gap-2 mb-6">
          {otp.map((digit, index) => (
            <input
              key={index}
              ref={(el) => { inputRefs.current[index] = el; }}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              onChange={(e: ChangeEvent<HTMLInputElement>) => handleChange(index, e.target.value)}
              onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => handleKeyDown(index, e)}
              onPaste={handlePaste}
              disabled={loading || success}
              className={`w-12 h-14 text-center text-xl font-bold border-2 rounded-xl transition-all focus:outline-none focus:ring-2 focus:ring-primary-500 ${error ? 'border-red-300 bg-red-50' : success ? 'border-green-400 bg-green-50' : digit ? 'border-primary-500 bg-primary-50' : 'border-gray-200 hover:border-gray-300'}`}
            />
          ))}
        </div>

        {error && (
          <div className="flex items-center gap-2 text-red-600 text-sm mb-4 justify-center">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        {success && (
          <div className="flex items-center gap-2 text-green-600 text-sm mb-4 justify-center">
            <CheckCircle className="w-4 h-4" />
            Verified successfully!
          </div>
        )}

        <button
          onClick={handleVerifyClick}
          disabled={loading || success || otp.some(d => !d)}
          className="w-full py-3 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <RefreshCw className="w-5 h-5 animate-spin" />
              Verifying...
            </>
          ) : success ? (
            <>
              <CheckCircle className="w-5 h-5" />
              Verified!
            </>
          ) : (
            'Verify Code'
          )}
        </button>

        <div className="mt-4 text-center">
          <p className="text-sm text-gray-500">
            Didn&apos;t receive the code?{' '}
            {resendTimer > 0 ? (
              <span className="text-gray-400">Resend in {resendTimer}s</span>
            ) : (
              <button
                onClick={resendOtp}
                disabled={resending}
                className="text-primary-600 hover:text-primary-700 font-semibold disabled:opacity-50"
              >
                {resending ? 'Sending...' : 'Resend Code'}
              </button>
            )}
          </p>
        </div>

        <p className="mt-4 text-xs text-gray-400 text-center">
          By verifying, you agree to receive SMS notifications from iList
        </p>
      </div>
    </div>
  );
}