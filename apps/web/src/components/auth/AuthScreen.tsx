import React, { useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../brand/BrandLogo';
import {
  COUNTRIES,
  Country,
  DEFAULT_COUNTRY,
  formatToE164,
} from '@messenger/shared';
import {
  ShieldCheck,
  ArrowRight,
  Lock,
  ChevronDown,
  Search,
  X,
  Smartphone,
  Eye,
  EyeOff,
  KeyRound,
  UserPlus,
  LogIn,
  CheckCircle2,
} from 'lucide-react';
import { getOrCreateRecaptchaVerifier, sendFirebaseOtp } from '../../lib/firebase';
import type { ConfirmationResult } from 'firebase/auth';

type AuthMode = 'LOGIN' | 'SIGNUP_PHONE' | 'SIGNUP_OTP' | 'FORGOT_PHONE' | 'FORGOT_OTP';

export const AuthScreen: React.FC = () => {
  const { loginWithPassword, registerWithPassword, resetPassword, verifyFirebaseToken, sendOtp } = useAuth();

  const [mode, setMode] = useState<AuthMode>('LOGIN');
  const [selectedCountry, setSelectedCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [nationalNumber, setNationalNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otp, setOtp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [firebaseConfirmation, setFirebaseConfirmation] = useState<ConfirmationResult | null>(null);

  // Country selector modal state
  const [isCountryModalOpen, setIsCountryModalOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');

  // Filter countries by name or dial code
  const filteredCountries = useMemo(() => {
    if (!countrySearch.trim()) return COUNTRIES;
    const query = countrySearch.toLowerCase().trim();
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.dialCode.includes(query) ||
        c.code.toLowerCase().includes(query)
    );
  }, [countrySearch]);

  const fullPhoneNumber = useMemo(() => {
    return formatToE164(selectedCountry.dialCode, nationalNumber);
  }, [selectedCountry.dialCode, nationalNumber]);

  const clearForm = () => {
    setError(null);
    setSuccessMessage(null);
    setPassword('');
    setConfirmPassword('');
    setOtp('');
    setDevOtp(null);
    setFirebaseConfirmation(null);
  };

  const handleModeChange = (newMode: AuthMode) => {
    clearForm();
    setMode(newMode);
  };

  // 1. Password Login Handler
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanDigits = nationalNumber.replace(/[^\d]/g, '');
    if (cleanDigits.length < 4) {
      setError('Please enter a valid phone number');
      return;
    }
    if (!password) {
      setError('Please enter your password');
      return;
    }

    setLoading(true);
    try {
      await loginWithPassword(fullPhoneNumber, password);
    } catch (err: any) {
      setError(err.message || 'Invalid phone number or password');
    } finally {
      setLoading(false);
    }
  };

  // 2. Request OTP for Signup
  const handleSendSignupOtp = async (e?: React.FormEvent, bypassFirebase = false) => {
    if (e) e.preventDefault();
    setError(null);

    const cleanDigits = nationalNumber.replace(/[^\d]/g, '');
    if (cleanDigits.length < 4) {
      setError('Please enter a valid phone number');
      return;
    }

    setLoading(true);
    try {
      if (!bypassFirebase) {
        // 1. Try Firebase Phone Auth (delivers SMS via Google global telecom network)
        try {
          const verifier = getOrCreateRecaptchaVerifier('recaptcha-container');
          const confirmation = await sendFirebaseOtp(fullPhoneNumber, verifier);
          setFirebaseConfirmation(confirmation);
          setMode('SIGNUP_OTP');
          return;
        } catch (fbErr: any) {
          console.warn('Firebase SMS attempt fell back to local OTP:', fbErr);
        }
      }

      // 2. Server OTP fallback
      const res = await sendOtp(fullPhoneNumber);
      if (res.devOtp) {
        setDevOtp(res.devOtp);
      }
      setMode('SIGNUP_OTP');
    } catch (err: any) {
      setError(err.message || 'Failed to send verification code');
    } finally {
      setLoading(false);
    }
  };

  // 3. Complete Signup with OTP and Password
  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit verification code');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      if (firebaseConfirmation) {
        const credential = await firebaseConfirmation.confirm(otp.trim());
        const idToken = await credential.user.getIdToken();
        await verifyFirebaseToken(idToken, fullPhoneNumber, password);
      } else {
        await registerWithPassword({
          phoneNumber: fullPhoneNumber,
          otp: otp.trim(),
          password,
          displayName: displayName.trim() || undefined,
        });
      }
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  // 4. Request OTP for Forgot Password
  const handleSendForgotOtp = async (e?: React.FormEvent, bypassFirebase = false) => {
    if (e) e.preventDefault();
    setError(null);

    const cleanDigits = nationalNumber.replace(/[^\d]/g, '');
    if (cleanDigits.length < 4) {
      setError('Please enter a valid phone number');
      return;
    }

    setLoading(true);
    try {
      if (!bypassFirebase) {
        // 1. Try Firebase Phone Auth
        try {
          const verifier = getOrCreateRecaptchaVerifier('recaptcha-container');
          const confirmation = await sendFirebaseOtp(fullPhoneNumber, verifier);
          setFirebaseConfirmation(confirmation);
          setMode('FORGOT_OTP');
          return;
        } catch (fbErr: any) {
          console.warn('Firebase SMS attempt fell back to local OTP:', fbErr);
        }
      }

      // 2. Server OTP fallback
      const res = await sendOtp(fullPhoneNumber, 'RESET_PASSWORD');
      if (res.devOtp) {
        setDevOtp(res.devOtp);
      }
      setMode('FORGOT_OTP');
    } catch (err: any) {
      setError(err.message || 'Failed to send reset code');
    } finally {
      setLoading(false);
    }
  };

  // 5. Submit Password Reset & Automatically Log In
  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit verification code');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      if (firebaseConfirmation) {
        const credential = await firebaseConfirmation.confirm(otp.trim());
        const idToken = await credential.user.getIdToken();
        await verifyFirebaseToken(idToken, fullPhoneNumber, password);
      } else {
        await resetPassword(fullPhoneNumber, otp.trim(), password);
        await loginWithPassword(fullPhoneNumber, password);
      }
    } catch (err: any) {
      setError(err.message || 'Password reset failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-wa-bg-panel flex flex-col items-center justify-center p-4 select-none relative overflow-hidden">
      {/* Background WhatsApp Accent Glow */}
      <div className="w-full max-w-md bg-wa-bg-header border border-wa-border rounded-2xl p-8 shadow-2xl relative z-10">
        <div className="text-center mb-6">
          <BrandLogo variant="stacked" size={56} showTagline={true} />
        </div>

        {/* Hidden reCAPTCHA anchor for Firebase Phone Auth */}
        <div id="recaptcha-container"></div>

        {/* Global Notifications */}
        {error && (
          <div className="mb-5 p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-lg text-sm text-center">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="mb-5 p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-lg text-sm text-center flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {devOtp && (
          <div className="mb-5 p-3 bg-wa-green/20 border border-wa-green/40 rounded-xl flex items-center justify-between gap-3 shadow-lg">
            <div className="text-left">
              <span className="block text-[11px] text-wa-green font-semibold uppercase tracking-wider">
                Demo Verification Code
              </span>
              <strong className="font-mono text-base font-bold tracking-widest text-white">{devOtp}</strong>
            </div>
            <button
              type="button"
              onClick={() => setOtp(devOtp)}
              className="text-xs bg-wa-green hover:bg-wa-green-dark text-white font-semibold px-3 py-1.5 rounded-lg shadow transition-all cursor-pointer"
            >
              Autofill Code
            </button>
          </div>
        )}

        {/* ===================== MODE 1: LOGIN ===================== */}
        {mode === 'LOGIN' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="text-center mb-2">
              <h2 className="text-base font-semibold text-wa-text-primary">Sign In to Your Account</h2>
              <p className="text-xs text-wa-text-secondary mt-0.5">Enter your phone number and password</p>
            </div>

            {/* Country Selector */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1.5">
                Country / Region
              </label>
              <button
                type="button"
                onClick={() => {
                  setCountrySearch('');
                  setIsCountryModalOpen(true);
                }}
                className="w-full bg-wa-bg-active border border-wa-border hover:border-wa-green rounded-lg px-3.5 py-2.5 text-left flex items-center justify-between transition-colors group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-lg shrink-0">{selectedCountry.flag}</span>
                  <span className="text-wa-text-primary text-sm font-medium truncate">
                    {selectedCountry.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-wa-text-secondary group-hover:text-wa-green shrink-0">
                  <span className="text-sm font-mono text-wa-green">{selectedCountry.dialCode}</span>
                  <ChevronDown className="w-4 h-4" />
                </div>
              </button>
            </div>

            {/* Phone Number */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1.5">
                Phone Number
              </label>
              <div className="flex items-center bg-wa-bg-active border border-wa-border focus-within:border-wa-green rounded-lg overflow-hidden transition-colors">
                <div className="px-3 py-2.5 text-sm font-mono font-medium text-wa-green border-r border-wa-border select-none bg-wa-bg-header/50 shrink-0">
                  {selectedCountry.dialCode}
                </div>
                <input
                  type="tel"
                  value={nationalNumber}
                  onChange={(e) => setNationalNumber(e.target.value)}
                  placeholder={selectedCountry.format || '1234567890'}
                  required
                  autoFocus
                  className="w-full bg-transparent px-3.5 py-2.5 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none font-mono"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => handleModeChange('FORGOT_PHONE')}
                  className="text-xs text-wa-green hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className="w-full bg-wa-bg-active border border-wa-border focus:border-wa-green rounded-lg px-3.5 py-2.5 pr-10 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-wa-text-secondary hover:text-wa-text-primary"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading || nationalNumber.trim().length < 4 || !password}
              className="w-full py-3 mt-2 bg-wa-green hover:bg-wa-green-dark text-white font-medium rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {loading ? (
                'Signing in...'
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Sign In</span>
                </>
              )}
            </button>

            {/* Switch to Signup */}
            <div className="pt-3 text-center">
              <p className="text-xs text-wa-text-secondary">
                Don't have an account?{' '}
                <button
                  type="button"
                  onClick={() => handleModeChange('SIGNUP_PHONE')}
                  className="text-wa-green hover:underline font-medium inline-flex items-center gap-1 ml-1"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Sign up
                </button>
              </p>
            </div>
          </form>
        )}

        {/* ===================== MODE 2: SIGNUP PHONE ===================== */}
        {mode === 'SIGNUP_PHONE' && (
          <form onSubmit={handleSendSignupOtp} className="space-y-4">
            <div className="text-center mb-2">
              <h2 className="text-base font-semibold text-wa-text-primary">Create an Account</h2>
              <p className="text-xs text-wa-text-secondary mt-0.5">We will send a verification code to your number</p>
            </div>

            {/* Country Selector */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1.5">
                Country / Region
              </label>
              <button
                type="button"
                onClick={() => {
                  setCountrySearch('');
                  setIsCountryModalOpen(true);
                }}
                className="w-full bg-wa-bg-active border border-wa-border hover:border-wa-green rounded-lg px-3.5 py-2.5 text-left flex items-center justify-between transition-colors group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-lg shrink-0">{selectedCountry.flag}</span>
                  <span className="text-wa-text-primary text-sm font-medium truncate">
                    {selectedCountry.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-wa-text-secondary group-hover:text-wa-green shrink-0">
                  <span className="text-sm font-mono text-wa-green">{selectedCountry.dialCode}</span>
                  <ChevronDown className="w-4 h-4" />
                </div>
              </button>
            </div>

            {/* Phone Number */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1.5">
                Phone Number
              </label>
              <div className="flex items-center bg-wa-bg-active border border-wa-border focus-within:border-wa-green rounded-lg overflow-hidden transition-colors">
                <div className="px-3 py-2.5 text-sm font-mono font-medium text-wa-green border-r border-wa-border select-none bg-wa-bg-header/50 shrink-0">
                  {selectedCountry.dialCode}
                </div>
                <input
                  type="tel"
                  value={nationalNumber}
                  onChange={(e) => setNationalNumber(e.target.value)}
                  placeholder={selectedCountry.format || '1234567890'}
                  required
                  autoFocus
                  className="w-full bg-transparent px-3.5 py-2.5 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none font-mono"
                />
              </div>
              <p className="text-xs text-wa-text-secondary mt-1.5 flex items-center gap-1">
                <Smartphone className="w-3.5 h-3.5" />
                <span>You'll receive an SMS code to verify your phone number</span>
              </p>
            </div>

            <button
              type="submit"
              disabled={loading || nationalNumber.trim().length < 4}
              className="w-full py-3 bg-wa-green hover:bg-wa-green-dark text-white font-medium rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {loading ? (
                'Sending code...'
              ) : (
                <>
                  <span>Send Verification Code</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSendSignupOtp(undefined, true)}
              disabled={loading || nationalNumber.trim().length < 4}
              className="w-full py-2 bg-wa-bg-active/60 hover:bg-wa-bg-active text-wa-green border border-wa-green/30 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <span>⚡ Get Instant Test Code (Show On Screen)</span>
            </button>

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => handleModeChange('LOGIN')}
                className="text-xs text-wa-text-secondary hover:text-wa-green"
              >
                Already have an account? <strong className="text-wa-green">Sign In</strong>
              </button>
            </div>
          </form>
        )}

        {/* ===================== MODE 3: SIGNUP OTP & PASSWORD ===================== */}
        {mode === 'SIGNUP_OTP' && (
          <form onSubmit={handleSignupSubmit} className="space-y-4">
            <div className="text-center mb-2">
              <p className="text-xs text-wa-text-secondary">Verifying phone number</p>
              <p className="text-sm font-bold font-mono text-wa-green mt-0.5">{fullPhoneNumber}</p>
            </div>

            {/* 6-Digit OTP */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1 text-center">
                6-Digit Verification Code
              </label>
              <input
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="------"
                required
                autoFocus
                className="w-full bg-wa-bg-active border border-wa-border rounded-lg px-3 py-2 text-center text-xl tracking-[0.3em] text-wa-text-primary placeholder-wa-text-secondary font-mono focus:outline-none focus:border-wa-green transition-colors"
              />
            </div>

            {/* Display Name */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1">
                Your Name <span className="text-wa-text-secondary font-normal normal-case">(optional)</span>
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Alex Carter"
                className="w-full bg-wa-bg-active border border-wa-border focus:border-wa-green rounded-lg px-3 py-2 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none"
              />
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1">
                Create Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  required
                  className="w-full bg-wa-bg-active border border-wa-border focus:border-wa-green rounded-lg px-3 py-2 pr-10 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-wa-text-secondary hover:text-wa-text-primary"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1">
                Confirm Password
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  required
                  className="w-full bg-wa-bg-active border border-wa-border focus:border-wa-green rounded-lg px-3 py-2 pr-10 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-wa-text-secondary hover:text-wa-text-primary"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || otp.length !== 6 || password.length < 6 || !confirmPassword}
              className="w-full py-3 bg-wa-green hover:bg-wa-green-dark text-white font-medium rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {loading ? (
                'Creating Account...'
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Create Account & Sign In</span>
                </>
              )}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setMode('SIGNUP_PHONE')}
                className="text-xs text-wa-text-secondary hover:text-wa-green"
              >
                Wrong number? Change phone number
              </button>
            </div>
          </form>
        )}

        {/* ===================== MODE 4: FORGOT PASSWORD PHONE ===================== */}
        {mode === 'FORGOT_PHONE' && (
          <form onSubmit={handleSendForgotOtp} className="space-y-4">
            <div className="text-center mb-2">
              <h2 className="text-base font-semibold text-wa-text-primary">Reset Your Password</h2>
              <p className="text-xs text-wa-text-secondary mt-0.5">Enter your phone number to receive a reset code</p>
            </div>

            {/* Country Selector */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1.5">
                Country / Region
              </label>
              <button
                type="button"
                onClick={() => {
                  setCountrySearch('');
                  setIsCountryModalOpen(true);
                }}
                className="w-full bg-wa-bg-active border border-wa-border hover:border-wa-green rounded-lg px-3.5 py-2.5 text-left flex items-center justify-between transition-colors group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-lg shrink-0">{selectedCountry.flag}</span>
                  <span className="text-wa-text-primary text-sm font-medium truncate">
                    {selectedCountry.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-wa-text-secondary group-hover:text-wa-green shrink-0">
                  <span className="text-sm font-mono text-wa-green">{selectedCountry.dialCode}</span>
                  <ChevronDown className="w-4 h-4" />
                </div>
              </button>
            </div>

            {/* Phone Number */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1.5">
                Phone Number
              </label>
              <div className="flex items-center bg-wa-bg-active border border-wa-border focus-within:border-wa-green rounded-lg overflow-hidden transition-colors">
                <div className="px-3 py-2.5 text-sm font-mono font-medium text-wa-green border-r border-wa-border select-none bg-wa-bg-header/50 shrink-0">
                  {selectedCountry.dialCode}
                </div>
                <input
                  type="tel"
                  value={nationalNumber}
                  onChange={(e) => setNationalNumber(e.target.value)}
                  placeholder={selectedCountry.format || '1234567890'}
                  required
                  autoFocus
                  className="w-full bg-transparent px-3.5 py-2.5 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || nationalNumber.trim().length < 4}
              className="w-full py-3 bg-wa-green hover:bg-wa-green-dark text-white font-medium rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {loading ? (
                'Sending code...'
              ) : (
                <>
                  <span>Send Reset Code</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSendForgotOtp(undefined, true)}
              disabled={loading || nationalNumber.trim().length < 4}
              className="w-full py-2 bg-wa-bg-active/60 hover:bg-wa-bg-active text-wa-green border border-wa-green/30 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <span>⚡ Get Instant Test Code (Show On Screen)</span>
            </button>

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => handleModeChange('LOGIN')}
                className="text-xs text-wa-text-secondary hover:text-wa-green"
              >
                Remember your password? <strong className="text-wa-green">Sign In</strong>
              </button>
            </div>
          </form>
        )}

        {/* ===================== MODE 5: FORGOT OTP & NEW PASSWORD ===================== */}
        {mode === 'FORGOT_OTP' && (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div className="text-center mb-2">
              <h2 className="text-base font-semibold text-wa-text-primary">Set New Password</h2>
              <p className="text-xs text-wa-text-secondary mt-0.5">
                Verification code sent to <span className="font-mono text-wa-green">{fullPhoneNumber}</span>
              </p>
            </div>

            {/* 6-Digit OTP */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1 text-center">
                6-Digit Verification Code
              </label>
              <input
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="------"
                required
                autoFocus
                className="w-full bg-wa-bg-active border border-wa-border rounded-lg px-3 py-2 text-center text-xl tracking-[0.3em] text-wa-text-primary placeholder-wa-text-secondary font-mono focus:outline-none focus:border-wa-green transition-colors"
              />
            </div>

            {/* New Password */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1">
                New Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  required
                  className="w-full bg-wa-bg-active border border-wa-border focus:border-wa-green rounded-lg px-3 py-2 pr-10 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-wa-text-secondary hover:text-wa-text-primary"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm New Password */}
            <div>
              <label className="block text-xs font-semibold text-wa-text-secondary uppercase tracking-wider mb-1">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  required
                  className="w-full bg-wa-bg-active border border-wa-border focus:border-wa-green rounded-lg px-3 py-2 pr-10 text-wa-text-primary placeholder-wa-text-secondary text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-wa-text-secondary hover:text-wa-text-primary"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || otp.length !== 6 || password.length < 6 || !confirmPassword}
              className="w-full py-3 bg-wa-green hover:bg-wa-green-dark text-white font-medium rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {loading ? (
                'Resetting...'
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Reset Password & Sign In</span>
                </>
              )}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setMode('FORGOT_PHONE')}
                className="text-xs text-wa-text-secondary hover:text-wa-green"
              >
                Change phone number
              </button>
            </div>
          </form>
        )}

        {/* Security Footer */}
        <div className="mt-6 pt-5 border-t border-wa-border text-center flex items-center justify-center gap-2 text-xs text-wa-text-secondary">
          <Lock className="w-3.5 h-3.5 text-wa-text-secondary" />
          <span>End-to-end encrypted messaging</span>
        </div>
      </div>

      {/* Country Selection Modal */}
      {isCountryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-wa-bg-header border border-wa-border rounded-2xl shadow-2xl flex flex-col max-h-[80vh] overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-wa-border flex items-center justify-between">
              <h3 className="text-base font-semibold text-wa-text-primary">Choose a country</h3>
              <button
                onClick={() => setIsCountryModalOpen(false)}
                className="p-1.5 text-wa-text-secondary hover:text-white rounded-lg hover:bg-wa-bg-active transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-3 border-b border-wa-border">
              <div className="flex items-center gap-2 bg-wa-bg-active rounded-lg px-3 py-2 text-sm">
                <Search className="w-4 h-4 text-wa-text-secondary shrink-0" />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Search country or code..."
                  autoFocus
                  className="w-full bg-transparent text-wa-text-primary placeholder-wa-text-secondary focus:outline-none"
                />
                {countrySearch && (
                  <button onClick={() => setCountrySearch('')} className="text-wa-text-secondary hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Country List */}
            <div className="flex-1 overflow-y-auto divide-y divide-wa-border/50">
              {filteredCountries.length === 0 ? (
                <div className="p-8 text-center text-sm text-wa-text-secondary">
                  No countries found matching "{countrySearch}"
                </div>
              ) : (
                filteredCountries.map((c) => {
                  const isSelected = selectedCountry.code === c.code;
                  return (
                    <button
                      key={c.code}
                      onClick={() => {
                        setSelectedCountry(c);
                        setIsCountryModalOpen(false);
                      }}
                      className={`w-full px-4 py-3 flex items-center justify-between text-left transition-colors hover:bg-wa-bg-active ${
                        isSelected ? 'bg-wa-bg-active/70 text-wa-green' : 'text-wa-text-primary'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-xl">{c.flag}</span>
                        <span className="text-sm font-medium">{c.name}</span>
                      </div>
                      <span className="text-sm font-mono text-wa-green font-medium">
                        {c.dialCode}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
