'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Eye, EyeOff, Mail, Lock, User, AlertCircle } from 'lucide-react';
import { useUIStore } from '@/lib/store';
import toast from 'react-hot-toast';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

interface RegisterFormData {
  name: string;
  email: string;
  password: string;
  password_confirmation: string;
}

interface FormErrors {
  name?: string;
  email?: string;
  password?: string;
  password_confirmation?: string;
}

const getFriendlyError = (errors: any, field: keyof FormErrors): string => {
  if (!errors || !errors[field]) return '';
  
  const fieldErrors = errors[field];
  const error = Array.isArray(fieldErrors) ? fieldErrors[0] : fieldErrors;
  
  if (!error) return '';

  if (field === 'email') {
    if (error.includes('already') || error.includes('taken')) {
      return 'This email is already registered. Try logging in instead.';
    }
    if (error.includes('valid') || error.includes('format')) {
      return 'Please enter a valid email address';
    }
    if (error.includes('required')) {
      return 'Email is required';
    }
  }
  
  if (field === 'name') {
    if (error.includes('required')) {
      return 'Full name is required';
    }
    if (error.includes('max')) {
      return 'Name is too long';
    }
  }
  
  if (field === 'password') {
    if (error.includes('min') || error.includes('at least')) {
      return 'Password must be at least 8 characters';
    }
    if (error.includes('mixed') || error.includes('uppercase') || error.includes('lowercase')) {
      return 'Password needs uppercase and lowercase letters';
    }
    if (error.includes('numbers') || error.includes('number')) {
      return 'Password must contain at least one number';
    }
    if (error.includes('confirmed') || error.includes('match')) {
      return 'Passwords do not match';
    }
    if (error.includes('required')) {
      return 'Password is required';
    }
  }
  
  if (field === 'password_confirmation') {
    if (error.includes('confirmed') || error.includes('match')) {
      return 'Passwords do not match';
    }
  }
  
  return error;
};

const hasAnyError = (errors: FormErrors): boolean => {
  return !!(errors.name || errors.email || errors.password || errors.password_confirmation);
};

