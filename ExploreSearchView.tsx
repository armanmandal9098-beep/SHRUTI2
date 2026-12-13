import { useEffect, useState } from 'react';
import { Clock, Search, TrendingUp, X } from 'lucide-react';
import type { AccessTier, Book, ContentType, LanguageCode } from '../shared/types';
import { BookCard } from './BookCard';

interface ExploreSearchViewProps {
  books: Book[];
  userPlan: AccessTier;
  initialQuery?: string;
  initialTypeFilter?: 'all' | 'audiobook' | 'ebook';
  onSelectBook: (book: Book) => void;
}

const POPULAR_SEARCHES = [
  'শ্রাবণ',
  'काशी',
  'Mystery',
  'Finance',
  'Sleep',
  'কবিতা',
  'आत्म-विकास',
  'Kids',
];

const RECENT_KEY = 'shruti_recent_searches';

export function ExploreSearchView({
  books,
  userPlan,
  initialQuery = '',
  initialTypeFilter = 'all',
  onSelectBook,
}: ExploreSearchViewProps) {
  const [queryText, setQueryText] = useState(initialQuery);
  const [langFilter, setLangFilter] = useState<'all' | LanguageCode>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'audiobook' | 'ebook'>(initialTypeFilter);
  const [tierFilter, setTierFilter] = useState<'all' | AccessTier>('all');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    setQueryText(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setTypeFilter(initialTypeFilter);
  }, [initialTypeFilter]);

  const recordSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const normalized = queryText.trim().toLowerCase();

  const results = books.filter((b) => {
    if (langFilter !== 'all' && b.language !== langFilter) return false;
    if (typeFilter === 'audiobook' && b.contentType === ('ebook' as ContentType)) return false;
    if (typeFilter === 'ebook' && b.contentType === ('audiobook' as ContentType)) return false;
    if (tierFilter !== 'all' && b.accessTier !== tierFilter) return false;

    if (!normalized) return true;
    return (
      b.title.toLowerCase().includes(normalized) ||
      (b.subtitle?.toLowerCase().includes(normalized) ?? false) ||
      b.author.toLowerCase().includes(normalized) ||
      (b.narrator?.toLowerCase().includes(normalized) ?? false) ||
      b.category.toLowerCase().includes(normalized) ||
      b.description.toLowerCase().includes(normalized)
    );
  });

  const trendingBooks = books.filter((b) => b.trending);
  const recommendedBooks = books.filter((b) => b.editorsPick || b.dailyDiscovery);

  return (
    <div className="space-y-7 pb-16">
      {/* Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          recordSearch(queryText);
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#A8B8CC]" />
        <input
          type="search"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Search titles, authors, narrators, categories across English, বাংলা & हिन्दी..."
          className="w-full min-h-[52px] rounded-2xl border border-white/15 bg-[#0D1D33] pl-12 pr-12 text-sm sm:text-base text-white placeholder:text-[#A8B8CC]/60 focus:border-[#267BFF] focus:outline-none"
        />
        {queryText && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQueryText('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-xl text-[#A8B8CC] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </form>

      {/* Multi-Facet Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-xl bg-[#0D1D33] p-1 border border-white/10">
          {(
            [
              { id: 'all', label: 'All Languages' },
              { id: 'english', label: 'English' },
              { id: 'bengali', label: 'বাংলা' },
              { id: 'hindi', label: 'हिन्दी' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLangFilter(item.id)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                langFilter === item.id ? 'bg-[#267BFF] text-white' : 'text-[#A8B8CC] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-[#0D1D33] p-1 border border-white/10">
          {(
            [
              { id: 'all', label: 'All Types' },
              { id: 'audiobook', label: 'Audiobooks' },
              { id: 'ebook', label: 'eBooks' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTypeFilter(item.id)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                typeFilter === item.id ? 'bg-[#267BFF] text-white' : 'text-[#A8B8CC] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by subscription tier"
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value as 'all' | AccessTier)}
          className="min-h-[44px] rounded-xl border border-white/10 bg-[#0D1D33] px-3.5 text-xs font-semibold text-white focus:border-[#267BFF] focus:outline-none"
        >
          <option value="all">All Access Tiers</option>
          <option value="free">Free</option>
          <option value="basic">Basic</option>
          <option value="gold">Gold</option>
          <option value="premium">Premium</option>
        </select>
      </div>

      {/* Recent & Popular Searches */}
      {!normalized && (
        <div className="grid gap-6 md:grid-cols-2">
          {recentSearches.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-sm font-bold text-white">
                  <Clock className="h-4 w-4 text-[#65B5FF]" />
                  <span>Recent Searches</span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setRecentSearches([]);
                    localStorage.removeItem(RECENT_KEY);
                  }}
                  className="text-xs text-[#A8B8CC] hover:text-white"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQueryText(term)}
                    className="min-h-[36px] rounded-xl bg-[#122943] px-3.5 text-xs font-medium text-white hover:bg-[#193759]"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-5 space-y-3">
            <h2 className="inline-flex items-center gap-2 text-sm font-bold text-white">
              <TrendingUp className="h-4 w-4 text-[#65B5FF]" />
              <span>Popular Searches</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              {POPULAR_SEARCHES.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => {
                    setQueryText(term);
                    recordSearch(term);
                  }}
                  className="min-h-[36px] rounded-xl bg-[#122943] px-3.5 text-xs font-medium text-white hover:bg-[#193759]"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Results Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            {normalized ? `Search Results (${results.length})` : `Catalogue (${results.length})`}
          </h2>
        </div>

        {results.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#0D1D33] p-10 text-center space-y-2">
            <p className="text-base font-semibold text-white">No matching titles found</p>
            <p className="text-sm text-[#A8B8CC]">
              Try clearing a language or tier filter, or search by author or narrator name.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {results.map((b) => (
              <BookCard
                key={b.id}
                book={b}
                userPlan={userPlan}
                onSelect={(selected) => {
                  if (queryText.trim()) recordSearch(queryText);
                  onSelectBook(selected);
                }}
              />
            ))}
          </div>
        )}
      </section>

      {!normalized && trendingBooks.length > 0 && (
        <section className="space-y-4 pt-2">
          <h2 className="text-lg font-bold text-white">Trending Now</h2>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {trendingBooks.map((b) => (
              <BookCard key={b.id} book={b} userPlan={userPlan} compact onSelect={onSelectBook} />
            ))}
          </div>
        </section>
      )}

      {!normalized && recommendedBooks.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-white">Recommended Results</h2>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {recommendedBooks.map((b) => (
              <BookCard key={b.id} book={b} userPlan={userPlan} compact onSelect={onSelectBook} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
