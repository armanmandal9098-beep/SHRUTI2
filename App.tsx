import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  BookOpen,
  Compass,
  Crown,
  Globe,
  Headphones,
  Home,
  Library,
  Play,
  Search,
  User as UserIcon,
} from 'lucide-react';
import { auth, testFirestoreConnection } from './lib/firebase';
import {
  addBookmark,
  ensureUserProfile,
  fetchChaptersForBook,
  fetchHomepageSections,
  fetchPlans,
  fetchPublishedCatalogue,
  fetchUserLibraryData,
  getAuthHeader,
  languageLabel,
  removeBookmark,
  saveListeningProgress,
  saveReadingProgress,
  upsertLibraryItem,
} from './lib/shrutiData';
import { DEFAULT_HOMEPAGE_SECTIONS, DEFAULT_PLANS, hasTierAccess } from './shared/catalogData';
import type {
  AccessTier,
  Book,
  Bookmark,
  Chapter,
  HomepageSection,
  LanguageCode,
  LibraryItem,
  ListeningProgress,
  NotificationItem,
  PaymentRecord,
  ReadingProgress,
  SubscriptionPlan,
  UserProfile,
} from './shared/types';
import { AudioPlayerOverlay } from './components/AudioPlayerOverlay';
import { AuthView } from './components/AuthView';
import { BookCard } from './components/BookCard';
import { BookCover } from './components/BookCover';
import { BookDetailView } from './components/BookDetailView';
import { EbookReaderOverlay } from './components/EbookReaderOverlay';
import { ExploreSearchView } from './components/ExploreSearchView';
import { LanguageLibraryView } from './components/LanguageLibraryView';
import { LibraryView } from './components/LibraryView';
import { ProfileView } from './components/ProfileView';
import { SubscriptionView } from './components/SubscriptionView';

type NavDestination =
  | 'home'
  | 'explore'
  | 'audiobooks'
  | 'ebooks'
  | 'lang_english'
  | 'lang_bengali'
  | 'lang_hindi'
  | 'library'
  | 'plans'
  | 'profile';

