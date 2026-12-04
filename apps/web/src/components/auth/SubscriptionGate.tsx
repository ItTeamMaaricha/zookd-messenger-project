import React, { useState } from 'react';
import { CheckCircle2, Clock, Lock, LogOut, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo, APP_NAME } from '../brand/BrandLogo';

export const SubscriptionGate: React.FC = () => {
  const { user, api, refreshUser, logout } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const status = user.subscriptionStatus || 'NONE';
  const isRequested = status === 'REQUESTED';
  const isDisabled = status === 'DISABLED';
  const isExpired = status === 'EXPIRED';

  const handleRequest = async () => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.requestSubscription();
      setFeedback(
        res.message ||
          `Request sent! Our team will contact you for the subscription process over your number (${user.phoneNumber}).`
      );
      await refreshUser();
    } catch (err: any) {
      setError(err.message || 'Failed to send subscription request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await refreshUser();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-wa-bg-panel flex items-center justify-center p-4 text-wa-text-primary">
      <div className="w-full max-w-md rounded-2xl border border-wa-border bg-wa-bg-header p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandLogo size={48} />
          <div className="inline-flex items-center gap-1.5 rounded-full border border-wa-border bg-wa-bg-panel px-3 py-1 text-xs font-medium text-wa-text-secondary">
            <Lock className="w-3.5 h-3.5 text-wa-green" />
            <span>{APP_NAME} Subscription Required</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight">
            {isRequested
              ? 'Subscription Request Sent'
              : isDisabled
              ? 'Subscription Disabled'
              : isExpired
              ? 'Subscription Expired'
              : 'Activate Your Messenger Access'}
          </h1>
          <p className="text-sm text-wa-text-secondary leading-relaxed">
            {isRequested ? (
              <>
                Your request has been received. Our team will contact you for the subscription process over your
                registered phone number <span className="font-mono text-wa-text-primary">{user.phoneNumber}</span>.
              </>
            ) : isDisabled ? (
              <>
                Your subscription has been disabled by an administrator.
                {user.subscriptionDisabledReason && (
                  <span className="block mt-1 text-rose-400 font-medium">
                    Reason: {user.subscriptionDisabledReason}
                  </span>
                )}
              </>
            ) : isExpired ? (
              'Your subscription has expired. Request a renewal below to restore access to your conversations and calls.'
            ) : (
              'To open Zookd Messenger, view conversations, and start encrypted chats or voice calls, request a subscription below.'
            )}
          </p>
        </div>

        {isRequested && (
          <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
            <Clock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Awaiting Team Contact & Payment Verification</div>
              <div className="text-emerald-200/80 mt-0.5">
                Once our team verifies your payment and activates your plan, your messenger will unlock automatically.
              </div>
            </div>
          </div>
        )}

        {isDisabled && (
          <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              Messages and chats are locked while your subscription is disabled. You may request reactivation below.
            </div>
          </div>
        )}

        {feedback && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          {!isRequested && (
            <button
              onClick={handleRequest}
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-wa-green hover:bg-wa-green-dark text-slate-950 font-semibold py-3 text-sm transition-colors disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              {submitting ? 'Sending Request...' : isExpired || isDisabled ? 'Request Reactivation' : 'Request Subscription'}
            </button>
          )}

          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-wa-border bg-wa-bg-panel hover:bg-wa-bg-hover py-2.5 text-sm font-medium text-wa-text-primary transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Checking Status...' : 'Check Subscription Status'}
          </button>

          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out ({user.phoneNumber})
          </button>
        </div>
      </div>
    </div>
  );
};
