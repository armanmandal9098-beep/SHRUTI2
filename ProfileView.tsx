import { useState, type FormEvent } from 'react';
import {
  Bell,
  Check,
  CreditCard,
  FileText,
  HelpCircle,
  LogOut,
  Save,
  Shield,
  User as UserIcon,
} from 'lucide-react';
import {
  languageLabel,
  markNotificationRead,
  submitContactMessage,
  tierLabel,
  updateUserProfile,
} from '../lib/shrutiData';
import type {
  LanguageCode,
  NotificationItem,
  PaymentRecord,
  ReadingTheme,
  UserProfile,
} from '../shared/types';

interface ProfileViewProps {
  user: UserProfile | null;
  payments: PaymentRecord[];
  notifications: NotificationItem[];
  onRequireAuth: () => void;
  onProfileUpdated: (profile: UserProfile) => void;
  onNotificationsRead: (id: string) => void;
  onOpenPlans: () => void;
  onLogout: () => void;
}

export function ProfileView({
  user,
  payments,
  notifications,
  onRequireAuth,
  onProfileUpdated,
  onNotificationsRead,
  onOpenPlans,
  onLogout,
}: ProfileViewProps) {
  const [name, setName] = useState(user?.name || '');
  const [photoUrl, setPhotoUrl] = useState(user?.photoUrl || '');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(
    user?.preferredLanguage || 'english'
  );
  const [readingTheme, setReadingTheme] = useState<ReadingTheme>(user?.readingTheme || 'dark');
  const [readingFontSize, setReadingFontSize] = useState(user?.readingFontSize || 18);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    user?.notificationsEnabled ?? true
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(user?.dailyGoalMinutes || 20);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [supportSent, setSupportSent] = useState(false);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#122943] text-[#65B5FF]">
          <UserIcon className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-bold text-white">Sign in to manage your profile</h1>
        <p className="text-sm text-[#A8B8CC]">
          Save your listening progress, customise reading themes, manage your subscription, and sync across devices.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="min-h-[48px] rounded-xl bg-[#267BFF] px-7 text-sm font-semibold text-white hover:bg-[#1E68E0]"
        >
          Sign In or Create Account
        </button>
      </div>
    );
  }

  const handleSavePreferences = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const patch = {
        name: name.trim() || user.name,
        ...(photoUrl.trim() ? { photoUrl: photoUrl.trim() } : {}),
        preferredLanguage,
        readingTheme,
        readingFontSize,
        notificationsEnabled,
        dailyGoalMinutes,
      };
      await updateUserProfile(user.uid, patch);
      onProfileUpdated({ ...user, ...patch, updatedAt: new Date().toISOString() });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleSupportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    await submitContactMessage({
      id: `msg_${Date.now()}`,
      userId: user.uid,
      name: user.name,
      email: user.email,
      subject: subject.trim(),
      message: message.trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    });
    setSubject('');
    setMessage('');
    setSupportSent(true);
    setTimeout(() => setSupportSent(false), 4000);
  };

  return (
    <div className="space-y-8 pb-16 max-w-4xl">
      {/* Identity Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#0D1D33] p-6">
        <div className="flex items-center gap-4">
          {user.photoUrl ? (
            <img
              src={user.photoUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-2xl object-cover border border-white/15"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#267BFF] text-xl font-bold text-white">
              {user.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="text-xl font-bold text-white">{user.name}</h1>
            <p className="text-sm text-[#A8B8CC]">{user.email}</p>
            <p className="mt-1 text-xs font-medium text-[#65B5FF]">
              <span>Plan: {tierLabel(user.activePlan)}</span>
              {user.subscriptionExpiry && (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-[#A8B8CC]/50">·</span>
                  <span className="font-mono-num">
                    Expires {new Date(user.subscriptionExpiry).toLocaleDateString('en-IN')}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenPlans}
            className="min-h-[44px] rounded-xl bg-[#267BFF] px-4 text-sm font-semibold text-white hover:bg-[#1E68E0]"
          >
            {user.activePlan === 'free' ? 'Upgrade Plan' : 'Manage Plan'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#122943] px-4 text-sm font-medium text-[#A8B8CC] hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Profile & Reading Preferences */}
      <form
        onSubmit={handleSavePreferences}
        className="rounded-3xl border border-white/10 bg-[#0D1D33] p-6 space-y-5"
      >
        <h2 className="text-lg font-bold text-white">Profile & Reading Preferences</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Display Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white focus:border-[#267BFF] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
              Profile Photo URL (optional)
            </label>
            <input
              type="url"
              value={photoUrl}
              onChange={(e) => setPhotoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white focus:border-[#267BFF] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
              Preferred Library Language
            </label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white focus:border-[#267BFF] focus:outline-none"
            >
              {(['english', 'bengali', 'hindi'] as LanguageCode[]).map((lang) => (
                <option key={lang} value={lang}>
                  {languageLabel(lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
              Default eBook Theme
            </label>
            <select
              value={readingTheme}
              onChange={(e) => setReadingTheme(e.target.value as ReadingTheme)}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white focus:border-[#267BFF] focus:outline-none"
            >
              <option value="dark">Dark Navy</option>
              <option value="sepia">Warm Sepia</option>
              <option value="light">Daylight Crisp</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
              Reader Font Size ({readingFontSize}px)
            </label>
            <input
              type="range"
              min={14}
              max={26}
              value={readingFontSize}
              onChange={(e) => setReadingFontSize(Number(e.target.value))}
              className="w-full accent-[#267BFF] mt-2"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
              Daily Listening / Reading Goal (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={240}
              value={dailyGoalMinutes}
              onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white font-mono-num focus:border-[#267BFF] focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-3 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={notificationsEnabled}
            onChange={(e) => setNotificationsEnabled(e.target.checked)}
            className="h-4 w-4 accent-[#267BFF]"
          />
          <span className="text-sm text-[#A8B8CC]">
            Receive notifications for new releases and reading challenge milestones
          </span>
        </label>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#267BFF] px-5 text-sm font-semibold text-white hover:bg-[#1E68E0]"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
          </button>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-sm text-[#65B5FF]">
              <Check className="h-4 w-4" />
              <span>Preferences updated</span>
            </span>
          )}
        </div>
      </form>

      {/* Notifications */}
      <section className="rounded-3xl border border-white/10 bg-[#0D1D33] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-[#65B5FF]" />
          <h2 className="text-lg font-bold text-white">Notifications</h2>
        </div>
        {notifications.length === 0 ? (
          <p className="text-sm text-[#A8B8CC]">You are all caught up. No new alerts right now.</p>
        ) : (
          <div className="space-y-2">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`flex items-start justify-between gap-3 rounded-2xl p-4 border ${
                  n.read ? 'border-white/5 bg-[#071426]/60' : 'border-[#267BFF]/40 bg-[#122943]'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-white">{n.title}</p>
                  <p className="text-xs text-[#A8B8CC] mt-0.5">{n.body}</p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markNotificationRead(user.uid, n.id);
                      onNotificationsRead(n.id);
                    }}
                    className="shrink-0 text-xs font-semibold text-[#65B5FF] hover:text-white"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Payment History */}
      <section className="rounded-3xl border border-white/10 bg-[#0D1D33] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CreditCard className="h-5 w-5 text-[#65B5FF]" />
          <h2 className="text-lg font-bold text-white">Payment History</h2>
        </div>
        {payments.length === 0 ? (
          <p className="text-sm text-[#A8B8CC]">No verified subscription payments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-[#A8B8CC]">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Plan</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-4 font-mono-num text-xs text-[#A8B8CC]">
                      {new Date(p.createdAt).toLocaleDateString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-white capitalize">{p.planId}</td>
                    <td className="py-2.5 pr-4 font-mono-num text-white">₹{p.amountInr}</td>
                    <td className="py-2.5 text-xs font-semibold text-[#65B5FF] capitalize">{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Help & Support */}
      <form
        onSubmit={handleSupportSubmit}
        className="rounded-3xl border border-white/10 bg-[#0D1D33] p-6 space-y-4"
      >
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-[#65B5FF]" />
          <h2 className="text-lg font-bold text-white">Help & Support</h2>
        </div>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject (e.g., Audio playback question or subscription inquiry)"
          className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white focus:border-[#267BFF] focus:outline-none"
        />
        <textarea
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Describe how our team can help you..."
          className="w-full rounded-xl border border-white/15 bg-[#071426] p-3.5 text-sm text-white focus:border-[#267BFF] focus:outline-none"
        />
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-[#122943] border border-white/15 px-5 text-sm font-semibold text-white hover:bg-[#193759]"
          >
            Send Support Message
          </button>
          {supportSent && (
            <span className="text-sm text-[#65B5FF]">Message received. Our team will reply by email.</span>
          )}
        </div>
      </form>

      {/* Legal Links */}
      <div className="flex flex-wrap items-center gap-6 text-xs text-[#A8B8CC]">
        <button
          type="button"
          onClick={() => setLegalModal('privacy')}
          className="inline-flex items-center gap-1.5 hover:text-white"
        >
          <Shield className="h-3.5 w-3.5" />
          <span>Privacy Policy</span>
        </button>
        <button
          type="button"
          onClick={() => setLegalModal('terms')}
          className="inline-flex items-center gap-1.5 hover:text-white"
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Terms & Conditions</span>
        </button>
      </div>

      {legalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-w-lg w-full rounded-3xl border border-white/15 bg-[#0D1D33] p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">
              {legalModal === 'privacy' ? 'SHRUTI Privacy Policy' : 'SHRUTI Terms & Conditions'}
            </h3>
            <p className="text-sm leading-relaxed text-[#A8B8CC]">
              {legalModal === 'privacy'
                ? 'SHRUTI stores only your account profile, reading/listening progress, bookmarks, and verified subscription status to synchronise your experience across devices. Personal records are strictly private to your authenticated account.'
                : 'SHRUTI subscriptions (Basic, Gold, Premium) grant personal non-commercial streaming and reading access according to your active plan tier and the licensing terms of each title. Demo titles are included solely for platform preview.'}
            </p>
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              className="min-h-[42px] rounded-xl bg-[#267BFF] px-5 text-sm font-semibold text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
