import { Headphones, BookOpen, Lock } from 'lucide-react';
import { formatDuration, languageLabel, tierLabel } from '../lib/shrutiData';
import type { AccessTier, Book } from '../shared/types';
import { hasTierAccess } from '../shared/catalogData';
import { BookCover } from './BookCover';

interface BookCardProps {
  book: Book;
  userPlan: AccessTier;
  progressPercent?: number;
  onSelect: (book: Book) => void;
  compact?: boolean;
}

export function BookCard({ book, userPlan, progressPercent, onSelect, compact = false }: BookCardProps) {
  const locked = !hasTierAccess(userPlan, book.accessTier);
  const typeLabel =
    book.contentType === 'both'
      ? 'Audio & eBook'
      : book.contentType === 'audiobook'
      ? 'Audiobook'
      : 'eBook';

  return (
    <button
      type="button"
      onClick={() => onSelect(book)}
      className={`group text-left flex-shrink-0 rounded-2xl bg-[#122943] p-3 transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#173353] focus-visible:outline-2 focus-visible:outline-[#267BFF] ${
        compact ? 'w-[164px] sm:w-[180px]' : 'w-full'
      }`}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-[#0D1D33]">
        <BookCover book={book} className="h-full w-full" />
        <div className="absolute right-2.5 bottom-2.5 flex items-center gap-1.5 rounded-lg bg-[#071426]/85 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
          {book.contentType === 'ebook' ? (
            <BookOpen className="h-3.5 w-3.5 text-[#65B5FF]" />
          ) : (
            <Headphones className="h-3.5 w-3.5 text-[#65B5FF]" />
          )}
          <span className="font-mono-num">{formatDuration(book.durationSeconds)}</span>
        </div>
        {locked && (
          <div
            className="absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-lg bg-[#071426]/85 text-[#65B5FF] backdrop-blur-sm"
            title={`Requires ${tierLabel(book.accessTier)}`}
          >
            <Lock className="h-3.5 w-3.5" />
          </div>
        )}
      </div>

      {typeof progressPercent === 'number' && progressPercent > 0 && (
        <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[#071426]">
          <div
            className="h-full rounded-full bg-[#267BFF] transition-all"
            style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
          />
        </div>
      )}

      <div className="mt-3 space-y-1">
        <h3 className="truncate text-sm font-semibold text-white group-hover:text-[#65B5FF] transition-colors">
          {book.title}
        </h3>
        <p className="truncate text-xs text-[#A8B8CC]">{book.author}</p>
        <p className="truncate text-[11px] font-medium text-[#A8B8CC]/80">
          <span>{languageLabel(book.language)}</span>
          <span aria-hidden="true" className="mx-1.5">·</span>
          <span>{typeLabel}</span>
          <span aria-hidden="true" className="mx-1.5">·</span>
          <span className={book.accessTier === 'free' ? 'text-[#65B5FF]' : 'text-white/90'}>
            {tierLabel(book.accessTier)}
          </span>
        </p>
      </div>
    </button>
  );
}
