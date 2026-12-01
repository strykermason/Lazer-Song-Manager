import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Globe,
  Heart,
  Play,
  Search,
  Square,
  Star,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BeatmapSet,
  COVER_POSITIONS,
  GENRE_BUTTONS,
  GENRE_COVERS,
  GenreCategory,
  classifyGenre,
  getDifficultyDotColor,
  getStarRatingColor,
} from '../types/beatmap';

type ListingStatus = 'Any' | 'Ranked' | 'Loved' | 'Qualified';
type GameMode = 'All' | 'osu!' | 'taiko' | 'catch' | 'mania';
type ListingSort = 'popular' | 'rated' | 'stars' | 'newest';

interface CatalogBeatmap {
  onlineId: number;
  title: string;
  artist: string;
  creator: string;
  status: Exclude<ListingStatus, 'Any'>;
  mode: Exclude<GameMode, 'All'>;
  bpm: number;
  duration: string;
  plays: number;
  favorites: number;
  difficultyStars: number[];
  tags: string;
  genre: Exclude<GenreCategory, 'All'>;
  coverUrl?: string;
}

interface BeatmapDownloaderProps {
  existingOnlineIds: Set<number>;
  existingSongKeys?: Set<string>;
  onAddBeatmap: (beatmap: BeatmapSet) => void;
  onAddMultipleBeatmaps: (beatmaps: BeatmapSet[]) => void;
  onSwitchToLibrary: () => void;
}

