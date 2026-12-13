import { useEffect, useState } from 'react';
import { AlertCircle, Check, Crown, Loader2, ShieldCheck } from 'lucide-react';
import { getAuthHeader } from '../lib/shrutiData';
import type { AccessTier, SubscriptionPlan, UserProfile } from '../shared/types';

interface SubscriptionViewProps {
  plans: SubscriptionPlan[];
  user: UserProfile | null;
  onRequireAuth: () => void;
  onSubscriptionUpdated: (newPlan: AccessTier, expiresAt: string) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

async function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function SubscriptionView({
  plans,
  user,
  onRequireAuth,
  onSubscriptionUpdated,
}: SubscriptionViewProps) {
  const [gatewayConfig, setGatewayConfig] = useState<{
    configured: boolean;
    missing: string[];
  } | null>(null);
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((data) => setGatewayConfig(data))
      .catch(() => setGatewayConfig({ configured: false, missing: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'] }));
  }, []);

  const handleSelectPlan = async (plan: SubscriptionPlan) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setStatusMsg(null);
    setProcessingPlan(plan.id);
    try {
      const headers = await getAuthHeader();
      const orderRes = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ planId: plan.id }),
      });
      const orderData = (await orderRes.json()) as {
        orderId?: string;
        amountPaise?: number;
        currency?: string;
        keyId?: string;
        error?: string;
      };
      if (!orderRes.ok || !orderData.orderId || !orderData.keyId) {
        throw new Error(
          orderData.error || 'Unable to initiate Razorpay checkout without backend credentials.'
        );
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout SDK. Check network connectivity.');
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || 'INR',
        name: 'SHRUTI',
        description: `SHRUTI ${plan.name} Monthly Plan`,
        order_id: orderData.orderId,
        prefill: {
          name: user.name,
          email: user.email,
        },
        theme: { color: '#267BFF' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...headers },
              body: JSON.stringify({
                ...response,
                planId: plan.id,
              }),
            });
            const verifyData = (await verifyRes.json()) as {
              verified?: boolean;
              subscription?: { planId: AccessTier; expiresAt: string };
              error?: string;
            };
            if (!verifyRes.ok || !verifyData.verified || !verifyData.subscription) {
              throw new Error(verifyData.error || 'Signature verification failed.');
            }
            onSubscriptionUpdated(verifyData.subscription.planId, verifyData.subscription.expiresAt);
            setStatusMsg({
              type: 'info',
              text: `Verified! Your SHRUTI ${plan.name} membership is now active.`,
            });
          } catch (err) {
            setStatusMsg({
              type: 'error',
              text: err instanceof Error ? err.message : 'Payment verification failed.',
            });
          } finally {
            setProcessingPlan(null);
          }
        },
        modal: {
          ondismiss: () => {
            setProcessingPlan(null);
          },
        },
      });
      rzp.open();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Checkout failed.',
      });
      setProcessingPlan(null);
    }
  };

  const handleCancelRenewal = async () => {
    if (!user) return;
    setProcessingPlan('cancel');
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/subscription/cancel', {
        method: 'POST',
        headers: { ...headers },
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not cancel renewal.');
      setStatusMsg({
        type: 'info',
        text: 'Auto-renewal cancelled. You keep access until the end of your current billing period.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Cancellation failed.',
      });
    } finally {
      setProcessingPlan(null);
    }
  };

  return (
    <div className="space-y-8 pb-16">
      <div className="max-w-2xl space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
          Choose Your SHRUTI Membership
        </h1>
        <p className="text-sm sm:text-base text-[#A8B8CC]">
          Flexible monthly plans in Indian Rupees across English, বাংলা, and हिन्दी. Upgrade, downgrade, or cancel anytime.
        </p>
      </div>

      {gatewayConfig && !gatewayConfig.configured && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-300 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-white">Razorpay Gateway Credentials Required for Live Checkout</p>
            <p className="text-xs text-amber-100/85 leading-relaxed">
              SHRUTI never simulates fake payment approvals. To process real subscription payments, add{' '}
              <span className="font-mono-num font-semibold">{gatewayConfig.missing.join(' & ')}</span> in Secrets. Free catalogue titles remain available without a payment method.
            </p>
          </div>
        </div>
      )}

      {statusMsg && (
        <div
          role="alert"
          className={`rounded-2xl border p-4 text-sm ${
            statusMsg.type === 'error'
              ? 'border-red-400/30 bg-red-500/10 text-red-200'
              : 'border-[#65B5FF]/40 bg-[#267BFF]/15 text-[#E5F0FF]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3 items-stretch">
        {plans.map((plan) => {
          const isCurrent = user?.activePlan === plan.id;
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-3xl p-6 sm:p-7 border transition-colors ${
                plan.recommended
                  ? 'border-[#267BFF] bg-[#122943] shadow-xl shadow-[#267BFF]/10'
                  : 'border-white/10 bg-[#0D1D33]'
              }`}
            >
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-bold text-white">{plan.name}</h2>
                  {plan.recommended && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#65B5FF]">
                      <Crown className="h-3.5 w-3.5" />
                      <span>Recommended</span>
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl sm:text-4xl font-bold text-white font-mono-num">
                      ₹{plan.priceInr}
                    </span>
                    <span className="text-sm text-[#A8B8CC]">/ month</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#A8B8CC]">{plan.tagline}</p>
                </div>

                <ul className="space-y-2.5 border-t border-white/10 pt-5">
                  {plan.features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-[#A8B8CC]">
                      <Check className="h-4 w-4 shrink-0 text-[#65B5FF] mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 pt-2">
                {isCurrent ? (
                  <div className="space-y-2">
                    <div className="flex min-h-[46px] w-full items-center justify-center rounded-xl border border-[#65B5FF]/40 bg-[#267BFF]/15 text-sm font-semibold text-[#65B5FF]">
                      Current Active Plan
                    </div>
                    <button
                      type="button"
                      disabled={processingPlan === 'cancel'}
                      onClick={handleCancelRenewal}
                      className="w-full py-2 text-xs font-medium text-[#A8B8CC] hover:text-white"
                    >
                      Cancel Renewal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={processingPlan !== null}
                    onClick={() => handleSelectPlan(plan)}
                    className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                      plan.recommended
                        ? 'bg-[#267BFF] text-white hover:bg-[#1E68E0]'
                        : 'bg-[#122943] border border-white/15 text-white hover:bg-[#193759]'
                    }`}
                  >
                    {processingPlan === plan.id && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{user ? `Subscribe to ${plan.name}` : 'Sign In to Subscribe'}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-3 text-xs text-[#A8B8CC]">
        <ShieldCheck className="h-4 w-4 text-[#65B5FF] shrink-0" />
        <span>
          Payments are verified cryptographically on the SHRUTI backend before activating access.
        </span>
      </div>
    </div>
  );
}
