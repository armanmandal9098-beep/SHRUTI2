import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  BookmarkCheck,
  Check,
  Download,
  Heart,
  Headphones,
  Lock,
  Plus,
  Star,
} from 'lucide-react';
import {
  fetchBookReviews,
  fetchChaptersForBook,
  formatClock,
  formatDuration,
  languageLabel,
  submitBookReview,
  tierLabel,
} from '../lib/shrutiData';
import { hasTierAccess } from '../shared/catalogData';
import type {
  AccessTier,
  Book,
  BookReview,
  Chapter,
  LibraryItem,
  UserProfile,
} from '../shared/types';
import { BookCover } from './BookCover';

interface BookDetailViewProps {
  book: Book;
  user: UserProfile | null;
  libraryItem?: LibraryItem;
  onBack: () => void;
  onPlayAudio: (book: Book, chapters: Chapter[], chapterIdx?: number) => void;
  onReadEbook: (book: Book, chapters: Chapter[], chapterIdx?: number) => void;
  onToggleLibrary: (bookId: string) => void;
  onToggleFavourite: (bookId: string) => void;
  onToggleDownload: (book: Book, chapters: Chapter[]) => void;
  onRequireAuth: () => void;
  onUpgradePlan: () => void;
}

export function BookDetailView({
  book,
  user,
  libraryItem,
  onBack,
  onPlayAudio,
  onReadEbook,
  onToggleLibrary,
  onToggleFavourite,
  onToggleDownload,
  onRequireAuth,
  onUpgradePlan,
}: BookDetailViewProps) {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [reviews, setReviews] = useState<BookReview[]>([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const userPlan: AccessTier = user?.activePlan || 'free';
  const hasAccess = hasTierAccess(userPlan, book.accessTier);
  const canOfflineDownload =
    hasAccess &&
    (userPlan === 'gold' || userPlan === 'premium' || book.accessTier === 'free');

  useEffect(() => {
    fetchChaptersForBook(book).then(setChapters);
    fetchBookReviews(book.id).then(setReviews);
  }, [book]);

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : null;

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmittingReview(true);
    try {
      const review: BookReview = {
        userId: user.uid,
        userName: user.name,
        rating,
        ...(comment.trim() ? { comment: comment.trim().slice(0, 1000) } : {}),
        createdAt: new Date().toISOString(),
      };
      await submitBookReview(book.id, review);
      setReviews((prev) => [review, ...prev.filter((r) => r.userId !== user.uid)]);
      setComment('');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="space-y-8 pb-16">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[42px] items-center gap-2 rounded-xl px-3 text-sm font-medium text-[#A8B8CC] hover:bg-[#122943] hover:text-white transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Catalogue</span>
      </button>

      {/* Main Book Header */}
      <div className="grid gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-4 flex justify-center lg:justify-start">
          <BookCover
            book={book}
            size="lg"
            className="aspect-[3/4] w-56 sm:w-64 lg:w-full max-w-[300px] rounded-2xl shadow-2xl border border-white/10"
          />
        </div>

        <div className="lg:col-span-8 space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wide text-[#65B5FF]">
              <span>{languageLabel(book.language)}</span>
              <span aria-hidden="true" className="mx-2 text-[#A8B8CC]/50">·</span>
              <span>{book.category}</span>
              <span aria-hidden="true" className="mx-2 text-[#A8B8CC]/50">·</span>
              <span>{tierLabel(book.accessTier)} Access</span>
              {avgRating && (
                <>
                  <span aria-hidden="true" className="mx-2 text-[#A8B8CC]/50">·</span>
                  <span className="font-mono-num">{avgRating} / 5 ({reviews.length})</span>
                </>
              )}
            </p>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              {book.title}
            </h1>
            {book.subtitle && <p className="text-base text-[#A8B8CC]">{book.subtitle}</p>}
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#A8B8CC] border-y border-white/10 py-3">
            <span>
              Author: <strong className="font-semibold text-white">{book.author}</strong>
            </span>
            {book.narrator && (
              <span>
                Narrator: <strong className="font-semibold text-white">{book.narrator}</strong>
              </span>
            )}
            <span>
              Duration:{' '}
              <strong className="font-semibold text-white font-mono-num">
                {formatDuration(book.durationSeconds)}
              </strong>
            </span>
          </div>

          <p className="text-sm sm:text-base leading-relaxed text-[#A8B8CC]">{book.description}</p>

          {/* Licensing & Demo Transparency */}
          <p className="text-xs text-[#A8B8CC]/80">
            Rights & Catalogue Label:{' '}
            {book.licenseType === 'commercial_licensed'
              ? `Licensed distribution (${book.licenseHolder || 'Verified Publisher'}${
                  book.licenseExpiry ? `, valid through ${book.licenseExpiry}` : ''
                })`
              : 'Demo / Public-domain sample edition for SHRUTI preview — not claimed as commercially licensed.'}
          </p>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {!hasAccess ? (
              <button
                type="button"
                onClick={() => (user ? onUpgradePlan() : onRequireAuth())}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#267BFF] px-6 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {user
                    ? `Unlock with ${tierLabel(book.accessTier)}`
                    : `Sign in to Unlock (${tierLabel(book.accessTier)})`}
                </span>
              </button>
            ) : (
              <>
                {(book.contentType === 'audiobook' || book.contentType === 'both') && (
                  <button
                    type="button"
                    onClick={() => onPlayAudio(book, chapters, 0)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#267BFF] px-6 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors"
                  >
                    <Headphones className="h-4 w-4" />
                    <span>Play Audiobook</span>
                  </button>
                )}

                {(book.contentType === 'ebook' || book.contentType === 'both') && (
                  <button
                    type="button"
                    onClick={() => onReadEbook(book, chapters, 0)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#122943] border border-white/15 px-6 text-sm font-semibold text-white hover:bg-[#183658] transition-colors"
                  >
                    <BookOpen className="h-4 w-4 text-[#65B5FF]" />
                    <span>Read eBook</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => (user ? onToggleLibrary(book.id) : onRequireAuth())}
              className={`inline-flex min-h-[46px] items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors ${
                libraryItem?.inLibrary
                  ? 'border-[#267BFF] bg-[#267BFF]/15 text-[#65B5FF]'
                  : 'border-white/15 bg-[#0D1D33] text-white hover:bg-[#122943]'
              }`}
            >
              {libraryItem?.inLibrary ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{libraryItem?.inLibrary ? 'In Library' : 'Add to Library'}</span>
            </button>

            <button
              type="button"
              aria-label="Favourite"
              onClick={() => (user ? onToggleFavourite(book.id) : onRequireAuth())}
              className={`inline-flex min-h-[46px] items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors ${
                libraryItem?.isFavourite
                  ? 'border-[#65B5FF]/60 bg-[#65B5FF]/15 text-[#65B5FF]'
                  : 'border-white/15 bg-[#0D1D33] text-[#A8B8CC] hover:text-white'
              }`}
            >
              <Heart className={`h-4 w-4 ${libraryItem?.isFavourite ? 'fill-current' : ''}`} />
              <span>{libraryItem?.isFavourite ? 'Favourited' : 'Favourite'}</span>
            </button>

            {canOfflineDownload && (
              <button
                type="button"
                onClick={() => (user ? onToggleDownload(book, chapters) : onRequireAuth())}
                className={`inline-flex min-h-[46px] items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors ${
                  libraryItem?.isDownloaded
                    ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-white/15 bg-[#0D1D33] text-[#A8B8CC] hover:text-white'
                }`}
              >
                {libraryItem?.isDownloaded ? (
                  <BookmarkCheck className="h-4 w-4" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>{libraryItem?.isDownloaded ? 'Saved Offline' : 'Save Offline'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Chapters Section */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-white">Chapters ({chapters.length})</h2>
        <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#0D1D33]">
          {chapters.map((ch, idx) => (
            <div
              key={ch.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#122943]/60 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">{ch.title}</p>
                <p className="text-xs text-[#A8B8CC] font-mono-num">{formatClock(ch.durationSeconds)}</p>
              </div>
              <div className="flex items-center gap-2">
                {hasAccess && (book.contentType === 'audiobook' || book.contentType === 'both') && (
                  <button
                    type="button"
                    onClick={() => onPlayAudio(book, chapters, idx)}
                    className="min-h-[38px] rounded-xl bg-[#122943] px-3.5 text-xs font-semibold text-white hover:bg-[#267BFF] transition-colors"
                  >
                    Listen
                  </button>
                )}
                {hasAccess && (book.contentType === 'ebook' || book.contentType === 'both') && (
                  <button
                    type="button"
                    onClick={() => onReadEbook(book, chapters, idx)}
                    className="min-h-[38px] rounded-xl border border-white/15 px-3.5 text-xs font-semibold text-[#A8B8CC] hover:text-white transition-colors"
                  >
                    Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Ratings & Reviews */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-white">Listener & Reader Reviews</h2>

        <form onSubmit={handleReviewSubmit} className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-white">Rate this edition</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`Rate ${star} stars`}
                  onClick={() => setRating(star)}
                  className="p-1.5"
                >
                  <Star
                    className={`h-5 w-5 ${
                      star <= rating ? 'fill-[#65B5FF] text-[#65B5FF]' : 'text-[#A8B8CC]/40'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Share your thoughts on the narration or story..."
            className="w-full rounded-xl border border-white/15 bg-[#071426] p-3 text-sm text-white placeholder:text-[#A8B8CC]/50 focus:border-[#267BFF] focus:outline-none"
          />

          <button
            type="submit"
            disabled={submittingReview}
            className="min-h-[42px] rounded-xl bg-[#267BFF] px-5 text-sm font-semibold text-white hover:bg-[#1E68E0] transition-colors disabled:opacity-60"
          >
            {user ? 'Post Review' : 'Sign In to Post Review'}
          </button>
        </form>

        {reviews.length === 0 ? (
          <p className="text-sm text-[#A8B8CC]">Be the first to review this title.</p>
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <div key={rev.userId} className="rounded-2xl border border-white/10 bg-[#0D1D33] p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">{rev.userName}</span>
                  <span className="text-xs font-mono-num text-[#65B5FF]">{rev.rating} / 5</span>
                </div>
                {rev.comment && <p className="text-sm text-[#A8B8CC]">{rev.comment}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
