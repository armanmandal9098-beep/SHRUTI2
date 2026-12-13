import { useEffect, useState, type FormEvent } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Archive,
  BookOpen,
  CheckCircle2,
  Crown,
  FileUp,
  FolderPlus,
  Headphones,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getAuthHeader, languageLabel, tierLabel } from '../lib/shrutiData';
import { DEFAULT_HOMEPAGE_SECTIONS, DEFAULT_PLANS, DEMO_BOOKS, LANGUAGE_META } from '../shared/catalogData';
import type {
  AccessTier,
  Book,
  BookStatus,
  Chapter,
  ContactMessage,
  ContentType,
  EbookFormat,
  HomepageSection,
  LanguageCode,
  LicenseType,
  SubscriptionPlan,
  UserProfile,
} from '../shared/types';

type StudioTab = 'dashboard' | 'catalog' | 'upload' | 'users' | 'plans' | 'sections' | 'messages';

interface MediaUploadRow {
  mediaId: string;
  bookId: string;
  kind: 'audio' | 'ebook';
  originalName: string;
  sizeBytes: number;
  accessTier: AccessTier;
  createdAt: string;
}

export default function StudioApp() {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [tab, setTab] = useState<StudioTab>('dashboard');
  const [books, setBooks] = useState<Book[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_PLANS);
  const [sections, setSections] = useState<HomepageSection[]>(DEFAULT_HOMEPAGE_SECTIONS);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [uploads, setUploads] = useState<MediaUploadRow[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Upload / Edit Form State
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [author, setAuthor] = useState('');
  const [narrator, setNarrator] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState<LanguageCode>('english');
  const [category, setCategory] = useState(LANGUAGE_META.english.categories[0]);
  const [contentType, setContentType] = useState<ContentType>('both');
  const [accessTier, setAccessTier] = useState<AccessTier>('free');
  const [status, setStatus] = useState<BookStatus>('draft');
  const [coverUrl, setCoverUrl] = useState('');
  const [ebookMediaId, setEbookMediaId] = useState('');
  const [ebookFormat, setEbookFormat] = useState<EbookFormat>('builtin');
  const [featured, setFeatured] = useState(false);
  const [editorsPick, setEditorsPick] = useState(false);
  const [trending, setTrending] = useState(false);
  const [shortStory, setShortStory] = useState(false);
  const [kidsZone, setKidsZone] = useState(false);
  const [sleepStory, setSleepStory] = useState(false);
  const [licenseHolder, setLicenseHolder] = useState('SHRUTI Demo Original');
  const [licenseType, setLicenseType] = useState<LicenseType>('demo_original');
  const [licenseExpiry, setLicenseExpiry] = useState('2028-12-31');
  const [chapters, setChapters] = useState<
    Array<{ id: string; title: string; durationSeconds: number; audioMediaId?: string; textContent?: string }>
  >([{ id: 'ch-1', title: 'Chapter 1', durationSeconds: 300, textContent: '' }]);

  const [uploadingFile, setUploadingFile] = useState<string | null>(null);
  const [savingBook, setSavingBook] = useState(false);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatLang, setNewCatLang] = useState<LanguageCode>('english');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFbUser(u);
      setAuthError(null);
      if (!u) {
        setAuthorized(false);
        setAuthChecking(false);
        return;
      }
      try {
        const headers = await getAuthHeader();
        const res = await fetch('/api/admin/session', { headers });
        if (res.ok) {
          setAuthorized(true);
        } else {
          const data = (await res.json()) as { error?: string };
          setAuthorized(false);
          setAuthError(data.error || 'Account is not authorized for SHRUTI Admin Studio.');
        }
      } catch {
        setAuthorized(false);
        setAuthError('Unable to verify admin session with backend.');
      } finally {
        setAuthChecking(false);
      }
    });
    return unsub;
  }, []);

  const loadStudioData = async () => {
    if (!authorized) return;
    setLoadingData(true);
    try {
      const headers = await getAuthHeader();
      const [booksSnap, usersSnap, plansSnap, secSnap, msgSnap, overviewRes] = await Promise.all([
        getDocs(query(collection(db, 'books'), limit(100))),
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'plans'), limit(10))),
        getDocs(query(collection(db, 'homepage_sections'), orderBy('orderIndex', 'asc'), limit(30))),
        getDocs(query(collection(db, 'contact_messages'), orderBy('createdAt', 'desc'), limit(50))),
        fetch('/api/admin/overview', { headers }),
      ]);

      const fsBooks = booksSnap.docs.map((d) => d.data() as Book);
      const mergedMap = new Map<string, Book>();
      for (const b of DEMO_BOOKS) mergedMap.set(b.id, b);
      for (const b of fsBooks) mergedMap.set(b.id, b);
      setBooks(Array.from(mergedMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));

      setUsers(usersSnap.docs.map((d) => d.data() as UserProfile));
      if (!plansSnap.empty) {
        const order = { basic: 1, gold: 2, premium: 3 };
        setPlans(
          plansSnap.docs
            .map((d) => d.data() as SubscriptionPlan)
            .sort((a, b) => (order[a.id] ?? 9) - (order[b.id] ?? 9))
        );
      }
      if (!secSnap.empty) {
        setSections(secSnap.docs.map((d) => d.data() as HomepageSection));
      }
      setMessages(msgSnap.docs.map((d) => d.data() as ContactMessage));
      if (overviewRes.ok) {
        const ov = (await overviewRes.json()) as { mediaUploads?: MediaUploadRow[] };
        if (ov.mediaUploads) setUploads(ov.mediaUploads);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed loading studio data.');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (authorized) loadStudioData();
  }, [authorized]);

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid admin credentials.');
    } finally {
      setSigningIn(false);
    }
  };

  const resetForm = () => {
    setEditingBookId(null);
    setTitle('');
    setSubtitle('');
    setAuthor('');
    setNarrator('');
    setDescription('');
    setLanguage('english');
    setCategory(LANGUAGE_META.english.categories[0]);
    setContentType('both');
    setAccessTier('free');
    setStatus('draft');
    setCoverUrl('');
    setEbookMediaId('');
    setEbookFormat('builtin');
    setFeatured(false);
    setEditorsPick(false);
    setTrending(false);
    setShortStory(false);
    setKidsZone(false);
    setSleepStory(false);
    setLicenseHolder('SHRUTI Demo Original');
    setLicenseType('demo_original');
    setLicenseExpiry('2028-12-31');
    setChapters([{ id: 'ch-1', title: 'Chapter 1', durationSeconds: 300, textContent: '' }]);
  };

  const targetBookId = editingBookId || `${language.slice(0, 2)}-${Date.now()}`;

  const handleCoverUpload = async (file: File) => {
    setUploadingFile('cover');
    try {
      const headers = await getAuthHeader();
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/upload/cover', {
        method: 'POST',
        headers,
        body: form,
      });
      const data = (await res.json()) as { coverUrl?: string; error?: string };
      if (!res.ok || !data.coverUrl) throw new Error(data.error || 'Cover upload failed');
      setCoverUrl(data.coverUrl);
      setNotice('Cover image uploaded.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingFile(null);
    }
  };

  const handleEbookUpload = async (file: File) => {
    setUploadingFile('ebook');
    try {
      const headers = await getAuthHeader();
      const form = new FormData();
      form.append('bookId', targetBookId);
      form.append('accessTier', accessTier);
      form.append('file', file);
      const res = await fetch('/api/admin/upload/ebook', {
        method: 'POST',
        headers,
        body: form,
      });
      const data = (await res.json()) as {
        mediaId?: string;
        ebookFormat?: EbookFormat;
        error?: string;
      };
      if (!res.ok || !data.mediaId) throw new Error(data.error || 'eBook upload failed');
      setEbookMediaId(data.mediaId);
      if (data.ebookFormat) setEbookFormat(data.ebookFormat);
      setNotice(`eBook (${data.ebookFormat?.toUpperCase()}) uploaded securely.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'eBook upload failed.');
    } finally {
      setUploadingFile(null);
    }
  };

  const handleChapterAudioUpload = async (idx: number, file: File) => {
    setUploadingFile(`audio-${idx}`);
    try {
      const headers = await getAuthHeader();
      const form = new FormData();
      form.append('bookId', targetBookId);
      form.append('accessTier', accessTier);
      form.append('file', file);
      const res = await fetch('/api/admin/upload/audio', {
        method: 'POST',
        headers,
        body: form,
      });
      const data = (await res.json()) as { mediaId?: string; error?: string };
      if (!res.ok || !data.mediaId) throw new Error(data.error || 'Audio upload failed');
      setChapters((prev) =>
        prev.map((c, i) => (i === idx ? { ...c, audioMediaId: data.mediaId } : c))
      );
      setNotice(`Chapter ${idx + 1} audio uploaded.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Audio upload failed.');
    } finally {
      setUploadingFile(null);
    }
  };

  const handleSaveBook = async (publishStatus: BookStatus) => {
    if (!title.trim() || !author.trim() || !description.trim()) {
      setNotice('Title, Author, and Description are required.');
      return;
    }
    setSavingBook(true);
    setNotice(null);
    const id = editingBookId || targetBookId;
    const now = new Date().toISOString();
    const existing = books.find((b) => b.id === id);
    const totalDuration = chapters.reduce((sum, c) => sum + (Number(c.durationSeconds) || 0), 0);

    const bookPayload: Book = {
      id,
      title: title.trim(),
      ...(subtitle.trim() ? { subtitle: subtitle.trim() } : {}),
      author: author.trim(),
      ...(narrator.trim() ? { narrator: narrator.trim() } : {}),
      description: description.trim(),
      language,
      category,
      contentType,
      accessTier,
      status: publishStatus,
      ...(coverUrl.trim() ? { coverUrl: coverUrl.trim() } : {}),
      coverPalette: '#122943',
      durationSeconds: contentType === 'ebook' ? 0 : totalDuration,
      ebookFormat: contentType === 'audiobook' ? 'none' : ebookFormat,
      ...(ebookMediaId ? { ebookMediaId } : {}),
      featured,
      editorsPick,
      trending,
      shortStory,
      kidsZone,
      sleepStory,
      licenseHolder: licenseHolder.trim() || 'SHRUTI Demo Original',
      licenseType,
      licenseExpiry,
      createdBy: fbUser?.uid || 'admin',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    try {
      await setDoc(doc(db, 'books', id), bookPayload);
      for (let i = 0; i < chapters.length; i++) {
        const c = chapters[i];
        const chDoc: Chapter = {
          id: c.id || `ch-${i + 1}`,
          bookId: id,
          orderIndex: i,
          title: c.title.trim() || `Chapter ${i + 1}`,
          durationSeconds: Number(c.durationSeconds) || 300,
          ...(c.audioMediaId ? { audioMediaId: c.audioMediaId } : {}),
          ...(c.textContent ? { textContent: c.textContent } : {}),
        };
        await setDoc(doc(db, 'books', id, 'chapters', chDoc.id), chDoc);
      }

      const headers = await getAuthHeader();
      await fetch('/api/admin/register-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ bookId: id, accessTier }),
      });

      setNotice(
        publishStatus === 'published'
          ? `Published "${bookPayload.title}" to the ${languageLabel(language)} Library!`
          : `Saved "${bookPayload.title}" as ${publishStatus}.`
      );
      resetForm();
      await loadStudioData();
      setTab('catalog');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `books/${id}`);
    } finally {
      setSavingBook(false);
    }
  };

  const handleUpdateBookStatus = async (book: Book, nextStatus: BookStatus) => {
    try {
      await setDoc(doc(db, 'books', book.id), {
        ...book,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      });
      setNotice(`Updated "${book.title}" status to ${nextStatus}.`);
      await loadStudioData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `books/${book.id}`);
    }
  };

  const handleUnpublishExpired = async () => {
    const now = Date.now();
    const expired = books.filter(
      (b) => b.status === 'published' && b.licenseExpiry && new Date(b.licenseExpiry).getTime() < now
    );
    for (const b of expired) {
      await setDoc(doc(db, 'books', b.id), {
        ...b,
        status: 'unpublished',
        updatedAt: new Date().toISOString(),
      });
    }
    setNotice(
      expired.length > 0
        ? `Unpublished ${expired.length} licence-expired book(s).`
        : 'All published titles have active licences.'
    );
    await loadStudioData();
  };

  const handleEditBook = async (book: Book) => {
    setEditingBookId(book.id);
    setTitle(book.title);
    setSubtitle(book.subtitle || '');
    setAuthor(book.author);
    setNarrator(book.narrator || '');
    setDescription(book.description);
    setLanguage(book.language);
    setCategory(book.category);
    setContentType(book.contentType);
    setAccessTier(book.accessTier);
    setStatus(book.status);
    setCoverUrl(book.coverUrl || '');
    setEbookMediaId(book.ebookMediaId || '');
    setEbookFormat(book.ebookFormat || 'builtin');
    setFeatured(Boolean(book.featured));
    setEditorsPick(Boolean(book.editorsPick));
    setTrending(Boolean(book.trending));
    setShortStory(Boolean(book.shortStory));
    setKidsZone(Boolean(book.kidsZone));
    setSleepStory(Boolean(book.sleepStory));
    setLicenseHolder(book.licenseHolder || 'SHRUTI Demo Original');
    setLicenseType(book.licenseType || 'demo_original');
    setLicenseExpiry(book.licenseExpiry || '2028-12-31');

    const chSnap = await getDocs(
      query(collection(db, 'books', book.id, 'chapters'), orderBy('orderIndex', 'asc'))
    );
    if (!chSnap.empty) {
      setChapters(chSnap.docs.map((d) => d.data() as Chapter));
    } else {
      setChapters([{ id: 'ch-1', title: 'Chapter 1', durationSeconds: 300, textContent: '' }]);
    }
    setTab('upload');
  };

  const handleSavePlans = async () => {
    const now = new Date().toISOString();
    const updated = plans.map((p) => ({ ...p, updatedAt: now }));
    for (const p of updated) {
      await setDoc(doc(db, 'plans', p.id), p);
    }
    const headers = await getAuthHeader();
    await fetch('/api/admin/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ plans: updated }),
    });
    setNotice('Subscription plans and pricing updated.');
  };

  const handleUpdateUserTier = async (uid: string, planId: AccessTier) => {
    const expiry =
      planId === 'free' ? '' : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const target = users.find((u) => u.uid === uid);
    if (target) {
      await updateDoc(doc(db, 'users', uid), {
        activePlan: planId,
        ...(expiry ? { subscriptionExpiry: expiry } : {}),
        updatedAt: new Date().toISOString(),
      });
    }
    const headers = await getAuthHeader();
    await fetch('/api/admin/subscriptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ userId: uid, planId, days: 30 }),
    });
    setNotice(`Updated user subscription to ${tierLabel(planId)}.`);
    await loadStudioData();
  };

  const handleAddAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!newAdminUid.trim()) return;
    const uid = newAdminUid.trim();
    const targetUser = users.find((u) => u.uid === uid);
    await setDoc(doc(db, 'admin_users', uid), {
      uid,
      email: targetUser?.email || 'admin@shruti.app',
      role: 'editor',
      addedBy: fbUser?.uid || 'admin',
      createdAt: new Date().toISOString(),
    });
    const headers = await getAuthHeader();
    await fetch('/api/admin/admins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ uid }),
    });
    setNewAdminUid('');
    setNotice(`Authorized UID ${uid} for Admin Upload Studio.`);
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#071426] flex items-center justify-center text-white">
        <Loader2 className="h-7 w-7 animate-spin text-[#267BFF]" />
      </div>
    );
  }

  // Private Admin Login Gate (No public registration)
  if (!fbUser || !authorized) {
    return (
      <div className="min-h-screen bg-[#071426] flex items-center justify-center p-6 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0D1D33] p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#267BFF] text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">SHRUTI Upload Studio</h1>
              <p className="text-xs text-[#A8B8CC]">Private Administrator Portal</p>
            </div>
          </div>

          {authError && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-xs text-red-200">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {fbUser && !authorized ? (
            <div className="space-y-4">
              <p className="text-sm text-[#A8B8CC]">
                Signed in as <strong className="text-white">{fbUser.email}</strong>, which does not have administrator privileges.
              </p>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full min-h-[46px] rounded-xl bg-[#122943] border border-white/15 text-sm font-semibold text-white"
              >
                Sign Out & Switch Account
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleLogin}
                className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-[#071426] hover:bg-[#E8F1FF]"
              >
                {signingIn && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Sign In with Authorized Google Account</span>
              </button>

              <form onSubmit={handleEmailLogin} className="space-y-3 border-t border-white/10 pt-4">
                <p className="text-xs text-[#A8B8CC]">Or sign in with administrator email & password</p>
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Admin email"
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                />
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                />
                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[46px] rounded-xl bg-[#267BFF] text-sm font-semibold text-white hover:bg-[#1E68E0]"
                >
                  Sign In to Studio
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  const publishedCount = books.filter((b) => b.status === 'published').length;
  const audiobooksCount = books.filter((b) => b.contentType !== 'ebook').length;
  const ebooksCount = books.filter((b) => b.contentType !== 'audiobook').length;
  const activeSubscribers = users.filter((u) => u.activePlan !== 'free').length;

  return (
    <div className="min-h-screen bg-[#071426] text-white flex flex-col lg:flex-row">
      {/* Studio Sidebar */}
      <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0D1D33] p-5 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#267BFF] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">SHRUTI Studio</h1>
              <p className="text-[11px] text-[#65B5FF]">Private Admin CMS</p>
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                { id: 'catalog', label: 'Content Catalogue', icon: BookOpen },
                { id: 'upload', label: editingBookId ? 'Edit Book' : 'Upload Content', icon: Upload },
                { id: 'users', label: 'Users & Access', icon: Users },
                { id: 'plans', label: 'Subscription Plans', icon: Crown },
                { id: 'sections', label: 'Homepage & Categories', icon: Sliders },
                { id: 'messages', label: 'Support Messages', icon: MessageSquare },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex min-h-[42px] shrink-0 items-center gap-3 rounded-xl px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    tab === item.id
                      ? 'bg-[#267BFF] text-white font-semibold'
                      : 'text-[#A8B8CC] hover:bg-[#122943] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block border-t border-white/10 pt-4 space-y-3">
          <p className="truncate text-xs text-[#A8B8CC]">{fbUser.email}</p>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#122943] text-xs font-semibold text-white hover:bg-[#183556]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Studio Workspace */}
      <main className="flex-1 p-5 sm:p-8 max-w-6xl space-y-6 overflow-y-auto">
        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#65B5FF]/40 bg-[#267BFF]/15 px-4 py-3 text-sm text-white">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#65B5FF]" />
              <span>{notice}</span>
            </span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs text-[#A8B8CC]">
              Dismiss
            </button>
          </div>
        )}

        {loadingData && (
          <div className="flex items-center gap-2 text-sm text-[#A8B8CC]">
            <Loader2 className="h-4 w-4 animate-spin text-[#267BFF]" />
            <span>Synchronising catalogue & metrics...</span>
          </div>
        )}

        {tab === 'dashboard' && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Studio Overview</h2>
                <p className="text-sm text-[#A8B8CC]">
                  Connected to the shared SHRUTI Firestore & media storage backend.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUnpublishExpired}
                  className="min-h-[42px] rounded-xl border border-white/15 bg-[#122943] px-4 text-xs font-semibold text-white hover:bg-[#183556]"
                >
                  Check Expired Licences
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setTab('upload');
                  }}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#267BFF] px-4 text-xs font-semibold text-white hover:bg-[#1E68E0]"
                >
                  <Plus className="h-4 w-4" />
                  <span>New Book Upload</span>
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: 'Total Users', value: users.length },
                { label: 'Active Subscribers', value: activeSubscribers },
                { label: 'Total Audiobooks', value: audiobooksCount },
                { label: 'Total eBooks', value: ebooksCount },
                { label: 'Published Titles', value: publishedCount },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5">
                  <p className="text-xs text-[#A8B8CC]">{stat.label}</p>
                  <p className="mt-2 text-3xl font-bold text-white font-mono-num">{stat.value}</p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-6 space-y-4">
              <h3 className="text-base font-bold text-white">Recent Media Uploads</h3>
              {uploads.length === 0 ? (
                <p className="text-sm text-[#A8B8CC]">
                  No custom MP3, M4A, EPUB, or PDF files uploaded yet. Use Upload Content to publish media.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-white/10 text-xs text-[#A8B8CC]">
                      <tr>
                        <th className="py-2 pr-4">File</th>
                        <th className="py-2 pr-4">Type</th>
                        <th className="py-2 pr-4">Book ID</th>
                        <th className="py-2 pr-4">Tier</th>
                        <th className="py-2">Size</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {uploads.slice(0, 12).map((u) => (
                        <tr key={u.mediaId}>
                          <td className="py-2.5 pr-4 text-white">{u.originalName}</td>
                          <td className="py-2.5 pr-4 text-[#65B5FF] uppercase text-xs">{u.kind}</td>
                          <td className="py-2.5 pr-4 font-mono-num text-xs text-[#A8B8CC]">{u.bookId}</td>
                          <td className="py-2.5 pr-4 capitalize text-xs">{u.accessTier}</td>
                          <td className="py-2.5 font-mono-num text-xs text-[#A8B8CC]">
                            {(u.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'catalog' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold text-white">Catalogue Management ({books.length})</h2>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setTab('upload');
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#267BFF] px-4 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                <span>Add Title</span>
              </button>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0D1D33]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/10 text-xs text-[#A8B8CC]">
                  <tr>
                    <th className="p-3.5">Title</th>
                    <th className="p-3.5">Language</th>
                    <th className="p-3.5">Category</th>
                    <th className="p-3.5">Tier</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Licence Expiry</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {books.map((b) => (
                    <tr key={b.id} className="hover:bg-[#122943]/40">
                      <td className="p-3.5">
                        <p className="font-semibold text-white">{b.title}</p>
                        <p className="text-xs text-[#A8B8CC]">{b.author}</p>
                      </td>
                      <td className="p-3.5 text-xs text-[#65B5FF]">{languageLabel(b.language)}</td>
                      <td className="p-3.5 text-xs text-[#A8B8CC]">{b.category}</td>
                      <td className="p-3.5 text-xs capitalize text-white">{b.accessTier}</td>
                      <td className="p-3.5 text-xs capitalize text-[#65B5FF]">{b.status}</td>
                      <td className="p-3.5 text-xs font-mono-num text-[#A8B8CC]">
                        {b.licenseExpiry || '—'}
                      </td>
                      <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEditBook(b)}
                          className="rounded-lg bg-[#122943] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#267BFF]"
                        >
                          Edit
                        </button>
                        {b.status !== 'published' ? (
                          <button
                            type="button"
                            onClick={() => handleUpdateBookStatus(b, 'published')}
                            className="rounded-lg bg-[#267BFF]/20 px-3 py-1.5 text-xs font-medium text-[#65B5FF]"
                          >
                            Publish
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleUpdateBookStatus(b, 'unpublished')}
                            className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#A8B8CC]"
                          >
                            Unpublish
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUpdateBookStatus(b, 'archived')}
                          className="rounded-lg p-1.5 text-[#A8B8CC] hover:text-amber-300"
                          title="Archive"
                        >
                          <Archive className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'upload' && (
          <div className="space-y-6 rounded-3xl border border-white/10 bg-[#0D1D33] p-6 sm:p-8">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">
                {editingBookId ? `Editing: ${title}` : 'Upload New Audiobook or eBook'}
              </h2>
              {editingBookId && (
                <button type="button" onClick={resetForm} className="text-xs font-semibold text-[#65B5FF]">
                  Switch to New Upload
                </button>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Book Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Subtitle</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Author Name</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Narrator Name</label>
                <input
                  type="text"
                  value={narrator}
                  onChange={(e) => setNarrator(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Language Library (Strict Routing)
                </label>
                <select
                  value={language}
                  onChange={(e) => {
                    const lang = e.target.value as LanguageCode;
                    setLanguage(lang);
                    setCategory(LANGUAGE_META[lang].categories[0]);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                >
                  <option value="english">English Library</option>
                  <option value="bengali">Bengali Library (বাংলা)</option>
                  <option value="hindi">Hindi Library (हिन्दी)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                >
                  {LANGUAGE_META[language].categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Content Type</label>
                <select
                  value={contentType}
                  onChange={(e) => setContentType(e.target.value as ContentType)}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                >
                  <option value="both">Audiobook & eBook</option>
                  <option value="audiobook">Audiobook Only</option>
                  <option value="ebook">eBook Only</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">
                  Subscription Access Level
                </label>
                <select
                  value={accessTier}
                  onChange={(e) => setAccessTier(e.target.value as AccessTier)}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
                >
                  <option value="free">Free</option>
                  <option value="basic">Basic (₹99)</option>
                  <option value="gold">Gold (₹199)</option>
                  <option value="premium">Premium (₹299)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#071426] p-3.5 text-sm text-white"
              />
            </div>

            {/* File Uploaders: Cover, eBook, Licensing */}
            <div className="grid gap-4 sm:grid-cols-2 border-t border-white/10 pt-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#A8B8CC]">
                  Cover Artwork (JPG, PNG, WebP)
                </label>
                <div className="flex items-center gap-3">
                  <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[#122943] border border-white/15 px-4 text-xs font-semibold text-white hover:bg-[#193759]">
                    <FileUp className="h-4 w-4 text-[#65B5FF]" />
                    <span>{uploadingFile === 'cover' ? 'Uploading...' : 'Upload Cover'}</span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && handleCoverUpload(e.target.files[0])}
                    />
                  </label>
                  {coverUrl && <span className="text-xs text-[#65B5FF] truncate">{coverUrl}</span>}
                </div>
              </div>

              {contentType !== 'audiobook' && (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[#A8B8CC]">
                    eBook File (EPUB or PDF)
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[#122943] border border-white/15 px-4 text-xs font-semibold text-white hover:bg-[#193759]">
                      <FileUp className="h-4 w-4 text-[#65B5FF]" />
                      <span>{uploadingFile === 'ebook' ? 'Uploading...' : 'Upload EPUB/PDF'}</span>
                      <input
                        type="file"
                        accept=".epub,.pdf"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handleEbookUpload(e.target.files[0])}
                      />
                    </label>
                    {ebookMediaId && (
                      <span className="text-xs text-[#65B5FF] font-mono-num">{ebookMediaId}</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Licensing & Homepage Placement */}
            <div className="grid gap-4 sm:grid-cols-3 border-t border-white/10 pt-5">
              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Licence Type</label>
                <select
                  value={licenseType}
                  onChange={(e) => setLicenseType(e.target.value as LicenseType)}
                  className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#071426] px-3 text-xs text-white"
                >
                  <option value="demo_original">Demo Original</option>
                  <option value="demo_public_domain">Demo Public Domain</option>
                  <option value="commercial_licensed">Commercial Licensed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Rights Holder</label>
                <input
                  type="text"
                  value={licenseHolder}
                  onChange={(e) => setLicenseHolder(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#071426] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#A8B8CC] mb-1.5">Licence Expiry</label>
                <input
                  type="date"
                  value={licenseExpiry}
                  onChange={(e) => setLicenseExpiry(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#071426] px-3 text-xs text-white font-mono-num"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#A8B8CC]">
              {[
                { label: 'Featured Hero', val: featured, set: setFeatured },
                { label: "Editor's Pick", val: editorsPick, set: setEditorsPick },
                { label: 'Trending', val: trending, set: setTrending },
                { label: 'Short Story', val: shortStory, set: setShortStory },
                { label: 'Kids Zone', val: kidsZone, set: setKidsZone },
                { label: 'Sleep Story', val: sleepStory, set: setSleepStory },
              ].map((flag) => (
                <label key={flag.label} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={flag.val}
                    onChange={(e) => flag.set(e.target.checked)}
                    className="accent-[#267BFF]"
                  />
                  <span>{flag.label}</span>
                </label>
              ))}
            </div>

            {/* Chapters & Audio Files */}
            <div className="space-y-3 border-t border-white/10 pt-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Chapters & Audio Files (MP3 / M4A)</h3>
                <button
                  type="button"
                  onClick={() =>
                    setChapters((prev) => [
                      ...prev,
                      { id: `ch-${prev.length + 1}`, title: `Chapter ${prev.length + 1}`, durationSeconds: 300, textContent: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#122943] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Chapter</span>
                </button>
              </div>

              {chapters.map((ch, idx) => (
                <div key={ch.id} className="rounded-2xl border border-white/10 bg-[#071426] p-4 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3 items-center">
                    <input
                      type="text"
                      value={ch.title}
                      onChange={(e) =>
                        setChapters((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                        )
                      }
                      placeholder="Chapter title"
                      className="min-h-[40px] rounded-xl border border-white/15 bg-[#0D1D33] px-3 text-xs text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      value={ch.durationSeconds}
                      onChange={(e) =>
                        setChapters((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, durationSeconds: Number(e.target.value) } : item
                          )
                        )
                      }
                      placeholder="Duration (sec)"
                      className="min-h-[40px] rounded-xl border border-white/15 bg-[#0D1D33] px-3 text-xs text-white font-mono-num"
                    />
                    <div className="flex items-center gap-2">
                      {contentType !== 'ebook' && (
                        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#122943] px-3 text-xs font-semibold text-white">
                          <Headphones className="h-3.5 w-3.5 text-[#65B5FF]" />
                          <span>
                            {uploadingFile === `audio-${idx}`
                              ? 'Uploading...'
                              : ch.audioMediaId
                              ? 'Replace Audio'
                              : 'Upload MP3/M4A'}
                          </span>
                          <input
                            type="file"
                            accept=".mp3,.m4a,audio/mpeg,audio/mp4"
                            className="hidden"
                            onChange={(e) =>
                              e.target.files?.[0] && handleChapterAudioUpload(idx, e.target.files[0])
                            }
                          />
                        </label>
                      )}
                      {chapters.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setChapters((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 text-[#A8B8CC] hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={ch.textContent || ''}
                    onChange={(e) =>
                      setChapters((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, textContent: e.target.value } : item))
                      )
                    }
                    placeholder="Optional built-in reader text or transcript for this chapter..."
                    className="w-full rounded-xl border border-white/15 bg-[#0D1D33] p-2.5 text-xs text-white"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
              <button
                type="button"
                disabled={savingBook}
                onClick={() => handleSaveBook('published')}
                className="min-h-[46px] rounded-xl bg-[#267BFF] px-6 text-sm font-semibold text-white hover:bg-[#1E68E0]"
              >
                {savingBook ? 'Saving...' : 'Publish to Library'}
              </button>
              <button
                type="button"
                disabled={savingBook}
                onClick={() => handleSaveBook('draft')}
                className="min-h-[46px] rounded-xl border border-white/15 bg-[#122943] px-5 text-sm font-semibold text-white"
              >
                Save as Draft
              </button>
              {status !== 'draft' && (
                <span className="text-xs text-[#A8B8CC]">Current status: {status}</span>
              )}
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-white">Users & Subscription Access</h2>

            <form onSubmit={handleAddAdmin} className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={newAdminUid}
                onChange={(e) => setNewAdminUid(e.target.value)}
                placeholder="Authorize Admin Firebase UID..."
                className="flex-1 min-w-[240px] min-h-[42px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
              />
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-[#267BFF] px-4 text-xs font-semibold text-white"
              >
                Grant Admin Studio Role
              </button>
            </form>

            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0D1D33]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/10 text-xs text-[#A8B8CC]">
                  <tr>
                    <th className="p-3.5">User</th>
                    <th className="p-3.5">UID</th>
                    <th className="p-3.5">Language</th>
                    <th className="p-3.5">Subscription Tier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="p-3.5">
                        <p className="font-semibold text-white">{u.name}</p>
                        <p className="text-xs text-[#A8B8CC]">{u.email}</p>
                      </td>
                      <td className="p-3.5 font-mono-num text-xs text-[#A8B8CC]">{u.uid}</td>
                      <td className="p-3.5 text-xs">{languageLabel(u.preferredLanguage)}</td>
                      <td className="p-3.5">
                        <select
                          value={u.activePlan}
                          onChange={(e) => handleUpdateUserTier(u.uid, e.target.value as AccessTier)}
                          className="min-h-[38px] rounded-xl border border-white/15 bg-[#071426] px-3 text-xs text-white"
                        >
                          <option value="free">Free</option>
                          <option value="basic">Basic</option>
                          <option value="gold">Gold</option>
                          <option value="premium">Premium</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'plans' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold text-white">Configurable Subscription Pricing</h2>
              <button
                type="button"
                onClick={handleSavePlans}
                className="min-h-[44px] rounded-xl bg-[#267BFF] px-5 text-sm font-semibold text-white"
              >
                Save Plan Changes
              </button>
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              {plans.map((plan, idx) => (
                <div key={plan.id} className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-white">{plan.name}</h3>
                    <label className="inline-flex items-center gap-2 text-xs text-[#65B5FF]">
                      <input
                        type="checkbox"
                        checked={plan.recommended}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, recommended: e.target.checked } : p))
                          )
                        }
                      />
                      <span>Recommended</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs text-[#A8B8CC] mb-1">Monthly Price (₹ INR)</label>
                    <input
                      type="number"
                      min={1}
                      value={plan.priceInr}
                      onChange={(e) =>
                        setPlans((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, priceInr: Number(e.target.value) } : p
                          )
                        )
                      }
                      className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#071426] px-3 text-sm text-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#A8B8CC] mb-1">Tagline</label>
                    <input
                      type="text"
                      value={plan.tagline}
                      onChange={(e) =>
                        setPlans((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, tagline: e.target.value } : p))
                        )
                      }
                      className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#071426] px-3 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#A8B8CC] mb-1">
                      Benefits (one per line)
                    </label>
                    <textarea
                      rows={6}
                      value={plan.features.join('\n')}
                      onChange={(e) =>
                        setPlans((prev) =>
                          prev.map((p, i) =>
                            i === idx
                              ? { ...p, features: e.target.value.split('\n').filter(Boolean) }
                              : p
                          )
                        )
                      }
                      className="w-full rounded-xl border border-white/15 bg-[#071426] p-3 text-xs text-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'sections' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-white">Homepage Sections & Language Categories</h2>

            <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">Homepage Curated Rows</h3>
                <button
                  type="button"
                  onClick={async () => {
                    for (const s of sections) {
                      await setDoc(doc(db, 'homepage_sections', s.id), s);
                    }
                    setNotice('Homepage sections saved.');
                  }}
                  className="min-h-[40px] rounded-xl bg-[#267BFF] px-4 text-xs font-semibold text-white"
                >
                  Save Sections
                </button>
              </div>

              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#071426] p-3.5"
                >
                  <input
                    type="text"
                    value={sec.title}
                    onChange={(e) =>
                      setSections((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s))
                      )
                    }
                    className="min-h-[38px] rounded-lg border border-white/15 bg-[#0D1D33] px-3 text-sm text-white"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-[#A8B8CC]">
                    <input
                      type="checkbox"
                      checked={sec.enabled}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, enabled: e.target.checked } : s))
                        )
                      }
                    />
                    <span>Visible on Home</span>
                  </label>
                </div>
              ))}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCatName.trim()) return;
                const id = `cat_${newCatLang}_${Date.now()}`;
                await setDoc(doc(db, 'categories', id), {
                  id,
                  language: newCatLang,
                  name: newCatName.trim(),
                  orderIndex: 50,
                });
                setNewCatName('');
                setNotice(`Added category "${newCatName.trim()}" to ${languageLabel(newCatLang)}.`);
              }}
              className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5 flex flex-wrap items-center gap-3"
            >
              <FolderPlus className="h-5 w-5 text-[#65B5FF]" />
              <select
                value={newCatLang}
                onChange={(e) => setNewCatLang(e.target.value as LanguageCode)}
                className="min-h-[42px] rounded-xl border border-white/15 bg-[#071426] px-3 text-sm text-white"
              >
                <option value="english">English</option>
                <option value="bengali">বাংলা</option>
                <option value="hindi">हिन्दी</option>
              </select>
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="New category name..."
                className="flex-1 min-h-[42px] rounded-xl border border-white/15 bg-[#071426] px-3.5 text-sm text-white"
              />
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-[#267BFF] px-4 text-xs font-semibold text-white"
              >
                Add Category
              </button>
            </form>
          </div>
        )}

        {tab === 'messages' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold text-white">Customer Support Messages ({messages.length})</h2>
            {messages.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-10 text-center text-sm text-[#A8B8CC]">
                No support inquiries received yet.
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-white">{m.subject}</h3>
                      <p className="text-xs text-[#A8B8CC]">
                        {m.name} ({m.email}) · {new Date(m.createdAt).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const next = m.status === 'open' ? 'resolved' : 'open';
                          await updateDoc(doc(db, 'contact_messages', m.id), { status: next });
                          await loadStudioData();
                        }}
                        className="rounded-xl bg-[#122943] px-3 py-1.5 text-xs font-semibold text-[#65B5FF]"
                      >
                        {m.status === 'open' ? 'Mark Resolved' : 'Resolved'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteDoc(doc(db, 'contact_messages', m.id));
                          await loadStudioData();
                        }}
                        className="p-1.5 text-[#A8B8CC] hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-[#A8B8CC]">{m.message}</p>
                </div>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}