export default function RegisterPage() {
  const router = useRouter();
  const searchParams = useMemo(() => typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams(), []);
  const urlRedirect = searchParams.get('redirect') || '/dashboard';
  
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [referralCode, setReferralCode] = useState<string>('');

  const [formData, setFormData] = useState<RegisterFormData>({
    name: '',
    email: '',
    password: '',
    password_confirmation: '',
  });
  const [formErrors, setFormErrors] = useState<FormErrors>({});

  useEffect(() => {
    const ref = searchParams.get('ref');
    if (ref) {
      setReferralCode(ref);
    }
    if (typeof window !== 'undefined' && urlRedirect) {
      localStorage.setItem('authRedirect', urlRedirect);
      sessionStorage.setItem('authRedirect', urlRedirect);
    }
  }, [searchParams, urlRedirect]);
  
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    
    setFormErrors({});
    
    if (!formData.name.trim()) {
      setFormErrors({ name: 'Full name is required' });
      toast.error('Please fill in all required fields');
      return;
    }
    
    if (!formData.email.trim()) {
      setFormErrors({ email: 'Email is required' });
      toast.error('Please fill in all required fields');
      return;
    }
    
    if (!formData.password) {
      setFormErrors({ password: 'Password is required' });
      toast.error('Please fill in all required fields');
      return;
    }
    
    // Password strength validation (must match backend)
    if (formData.password.length < 8) {
      setFormErrors({ password: 'Password must be at least 8 characters' });
      toast.error('Password must be at least 8 characters with uppercase and numbers');
      return;
    }
    
    if (!/[A-Z]/.test(formData.password)) {
      setFormErrors({ password: 'Password must contain at least one uppercase letter' });
      toast.error('Password must be at least 8 characters with uppercase and numbers');
      return;
    }
    
    if (!/[0-9]/.test(formData.password)) {
      setFormErrors({ password: 'Password must contain at least one number' });
      toast.error('Password must be at least 8 characters with uppercase and numbers');
      return;
    }
    
    if (formData.password !== formData.password_confirmation) {
      setFormErrors({ password_confirmation: 'Passwords do not match' });
      toast.error('Passwords do not match');
      return;
    }
    
    setIsLoading(true);
    
    try {
      const registrationData = {
        ...formData,
        ...(referralCode && { referral_code: referralCode }),
      };
      
      const response = await fetch(`${API_URL}/auth/register-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(registrationData),
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        // Handle email already registered
        if (response.status === 409 || data.code === 'email_exists') {
          setFormErrors({ email: 'Email is already registered' });
          toast.error('Email is already registered. Please login or verify your email.');
          return;
        }
        
        if (data.errors) {
          const friendlyErrors: FormErrors = {
            name: getFriendlyError(data.errors, 'name'),
            email: getFriendlyError(data.errors, 'email'),
            password: getFriendlyError(data.errors, 'password'),
            password_confirmation: getFriendlyError(data.errors, 'password_confirmation'),
          };
          setFormErrors(friendlyErrors);
          
          if (hasAnyError(friendlyErrors)) {
            toast.error('Please fix the errors below');
          }
        } else {
          toast.error(data.message || 'Registration failed. Please try again.');
        }
        return;
      }
      
      setFormErrors({});
      sessionStorage.setItem('pendingOtpEmail', formData.email);
      toast.success('Account created! Check your email for your 6-digit verification code.');
      window.location.href = `/auth/verify?email=${encodeURIComponent(formData.email)}`;
    } catch (error) {
      console.error('Registration error:', error);
      toast.error('An error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-primary-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="w-12 h-12 bg-primary-600 rounded-xl flex items-center justify-center">
              <span className="text-2xl font-bold text-white">C</span>
            </div>
            <span className="text-2xl font-bold text-dark">Classified</span>
          </Link>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-8">
              <h1 className="text-2xl font-bold text-center text-dark mb-2">Create Account</h1>
              <p className="text-gray-500 text-center mb-6">Join our marketplace today</p>

              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
                  <div className="relative">
                    <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => {
                        setFormData({ ...formData, name: e.target.value });
                        if (formErrors.name) setFormErrors({ ...formErrors, name: undefined });
                      }}
                      className={`w-full pl-11 pr-4 py-3.5 border-2 rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-transparent text-base font-medium text-gray-900 placeholder-gray-400 ${
                        formErrors.name ? 'border-red-500 bg-red-50' : 'border-gray-200 bg-white'
                      }`}
                      placeholder="John Doe"
                      required
                    />
                  </div>
                  {formErrors.name && (
                    <p className="text-red-500 text-sm mt-1 flex items-center gap-1">
                      <AlertCircle className="w-4 h-4" />
                      {formErrors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => {
                        setFormData({ ...formData, email: e.target.value });
                        if (formErrors.email) setFormErrors({ ...formErrors, email: undefined });
                      }}
                      className={`w-full pl-11 pr-4 py-3.5 border-2 rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-transparent text-base font-medium text-gray-900 placeholder-gray-400 ${
                        formErrors.email ? 'border-red-500 bg-red-50' : 'border-gray-200 bg-white'
                      }`}
                      placeholder="john@example.com"
                      required
                    />
                  </div>
                  {formErrors.email && (
                    <p className="text-red-500 text-sm mt-1 flex items-center gap-1">
                      <AlertCircle className="w-4 h-4" />
                      {formErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={formData.password}
                      onChange={(e) => {
                        setFormData({ ...formData, password: e.target.value });
                        if (formErrors.password) setFormErrors({ ...formErrors, password: undefined });
                      }}
                      className={`w-full pl-11 pr-12 py-3.5 border-2 rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-transparent text-base font-medium text-gray-900 placeholder-gray-400 ${
                        formErrors.password ? 'border-red-500 bg-red-50' : 'border-gray-200 bg-white'
                      }`}
                      placeholder="Min 8 chars, uppercase, lowercase, number"
                      required
                      minLength={8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {formErrors.password ? (
                    <p className="text-red-500 text-sm mt-1 flex items-center gap-1">
                      <AlertCircle className="w-4 h-4" />
                      {formErrors.password}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-500 mt-1">Must contain: uppercase, lowercase, and number</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Confirm Password</label>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={formData.password_confirmation}
                      onChange={(e) => {
                        setFormData({ ...formData, password_confirmation: e.target.value });
                        if (formErrors.password_confirmation) setFormErrors({ ...formErrors, password_confirmation: undefined });
                      }}
                      className={`w-full pl-11 pr-12 py-3.5 border-2 rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-transparent text-base font-medium text-gray-900 placeholder-gray-400 ${
                        formErrors.password_confirmation ? 'border-red-500 bg-red-50' : 'border-gray-200 bg-white'
                      }`}
                      placeholder="••••••••"
                      required
                      minLength={8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {formErrors.password_confirmation && (
                    <p className="text-red-500 text-sm mt-1 flex items-center gap-1">
                      <AlertCircle className="w-4 h-4" />
                      {formErrors.password_confirmation}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 bg-primary-600 text-white rounded-xl font-medium hover:bg-primary-700 transition-colors disabled:opacity-50"
                >
                  {isLoading ? 'Creating Account...' : 'Create Account'}
                </button>
              </form>

              <p className="text-center text-gray-500 text-sm mt-6">
                Already have an account?{' '}
                <button
                onClick={() => useUIStore.getState().toggleLoginModal()}
                className="text-primary-600 font-medium hover:underline"
              >
                Sign in
              </button>
              </p>
        </div>

        <p className="text-center text-gray-500 text-sm mt-6">
          By creating an account, you agree to our{' '}
          <Link href="#" className="text-primary-600 hover:underline">Terms of Service</Link>
          {' '}and{' '}
          <Link href="#" className="text-primary-600 hover:underline">Privacy Policy</Link>
        </p>
      </div>
    </div>
  );
}
