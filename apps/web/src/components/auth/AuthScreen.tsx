import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Phone, ShieldCheck, ArrowRight, Lock } from 'lucide-react';

export const AuthScreen: React.FC = () => {
  const { sendOtp, verifyOtp } = useAuth();
  const [phoneNumber, setPhoneNumber] = useState('+1');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await sendOtp(phoneNumber);
      setStep('OTP');
      setCooldown(res.cooldownSeconds);
      if (res.devOtp) {
        setDevOtpHint(res.devOtp);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to send verification code');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await verifyOtp(phoneNumber, otp);
    } catch (err: any) {
      setError(err.message || 'Invalid verification code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#111b21] flex flex-col items-center justify-center p-4 select-none">
      <div className="w-full max-w-md bg-[#202c33] border border-[#222e35] rounded-2xl p-8 shadow-2xl">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-[#00a884] text-white mb-4 shadow-lg shadow-[#00a884]/30">
            <Phone className="w-8 h-8 fill-white text-white" />
          </div>
          <h1 className="text-2xl font-medium text-[#e9edef] tracking-tight">WhatsApp Web</h1>
          <p className="text-[#8696a0] text-sm mt-1">Simple, reliable, private messaging and calling</p>
        </div>

        {error && (
          <div className="mb-6 p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-lg text-sm text-center">
            {error}
          </div>
        )}

        {step === 'PHONE' ? (
          <form onSubmit={handleSendOtp} className="space-y-5">
            <div>
              <label className="block text-xs font-medium text-[#8696a0] uppercase tracking-wider mb-2">
                Phone Number
              </label>
              <div className="relative">
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+1234567890"
                  required
                  className="w-full bg-[#2a3942] border border-[#222e35] rounded-lg px-4 py-3 text-[#e9edef] placeholder-[#8696a0] text-base focus:outline-none focus:border-[#00a884] transition-colors"
                />
              </div>
              <p className="text-xs text-[#8696a0] mt-1.5">
                Include country code (e.g. +1 for US, +91 for India)
              </p>
            </div>

            <button
              type="submit"
              disabled={loading || phoneNumber.length < 5}
              className="w-full py-3 bg-[#00a884] hover:bg-[#02906f] text-white font-medium rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {loading ? (
                'Connecting...'
              ) : (
                <>
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            <div>
              <label className="block text-xs font-medium text-[#8696a0] uppercase tracking-wider mb-2">
                6-Digit Verification Code
              </label>
              <input
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="123456"
                required
                className="w-full bg-[#2a3942] border border-[#222e35] rounded-lg px-4 py-3 text-center text-2xl tracking-[0.5em] text-[#e9edef] placeholder-[#8696a0] font-mono focus:outline-none focus:border-[#00a884] transition-colors"
              />
              {devOtpHint && (
                <div className="mt-2 text-center">
                  <span className="text-xs text-[#00a884] bg-[#00a884]/10 border border-[#00a884]/20 px-2.5 py-1 rounded-full">
                    Dev Code: <strong>{devOtpHint}</strong>
                  </span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="w-full py-3 bg-[#00a884] hover:bg-[#02906f] text-white font-medium rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {loading ? (
                'Verifying...'
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5" />
                  <span>Verify & Log In</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('PHONE');
                setOtp('');
              }}
              className="w-full text-xs text-[#8696a0] hover:text-[#00a884] text-center"
            >
              Change Phone Number
            </button>
          </form>
        )}

        <div className="mt-8 pt-6 border-t border-[#222e35] text-center flex items-center justify-center gap-2 text-xs text-[#8696a0]">
          <Lock className="w-3.5 h-3.5 text-[#8696a0]" />
          <span>End-to-end encrypted messaging</span>
        </div>
      </div>
    </div>
  );
};