const RAW_CATALOG: Omit<CatalogBeatmap, 'genre'>[] = [
  {
    onlineId: 186911,
    title: 'Unravel',
    artist: 'TK from Ling tosite sigure',
    creator: 'Sotarks',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 135,
    duration: '3:54',
    plays: 14280400,
    favorites: 34120,
    difficultyStars: [2.14, 3.31, 4.78, 5.91, 6.64],
    tags: 'anime tokyo ghoul opening j-rock',
  },
  {
    onlineId: 490662,
    title: 'Tsukinami',
    artist: 'Wakeshima Kanon',
    creator: 'Reform',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 170,
    duration: '4:09',
    plays: 9842100,
    favorites: 26840,
    difficultyStars: [2.45, 3.88, 5.12, 6.48],
    tags: 'anime danmachi ending anisong',
  },
  {
    onlineId: 393663,
    title: 'Ascension to Heaven',
    artist: 'xi',
    creator: 'Kroytz',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 200,
    duration: '4:08',
    plays: 11240500,
    favorites: 29410,
    difficultyStars: [3.95, 5.42, 6.84, 7.62],
    tags: 'electronic artcore speedcore piano stream',
  },
  {
    onlineId: 461744,
    title: 'Yomi yori Kikoyu, Koukoku no Tou to Honoo no Shoujo.',
    artist: 'Imperial Circus Dead Decadence',
    creator: 'PoNo',
    status: 'Loved',
    mode: 'osu!',
    bpm: 220,
    duration: '7:48',
    plays: 8420900,
    favorites: 31500,
    difficultyStars: [5.68, 6.94, 8.35],
    tags: 'metal rock doujin death metal stream',
  },
  {
    onlineId: 794109,
    title: 'Crystallized',
    artist: 'Camellia',
    creator: 'Ekoro',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 175,
    duration: '4:31',
    plays: 5120400,
    favorites: 14920,
    difficultyStars: [3.41, 4.92, 6.28, 7.11],
    tags: 'electronic camellia dubstep future bass',
  },
  {
    onlineId: 125251,
    title: "Exit This Earth's Atomosphere",
    artist: 'Camellia',
    creator: 'ProfessionalBox',
    status: 'Loved',
    mode: 'osu!',
    bpm: 180,
    duration: '5:08',
    plays: 6410200,
    favorites: 18200,
    difficultyStars: [4.22, 5.84, 6.95],
    tags: 'electronic edm camellia hardstyle tech',
  },
  {
    onlineId: 158023,
    title: 'Save Me',
    artist: 'Avenged Sevenfold',
    creator: 'Drummer',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 190,
    duration: '10:52',
    plays: 7195000,
    favorites: 21340,
    difficultyStars: [3.84, 5.21, 6.45],
    tags: 'rock metal guitar marathon',
  },
  {
    onlineId: 143820,
    title: 'Snow halation',
    artist: "μ's",
    creator: 'Natsu',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 173,
    duration: '4:14',
    plays: 8910300,
    favorites: 24110,
    difficultyStars: [1.95, 3.12, 4.46, 5.38],
    tags: 'anime love live pop idol',
  },
  {
    onlineId: 109423,
    title: 'Senbonzakura',
    artist: 'Kurousa-P feat. Hatsune Miku',
    creator: 'Guy',
    status: 'Ranked',
    mode: 'taiko',
    bpm: 154,
    duration: '3:58',
    plays: 6320100,
    favorites: 16420,
    difficultyStars: [2.10, 3.45, 4.89, 5.94],
    tags: 'vocaloid anime pop japan',
  },
  {
    onlineId: 218394,
    title: 'Miiro',
    artist: 'AKINO from bless4',
    creator: 'Tatoe',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 195,
    duration: '4:11',
    plays: 10240000,
    favorites: 22890,
    difficultyStars: [2.30, 3.64, 4.95, 6.08],
    tags: 'anime kancolle opening pop',
  },
  {
    onlineId: 580214,
    title: 'Hitorigoto',
    artist: 'ClariS',
    creator: 'Doormat',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 165,
    duration: '3:51',
    plays: 13410900,
    favorites: 27400,
    difficultyStars: [1.88, 2.95, 4.22, 5.44, 6.12],
    tags: 'anime eromanga sensei opening pop',
  },
  {
    onlineId: 332532,
    title: 'Highscore',
    artist: 'Panda Eyes & Teminite',
    creator: 'Fort',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 110,
    duration: '4:18',
    plays: 11920500,
    favorites: 30980,
    difficultyStars: [2.52, 3.94, 5.48, 7.33],
    tags: 'electronic dubstep game over',
  },
  {
    onlineId: 129891,
    title: 'Tengaku',
    artist: 'Wagakki Band',
    creator: 'Shiro',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 232,
    duration: '5:02',
    plays: 7810200,
    favorites: 19740,
    difficultyStars: [3.20, 4.65, 6.02, 7.21],
    tags: 'rock j-rock shamisen traditional guitar',
  },
  {
    onlineId: 131891,
    title: 'Chronostasis',
    artist: 'Kurokotei',
    creator: 'Seni',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 205,
    duration: '4:37',
    plays: 4920300,
    favorites: 14110,
    difficultyStars: [4.45, 6.12, 8.28],
    tags: 'electronic speedcore hardcore bms',
  },
  {
    onlineId: 281940,
    title: 'Kimi no Shiranai Monogatari',
    artist: 'supercell',
    creator: 'monstrata',
    status: 'Ranked',
    mode: 'osu!',
    bpm: 165,
    duration: '5:38',
    plays: 9410600,
    favorites: 25600,
    difficultyStars: [2.25, 3.55, 4.82, 5.79],
    tags: 'anime bakemonogatari ending j-pop',
  },
  {
    onlineId: 901245,
    title: 'Hopes and Dreams',
    artist: 'Toby Fox',
    creator: 'Mismagius',
    status: 'Loved',
    mode: 'catch',
    bpm: 171,
    duration: '3:01',
    plays: 4120800,
    favorites: 12490,
    difficultyStars: [2.60, 3.85, 5.34, 6.41],
    tags: 'video game undertale soundtrack chiptune',
  },
  {
    onlineId: 642810,
    title: 'Triumph & Regret',
    artist: 'typeMARS',
    creator: 'Kuo Kyoka',
    status: 'Ranked',
    mode: 'mania',
    bpm: 170,
    duration: '2:12',
    plays: 5710400,
    favorites: 13800,
    difficultyStars: [2.74, 3.92, 4.88, 5.65],
    tags: 'electronic artcore 4k mania',
  },
  {
    onlineId: 1742081,
    title: 'Aria of the Soul (Velvet Room)',
    artist: 'Shoji Meguro',
    creator: 'Lasse',
    status: 'Qualified',
    mode: 'osu!',
    bpm: 142,
    duration: '3:44',
    plays: 820400,
    favorites: 4920,
    difficultyStars: [2.88, 4.15, 5.42],
    tags: 'video game persona soundtrack classical',
  },
];