class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#071426] flex items-center justify-center p-6 text-white">
          <div className="max-w-md w-full rounded-3xl border border-red-400/30 bg-[#0D1D33] p-6 space-y-4">
            <h1 className="text-xl font-bold">Something went wrong</h1>
            <p className="text-sm text-[#A8B8CC] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] rounded-xl bg-[#267BFF] px-5 text-sm font-semibold text-white"
            >
              Reload SHRUTI
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ShrutiCustomerApp() {
  const [authReady, setAuthReady] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [guestMode, setGuestMode] = useState(true);
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [books, setBooks] = useState<Book[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_PLANS);
  const [sections, setSections] = useState<HomepageSection[]>(DEFAULT_HOMEPAGE_SECTIONS);
  const [loadingCatalogue, setLoadingCatalogue] = useState(true);

  const [library, setLibrary] = useState<Record<string, LibraryItem>>({});
  const [listening, setListening] = useState<Record<string, ListeningProgress>>({});
  const [reading, setReading] = useState<Record<string, ReadingProgress>>({});
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);

  const [nav, setNav] = useState<NavDestination>('home');
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [searchSeed, setSearchSeed] = useState('');
  const [activeAuthor, setActiveAuthor] = useState<string | null>(null);

  // Active Audio Player & eBook Reader overlays
  const [audioSession, setAudioSession] = useState<{
    book: Book;
    chapters: Chapter[];
    chapterIndex: number;
    positionSeconds: number;
  } | null>(null);
  const [readerSession, setReaderSession] = useState<{
    book: Book;
    chapters: Chapter[];
    chapterIndex: number;
  } | null>(null);

  // Detect Firebase password-reset deep link parameters
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const resetOobCode =
    urlParams.get('mode') === 'resetPassword' ? urlParams.get('oobCode') : null;

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 650);
    testFirestoreConnection();
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (resetOobCode) {
      setShowAuthScreen(true);
    }
  }, [resetOobCode]);

  // Load public catalogue, plans, and homepage sections
  useEffect(() => {
    let active = true;
    setLoadingCatalogue(true);
    Promise.all([fetchPublishedCatalogue(), fetchPlans(), fetchHomepageSections()])
      .then(([cat, pl, secs]) => {
        if (!active) return;
        setBooks(cat);
        setPlans(pl);
        setSections(secs);
      })
      .finally(() => {
        if (active) setLoadingCatalogue(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Auth Readiness Gate & User Data Sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const profile = await ensureUserProfile(
            fbUser.uid,
            fbUser.email || '',
            fbUser.displayName || 'Listener',
            fbUser.photoURL || undefined
          );
          // Sync server-verified subscription tier & payment history
          const headers = await getAuthHeader();
          let effectivePlan = profile.activePlan;
          let expiry = profile.subscriptionExpiry;
          try {
            const subRes = await fetch('/api/subscription/status', { headers });
            if (subRes.ok) {
              const subData = (await subRes.json()) as {
                subscription?: { planId: AccessTier; expiresAt: string };
                payments?: PaymentRecord[];
              };
              if (subData.subscription && subData.subscription.planId !== 'free') {
                effectivePlan = subData.subscription.planId;
                expiry = subData.subscription.expiresAt;
              }
              if (subData.payments) setPayments(subData.payments);
            }
          } catch {
            // Non-blocking
          }
          setUserProfile({ ...profile, activePlan: effectivePlan, subscriptionExpiry: expiry });
          const userData = await fetchUserLibraryData(fbUser.uid);
          setLibrary(userData.library);
          setListening(userData.listening);
          setReading(userData.reading);
          setBookmarks(userData.bookmarks);
          setNotifications(userData.notifications);
          setShowAuthScreen(false);
        } catch {
          setUserProfile(null);
        }
      } else {
        setUserProfile(null);
        setLibrary({});
        setListening({});
        setReading({});
        setBookmarks([]);
        setNotifications([]);
        setPayments([]);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const userPlan: AccessTier = userProfile?.activePlan || 'free';

  const openBookDetail = (book: Book) => {
    setSelectedBook(book);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlayAudio = async (book: Book, chapters?: Chapter[], chapterIndex = 0) => {
    if (!hasTierAccess(userPlan, book.accessTier)) {
      if (!userProfile) {
        setShowAuthScreen(true);
      } else {
        setSelectedBook(null);
        setNav('plans');
      }
      return;
    }
    const chs = chapters && chapters.length > 0 ? chapters : await fetchChaptersForBook(book);
    const saved = listening[book.id];
    const startIdx = chapterIndex > 0 ? chapterIndex : saved?.chapterIndex ?? 0;
    const startPos = chapterIndex > 0 ? 0 : saved?.positionSeconds ?? 0;
    setAudioSession({
      book,
      chapters: chs,
      chapterIndex: startIdx,
      positionSeconds: startPos,
    });
  };

  const handleReadEbook = async (book: Book, chapters?: Chapter[], chapterIndex = 0) => {
    if (!hasTierAccess(userPlan, book.accessTier)) {
      if (!userProfile) {
        setShowAuthScreen(true);
      } else {
        setSelectedBook(null);
        setNav('plans');
      }
      return;
    }
    const chs = chapters && chapters.length > 0 ? chapters : await fetchChaptersForBook(book);
    const saved = reading[book.id];
    const startIdx = chapterIndex > 0 ? chapterIndex : saved?.chapterIndex ?? 0;
    setReaderSession({
      book,
      chapters: chs,
      chapterIndex: startIdx,
    });
  };

  const handleToggleLibrary = async (bookId: string) => {
    if (!userProfile) {
      setShowAuthScreen(true);
      return;
    }
    const current = library[bookId] || {
      bookId,
      inLibrary: false,
      isFavourite: false,
      isDownloaded: false,
      updatedAt: new Date().toISOString(),
    };
    const next: LibraryItem = {
      ...current,
      inLibrary: !current.inLibrary,
      updatedAt: new Date().toISOString(),
    };
    setLibrary((prev) => ({ ...prev, [bookId]: next }));
    await upsertLibraryItem(userProfile.uid, next);
  };

  const handleToggleFavourite = async (bookId: string) => {
    if (!userProfile) {
      setShowAuthScreen(true);
      return;
    }
    const current = library[bookId] || {
      bookId,
      inLibrary: false,
      isFavourite: false,
      isDownloaded: false,
      updatedAt: new Date().toISOString(),
    };
    const next: LibraryItem = {
      ...current,
      isFavourite: !current.isFavourite,
      updatedAt: new Date().toISOString(),
    };
    setLibrary((prev) => ({ ...prev, [bookId]: next }));
    await upsertLibraryItem(userProfile.uid, next);
  };

  const handleToggleDownload = async (book: Book, chapters: Chapter[]) => {
    if (!userProfile) {
      setShowAuthScreen(true);
      return;
    }
    const current = library[book.id] || {
      bookId: book.id,
      inLibrary: true,
      isFavourite: false,
      isDownloaded: false,
      updatedAt: new Date().toISOString(),
    };
    const nextDownloaded = !current.isDownloaded;
    const offlineKey = `shruti_offline_${book.id}`;
    if (nextDownloaded) {
      try {
        localStorage.setItem(offlineKey, JSON.stringify({ book, chapters }));
      } catch {
        // Storage quota fallback
      }
    } else {
      localStorage.removeItem(offlineKey);
    }
    const next: LibraryItem = {
      ...current,
      isDownloaded: nextDownloaded,
      inLibrary: true,
      updatedAt: new Date().toISOString(),
    };
    setLibrary((prev) => ({ ...prev, [book.id]: next }));
    await upsertLibraryItem(userProfile.uid, next);
  };

  const handleListeningSave = async (progress: ListeningProgress) => {
    setListening((prev) => ({ ...prev, [progress.bookId]: progress }));
    if (userProfile) {
      await saveListeningProgress(userProfile.uid, progress);
    }
  };

  const handleReadingSave = async (progress: ReadingProgress) => {
    setReading((prev) => ({ ...prev, [progress.bookId]: progress }));
    if (userProfile) {
      await saveReadingProgress(userProfile.uid, progress);
    }
  };

  const handleAddBookmark = async (
    bookId: string,
    mediaType: 'audiobook' | 'ebook',
    chapterIndex: number,
    label: string,
    positionSeconds?: number,
    locationRef?: string
  ) => {
    const bm: Bookmark = {
      id: `bm_${Date.now()}`,
      bookId,
      mediaType,
      chapterIndex,
      ...(typeof positionSeconds === 'number' ? { positionSeconds } : {}),
      ...(locationRef ? { locationRef } : {}),
      label: label.slice(0, 240),
      createdAt: new Date().toISOString(),
    };
    setBookmarks((prev) => [bm, ...prev]);
    if (userProfile) {
      await addBookmark(userProfile.uid, bm);
    }
  };

  const handleRemoveBookmark = async (bookmarkId: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
    if (userProfile) {
      await removeBookmark(userProfile.uid, bookmarkId);
    }
  };

  if (showSplash && !authReady) {
    return (
      <div className="min-h-screen bg-[#071426] flex flex-col items-center justify-center gap-4 text-white">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#267BFF] shadow-xl shadow-[#267BFF]/30">
          <Headphones className="h-8 w-8 text-white" />
        </div>
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">SHRUTI</h1>
          <p className="text-sm text-[#A8B8CC]">Every Story Has a Voice.</p>
        </div>
      </div>
    );
  }

  if (showAuthScreen && !userProfile) {
    return (
      <AuthView
        oobCode={resetOobCode}
        onSuccess={() => setShowAuthScreen(false)}
        onBrowseAsGuest={() => {
          setGuestMode(true);
          setShowAuthScreen(false);
        }}
      />
    );
  }

  if (!guestMode && !userProfile) {
    return (
      <AuthView
        oobCode={resetOobCode}
        onSuccess={() => setShowAuthScreen(false)}
        onBrowseAsGuest={() => setGuestMode(true)}
      />
    );
  }

  const featuredBook = books.find((b) => b.featured) || books[0];
  const continueListeningBooks = books.filter((b) => listening[b.id] && !listening[b.id].completed);
  const continueReadingBooks = books.filter((b) => reading[b.id] && !reading[b.id].completed);

  const uniqueAuthors = Array.from(new Set(books.map((b) => b.author))).slice(0, 8);

  const getSectionBooks = (filterKey: string): Book[] => {
    if (filterKey === 'trending') return books.filter((b) => b.trending);
    if (filterKey === 'ebook') return books.filter((b) => b.contentType !== 'audiobook');
    if (filterKey === 'recent') return books.slice(0, 10);
    if (filterKey === 'recommended') {
      const prefLang = userProfile?.preferredLanguage;
      return prefLang ? books.filter((b) => b.language === prefLang) : books.filter((b) => b.editorsPick);
    }
    if (filterKey === 'editorsPick') return books.filter((b) => b.editorsPick);
    if (filterKey === 'shortStory') return books.filter((b) => b.shortStory);
    if (filterKey === 'dailyDiscovery') return books.filter((b) => b.dailyDiscovery);
    if (filterKey === 'kidsZone') return books.filter((b) => b.kidsZone);
    if (filterKey === 'study') {
      return books.filter((b) =>
        ['Finance', 'Technology', 'Business', 'Education', 'Science', 'आत्म-विकास', 'व्यवसाय'].includes(
          b.category
        )
      );
    }
    if (filterKey === 'sleepStory') return books.filter((b) => b.sleepStory);
    if (filterKey === 'newRelease') return books.slice(0, 8);
    return books;
  };

  const navigateTo = (dest: NavDestination) => {
    setSelectedBook(null);
    setActiveAuthor(null);
    setNav(dest);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const greetingName = userProfile?.name?.split(' ')[0] || 'Listener';

  return (
    <div className="min-h-screen bg-[#071426] text-white flex">
      {/* Desktop Sidebar Navigation */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-white/10 bg-[#0D1D33] px-4 py-6 sticky top-0 h-screen overflow-y-auto">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-3 px-2 text-left"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#267BFF] text-white">
              <Headphones className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold tracking-tight text-white">SHRUTI</span>
          </button>

          <nav className="space-y-1">
            {(
              [
                { id: 'home', label: 'Home', icon: Home },
                { id: 'explore', label: 'Explore & Search', icon: Compass },
                { id: 'audiobooks', label: 'Audiobooks', icon: Headphones },
                { id: 'ebooks', label: 'eBooks', icon: BookOpen },
                { id: 'library', label: 'My Library', icon: Library },
                { id: 'plans', label: 'Plans & Pricing', icon: Crown },
                { id: 'profile', label: 'Profile', icon: UserIcon },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = nav === item.id && !selectedBook;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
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

          {/* Separate Language Libraries */}
          <div className="border-t border-white/10 pt-5 space-y-1">
            <p className="px-3 pb-1 text-xs font-semibold text-[#A8B8CC]/70 flex items-center gap-2">
              <Globe className="h-3.5 w-3.5" />
              <span>Language Libraries</span>
            </p>
            {(
              [
                { id: 'lang_english', label: 'English Library' },
                { id: 'lang_bengali', label: 'বাংলা লাইব্রেরি' },
                { id: 'lang_hindi', label: 'हिन्दी लाइब्रेरी' },
              ] as const
            ).map((item) => {
              const active = nav === item.id && !selectedBook;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`flex w-full min-h-[40px] items-center rounded-xl px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#122943] text-[#65B5FF] font-semibold'
                      : 'text-[#A8B8CC] hover:bg-[#122943]/60 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-white/10">
          {userProfile ? (
            <button
              type="button"
              onClick={() => navigateTo('profile')}
              className="flex w-full items-center gap-3 rounded-xl bg-[#122943] p-2.5 text-left hover:bg-[#183556]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#267BFF] text-sm font-bold text-white">
                {userProfile.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{userProfile.name}</p>
                <p className="truncate text-[11px] text-[#65B5FF] capitalize">{userPlan} Plan</p>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthScreen(true)}
              className="w-full min-h-[44px] rounded-xl bg-[#267BFF] text-sm font-semibold text-white hover:bg-[#1E68E0]"
            >
              Sign In / Join
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Compact Responsive Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-white/10 bg-[#071426]/90 px-4 py-2.5 backdrop-blur-md sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex lg:hidden items-center gap-2 shrink-0"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#267BFF] text-white">
              <Headphones className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-white">SHRUTI</span>
          </button>

          {/* Search Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigateTo('explore');
            }}
            className="relative flex-1 max-w-xl"
          >
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A8B8CC]" />
            <input
              type="search"
              value={searchSeed}
              onChange={(e) => {
                setSearchSeed(e.target.value);
                if (nav !== 'explore') {
                  setSelectedBook(null);
                  setNav('explore');
                }
              }}
              placeholder="Search audiobooks, eBooks, authors..."
              className="w-full min-h-[40px] rounded-xl border border-white/10 bg-[#0D1D33] pl-10 pr-4 text-sm text-white placeholder:text-[#A8B8CC]/60 focus:border-[#267BFF] focus:outline-none"
            />
          </form>

          {/* Language Switch Shortcuts + Auth CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1 rounded-xl bg-[#0D1D33] p-1 border border-white/10">
              {(
                [
                  { dest: 'lang_english', label: 'EN' },
                  { dest: 'lang_bengali', label: 'বাংলা' },
                  { dest: 'lang_hindi', label: 'हिन्दी' },
                ] as const
              ).map((l) => (
                <button
                  key={l.dest}
                  type="button"
                  onClick={() => navigateTo(l.dest)}
                  className={`min-h-[30px] rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    nav === l.dest ? 'bg-[#267BFF] text-white' : 'text-[#A8B8CC] hover:text-white'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            {!userProfile ? (
              <button
                type="button"
                onClick={() => setShowAuthScreen(true)}
                className="min-h-[40px] rounded-xl bg-[#267BFF] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#1E68E0] whitespace-nowrap"
              >
                Sign In
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo('plans')}
                className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#122943] border border-white/10 px-3.5 text-xs font-semibold text-[#65B5FF] hover:text-white whitespace-nowrap"
              >
                <Crown className="h-3.5 w-3.5" />
                <span className="capitalize">{userPlan}</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 pt-6 pb-28 lg:pb-16 sm:px-6 lg:px-8">
          {selectedBook ? (
            <BookDetailView
              book={selectedBook}
              user={userProfile}
              libraryItem={library[selectedBook.id]}
              onBack={() => setSelectedBook(null)}
              onPlayAudio={handlePlayAudio}
              onReadEbook={handleReadEbook}
              onToggleLibrary={handleToggleLibrary}
              onToggleFavourite={handleToggleFavourite}
              onToggleDownload={handleToggleDownload}
              onRequireAuth={() => setShowAuthScreen(true)}
              onUpgradePlan={() => {
                setSelectedBook(null);
                setNav('plans');
              }}
            />
          ) : nav === 'home' ? (
            <div className="space-y-9">
              {/* Welcome & Mobile Language Quick Access */}
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    Good evening, {greetingName}
                  </h1>
                  <p className="mt-1 text-sm text-[#A8B8CC]">
                    Every Story Has a Voice — pick up a chapter or explore three language libraries.
                  </p>
                </div>

                <div className="flex lg:hidden items-center gap-2">
                  {(
                    [
                      { dest: 'lang_english', label: 'English' },
                      { dest: 'lang_bengali', label: 'বাংলা' },
                      { dest: 'lang_hindi', label: 'हिन्दी' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.dest}
                      type="button"
                      onClick={() => navigateTo(item.dest)}
                      className="min-h-[38px] rounded-xl border border-white/10 bg-[#0D1D33] px-3 text-xs font-semibold text-white"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Featured Audiobook Hero Spotlight */}
              {featuredBook && (
                <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0D1D33]">
                  <img
                    src="/src/assets/images/shruti_hero_banner_1797150137536.jpg"
                    alt="SHRUTI Featured Audiobook"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#071426] via-[#071426]/85 to-transparent" />

                  <div className="relative z-10 grid gap-6 p-6 sm:p-8 lg:p-10 md:grid-cols-12 items-center">
                    <div className="md:col-span-8 space-y-4">
                      <p className="text-xs font-semibold tracking-wider text-[#65B5FF]">
                        Featured Edition · {languageLabel(featuredBook.language)} · {featuredBook.category}
                      </p>
                      <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
                        {featuredBook.title}
                      </h2>
                      <p className="max-w-xl text-sm sm:text-base leading-relaxed text-[#A8B8CC]">
                        {featuredBook.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => handlePlayAudio(featuredBook)}
                          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#267BFF] px-6 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          <span>Listen Now</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openBookDetail(featuredBook)}
                          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-white/15 bg-[#122943]/80 px-5 text-sm font-semibold text-white hover:bg-[#183658] transition-colors"
                        >
                          <span>Book Details</span>
                        </button>
                      </div>
                    </div>
                    <div className="hidden md:flex md:col-span-4 justify-end">
                      <BookCover
                        book={featuredBook}
                        size="lg"
                        className="aspect-[3/4] w-48 rounded-2xl shadow-2xl border border-white/15"
                      />
                    </div>
                  </div>
                </section>
              )}

              {/* Continue Listening */}
              {continueListeningBooks.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-lg sm:text-xl font-bold text-white">Continue Listening</h2>
                  <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                    {continueListeningBooks.map((b) => {
                      const p = listening[b.id];
                      const pct = Math.round((p.positionSeconds / Math.max(1, p.durationSeconds)) * 100);
                      return (
                        <BookCard
                          key={b.id}
                          book={b}
                          userPlan={userPlan}
                          progressPercent={pct}
                          compact
                          onSelect={openBookDetail}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Continue Reading */}
              {continueReadingBooks.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-lg sm:text-xl font-bold text-white">Continue Reading</h2>
                  <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                    {continueReadingBooks.map((b) => (
                      <BookCard
                        key={b.id}
                        book={b}
                        userPlan={userPlan}
                        progressPercent={reading[b.id]?.progressPercent}
                        compact
                        onSelect={openBookDetail}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Curated Home Rails */}
              {loadingCatalogue ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-64 rounded-2xl bg-[#0D1D33] animate-pulse" />
                  ))}
                </div>
              ) : (
                sections.map((sec) => {
                  const rowBooks = getSectionBooks(sec.filterKey);
                  if (rowBooks.length === 0) return null;
                  return (
                    <section key={sec.id} className="space-y-3">
                      <div className="flex items-baseline justify-between gap-4">
                        <div>
                          <h2 className="text-lg sm:text-xl font-bold text-white">{sec.title}</h2>
                          {sec.subtitle && <p className="text-xs text-[#A8B8CC]">{sec.subtitle}</p>}
                        </div>
                      </div>
                      <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                        {rowBooks.map((b) => (
                          <BookCard
                            key={b.id}
                            book={b}
                            userPlan={userPlan}
                            compact
                            onSelect={openBookDetail}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })
              )}

              {/* Popular Authors Spotlight */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-white">Popular Authors</h2>
                    <p className="text-xs text-[#A8B8CC]">
                      Select any author to explore their works on SHRUTI
                    </p>
                  </div>
                  {activeAuthor && (
                    <button
                      type="button"
                      onClick={() => setActiveAuthor(null)}
                      className="text-xs font-semibold text-[#65B5FF]"
                    >
                      Show all
                    </button>
                  )}
                </div>

                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                  {uniqueAuthors.map((author) => {
                    const active = activeAuthor === author;
                    return (
                      <button
                        key={author}
                        type="button"
                        onClick={() => {
                          setSearchSeed(author);
                          navigateTo('explore');
                        }}
                        className={`shrink-0 flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${
                          active
                            ? 'border-[#267BFF] bg-[#122943]'
                            : 'border-white/10 bg-[#0D1D33] hover:bg-[#122943]'
                        }`}
                      >
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#267BFF]/20 text-sm font-bold text-[#65B5FF]">
                          {author.charAt(0)}
                        </div>
                        <span className="text-sm font-medium text-white whitespace-nowrap">{author}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : nav === 'explore' ? (
            <ExploreSearchView
              books={books}
              userPlan={userPlan}
              initialQuery={searchSeed}
              onSelectBook={openBookDetail}
            />
          ) : nav === 'audiobooks' ? (
            <ExploreSearchView
              books={books}
              userPlan={userPlan}
              initialTypeFilter="audiobook"
              onSelectBook={openBookDetail}
            />
          ) : nav === 'ebooks' ? (
            <ExploreSearchView
              books={books}
              userPlan={userPlan}
              initialTypeFilter="ebook"
              onSelectBook={openBookDetail}
            />
          ) : nav === 'lang_english' ? (
            <LanguageLibraryView
              language="english"
              books={books}
              userPlan={userPlan}
              onSelectBook={openBookDetail}
            />
          ) : nav === 'lang_bengali' ? (
            <LanguageLibraryView
              language="bengali"
              books={books}
              userPlan={userPlan}
              onSelectBook={openBookDetail}
            />
          ) : nav === 'lang_hindi' ? (
            <LanguageLibraryView
              language="hindi"
              books={books}
              userPlan={userPlan}
              onSelectBook={openBookDetail}
            />
          ) : nav === 'library' ? (
            <LibraryView
              books={books}
              user={userProfile}
              library={library}
              listening={listening}
              reading={reading}
              bookmarks={bookmarks}
              onSelectBook={openBookDetail}
              onRemoveBookmark={handleRemoveBookmark}
              onRequireAuth={() => setShowAuthScreen(true)}
            />
          ) : nav === 'plans' ? (
            <SubscriptionView
              plans={plans}
              user={userProfile}
              onRequireAuth={() => setShowAuthScreen(true)}
              onSubscriptionUpdated={(newPlan, expiresAt) => {
                if (userProfile) {
                  setUserProfile({ ...userProfile, activePlan: newPlan, subscriptionExpiry: expiresAt });
                }
              }}
            />
          ) : (
            <ProfileView
              user={userProfile}
              payments={payments}
              notifications={notifications}
              onRequireAuth={() => setShowAuthScreen(true)}
              onProfileUpdated={(updated) => setUserProfile(updated)}
              onNotificationsRead={(id) =>
                setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
              }
              onOpenPlans={() => navigateTo('plans')}
              onLogout={async () => {
                await signOut(auth);
                setNav('home');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (exact 5 tabs requested) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-5 items-center border-t border-white/10 bg-[#0D1D33]/95 backdrop-blur-md lg:hidden"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'explore', label: 'Explore', icon: Compass },
            { id: 'audiobooks', label: 'Audiobooks', icon: Headphones },
            { id: 'library', label: 'Library', icon: Library },
            { id: 'profile', label: 'Profile', icon: UserIcon },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = nav === tab.id && !selectedBook;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTo(tab.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                active ? 'text-[#65B5FF]' : 'text-[#A8B8CC]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Audiobook Player Overlay / Mini-Player */}
      {audioSession && (
        <AudioPlayerOverlay
          book={audioSession.book}
          chapters={audioSession.chapters}
          initialChapterIndex={audioSession.chapterIndex}
          initialPositionSeconds={audioSession.positionSeconds}
          bookmarks={bookmarks}
          onProgressSave={handleListeningSave}
          onAddBookmark={(chIdx, posSec, label) =>
            handleAddBookmark(audioSession.book.id, 'audiobook', chIdx, label, posSec)
          }
          onRemoveBookmark={handleRemoveBookmark}
          onClose={() => setAudioSession(null)}
        />
      )}

      {/* Active eBook Reader Overlay */}
      {readerSession && (
        <EbookReaderOverlay
          book={readerSession.book}
          chapters={readerSession.chapters}
          initialChapterIndex={readerSession.chapterIndex}
          initialTheme={userProfile?.readingTheme || 'dark'}
          initialFontSize={userProfile?.readingFontSize || 18}
          bookmarks={bookmarks}
          onProgressSave={handleReadingSave}
          onAddBookmark={(chIdx, label, loc) =>
            handleAddBookmark(readerSession.book.id, 'ebook', chIdx, label, undefined, loc)
          }
          onRemoveBookmark={handleRemoveBookmark}
          onClose={() => setReaderSession(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ShrutiCustomerApp />
    </ErrorBoundary>
  );
}
