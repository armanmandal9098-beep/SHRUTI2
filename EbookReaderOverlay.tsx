import { useEffect, useRef, useState } from 'react';
import ePub, { type Rendition } from 'epubjs';
import {
  Bookmark as BookmarkIcon,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeader } from '../lib/shrutiData';
import type { Book, Bookmark, Chapter, ReadingProgress, ReadingTheme } from '../shared/types';

interface EbookReaderOverlayProps {
  book: Book;
  chapters: Chapter[];
  initialChapterIndex?: number;
  initialTheme?: ReadingTheme;
  initialFontSize?: number;
  bookmarks: Bookmark[];
  onProgressSave: (progress: ReadingProgress) => void;
  onAddBookmark: (chapterIndex: number, label: string, locationRef?: string) => void;
  onRemoveBookmark: (bookmarkId: string) => void;
  onClose: () => void;
}

export function EbookReaderOverlay({
  book,
  chapters,
  initialChapterIndex = 0,
  initialTheme = 'dark',
  initialFontSize = 18,
  bookmarks,
  onProgressSave,
  onAddBookmark,
  onRemoveBookmark,
  onClose,
}: EbookReaderOverlayProps) {
  const [chapterIdx, setChapterIdx] = useState(initialChapterIndex);
  const [theme, setTheme] = useState<ReadingTheme>(initialTheme);
  const [fontSize, setFontSize] = useState(initialFontSize);
  const [showToc, setShowToc] = useState(false);
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [epubToc, setEpubToc] = useState<Array<{ label: string; href: string }>>([]);
  const [epubPageInfo, setEpubPageInfo] = useState<string>('');
  const [bookmarkNote, setBookmarkNote] = useState('');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const epubMountRef = useRef<HTMLDivElement | null>(null);
  const renditionRef = useRef<Rendition | null>(null);

  const bookBookmarks = bookmarks.filter((b) => b.bookId === book.id && b.mediaType === 'ebook');
  const currentChapter = chapters[chapterIdx] || chapters[0];
  const isUploadedEbook = Boolean(book.ebookMediaId && (book.ebookFormat === 'epub' || book.ebookFormat === 'pdf'));

  // Authorize protected EPUB/PDF stream when uploaded via Admin Studio
  useEffect(() => {
    let cancelled = false;
    async function loadUploadedStream() {
      if (!isUploadedEbook || !book.ebookMediaId) return;
      setStreamError(null);
      try {
        const headers = await getAuthHeader();
        const res = await fetch('/api/media/authorize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ mediaId: book.ebookMediaId, bookId: book.id }),
        });
        const data = (await res.json()) as { streamUrl?: string; error?: string };
        if (!res.ok || !data.streamUrl) {
          throw new Error(data.error || 'Unable to unlock eBook stream.');
        }
        if (!cancelled) setStreamUrl(data.streamUrl);
      } catch (err) {
        if (!cancelled) {
          setStreamError(err instanceof Error ? err.message : 'Unable to load eBook file.');
        }
      }
    }
    loadUploadedStream();
    return () => {
      cancelled = true;
    };
  }, [book.id, book.ebookMediaId, isUploadedEbook]);

  // Mount epub.js reader when EPUB streamUrl is ready
  useEffect(() => {
    if (book.ebookFormat !== 'epub' || !streamUrl || !epubMountRef.current) return;
    const epubBook = ePub(streamUrl);
    const rendition = epubBook.renderTo(epubMountRef.current, {
      width: '100%',
      height: '100%',
      spread: 'none',
    });
    renditionRef.current = rendition;

    rendition.display();
    epubBook.loaded.navigation.then((nav) => {
      setEpubToc(nav.toc.map((item) => ({ label: item.label, href: item.href })));
    });

    rendition.on('relocated', (location: { start?: { cfi?: string; percentage?: number } }) => {
      const pct = Math.round((location.start?.percentage || 0) * 100);
      setEpubPageInfo(`${pct}%`);
      onProgressSave({
        bookId: book.id,
        chapterIndex: chapterIdx,
        locationRef: location.start?.cfi || '',
        progressPercent: pct,
        completed: pct >= 98,
        updatedAt: new Date().toISOString(),
      });
    });

    return () => {
      rendition.destroy();
      epubBook.destroy();
      renditionRef.current = null;
    };
  }, [book.ebookFormat, streamUrl, book.id]);

  // Update epub.js theme & font size dynamically
  useEffect(() => {
    const r = renditionRef.current;
    if (!r) return;
    const bg = theme === 'light' ? '#F8FAFC' : theme === 'sepia' ? '#F4ECD8' : '#071426';
    const fg = theme === 'light' ? '#0F172A' : theme === 'sepia' ? '#3B2F1E' : '#F1F5F9';
    r.themes.default({
      body: {
        background: `${bg} !important`,
        color: `${fg} !important`,
        'font-size': `${fontSize}px !important`,
        'line-height': '1.75 !important',
      },
    });
  }, [theme, fontSize]);

  // Save built-in chapter reading progress
  useEffect(() => {
    if (isUploadedEbook) return;
    const pct = Math.round(((chapterIdx + 1) / Math.max(1, chapters.length)) * 100);
    onProgressSave({
      bookId: book.id,
      chapterIndex: chapterIdx,
      progressPercent: pct,
      completed: chapterIdx >= chapters.length - 1,
      updatedAt: new Date().toISOString(),
    });
  }, [book.id, chapterIdx, chapters.length, isUploadedEbook]);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement && containerRef.current) {
      await containerRef.current.requestFullscreen?.();
      setIsFullscreen(true);
    } else if (document.fullscreenElement) {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const themeSurface =
    theme === 'light'
      ? 'bg-[#F8FAFC] text-[#0F172A]'
      : theme === 'sepia'
      ? 'bg-[#F4ECD8] text-[#3B2F1E]'
      : 'bg-[#071426] text-[#F1F5F9]';

  const barSurface =
    theme === 'light'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'sepia'
      ? 'bg-[#EAE0C8] border-[#D5C6A5] text-[#3B2F1E]'
      : 'bg-[#0D1D33] border-white/10 text-white';

  const progressPct = isUploadedEbook
    ? parseInt(epubPageInfo || '0', 10) || 0
    : Math.round(((chapterIdx + 1) / Math.max(1, chapters.length)) * 100);

  return (
    <div ref={containerRef} className={`fixed inset-0 z-50 flex flex-col ${themeSurface}`}>
      {/* Reader Header Toolbar */}
      <header className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 ${barSurface}`}>
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader"
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/10"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{book.title}</h2>
            <p className="truncate text-xs opacity-75">
              {currentChapter?.title || book.author} · <span className="font-mono-num">{progressPct}%</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setShowToc((v) => !v);
              setShowBookmarks(false);
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-semibold hover:bg-black/10"
          >
            <List className="h-4 w-4" />
            <span className="hidden sm:inline">Contents</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowBookmarks((v) => !v);
              setShowToc(false);
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-semibold hover:bg-black/10"
          >
            <BookmarkIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Bookmarks ({bookBookmarks.length})</span>
          </button>

          {/* Font Size Controls */}
          <div className="flex items-center rounded-xl border border-current/15 px-1">
            <button
              type="button"
              aria-label="Decrease font size"
              onClick={() => setFontSize((s) => Math.max(14, s - 2))}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/10"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-xs font-mono-num">{fontSize}px</span>
            <button
              type="button"
              aria-label="Increase font size"
              onClick={() => setFontSize((s) => Math.min(26, s + 2))}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/10"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Reading Theme Selector */}
          <div className="flex items-center gap-1 rounded-xl border border-current/15 p-1">
            {(['dark', 'sepia', 'light'] as ReadingTheme[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
                  theme === t ? 'bg-[#267BFF] text-white' : 'opacity-75 hover:opacity-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            onClick={toggleFullscreen}
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/10"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Progress Bar */}
      <div className="h-1 w-full bg-black/10">
        <div className="h-full bg-[#267BFF] transition-all" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Reader Body + Optional Side Drawer */}
      <div className="relative flex flex-1 overflow-hidden">
        {(showToc || showBookmarks) && (
          <aside className={`w-72 shrink-0 border-r p-4 overflow-y-auto ${barSurface}`}>
            {showToc && (
              <div className="space-y-2">
                <h3 className="text-sm font-bold mb-3">Table of Contents</h3>
                {book.ebookFormat === 'epub' && epubToc.length > 0
                  ? epubToc.map((item, idx) => (
                      <button
                        key={`${item.href}-${idx}`}
                        type="button"
                        onClick={() => {
                          renditionRef.current?.display(item.href);
                          setShowToc(false);
                        }}
                        className="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-black/10"
                      >
                        {item.label}
                      </button>
                    ))
                  : chapters.map((ch, idx) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setChapterIdx(idx);
                          setShowToc(false);
                        }}
                        className={`w-full rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                          idx === chapterIdx ? 'bg-[#267BFF] text-white font-semibold' : 'hover:bg-black/10'
                        }`}
                      >
                        {ch.title}
                      </button>
                    ))}
              </div>
            )}

            {showBookmarks && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold">Page Bookmarks</h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={bookmarkNote}
                    onChange={(e) => setBookmarkNote(e.target.value)}
                    placeholder="Add bookmark note..."
                    className="flex-1 rounded-xl border border-current/20 bg-transparent px-3 py-2 text-xs focus:border-[#267BFF] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const label = bookmarkNote.trim() || currentChapter?.title || 'Saved Page';
                      onAddBookmark(chapterIdx, label);
                      setBookmarkNote('');
                    }}
                    className="rounded-xl bg-[#267BFF] px-3 py-2 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
                <div className="space-y-2 pt-2">
                  {bookBookmarks.length === 0 ? (
                    <p className="text-xs opacity-75">No reading bookmarks saved yet.</p>
                  ) : (
                    bookBookmarks.map((bm) => (
                      <div key={bm.id} className="flex items-center justify-between gap-2 rounded-xl border border-current/15 p-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (bm.locationRef && renditionRef.current) {
                              renditionRef.current.display(bm.locationRef);
                            } else {
                              setChapterIdx(bm.chapterIndex);
                            }
                            setShowBookmarks(false);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-xs font-semibold">{bm.label}</p>
                          <p className="text-[11px] opacity-70">Chapter {bm.chapterIndex + 1}</p>
                        </button>
                        <button
                          type="button"
                          aria-label="Remove bookmark"
                          onClick={() => onRemoveBookmark(bm.id)}
                          className="p-1.5 opacity-70 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </aside>
        )}

        <main className="flex-1 overflow-y-auto">
          {streamError ? (
            <div className="mx-auto max-w-xl p-8 text-center">
              <p className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-400">
                {streamError}
              </p>
            </div>
          ) : book.ebookFormat === 'pdf' && streamUrl ? (
            <iframe
              src={streamUrl}
              title={book.title}
              className="h-full w-full border-0"
            />
          ) : book.ebookFormat === 'epub' && streamUrl ? (
            <div className="relative h-full w-full">
              <div ref={epubMountRef} className="h-full w-full" />
              <div className="pointer-events-none absolute inset-y-0 left-0 right-0 flex items-center justify-between px-3">
                <button
                  type="button"
                  aria-label="Previous page"
                  onClick={() => renditionRef.current?.prev()}
                  className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white hover:bg-[#267BFF]"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next page"
                  onClick={() => renditionRef.current?.next()}
                  className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white hover:bg-[#267BFF]"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          ) : (
            <article className="mx-auto max-w-2xl px-6 py-10 sm:px-10 sm:py-14">
              <header className="mb-8 border-b border-current/15 pb-6">
                <p className="text-xs font-semibold tracking-wider text-[#267BFF]">
                  {book.category}
                </p>
                <h1 className="font-reader mt-2 text-2xl sm:text-3xl font-bold">
                  {currentChapter?.title}
                </h1>
                <p className="mt-1 text-sm opacity-75">By {book.author}</p>
              </header>

              <div
                className="font-reader space-y-6 leading-[1.8]"
                style={{ fontSize: `${fontSize}px` }}
              >
                {(currentChapter?.textContent || book.description)
                  .split('\n\n')
                  .map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
              </div>

              <footer className="mt-12 flex items-center justify-between border-t border-current/15 pt-6">
                <button
                  type="button"
                  disabled={chapterIdx <= 0}
                  onClick={() => setChapterIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-current/20 px-4 text-sm font-semibold disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Previous Chapter</span>
                </button>

                <span className="text-xs font-mono-num opacity-75">
                  {chapterIdx + 1} / {chapters.length}
                </span>

                <button
                  type="button"
                  disabled={chapterIdx >= chapters.length - 1}
                  onClick={() => setChapterIdx((i) => Math.min(chapters.length - 1, i + 1))}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#267BFF] px-4 text-sm font-semibold text-white disabled:opacity-35"
                >
                  <span>Next Chapter</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </footer>
            </article>
          )}
        </main>
      </div>
    </div>
  );
}
