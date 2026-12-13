import { useState } from 'react';
import { BookOpen, Headphones } from 'lucide-react';
import { LANGUAGE_META } from '../shared/catalogData';
import type { AccessTier, Book, LanguageCode } from '../shared/types';
import { BookCard } from './BookCard';

interface LanguageLibraryViewProps {
  language: LanguageCode;
  books: Book[];
  userPlan: AccessTier;
  onSelectBook: (book: Book) => void;
}

export function LanguageLibraryView({
  language,
  books,
  userPlan,
  onSelectBook,
}: LanguageLibraryViewProps) {
  const meta = LANGUAGE_META[language];
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<'all' | 'audiobook' | 'ebook'>('all');

  // Strict language isolation: never mix books from other languages inside a language library
  const languageBooks = books.filter((b) => b.language === language);

  const filteredBooks = languageBooks.filter((b) => {
    if (selectedCategory !== 'All' && b.category !== selectedCategory) return false;
    if (typeFilter === 'audiobook' && b.contentType === 'ebook') return false;
    if (typeFilter === 'ebook' && b.contentType === 'audiobook') return false;
    return true;
  });

  return (
    <div className="space-y-7 pb-16">
      {/* Language Header */}
      <div className="rounded-3xl border border-white/10 bg-[#0D1D33] p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#65B5FF]">
            {meta.label} Collection
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">{meta.nativeLabel} Library</h1>
          <p className="text-sm text-[#A8B8CC] leading-relaxed">{meta.description}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(
            [
              { id: 'all', label: 'All Formats', icon: null },
              { id: 'audiobook', label: 'Audiobooks', icon: Headphones },
              { id: 'ebook', label: 'eBooks', icon: BookOpen },
            ] as const
          ).map((f) => {
            const Icon = f.icon;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  typeFilter === f.id
                    ? 'bg-[#267BFF] text-white'
                    : 'bg-[#122943] text-[#A8B8CC] hover:text-white'
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                <span>{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Filter Rail */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory('All')}
          className={`min-h-[40px] shrink-0 rounded-xl px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
            selectedCategory === 'All'
              ? 'bg-[#267BFF] text-white'
              : 'bg-[#0D1D33] text-[#A8B8CC] border border-white/10 hover:text-white'
          }`}
        >
          All ({languageBooks.length})
        </button>

        {meta.categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[40px] shrink-0 rounded-xl px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#267BFF] text-white'
                  : 'bg-[#0D1D33] text-[#A8B8CC] border border-white/10 hover:text-white'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Filtered Results Grid */}
      {filteredBooks.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-10 text-center space-y-2">
          <p className="text-base font-semibold text-white">No titles in this category yet</p>
          <p className="text-sm text-[#A8B8CC]">
            Try selecting All categories or switch between Audiobooks and eBooks.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {filteredBooks.map((book) => (
            <BookCard
              key={book.id}
              book={book}
              userPlan={userPlan}
              onSelect={onSelectBook}
            />
          ))}
        </div>
      )}
    </div>
  );
}