const INITIAL_CATALOG: CatalogBeatmap[] = RAW_CATALOG.map((item) => ({
  ...item,
  genre: classifyGenre(item.tags),
}));

const STATUS_OPTIONS: ListingStatus[] = ['Any', 'Ranked', 'Loved', 'Qualified'];
const MODE_OPTIONS: GameMode[] = ['All', 'osu!', 'taiko', 'catch', 'mania'];

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatDurationSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const PREVIEW_VOLUME_KEY = 'lsm_preview_volume_v1';
const PREVIEW_MUTED_KEY = 'lsm_preview_muted_v1';

/**
 * Slider position (0..1) -> audio gain. A linear map puts 1% at 0.01, which still
 * sounds loud next to the rest of the mix; the curve makes the low end actually quiet.
 */
function previewGain(volume: number, muted: boolean): number {
  if (muted || volume <= 0) return 0;
  return Math.pow(volume, 1.8);
}

function readStoredVolume(): number {
  try {
    const raw = Number(window.localStorage.getItem(PREVIEW_VOLUME_KEY));
    return Number.isFinite(raw) && raw > 0 && raw <= 1 ? raw : 0.45;
  } catch {
    return 0.45;
  }
}

function readStoredMuted(): boolean {
  try {
    return window.localStorage.getItem(PREVIEW_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export default function BeatmapDownloader({
  existingOnlineIds,
  existingSongKeys,
  onAddBeatmap,
  onAddMultipleBeatmaps,
  onSwitchToLibrary,
}: BeatmapDownloaderProps) {
  const [catalog, setCatalog] = useState<CatalogBeatmap[]>(INITIAL_CATALOG);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ListingStatus>('Any');
  const [modeFilter, setModeFilter] = useState<GameMode>('All');
  const [genreFilter, setGenreFilter] = useState<GenreCategory>('All');
  const [sortBy, setSortBy] = useState<ListingSort>('popular');
  const [downloadingProgress, setDownloadingProgress] = useState<Record<number, number>>({});
  const [playingOnlineId, setPlayingOnlineId] = useState<number | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const [mirrorStatus, setMirrorStatus] = useState<string | null>(null);
  const [isSearchingMirror, setIsSearchingMirror] = useState(false);
  const [brokenCoverIds, setBrokenCoverIds] = useState<Set<number>>(new Set());
  const [previewVolume, setPreviewVolume] = useState(readStoredVolume);
  const [isMuted, setIsMuted] = useState(readStoredMuted);
  const [showVolumePopover, setShowVolumePopover] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const volumePopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = previewGain(previewVolume, isMuted);
    }
  }, [previewVolume, isMuted]);

  // Remembered across tab switches and restarts, not just while this tab is mounted.
  useEffect(() => {
    try {
      window.localStorage.setItem(PREVIEW_VOLUME_KEY, String(previewVolume));
      window.localStorage.setItem(PREVIEW_MUTED_KEY, isMuted ? '1' : '0');
    } catch {
      // Storage can be unavailable; the in-memory level still works.
    }
  }, [previewVolume, isMuted]);

  useEffect(() => {
    if (!showVolumePopover) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (volumePopoverRef.current && !volumePopoverRef.current.contains(e.target as Node)) {
        setShowVolumePopover(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowVolumePopover(false);
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showVolumePopover]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      for (const timerId of timersRef.current) {
        window.clearInterval(timerId);
      }
    };
  }, []);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = catalog.filter((item) => {
      if (statusFilter !== 'Any' && item.status !== statusFilter) return false;
      if (modeFilter !== 'All' && item.mode !== modeFilter) return false;
      if (genreFilter !== 'All' && item.genre !== genreFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.artist.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        item.tags.toLowerCase().includes(q) ||
        String(item.onlineId).includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'popular') return b.plays - a.plays;
      if (sortBy === 'rated') return b.favorites - a.favorites;
      if (sortBy === 'stars') {
        return Math.max(...b.difficultyStars) - Math.max(...a.difficultyStars);
      }
      return b.onlineId - a.onlineId;
    });

    return list;
  }, [catalog, searchQuery, statusFilter, modeFilter, genreFilter, sortBy]);

  const toBeatmapSet = useCallback((item: CatalogBeatmap): BeatmapSet => {
    const topStars = Math.max(...item.difficultyStars);
    return {
      id: `dl-${item.onlineId}`,
      onlineId: item.onlineId,
      title: item.title,
      artist: item.artist,
      starRating: Number(topStars.toFixed(2)),
      tags: item.tags,
      difficulties: item.difficultyStars.length,
      genre: item.genre,
      coverUrl: item.coverUrl,
    };
  }, []);

  const handleDownloadBeatmap = useCallback(
    (item: CatalogBeatmap) => {
      if (existingOnlineIds.has(item.onlineId)) {
        return;
      }
      const lazerUrl = `osu://s/${item.onlineId}`;
      if (window.lsmDesktop?.openExternal) {
        window.lsmDesktop.openExternal(lazerUrl);
      } else {
        window.open(lazerUrl, '_blank');
      }
    },
    [existingOnlineIds]
  );

  const handleDownloadAllVisible = useCallback(() => {
    const missing = filteredCatalog.filter((item) => !existingOnlineIds.has(item.onlineId));
    if (missing.length === 0) return;
    onAddMultipleBeatmaps(missing.map(toBeatmapSet));
  }, [existingOnlineIds, filteredCatalog, onAddMultipleBeatmaps, toBeatmapSet]);

  const handleToggleAudioPreview = useCallback(
    (onlineId: number) => {
      setPreviewNote(null);

      if (playingOnlineId === onlineId) {
        audioRef.current?.pause();
        setPlayingOnlineId(null);
        return;
      }

      if (audioRef.current) {
        audioRef.current.pause();
      }

      const audio = new Audio(`https://b.ppy.sh/preview/${onlineId}.mp3`);
      audio.volume = previewGain(previewVolume, isMuted);
      audioRef.current = audio;
      setPlayingOnlineId(onlineId);

      audio.onended = () => setPlayingOnlineId(null);
      audio.onerror = () => {
        setPlayingOnlineId(null);
        setPreviewNote(`Audio preview for #${onlineId} is blocked or offline in this preview environment.`);
      };

      void audio.play().catch(() => {
        setPlayingOnlineId(null);
        setPreviewNote(`Audio preview for #${onlineId} could not be played in this browser environment.`);
      });
    },
    [isMuted, playingOnlineId, previewVolume]
  );

  const handleSearchOnlineMirror = useCallback(async () => {
    const query = searchQuery.trim();
    setIsSearchingMirror(true);
    setMirrorStatus(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);

    try {
      const endpoint = `https://catboy.best/api/v2/search?query=${encodeURIComponent(query)}&limit=24`;
      const response = await fetch(endpoint, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`Mirror responded with ${response.status}`);
      }

      const data = (await response.json()) as Array<Record<string, unknown>>;
      if (!Array.isArray(data) || data.length === 0) {
        setMirrorStatus('Online mirror returned 0 beatmaps for that query.');
        return;
      }

      const mapped: CatalogBeatmap[] = data.map((raw, idx) => {
        const beatmaps = Array.isArray(raw.beatmaps) ? (raw.beatmaps as Array<Record<string, unknown>>) : [];
        const stars = beatmaps
          .map((b) => (typeof b.difficulty_rating === 'number' ? b.difficulty_rating : 4.2))
          .sort((a, b) => a - b);

        const firstBeatmap = beatmaps[0];
        const totalSeconds =
          typeof firstBeatmap?.total_length === 'number' ? firstBeatmap.total_length : 185;
        const rawMode = typeof firstBeatmap?.mode === 'string' ? firstBeatmap.mode : 'osu';
        const mode: Exclude<GameMode, 'All'> =
          rawMode === 'taiko'
            ? 'taiko'
            : rawMode === 'fruits'
              ? 'catch'
              : rawMode === 'mania'
                ? 'mania'
                : 'osu!';

        const rawStatus = typeof raw.status === 'string' ? raw.status.toLowerCase() : 'ranked';
        const status: Exclude<ListingStatus, 'Any'> =
          rawStatus === 'loved' ? 'Loved' : rawStatus === 'qualified' ? 'Qualified' : 'Ranked';

        const tags = typeof raw.tags === 'string' ? raw.tags : '';
        const onlineId = typeof raw.id === 'number' ? raw.id : 2000000 + idx;

        return {
          onlineId,
          title: typeof raw.title === 'string' ? raw.title : 'Untitled',
          artist: typeof raw.artist === 'string' ? raw.artist : 'Unknown Artist',
          creator: typeof raw.creator === 'string' ? raw.creator : 'Mapper',
          status,
          mode,
          bpm: typeof raw.bpm === 'number' ? Math.round(raw.bpm) : 160,
          duration: formatDurationSeconds(totalSeconds),
          plays: typeof raw.play_count === 'number' ? raw.play_count : 120000,
          favorites: typeof raw.favourite_count === 'number' ? raw.favourite_count : 1500,
          difficultyStars: stars.length > 0 ? stars : [4.5],
          tags,
          genre: classifyGenre(tags),
        };
      });

      setCatalog(mapped);
      setMirrorStatus(`Loaded ${mapped.length} live beatmap sets from catboy.best mirror.`);
    } catch {
      setCatalog(INITIAL_CATALOG);
      setMirrorStatus(
        'Live mirror lookup is unreachable or blocked by browser CORS here — showing the built-in osu! beatmap catalog.'
      );
    } finally {
      window.clearTimeout(timeoutId);
      setIsSearchingMirror(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    void handleSearchOnlineMirror();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Type-to-search: once typing settles the mirror lookup runs on its own, so the
  // button is only needed to force a refresh.
  const lastAutoSearchRef = useRef('');
  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      lastAutoSearchRef.current = '';
      return;
    }
    if (query === lastAutoSearchRef.current) return;
    const timer = window.setTimeout(() => {
      lastAutoSearchRef.current = query;
      void handleSearchOnlineMirror();
    }, 550);
    return () => window.clearTimeout(timer);
  }, [searchQuery, handleSearchOnlineMirror]);

  const missingInViewCount = useMemo(
    () => filteredCatalog.filter((item) => !existingOnlineIds.has(item.onlineId)).length,
    [filteredCatalog, existingOnlineIds]
  );

  return (
    <div className="flex-1 min-w-0 flex flex-col p-6 gap-5 max-w-[1440px] w-full mx-auto">
      {/* Listing Header & Search */}
      <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-white">Beatmap Listing</h1>
            <p className="text-sm text-[var(--text-muted)]">
              Browse, preview, and download beatmaps directly into your active library.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Universal Preview Volume Control */}
            <div ref={volumePopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setShowVolumePopover((open) => !open)}
                aria-expanded={showVolumePopover}
                aria-label={`Preview volume: ${isMuted ? 'Muted' : `${Math.round(previewVolume * 100)}%`}`}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] text-[var(--text-strong)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                {isMuted || previewVolume === 0 ? (
                  <VolumeX className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
                ) : previewVolume < 0.5 ? (
                  <Volume1 className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                )}
                <span className="font-mono tabular-nums text-xs">
                  {isMuted ? 'Muted' : `${Math.round(previewVolume * 100)}%`}
                </span>
              </button>

              {showVolumePopover && (
                <div
                  role="dialog"
                  aria-label="Preview volume control"
                  className="absolute right-0 mt-2 w-60 rounded-xl bg-[var(--surface-2)] border border-white/[0.12] p-3.5 shadow-2xl z-30 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-muted)]">Preview Volume</span>
                    <span className="font-mono tabular-nums text-[var(--accent-soft)]">
                      {isMuted ? '0%' : `${Math.round(previewVolume * 100)}%`}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      aria-label={isMuted ? 'Unmute preview audio' : 'Mute preview audio'}
                      title={isMuted ? 'Unmute' : 'Mute'}
                      className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.08] text-white shrink-0 transition-colors"
                    >
                      {isMuted || previewVolume === 0 ? (
                        <VolumeX className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                      )}
                    </button>

                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={isMuted ? 0 : Math.round(previewVolume * 100)}
                      onChange={(e) => {
                        const pct = Number(e.target.value);
                        setPreviewVolume(pct / 100);
                        if (pct > 0 && isMuted) setIsMuted(false);
                      }}
                      aria-label="Adjust preview volume"
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Search + Online Mirror Button */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Search
              className="w-4 h-4 text-[var(--text-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSearchOnlineMirror();
              }}
              placeholder="Search beatmaps by title, artist, mapper, tags, or OnlineID..."
              aria-label="Search beatmap listing"
              className="w-full pl-9 pr-8 py-2.5 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-sm text-white placeholder:text-[var(--text-subtle)] focus:outline-none focus:border-[var(--accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear listing search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleSearchOnlineMirror()}
            disabled={isSearchingMirror}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] text-white disabled:opacity-50 transition-colors"
          >
            <Globe className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            {isSearchingMirror ? 'Searching Mirror...' : 'Search Online Mirror'}
          </button>

          {catalog !== INITIAL_CATALOG && (
            <button
              type="button"
              onClick={() => {
                setCatalog(INITIAL_CATALOG);
                setMirrorStatus(null);
              }}
              className="px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 text-[var(--text-muted)] hover:text-white hover:bg-white/[0.05]"
            >
              Reset Catalog
            </button>
          )}
        </div>

        {/* osu!lazer Filter Strips */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-4">
            {/* Status Filter */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-2)] border border-white/[0.06]">
              {STATUS_OPTIONS.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    statusFilter === status
                      ? 'bg-[var(--surface-active)] text-white'
                      : 'text-[var(--text-muted)] hover:text-white'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            {/* Game Mode Filter */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-2)] border border-white/[0.06]">
              {MODE_OPTIONS.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setModeFilter(mode)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    modeFilter === mode
                      ? 'bg-[var(--surface-active)] text-white'
                      : 'text-[var(--text-muted)] hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter beatmap listing by genre"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value as GenreCategory)}
              className="px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-xs font-medium text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              {GENRE_BUTTONS.map((g) => (
                <option key={g} value={g}>
                  {g === 'All' ? 'All Genres' : g}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort beatmap listing"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ListingSort)}
              className="px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-xs font-medium text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="popular">Most Popular</option>
              <option value="rated">Most Favourited</option>
              <option value="stars">Highest Star Rating</option>
              <option value="newest">Newest</option>
            </select>
          </div>
        </div>
      </div>

      {/* Notices */}
      {(mirrorStatus || previewNote) && (
        <div className="px-4 py-2.5 rounded-lg bg-[#1B1528] border border-white/[0.08] flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
          <span>{previewNote ?? mirrorStatus}</span>
          <button
            type="button"
            onClick={() => {
              setMirrorStatus(null);
              setPreviewNote(null);
            }}
            aria-label="Dismiss message"
            className="text-[var(--text-subtle)] hover:text-white p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Beatmap Card Grid */}
      {filteredCatalog.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] py-16 text-center text-sm text-[var(--text-muted)]">
          No beatmap sets match your current filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {filteredCatalog.map((item) => {
            const songKey = `${(item.title || '').trim().toLowerCase()}::${(item.artist || '').trim().toLowerCase()}`;
            const inLibrary =
              existingOnlineIds.has(item.onlineId) || Boolean(existingSongKeys?.has(songKey));
            const progress = downloadingProgress[item.onlineId];
            const isDownloading = progress !== undefined;
            const isPlaying = playingOnlineId === item.onlineId;
            const isBroken = brokenCoverIds.has(item.onlineId);
            const coverSrc =
              item.coverUrl ||
              (item.onlineId > 0
                ? `https://assets.ppy.sh/beatmaps/${item.onlineId}/covers/card.jpg`
                : GENRE_COVERS[item.genre]);
            const posClass = COVER_POSITIONS[item.onlineId % COVER_POSITIONS.length];
            const maxStars = Math.max(...item.difficultyStars);

            return (
              <div
                key={item.onlineId}
                className="group relative overflow-hidden rounded-xl border border-white/[0.09] bg-[var(--surface)] min-h-[126px] flex items-stretch justify-between gap-4 p-4"
              >
                {/* Overlaid Beatmap Cover Art */}
                {!isBroken ? (
                  <img
                    src={coverSrc}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={() => {
                      setBrokenCoverIds((prev) => {
                        const next = new Set(prev);
                        next.add(item.onlineId);
                        return next;
                      });
                    }}
                    className={`absolute inset-0 w-full h-full object-cover ${posClass} pointer-events-none opacity-80 group-hover:opacity-95 transition-opacity duration-150`}
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-r from-[#191227] via-[#2B1842] to-[#151022] pointer-events-none"
                  />
                )}

                {/* Scrim Overlay */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[var(--bg)]/95 via-[var(--surface-2)]/82 to-[var(--surface-2)]/52 pointer-events-none"
                />

                {/* Left Metadata */}
                <div className="relative z-10 flex-1 min-w-0 flex flex-col justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#BFB4D4] mb-1">
                      <span
                        className={
                          item.status === 'Ranked'
                            ? 'text-emerald-300 font-medium'
                            : item.status === 'Loved'
                              ? 'text-[var(--accent-soft)] font-medium'
                              : 'text-sky-300 font-medium'
                        }
                      >
                        {item.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.mode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.genre}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.duration}</span>
                    </div>

                    <h2 className="font-display text-base font-bold text-white truncate">
                      {item.title}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {item.artist} · mapped by <span className="text-white">{item.creator}</span>
                    </p>
                  </div>

                  {/* Difficulty Spectrum & Stats */}
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="flex items-center gap-1" title={`${item.difficultyStars.length} difficulties`}>
                      {item.difficultyStars.map((sr, idx) => (
                        <span
                          key={`${item.onlineId}-diff-${idx}`}
                          className={`w-2.5 h-2.5 rounded-full ${getDifficultyDotColor(sr)}`}
                          title={`★ ${sr.toFixed(2)}`}
                        />
                      ))}
                      <span className={`ml-1.5 font-mono tabular-nums font-semibold inline-flex items-center gap-0.5 ${getStarRatingColor(maxStars)}`}>
                        <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                        {maxStars.toFixed(2)}
                      </span>
                    </div>

                    <span className="text-[var(--text-muted)] font-mono tabular-nums">
                      {formatCompactCount(item.plays)} plays
                    </span>

                    <span className="text-[var(--text-muted)] font-mono tabular-nums inline-flex items-center gap-1">
                      <Heart className="w-3 h-3 text-[var(--accent)]" aria-hidden="true" />
                      {formatCompactCount(item.favorites)}
                    </span>
                  </div>
                </div>

                {/* Right Controls */}
                <div className="relative z-10 flex flex-col items-end justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleAudioPreview(item.onlineId)}
                      aria-label={isPlaying ? `Stop preview for ${item.title}` : `Play preview for ${item.title}`}
                      title={isPlaying ? 'Stop Preview' : 'Play Audio Preview'}
                      className={`w-9 h-9 rounded-lg flex items-center justify-center border transition-colors ${
                        isPlaying
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--bg)]'
                          : 'bg-[var(--surface-2)]/90 hover:bg-[var(--surface-3)] border-white/[0.12] text-white'
                      }`}
                    >
                      {isPlaying ? (
                        <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                      )}
                    </button>

                    <a
                      href={`https://catboy.best/d/${item.onlineId}`}
                      download
                      title="Download .osz from mirror"
                      aria-label={`Download .osz for ${item.title}`}
                      className="w-9 h-9 rounded-lg flex items-center justify-center bg-[var(--surface-2)]/90 hover:bg-[var(--surface-3)] border border-white/[0.12] text-[var(--text-muted)] hover:text-white transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  {inLibrary ? (
                    <button
                      type="button"
                      onClick={onSwitchToLibrary}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap bg-[#311A45]/90 hover:bg-[#3E2157] border border-[var(--accent)]/50 text-[var(--accent-soft)] transition-colors"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                      In Library
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDownloadBeatmap(item)}
                      disabled={isDownloading}
                      className="relative overflow-hidden inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg)] disabled:cursor-wait transition-colors"
                    >
                      {isDownloading && (
                        <span
                          aria-hidden="true"
                          style={{ width: `${progress}%` }}
                          className="absolute inset-y-0 left-0 bg-white/30 transition-[width] duration-75"
                        />
                      )}
                      <Download className="w-3.5 h-3.5 relative z-10" aria-hidden="true" />
                      <span className="relative z-10 font-mono tabular-nums">
                        {isDownloading ? `${progress}%` : 'Download'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
