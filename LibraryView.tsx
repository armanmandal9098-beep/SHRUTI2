import { useState } from 'react';
import { BookOpen, Bookmark as BookmarkIcon, Clock, Download, Flame, Headphones, Heart, Trash2 } from 'lucide-react';
import { formatClock, languageLabel } from '../lib/shrutiData';
import type {
  AccessTier,
  Book,
  Bookmark,
  LibraryItem,
  ListeningProgress,
  ReadingProgress,
  UserProfile,
} from '../shared/types';
import { BookCard } from './BookCard';

interface LibraryViewProps {
  books: Book[];
  user: UserProfile | null;
  library: Record<string, LibraryItem>;
  listening: Record<string, ListeningProgress>;
  reading: Record<string, ReadingProgress>;
  bookmarks: Bookmark[];
  onSelectBook: (book: Book) => void;
  onRemoveBookmark: (bookmarkId: string) => void;
  onRequireAuth: () => void;
}

type LibraryTab =
  | 'audiobooks'
  | 'ebooks'
  | 'favourites'
  | 'downloads'
  | 'history'
  | 'bookmarks';

export function LibraryView({
  books,
  user,
  library,
  listening,
  reading,
  bookmarks,
  onSelectBook,
  onRemoveBookmark,
  onRequireAuth,
}: LibraryViewProps) {
  const [tab, setTab] = useState<LibraryTab>('audiobooks');

  if (!user) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#122943] text-[#65B5FF]">
          <BookOpen className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-bold text-white">Your Personal SHRUTI Library</h1>
        <p className="text-sm text-[#A8B8CC]">
          Sign in to save your favourite audiobooks and eBooks, download titles for offline listening, and sync bookmarks across devices.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="min-h-[48px] rounded-xl bg-[#267BFF] px-7 text-sm font-semibold text-white hover:bg-[#1E68E0]"
        >
          Sign In to Access Library
        </button>
      </div>
    );
  }

  const userPlan: AccessTier = user.activePlan;
  const bookMap = new Map(books.map((b) => [b.id, b]));

  const myAudiobooks = books.filter(
    (b) =>
      (library[b.id]?.inLibrary || listening[b.id]) &&
      (b.contentType === 'audiobook' || b.contentType === 'both')
  );
  const myEbooks = books.filter(
    (b) =>
      (library[b.id]?.inLibrary || reading[b.id]) &&
      (b.contentType === 'ebook' || b.contentType === 'both')
  );
  const myFavourites = books.filter((b) => library[b.id]?.isFavourite);
  const myDownloads = books.filter((b) => library[b.id]?.isDownloaded);

  const historyBooks = books.filter((b) => listening[b.id] || reading[b.id]);

  // Listening & Reading Challenge progress
  const totalListeningMin = Math.round(
    Object.values(listening).reduce((s, p) => s + (p.positionSeconds || 0), 0) / 60
  );
  const completedCount =
    Object.values(listening).filter((p) => p.completed).length +
    Object.values(reading).filter((p) => p.completed).length;

  const tabs: Array<{ id: LibraryTab; label: string; icon: typeof Headphones }> = [
    { id: 'audiobooks', label: `My Audiobooks (${myAudiobooks.length})`, icon: Headphones },
    { id: 'ebooks', label: `My eBooks (${myEbooks.length})`, icon: BookOpen },
    { id: 'favourites', label: `Favourites (${myFavourites.length})`, icon: Heart },
    { id: 'downloads', label: `Downloads (${myDownloads.length})`, icon: Download },
    { id: 'history', label: `History (${historyBooks.length})`, icon: Clock },
    { id: 'bookmarks', label: `Bookmarks (${bookmarks.length})`, icon: BookmarkIcon },
  ];

  const renderGrid = (items: Book[], emptyMsg: string) =>
    items.length === 0 ? (
      <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-10 text-center text-sm text-[#A8B8CC]">
        {emptyMsg}
      </div>
    ) : (
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
        {items.map((b) => {
          const lis = listening[b.id];
          const rd = reading[b.id];
          const pct = lis
            ? Math.round((lis.positionSeconds / Math.max(1, lis.durationSeconds)) * 100)
            : rd?.progressPercent;
          return (
            <BookCard
              key={b.id}
              book={b}
              userPlan={userPlan}
              progressPercent={pct}
              onSelect={onSelectBook}
            />
          );
        })}
      </div>
    );

  return (
    <div className="space-y-7 pb-16">
      {/* Reading & Listening Challenge Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#267BFF]/15 text-[#65B5FF]">
            <Flame className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-[#A8B8CC]">Daily Challenge Goal</p>
            <p className="text-lg font-bold text-white font-mono-num">
              {totalListeningMin} / {user.dailyGoalMinutes || 20} min
            </p>
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#267BFF]/15 text-[#65B5FF]">
            <Headphones className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-[#A8B8CC]">Titles Completed</p>
            <p className="text-lg font-bold text-white font-mono-num">{completedCount}</p>
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#267BFF]/15 text-[#65B5FF]">
            <BookmarkIcon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-[#A8B8CC]">Saved Bookmarks</p>
            <p className="text-lg font-bold text-white font-mono-num">{bookmarks.length}</p>
          </div>
        </div>
      </div>

      {/* Filter Segmented Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#267BFF] text-white'
                  : 'bg-[#0D1D33] text-[#A8B8CC] border border-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'audiobooks' &&
        renderGrid(myAudiobooks, 'Add audiobooks or start listening to see them here.')}
      {tab === 'ebooks' &&
        renderGrid(myEbooks, 'Open any eBook or add titles to build your reading shelf.')}
      {tab === 'favourites' &&
        renderGrid(myFavourites, 'Tap Favourite on any book page to keep it close.')}
      {tab === 'downloads' &&
        renderGrid(myDownloads, 'Save eligible books offline from their detail page for travel.')}
      {tab === 'history' &&
        renderGrid(historyBooks, 'Your listening and reading history across devices will appear here.')}

      {tab === 'bookmarks' && (
        <div className="space-y-3">
          {bookmarks.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-10 text-center text-sm text-[#A8B8CC]">
              Save timestamp or page bookmarks while listening or reading.
            </div>
          ) : (
            bookmarks.map((bm) => {
              const book = bookMap.get(bm.bookId);
              return (
                <div
                  key={bm.id}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0D1D33] p-4"
                >
                  <button
                    type="button"
                    onClick={() => book && onSelectBook(book)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-semibold text-white">{bm.label}</p>
                    <p className="text-xs text-[#A8B8CC] mt-0.5">
                      {book ? `${book.title} · ${languageLabel(book.language)}` : bm.bookId}
                      {' · '}
                      <span className="font-mono-num text-[#65B5FF]">
                        {bm.mediaType === 'audiobook'
                          ? formatClock(bm.positionSeconds ?? 0)
                          : `Ch ${bm.chapterIndex + 1}`}
                      </span>
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label="Delete bookmark"
                    onClick={() => onRemoveBookmark(bm.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-[#A8B8CC] hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
