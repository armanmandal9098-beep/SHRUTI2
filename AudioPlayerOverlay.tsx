import { useEffect, useRef, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  ChevronDown,
  ChevronUp,
  ListMusic,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { formatClock, getAuthHeader } from '../lib/shrutiData';
import type { Book, Bookmark, Chapter, ListeningProgress } from '../shared/types';
import { BookCover } from './BookCover';

interface AudioPlayerOverlayProps {
  book: Book;
  chapters: Chapter[];
  initialChapterIndex?: number;
  initialPositionSeconds?: number;
  bookmarks: Bookmark[];
  onProgressSave: (progress: ListeningProgress) => void;
  onAddBookmark: (chapterIndex: number, positionSeconds: number, label: string) => void;
  onRemoveBookmark: (bookmarkId: string) => void;
  onClose: () => void;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const SLEEP_OPTIONS = [
  { label: 'Off', minutes: 0 },
  { label: '10 min', minutes: 10 },
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '45 min', minutes: 45 },
];

export function AudioPlayerOverlay({
  book,
  chapters,
  initialChapterIndex = 0,
  initialPositionSeconds = 0,
  bookmarks,
  onProgressSave,
  onAddBookmark,
  onRemoveBookmark,
  onClose,
}: AudioPlayerOverlayProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [chapterIdx, setChapterIdx] = useState(initialChapterIndex);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialPositionSeconds);
  const [duration, setDuration] = useState(chapters[initialChapterIndex]?.durationSeconds || 45);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [audioSrc, setAudioSrc] = useState<string>('');
  const [loadingSrc, setLoadingSrc] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'chapters' | 'bookmarks'>('chapters');
  const [bookmarkNote, setBookmarkNote] = useState('');
  const lastSavedRef = useRef<number>(0);
  const pendingSeekRef = useRef<number | null>(initialPositionSeconds > 0 ? initialPositionSeconds : null);

  const chapter = chapters[chapterIdx] || chapters[0];
  const bookBookmarks = bookmarks.filter((b) => b.bookId === book.id && b.mediaType === 'audiobook');

  // Resolve real authorized audio stream URL or demo WAV stream
  useEffect(() => {
    let cancelled = false;
    async function resolveSource() {
      if (!chapter) return;
      setLoadingSrc(true);
      setError(null);
      try {
        if (chapter.audioMediaId) {
          const headers = await getAuthHeader();
          const res = await fetch('/api/media/authorize', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...headers,
            },
            body: JSON.stringify({ mediaId: chapter.audioMediaId, bookId: book.id }),
          });
          const data = (await res.json()) as { streamUrl?: string; error?: string };
          if (!res.ok || !data.streamUrl) {
            throw new Error(data.error || 'Unable to authorize audio stream.');
          }
          if (!cancelled) setAudioSrc(data.streamUrl);
        } else {
          if (!cancelled) setAudioSrc(`/api/demo-audio/${encodeURIComponent(book.id)}/${chapterIdx}`);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Audio playback error');
        }
      } finally {
        if (!cancelled) setLoadingSrc(false);
      }
    }
    resolveSource();
    return () => {
      cancelled = true;
    };
  }, [book.id, chapter, chapterIdx]);

  // Apply playbackRate & MediaSession metadata
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, audioSrc]);

  useEffect(() => {
    if ('mediaSession' in navigator && chapter) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${book.title} — ${chapter.title}`,
        artist: book.narrator ? `Narrated by ${book.narrator}` : book.author,
        album: 'SHRUTI Audiobooks',
      });
    }
  }, [book.title, book.author, book.narrator, chapter]);

  // Sleep timer countdown
  useEffect(() => {
    if (sleepMinutes <= 0) {
      setSleepRemainingSec(null);
      return;
    }
    setSleepRemainingSec(sleepMinutes * 60);
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          audioRef.current?.pause();
          setPlaying(false);
          setSleepMinutes(0);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMinutes]);

  const persistProgress = (pos: number, dur: number, completed = false) => {
    onProgressSave({
      bookId: book.id,
      chapterIndex: chapterIdx,
      positionSeconds: Math.floor(pos),
      durationSeconds: Math.max(1, Math.floor(dur)),
      playbackRate,
      completed,
      updatedAt: new Date().toISOString(),
    });
  };

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !audioSrc) return;
    if (el.paused) {
      try {
        await el.play();
        setPlaying(true);
      } catch {
        setError('Tap play again to allow browser audio playback.');
      }
    } else {
      el.pause();
      setPlaying(false);
      persistProgress(el.currentTime, el.duration || duration);
    }
  };

  const seekTo = (sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(el.duration || duration, sec));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleSelectChapter = (idx: number) => {
    pendingSeekRef.current = 0;
    setChapterIdx(idx);
    setCurrentTime(0);
    setPlaying(true);
  };

  return (
    <>
      <audio
        ref={audioRef}
        src={audioSrc || undefined}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : chapter?.durationSeconds || 45;
          setDuration(dur);
          el.playbackRate = playbackRate;
          if (pendingSeekRef.current !== null) {
            el.currentTime = Math.min(pendingSeekRef.current, Math.max(0, dur - 1));
            setCurrentTime(el.currentTime);
            pendingSeekRef.current = null;
          }
          if (playing) {
            el.play().catch(() => setPlaying(false));
          }
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime);
          const now = Date.now();
          if (now - lastSavedRef.current > 4000) {
            lastSavedRef.current = now;
            persistProgress(el.currentTime, el.duration || duration);
          }
        }}
        onEnded={() => {
          if (chapterIdx < chapters.length - 1) {
            handleSelectChapter(chapterIdx + 1);
          } else {
            setPlaying(false);
            persistProgress(duration, duration, true);
          }
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />

      {/* Docked Mini-Player Bar when collapsed */}
      {!expanded && (
        <div className="fixed bottom-16 lg:bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#0D1D33]/95 backdrop-blur-md px-4 py-2.5">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <BookCover book={book} size="sm" className="h-11 w-9 shrink-0 rounded-lg" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{book.title}</p>
                <p className="truncate text-xs text-[#A8B8CC]">
                  {chapter?.title} · <span className="font-mono-num">{formatClock(currentTime)}</span> /{' '}
                  <span className="font-mono-num">{formatClock(duration)}</span>
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Rewind 15 seconds"
                onClick={() => seekTo(currentTime - 15)}
                className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl text-[#A8B8CC] hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={playing ? 'Pause' : 'Play'}
                onClick={togglePlay}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#267BFF] text-white hover:bg-[#1E68E0]"
              >
                {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 ml-0.5" />}
              </button>
              <button
                type="button"
                aria-label="Expand player"
                onClick={() => setExpanded(true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#A8B8CC] hover:bg-white/10 hover:text-white"
              >
                <ChevronUp className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Close player"
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#A8B8CC] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Distraction-Free Audiobook Player */}
      {expanded && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#071426] text-white overflow-y-auto">
          <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-5 sm:px-8">
            {/* Player Top Bar */}
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-medium text-[#A8B8CC] hover:bg-white/10 hover:text-white"
              >
                <ChevronDown className="h-5 w-5" />
                <span>Minimize</span>
              </button>

              <p className="text-xs font-medium tracking-wide text-[#65B5FF]">Now Listening</p>

              <button
                type="button"
                aria-label="Close audio player"
                onClick={() => {
                  persistProgress(currentTime, duration);
                  onClose();
                }}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#A8B8CC] hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div role="alert" className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">
                {error}
              </div>
            )}

            <div className="mt-6 grid flex-1 gap-8 lg:grid-cols-12 items-start">
              {/* Left Column: Cover & Transport Controls */}
              <div className="lg:col-span-7 flex flex-col items-center rounded-3xl bg-[#0D1D33] p-6 sm:p-8 border border-white/10">
                <BookCover book={book} size="lg" className="aspect-[3/4] w-48 sm:w-60 rounded-2xl shadow-2xl" />

                <div className="mt-6 w-full text-center space-y-1.5">
                  <h2 className="text-xl sm:text-2xl font-bold text-white [text-wrap:balance]">{book.title}</h2>
                  <p className="text-sm text-[#A8B8CC]">
                    {book.author}
                    {book.narrator ? ` · Narrated by ${book.narrator}` : ''}
                  </p>
                  <p className="text-xs font-medium text-[#65B5FF]">{chapter?.title}</p>
                </div>

                {/* Seek Bar */}
                <div className="mt-6 w-full space-y-2">
                  <input
                    type="range"
                    aria-label="Seek audiobook position"
                    min={0}
                    max={Math.max(1, duration)}
                    step={0.5}
                    value={Math.min(currentTime, duration)}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    className="w-full accent-[#267BFF] cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-xs text-[#A8B8CC] font-mono-num">
                    <span>{formatClock(currentTime)}</span>
                    <span>{formatClock(duration)}</span>
                  </div>
                </div>

                {/* Main Transport Controls */}
                <div className="mt-5 flex items-center justify-center gap-3 sm:gap-5">
                  <button
                    type="button"
                    aria-label="Previous chapter"
                    disabled={chapterIdx <= 0}
                    onClick={() => handleSelectChapter(chapterIdx - 1)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-[#A8B8CC] hover:bg-white/10 hover:text-white disabled:opacity-35"
                  >
                    <SkipBack className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    aria-label="Rewind 15 seconds"
                    onClick={() => seekTo(currentTime - 15)}
                    className="flex h-12 px-3 items-center justify-center gap-1 rounded-xl bg-[#122943] text-xs font-semibold text-white hover:bg-[#193657]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span className="font-mono-num">15</span>
                  </button>

                  <button
                    type="button"
                    disabled={loadingSrc}
                    aria-label={playing ? 'Pause audiobook' : 'Play audiobook'}
                    onClick={togglePlay}
                    className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#267BFF] text-white shadow-lg shadow-[#267BFF]/30 hover:bg-[#1E68E0] transition-transform active:scale-95 disabled:opacity-60"
                  >
                    {playing ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7 ml-0.5" />}
                  </button>

                  <button
                    type="button"
                    aria-label="Forward 15 seconds"
                    onClick={() => seekTo(currentTime + 15)}
                    className="flex h-12 px-3 items-center justify-center gap-1 rounded-xl bg-[#122943] text-xs font-semibold text-white hover:bg-[#193657]"
                  >
                    <span className="font-mono-num">15</span>
                    <RotateCw className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    aria-label="Next chapter"
                    disabled={chapterIdx >= chapters.length - 1}
                    onClick={() => handleSelectChapter(chapterIdx + 1)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-[#A8B8CC] hover:bg-white/10 hover:text-white disabled:opacity-35"
                  >
                    <SkipForward className="h-5 w-5" />
                  </button>
                </div>

                {/* Speed & Sleep Controls */}
                <div className="mt-7 flex w-full flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Volume2 className="h-4 w-4 text-[#A8B8CC] mr-1" />
                    {SPEEDS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaybackRate(spd)}
                        className={`min-h-[36px] rounded-lg px-2.5 text-xs font-semibold font-mono-num transition-colors ${
                          playbackRate === spd
                            ? 'bg-[#267BFF] text-white'
                            : 'bg-[#122943] text-[#A8B8CC] hover:text-white'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <Moon className="h-4 w-4 text-[#65B5FF]" />
                    <select
                      aria-label="Sleep timer"
                      value={sleepMinutes}
                      onChange={(e) => setSleepMinutes(Number(e.target.value))}
                      className="min-h-[36px] rounded-lg border border-white/15 bg-[#122943] px-2.5 text-xs font-medium text-white focus:border-[#267BFF] focus:outline-none"
                    >
                      {SLEEP_OPTIONS.map((opt) => (
                        <option key={opt.minutes} value={opt.minutes}>
                          {opt.minutes === 0 ? 'Sleep Timer: Off' : `Sleep: ${opt.label}`}
                        </option>
                      ))}
                    </select>
                    {sleepRemainingSec !== null && (
                      <span className="text-xs font-mono-num text-[#65B5FF]">
                        {formatClock(sleepRemainingSec)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Chapters & Bookmarks */}
              <div className="lg:col-span-5 rounded-3xl bg-[#0D1D33] p-5 border border-white/10 flex flex-col max-h-[560px]">
                <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab('chapters')}
                    className={`flex-1 min-h-[40px] flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
                      activeTab === 'chapters' ? 'bg-[#267BFF] text-white' : 'text-[#A8B8CC] hover:text-white'
                    }`}
                  >
                    <ListMusic className="h-4 w-4" />
                    <span>Chapters ({chapters.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('bookmarks')}
                    className={`flex-1 min-h-[40px] flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
                      activeTab === 'bookmarks' ? 'bg-[#267BFF] text-white' : 'text-[#A8B8CC] hover:text-white'
                    }`}
                  >
                    <BookmarkIcon className="h-4 w-4" />
                    <span>Bookmarks ({bookBookmarks.length})</span>
                  </button>
                </div>

                {activeTab === 'chapters' ? (
                  <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                    {chapters.map((ch, idx) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => handleSelectChapter(idx)}
                        className={`w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                          idx === chapterIdx
                            ? 'bg-[#267BFF]/20 border border-[#267BFF]/50 text-white'
                            : 'bg-[#122943] text-[#A8B8CC] hover:bg-[#173353] hover:text-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">{ch.title}</p>
                          <p className="text-xs text-[#A8B8CC]">
                            {ch.audioMediaId ? 'Studio Audio' : 'Demo Audio Stream'}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-mono-num text-[#65B5FF]">
                          {formatClock(ch.durationSeconds)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 flex flex-1 flex-col overflow-hidden">
                    <div className="flex gap-2 mb-3">
                      <input
                        type="text"
                        value={bookmarkNote}
                        onChange={(e) => setBookmarkNote(e.target.value)}
                        placeholder={`Bookmark at ${formatClock(currentTime)}...`}
                        className="flex-1 min-h-[42px] rounded-xl border border-white/15 bg-[#122943] px-3 text-xs text-white placeholder:text-[#A8B8CC]/60 focus:border-[#267BFF] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const label =
                            bookmarkNote.trim() || `${chapter?.title} (${formatClock(currentTime)})`;
                          onAddBookmark(chapterIdx, Math.floor(currentTime), label);
                          setBookmarkNote('');
                        }}
                        className="min-h-[42px] rounded-xl bg-[#267BFF] px-4 text-xs font-semibold text-white hover:bg-[#1E68E0]"
                      >
                        Save
                      </button>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                      {bookBookmarks.length === 0 ? (
                        <p className="py-8 text-center text-sm text-[#A8B8CC]">
                          No audio bookmarks saved yet for this title.
                        </p>
                      ) : (
                        bookBookmarks.map((bm) => (
                          <div
                            key={bm.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#122943] px-3.5 py-2.5"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                pendingSeekRef.current = bm.positionSeconds ?? 0;
                                setChapterIdx(bm.chapterIndex);
                                setPlaying(true);
                              }}
                              className="min-w-0 flex-1 text-left"
                            >
                              <p className="truncate text-sm font-medium text-white">{bm.label}</p>
                              <p className="text-xs text-[#65B5FF] font-mono-num">
                                Ch {bm.chapterIndex + 1} · {formatClock(bm.positionSeconds ?? 0)}
                              </p>
                            </button>
                            <button
                              type="button"
                              aria-label="Delete bookmark"
                              onClick={() => onRemoveBookmark(bm.id)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#A8B8CC] hover:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
