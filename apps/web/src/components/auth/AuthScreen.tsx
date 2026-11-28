import React, { useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo, APP_NAME } from '../brand/BrandLogo';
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
} from 'lucide-react';

export const AuthScreen: React.FC = () => {
  const { sendOtp, verifyOtp } = useAuth();
  const [selectedCountry, setSelectedCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [nationalNumber, setNationalNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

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

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanDigits = nationalNumber.replace(/[^\d]/g, '');
    if (cleanDigits.length < 4) {
      setError('Please enter a valid phone number');
      return;
    }

    setLoading(true);
    try {
      const res = await sendOtp(fullPhoneNumber);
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
      await verifyOtp(fullPhoneNumber, otp.trim());
    } catch (err: any) {
      setError(err.message || 'Invalid verification code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#111b21] flex flex-col items-center justify-center p-4 select-none relative overflow-hidden">
      {/* Background WhatsApp Doodle Accent */}
      <div className="w-full max-w-md bg-[#202c33] border border-[#222e35] rounded-2xl p-8 shadow-2xl relative z-10">
        <div className="text-center mb-8">
          <BrandLogo variant="stacked" size={60} showTagline={true} />
        </div>

        {error && (
          <div className="mb-6 p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-lg text-sm text-center">
            {error}
          </div>
        )}

        {step === 'PHONE' ? (
          <form onSubmit={handleSendOtp} className="space-y-5">
            {/* 1. Country Selection Button */}
            <div>
              <label className="block text-xs font-semibold text-[#8696a0] uppercase tracking-wider mb-2">
                Country / Region
              </label>
              <button
                type="button"
                onClick={() => {
                  setCountrySearch('');
                  setIsCountryModalOpen(true);
                }}
                className="w-full bg-[#2a3942] border border-[#222e35] hover:border-[#00a884] rounded-lg px-4 py-3 text-left flex items-center justify-between transition-colors group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xl shrink-0">{selectedCountry.flag}</span>
                  <span className="text-[#e9edef] text-sm font-medium truncate">
                    {selectedCountry.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[#8696a0] group-hover:text-[#00a884] shrink-0">
                  <span className="text-sm font-mono text-[#00a884]">
                    {selectedCountry.dialCode}
                  </span>
                  <ChevronDown className="w-4 h-4" />
                </div>
              </button>
            </div>

            {/* 2. National Phone Number Input */}
            <div>
              <label className="block text-xs font-semibold text-[#8696a0] uppercase tracking-wider mb-2">
                Phone Number
              </label>
              <div className="flex items-center bg-[#2a3942] border border-[#222e35] focus-within:border-[#00a884] rounded-lg overflow-hidden transition-colors">
                <div className="px-3.5 py-3 text-sm font-mono font-medium text-[#00a884] border-r border-[#222e35] select-none bg-[#202c33]/50 shrink-0">
                  {selectedCountry.dialCode}
                </div>
                <input
                  type="tel"
                  value={nationalNumber}
                  onChange={(e) => setNationalNumber(e.target.value)}
                  placeholder={selectedCountry.format || '1234567890'}
                  required
                  autoFocus
                  className="w-full bg-transparent px-4 py-3 text-[#e9edef] placeholder-[#8696a0] text-base focus:outline-none font-mono"
                />
              </div>
              <p className="text-xs text-[#8696a0] mt-1.5 flex items-center gap-1">
                <Smartphone className="w-3.5 h-3.5" />
                <span>Sign up or log in with your phone number via SMS OTP</span>
              </p>
            </div>

            <button
              type="submit"
              disabled={loading || nationalNumber.trim().length < 4}
              className="w-full py-3 bg-[#00a884] hover:bg-[#02906f] text-white font-medium rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {loading ? (
                'Sending code...'
              ) : (
                <>
                  <span>Next</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            <div>
              <div className="text-center mb-4">
                <p className="text-sm text-[#e9edef] font-medium">
                  We've sent a 6-digit verification code to
                </p>
                <p className="text-base font-bold font-mono text-[#00a884] mt-0.5">
                  {fullPhoneNumber}
                </p>
              </div>

              <label className="block text-xs font-semibold text-[#8696a0] uppercase tracking-wider mb-2 text-center">
                Enter 6-Digit Code
              </label>
              <input
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="123456"
                required
                autoFocus
                className="w-full bg-[#2a3942] border border-[#222e35] rounded-lg px-4 py-3 text-center text-2xl tracking-[0.4em] text-[#e9edef] placeholder-[#8696a0] font-mono focus:outline-none focus:border-[#00a884] transition-colors"
              />
              {devOtpHint && (
                <div className="mt-2.5 text-center">
                  <span className="text-xs text-[#00a884] bg-[#00a884]/10 border border-[#00a884]/20 px-3 py-1 rounded-full inline-block">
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
                  <span>Verify & Continue</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('PHONE');
                setOtp('');
              }}
              className="w-full text-xs text-[#8696a0] hover:text-[#00a884] text-center transition-colors"
            >
              Wrong number? Edit Phone Number
            </button>
          </form>
        )}

        <div className="mt-8 pt-6 border-t border-[#222e35] text-center flex items-center justify-center gap-2 text-xs text-[#8696a0]">
          <Lock className="w-3.5 h-3.5 text-[#8696a0]" />
          <span>End-to-end encrypted messaging</span>
        </div>
      </div>

      {/* Country Selection Modal */}
      {isCountryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#202c33] border border-[#222e35] rounded-2xl shadow-2xl flex flex-col max-h-[80vh] overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-[#222e35] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#e9edef]">Choose a country</h3>
              <button
                onClick={() => setIsCountryModalOpen(false)}
                className="p-1.5 text-[#8696a0] hover:text-white rounded-lg hover:bg-[#2a3942] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-3 border-b border-[#222e35]">
              <div className="flex items-center gap-2 bg-[#2a3942] rounded-lg px-3 py-2 text-sm">
                <Search className="w-4 h-4 text-[#8696a0] shrink-0" />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Search country or code..."
                  autoFocus
                  className="w-full bg-transparent text-[#e9edef] placeholder-[#8696a0] focus:outline-none"
                />
                {countrySearch && (
                  <button onClick={() => setCountrySearch('')} className="text-[#8696a0] hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Country List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#222e35]/50">
              {filteredCountries.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#8696a0]">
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
                      className={`w-full px-4 py-3 flex items-center justify-between text-left transition-colors hover:bg-[#2a3942] ${
                        isSelected ? 'bg-[#2a3942]/70 text-[#00a884]' : 'text-[#e9edef]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-xl">{c.flag}</span>
                        <span className="text-sm font-medium">{c.name}</span>
                      </div>
                      <span className="text-sm font-mono text-[#00a884] font-medium">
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
