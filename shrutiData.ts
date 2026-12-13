import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_HOMEPAGE_SECTIONS,
  DEFAULT_PLANS,
  DEMO_BOOKS,
  getDemoChaptersForBook,
} from '../shared/catalogData';
import type {
  AccessTier,
  Book,
  BookReview,
  Bookmark,
  Chapter,
  ContactMessage,
  HomepageSection,
  LanguageCode,
  LibraryItem,
  ListeningProgress,
  NotificationItem,
  ReadingProgress,
  SubscriptionPlan,
  UserProfile,
} from '../shared/types';

export async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  name: string,
  photoUrl?: string
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const now = new Date().toISOString();
    const profile: UserProfile = {
      uid,
      name: name || email.split('@')[0] || 'Listener',
      email,
      ...(photoUrl ? { photoUrl } : {}),
      activePlan: 'free',
      preferredLanguage: 'english',
      readingTheme: 'dark',
      readingFontSize: 18,
      notificationsEnabled: true,
      dailyGoalMinutes: 20,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Partial<
    Pick<
      UserProfile,
      | 'name'
      | 'photoUrl'
      | 'preferredLanguage'
      | 'readingTheme'
      | 'readingFontSize'
      | 'notificationsEnabled'
      | 'dailyGoalMinutes'
    >
  >
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchPublishedCatalogue(): Promise<Book[]> {
  try {
    const q = query(
      collection(db, 'books'),
      where('status', '==', 'published'),
      limit(100)
    );
    const snap = await getDocs(q);
    const firestoreBooks = snap.docs.map((d) => d.data() as Book);
    const now = Date.now();
    // Filter out any commercial book whose licence expired
    const validPublished = firestoreBooks.filter((b) => {
      if (b.licenseExpiry && new Date(b.licenseExpiry).getTime() < now) {
        return false;
      }
      return true;
    });
    // Merge with demo catalogue (Firestore records take precedence by id)
    const map = new Map<string, Book>();
    for (const b of DEMO_BOOKS) {
      map.set(b.id, b);
    }
    for (const b of validPublished) {
      map.set(b.id, b);
    }
    return Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    // Graceful fallback to clearly-labelled demo catalogue if offline/unseeded
    return DEMO_BOOKS;
  }
}

export async function fetchChaptersForBook(book: Book): Promise<Chapter[]> {
  try {
    const q = query(
      collection(db, 'books', book.id, 'chapters'),
      orderBy('orderIndex', 'asc'),
      limit(200)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs.map((d) => d.data() as Chapter);
    }
  } catch {
    // Fall back to demo chapters if not stored in Firestore yet
  }
  return getDemoChaptersForBook(book);
}

export async function fetchPlans(): Promise<SubscriptionPlan[]> {
  try {
    const snap = await getDocs(query(collection(db, 'plans'), limit(10)));
    if (!snap.empty) {
      const list = snap.docs.map((d) => d.data() as SubscriptionPlan);
      const order = { basic: 1, gold: 2, premium: 3 };
      return list.sort((a, b) => (order[a.id] ?? 9) - (order[b.id] ?? 9));
    }
  } catch {
    // Fallback to server API
  }
  try {
    const res = await fetch('/api/plans');
    if (res.ok) {
      const data = (await res.json()) as { plans?: SubscriptionPlan[] };
      if (data.plans?.length) return data.plans;
    }
  } catch {
    // Ignore
  }
  return DEFAULT_PLANS;
}

export async function fetchHomepageSections(): Promise<HomepageSection[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'homepage_sections'), orderBy('orderIndex', 'asc'), limit(30))
    );
    if (!snap.empty) {
      return snap.docs.map((d) => d.data() as HomepageSection).filter((s) => s.enabled);
    }
  } catch {
    // Default sections
  }
  return DEFAULT_HOMEPAGE_SECTIONS;
}

export async function fetchUserLibraryData(uid: string): Promise<{
  library: Record<string, LibraryItem>;
  listening: Record<string, ListeningProgress>;
  reading: Record<string, ReadingProgress>;
  bookmarks: Bookmark[];
  notifications: NotificationItem[];
}> {
  try {
    const [libSnap, lisSnap, readSnap, bmSnap, notifSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'library'), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'listening_progress'), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'reading_progress'), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'bookmarks'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'notifications'), orderBy('createdAt', 'desc'), limit(30))),
    ]);

    const library: Record<string, LibraryItem> = {};
    libSnap.docs.forEach((d) => {
      library[d.id] = d.data() as LibraryItem;
    });

    const listening: Record<string, ListeningProgress> = {};
    lisSnap.docs.forEach((d) => {
      listening[d.id] = d.data() as ListeningProgress;
    });

    const reading: Record<string, ReadingProgress> = {};
    readSnap.docs.forEach((d) => {
      reading[d.id] = d.data() as ReadingProgress;
    });

    const bookmarks = bmSnap.docs.map((d) => d.data() as Bookmark);
    const notifications = notifSnap.docs.map((d) => d.data() as NotificationItem);

    return { library, listening, reading, bookmarks, notifications };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/library`);
  }
}

export async function upsertLibraryItem(uid: string, item: LibraryItem): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'library', item.bookId), item);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/library/${item.bookId}`);
  }
}

export async function saveListeningProgress(uid: string, progress: ListeningProgress): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'listening_progress', progress.bookId), progress);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/listening_progress/${progress.bookId}`);
  }
}

export async function saveReadingProgress(uid: string, progress: ReadingProgress): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'reading_progress', progress.bookId), progress);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/reading_progress/${progress.bookId}`);
  }
}

export async function addBookmark(uid: string, bookmark: Bookmark): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'bookmarks', bookmark.id), bookmark);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/bookmarks/${bookmark.id}`);
  }
}

export async function removeBookmark(uid: string, bookmarkId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'bookmarks', bookmarkId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/bookmarks/${bookmarkId}`);
  }
}

export async function markNotificationRead(uid: string, notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notifications/${notificationId}`);
  }
}

export async function fetchBookReviews(bookId: string): Promise<BookReview[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'books', bookId, 'reviews'), orderBy('createdAt', 'desc'), limit(25))
    );
    return snap.docs.map((d) => d.data() as BookReview);
  } catch {
    return [];
  }
}

export async function submitBookReview(bookId: string, review: BookReview): Promise<void> {
  try {
    await setDoc(doc(db, 'books', bookId, 'reviews', review.userId), review);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `books/${bookId}/reviews/${review.userId}`);
  }
}

export async function submitContactMessage(msg: ContactMessage): Promise<void> {
  try {
    await setDoc(doc(db, 'contact_messages', msg.id), msg);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `contact_messages/${msg.id}`);
  }
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'eBook';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function languageLabel(lang: LanguageCode): string {
  if (lang === 'bengali') return 'বাংলা';
  if (lang === 'hindi') return 'हिन्दी';
  return 'English';
}

export function tierLabel(tier: AccessTier): string {
  if (tier === 'free') return 'Free';
  if (tier === 'basic') return 'Basic';
  if (tier === 'gold') return 'Gold';
  return 'Premium';
}
