import { useState } from 'react';
import type { Book } from '../shared/types';

interface BookCoverProps {
  book: Book;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function BookCover({ book, className = '', size = 'md' }: BookCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (book.coverUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#0D1D33] ${className}`}>
        <img
          src={book.coverUrl}
          alt={book.title}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071426]/65 via-transparent to-transparent" />
      </div>
    );
  }

  // Bespoke literary SVG/typographic edition sleeve when no raster image is assigned
  const baseColor = book.coverPalette || '#122943';
  const scriptMark =
    book.language === 'bengali' ? 'শ্রুতি' : book.language === 'hindi' ? 'श्रुति' : 'SHRUTI';

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden p-4 ${className}`}
      style={{
        background: `radial-gradient(circle at 82% 18%, rgba(101, 181, 255, 0.24), transparent 52%), linear-gradient(155deg, ${baseColor} 0%, #071426 100%)`,
      }}
    >
      {/* Subtle literary geometric motif */}
      <svg
        viewBox="0 0 120 120"
        className="pointer-events-none absolute -right-5 -bottom-5 h-32 w-32 opacity-20"
        aria-hidden="true"
      >
        <circle cx="60" cy="60" r="44" fill="none" stroke="#65B5FF" strokeWidth="1.2" />
        <circle cx="60" cy="60" r="30" fill="none" stroke="#267BFF" strokeWidth="1" strokeDasharray="3 4" />
        <path d="M60 12 L60 108 M12 60 L108 60" stroke="#65B5FF" strokeWidth="0.7" />
      </svg>

      <div className="relative z-10 flex items-center justify-between text-[10px] font-medium tracking-wider text-[#65B5FF]/90">
        <span>{scriptMark}</span>
        <span className="text-[#A8B8CC]">{book.category}</span>
      </div>

      <div className="relative z-10 my-auto py-2">
        <h4
          className={`font-reader font-semibold leading-snug text-white line-clamp-3 ${
            size === 'lg' ? 'text-xl' : size === 'sm' ? 'text-xs' : 'text-sm'
          }`}
        >
          {book.title}
        </h4>
      </div>

      <div className="relative z-10 border-t border-white/10 pt-2">
        <p className="truncate text-[11px] font-medium text-[#A8B8CC]">{book.author}</p>
      </div>
    </div>
  );
}
