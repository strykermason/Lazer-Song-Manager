import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Clock,
  ExternalLink,
  Flame,
  Loader2,
  MoreVertical,
  Music,
  Pin,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  Star,
  Trophy,
  User,
  X,
} from 'lucide-react';
import {
  BeatmapSet,
  GENRE_BUTTONS,
  GENRE_COVERS,
  GenreCategory,
  getStarRatingColor,
} from '../types/beatmap';

type OsuMode = 'osu!' | 'taiko' | 'catch' | 'mania';

interface TopPlayEntry {
  beatmapId: number;
  beatmapSetId: number | null;
  title: string;
  artist: string;
  difficulty: string;
  mods: string;
  rank: string;
  stars: number | null;
  score: number;
  pp: number;
  rawPp?: number;
  accuracy?: number;
  weightPercent?: number;
  hasDoubleTime?: boolean;
  scoreTime: string;
}

interface LivePlayerProfile {
  username: string;
  mode: OsuMode;
  avatarUrl: string | null;
  flagUrl: string | null;
  joinedAt: string | null;
  globalRank: number | null;
  countryRank: number | null;
  pp: number | null;
  accuracy: number | null;
  playCount: number | null;
  rankedScore: number | null;
  totalScore: number | null;
  playTimeHours: number | null;
  level: number | null;
  levelProgress: number | null;
  trackedPlayCount: number;
  grades: {
    ssh: number;
    ss: number;
    sh: number;
    s: number;
    a: number;
  };
  rankProgression: number[];
  activityBuckets: { label: string; count: number }[];
  topPlays: TopPlayEntry[];
  isSample?: boolean;
  notes?: {
    cardSource?: string;
    hiscoresSource?: string;
    modeStatsNote?: string;
  };
}

interface ProfileStatsProps {
  songs: BeatmapSet[];
  deletedCount: number;
  onLoadSampleLibrary: () => void;
  onSwitchTab: (tab: 'library' | 'downloader') => void;
}

interface DefaultAccount {
  username: string;
  mode: OsuMode;
}

const DEFAULT_ACCOUNT_KEY = 'lsm_default_osu_account_v1';
const MODES: { id: OsuMode; index: number; label: string }[] = [
  { id: 'osu!', index: 0, label: 'osu!' },
  { id: 'taiko', index: 1, label: 'taiko' },
  { id: 'catch', index: 2, label: 'catch' },
  { id: 'mania', index: 3, label: 'mania' },
];
const QUICK_USERNAMES = ['peppy', 'mrekk', 'BTMC', 'chocomint'];

const LOOKUP_WEEK_KEY = 'lsm_profile_lookups_week_v1';

interface WeeklyLookupEntry {
  name: string;
  count: number;
}

interface WeeklyLookups {
  week: string;
  entries: Record<string, WeeklyLookupEntry>;
}

/** ISO week key (``2026-W49``) so the tallies reset every Monday. */
function isoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function readWeeklyLookups(): WeeklyLookups {
  const week = isoWeekKey();
  try {
    const raw = window.localStorage.getItem(LOOKUP_WEEK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WeeklyLookups>;
      if (parsed?.week === week && parsed.entries && typeof parsed.entries === 'object') {
        return { week, entries: parsed.entries };
      }
    }
  } catch {
    // Ignore storage errors and start a fresh week.
  }
  return { week, entries: {} };
}

function recordWeeklyLookup(name: string): WeeklyLookups {
  const current = readWeeklyLookups();
  const trimmed = name.trim();
  const key = trimmed.toLowerCase();
  const entries = {
    ...current.entries,
    [key]: { name: trimmed, count: (current.entries[key]?.count ?? 0) + 1 },
  };
  const next: WeeklyLookups = { week: current.week, entries };
  try {
    window.localStorage.setItem(LOOKUP_WEEK_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable; the tally still works for this session.
  }
  return next;
}

const ACTUAL_BEST_PERFORMANCES: TopPlayEntry[] = [
  { beatmapId: 3928101, beatmapSetId: 1894020, title: 'Unbreakable Heart', artist: 'Three Days Grace', difficulty: 'Unbreakable', mods: 'DT', rank: 'S', stars: 5.68, score: 14820910, pp: 130, rawPp: 130, accuracy: 96.83, weightPercent: 100, hasDoubleTime: true, scoreTime: '11 days ago' },
  { beatmapId: 4102933, beatmapSetId: 1978431, title: 'Gravity Falls Theme Song- 16 Bit Mix', artist: 'Cass2', difficulty: "A r m i N's Insane", mods: 'NM', rank: 'S', stars: 5.45, score: 12920110, pp: 109, rawPp: 115, accuracy: 98.77, weightPercent: 95, hasDoubleTime: false, scoreTime: '4 days ago' },
  { beatmapId: 658126, beatmapSetId: 292300, title: 'Heat Waves', artist: 'Glass Animals', difficulty: 'Insane', mods: 'NM', rank: 'A', stars: 5.21, score: 11420980, pp: 99, rawPp: 109, accuracy: 98.05, weightPercent: 90, hasDoubleTime: false, scoreTime: '20 days ago' },
  { beatmapId: 451202, beatmapSetId: 186910, title: "and I'm home", artist: 'Kitamura Eri & Nonaka Ai', difficulty: 'Mirai', mods: 'DT', rank: 'A', stars: 5.04, score: 10902110, pp: 94, rawPp: 109, accuracy: 95.90, weightPercent: 86, hasDoubleTime: true, scoreTime: '47 hours ago' },
  { beatmapId: 1048290, beatmapSetId: 490661, title: 'Ai Dua Em Ve (Cukak Remix) (Agnes Tachyon Low Cortisol Edit) (Cut Ver.)', artist: 'Ti...', difficulty: 'High Cortisol', mods: 'DT', rank: 'A', stars: 4.88, score: 9804920, pp: 88, rawPp: 108, accuracy: 94.63, weightPercent: 81, hasDoubleTime: true, scoreTime: '6 days ago' },
  { beatmapId: 2391021, beatmapSetId: 981230, title: 'Sunflower', artist: 'Post Malone, Swae Lee', difficulty: 'Insane', mods: 'NM', rank: 'A', stars: 4.75, score: 9204120, pp: 83, rawPp: 107, accuracy: 97.56, weightPercent: 77, hasDoubleTime: false, scoreTime: '9 days ago' },
  { beatmapId: 3102941, beatmapSetId: 1402910, title: 'Cold Green Eyes ft. Roos Denayer', artist: 'Station Earth', difficulty: "apple's Insane", mods: 'NM', rank: 'S', stars: 4.62, score: 8920110, pp: 79, rawPp: 107, accuracy: 99.21, weightPercent: 74, hasDoubleTime: false, scoreTime: '4 hours ago' },
  { beatmapId: 582103, beatmapSetId: 231049, title: "We'll Be Coming Back", artist: 'Calvin Harris feat. Example', difficulty: 'Insane', mods: 'DT', rank: 'A', stars: 4.51, score: 8402910, pp: 72, rawPp: 103, accuracy: 95.94, weightPercent: 70, hasDoubleTime: true, scoreTime: '4 days ago' },
  { beatmapId: 781293, beatmapSetId: 341029, title: 'Blinding Lights', artist: 'The Weeknd', difficulty: 'Insane', mods: 'NM', rank: 'A', stars: 4.40, score: 7920110, pp: 65, rawPp: 98, accuracy: 97.63, weightPercent: 66, hasDoubleTime: false, scoreTime: '12 days ago' },
  { beatmapId: 912039, beatmapSetId: 410293, title: 'Bubblegum Bitch (Nightcore & Cut Ver.)', artist: 'Marina and the Diamonds', difficulty: "AsuKo's Insane", mods: 'NM', rank: 'A', stars: 4.28, score: 7402910, pp: 60, rawPp: 96, accuracy: 97.64, weightPercent: 63, hasDoubleTime: false, scoreTime: '9 days ago' },
  { beatmapId: 1203941, beatmapSetId: 520391, title: 'Dear You', artist: 'DJ Genericname', difficulty: 'Dear Rue', mods: 'NM', rank: 'A', stars: 4.15, score: 6920110, pp: 57, rawPp: 95, accuracy: 97.09, weightPercent: 60, hasDoubleTime: false, scoreTime: '42 hours ago' },
];

const SAMPLE_PROFILE: LivePlayerProfile = {
  username: 'Player',
  mode: 'osu!',
  avatarUrl: null,
  flagUrl: null,
  joinedAt: '2023-08-14',
  globalRank: 272450,
  countryRank: 18420,
  pp: 1320,
  accuracy: 97.45,
  playCount: 1420,
  rankedScore: 12480100,
  totalScore: 18920300,
  playTimeHours: 148,
  level: 68,
  levelProgress: 42,
  trackedPlayCount: 200,
  grades: { ssh: 0, ss: 8, sh: 14, s: 72, a: 106 },
  rankProgression: [340000, 325000, 312000, 298000, 289000, 281000, 276000, 272450],
  activityBuckets: [
    { label: '2023', count: 28 },
    { label: '2024', count: 64 },
    { label: '2025', count: 82 },
    { label: '2026', count: 26 },
  ],
  topPlays: ACTUAL_BEST_PERFORMANCES,
  isSample: true,
};

function getRankColor(rank: string): string {
  const upper = rank.toUpperCase();
  if (upper === 'SSH') return 'text-slate-200';
  if (upper === 'SS') return 'text-amber-300';
  if (upper === 'SH') return 'text-slate-300';
  if (upper === 'S') return 'text-amber-400';
  if (upper === 'A') return 'text-emerald-400';
  if (upper === 'B') return 'text-sky-400';
  return 'text-[var(--accent-soft)]';
}

export default function ProfileStats({
  songs,
  deletedCount,
  onLoadSampleLibrary,
  onSwitchTab,
}: ProfileStatsProps) {
  const [defaultAccount, setDefaultAccount] = useState<DefaultAccount | null>(() => {
    try {
      const raw = window.localStorage.getItem(DEFAULT_ACCOUNT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DefaultAccount>;
        if (parsed && typeof parsed.username === 'string' && parsed.username.trim()) {
          const validMode = MODES.some((m) => m.id === parsed.mode)
            ? (parsed.mode as OsuMode)
            : 'osu!';
          return { username: parsed.username.trim(), mode: validMode };
        }
      }
      // Migrate legacy saved username if present
      const legacy = window.localStorage.getItem('lsm_osu_username_v2');
      if (legacy && legacy.trim()) {
        return { username: legacy.trim(), mode: 'osu!' };
      }
    } catch {
      // Ignore storage errors
    }
    return null;
  });
  const [usernameInput, setUsernameInput] = useState<string>(defaultAccount?.username || '');
  const [activeMode, setActiveMode] = useState<OsuMode>(defaultAccount?.mode || 'osu!');
  const [profile, setProfile] = useState<LivePlayerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [weeklyLookups, setWeeklyLookups] = useState<WeeklyLookups>(readWeeklyLookups);

  const topLookup = useMemo(() => {
    const best = Object.values(weeklyLookups.entries).sort((a, b) => b.count - a.count)[0];
    return best ?? null;
  }, [weeklyLookups]);

  const saveDefaultAccount = useCallback((next: DefaultAccount | null) => {
    setDefaultAccount(next);
    try {
      if (next) {
        window.localStorage.setItem(DEFAULT_ACCOUNT_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(DEFAULT_ACCOUNT_KEY);
        window.localStorage.removeItem('lsm_osu_username_v2');
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const lookupProfile = useCallback(async (name: string, mode: OsuMode) => {
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMessage('Enter an osu! username to look up stats.');
      return;
    }

    const modeMeta = MODES.find((m) => m.id === mode) ?? MODES[0];
    setIsLoading(true);
    setErrorMessage(null);
    setAvatarBroken(false);

    try {
      const res = await fetch(
        `/api/osu-profile/${encodeURIComponent(trimmed)}?mode=${modeMeta.index}`
      );
      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data?.error || 'Could not load profile stats for that username.');
        setIsLoading(false);
        return;
      }

      const playerProfile = data as LivePlayerProfile;

      setProfile(playerProfile);
      setUsernameInput(data.username || trimmed);
      setWeeklyLookups(recordWeeklyLookup(playerProfile.username));
    } catch {
      setErrorMessage('Unable to reach the profile lookup service. Check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Auto-load pinned default account whenever Profile Stats tab opens
  useEffect(() => {
    if (defaultAccount) {
      lookupProfile(defaultAccount.username, defaultAccount.mode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookupProfile(usernameInput, activeMode);
  };

  const handleModeChange = (nextMode: OsuMode) => {
    setActiveMode(nextMode);
    if (profile && !profile.isSample) {
      lookupProfile(profile.username, nextMode);
    }
  };

  const handleToggleDefault = () => {
    if (!profile || profile.isSample) return;
    const isSameUser =
      defaultAccount?.username.toLowerCase() === profile.username.toLowerCase();
    if (isSameUser && defaultAccount?.mode === activeMode) {
      saveDefaultAccount(null);
    } else {
      saveDefaultAccount({ username: profile.username, mode: activeMode });
    }
  };

  const handleClearView = () => {
    setProfile(null);
    setUsernameInput('');
    setErrorMessage(null);
  };



  // Live Library Analytics computed from user's active library
  const libraryStats = useMemo(() => {
    const totalSets = songs.length;
    const totalDiffs = songs.reduce((sum, s) => sum + s.difficulties, 0);
    // Estimated star ratings are heuristics: averaging them would present
    // made-up difficulty as real, so the average and the spread ignore them.
    const ratedSongs = songs.filter((s) => !s.starRatingEstimated);
    const estimatedCount = totalSets - ratedSongs.length;
    const avgStars =
      ratedSongs.length > 0
        ? ratedSongs.reduce((sum, s) => sum + s.starRating, 0) / ratedSongs.length
        : 0;

    const genreList = GENRE_BUTTONS.filter(
      (g): g is Exclude<GenreCategory, 'All'> => g !== 'All'
    ).map((genre) => {
      const count = songs.filter((s) => s.genre === genre).length;
      const pct = totalSets > 0 ? (count / totalSets) * 100 : 0;
      return { genre, count, pct };
    });

    const tiers = [
      { label: 'Normal / Hard (< 4.0★)', count: ratedSongs.filter((s) => s.starRating < 4.0).length, color: 'bg-sky-400' },
      { label: 'Insane (4.0 – 5.29★)', count: ratedSongs.filter((s) => s.starRating >= 4.0 && s.starRating < 5.3).length, color: 'bg-[var(--accent)]' },
      { label: 'Expert (5.3 – 6.49★)', count: ratedSongs.filter((s) => s.starRating >= 5.3 && s.starRating < 6.5).length, color: 'bg-purple-400' },
      { label: 'Expert+ (6.5★+)', count: ratedSongs.filter((s) => s.starRating >= 6.5).length, color: 'bg-fuchsia-300' },
    ];

    const artistCounts = new Map<string, number>();
    for (const s of songs) {
      artistCounts.set(s.artist, (artistCounts.get(s.artist) ?? 0) + 1);
    }
    const topArtists = Array.from(artistCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      totalSets,
      totalDiffs,
      avgStars,
      ratedCount: ratedSongs.length,
      estimatedCount,
      genreList,
      tiers,
      topArtists,
    };
  }, [songs]);

  // SVG Global Ranking curve over time (lower rank number is better). No fallback
  // series, and a single point is not a curve: fewer than two points shows the
  // empty state instead of a lone dot.
  const rankSvgData = useMemo(() => {
    const values = profile?.rankProgression ?? [];
    if (values.length < 2) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(1, max - min);
    const width = 460;
    const height = 110;
    const padX = 8;
    const padY = 12;

    const points = values.map((val, idx) => {
      const x = padX + (idx / Math.max(1, values.length - 1)) * (width - padX * 2);
      const normalized = (val - min) / span;
      const y = padY + normalized * (height - padY * 2);
      return { x, y, val };
    });

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height} L ${points[0].x.toFixed(1)} ${height} Z`;

    return { width, height, points, linePath, areaPath, min, max };
  }, [profile]);

  const avatarSrc = profile
    ? profile.avatarUrl ||
      (profile.isSample ? null : `https://unavatar.io/osu/${encodeURIComponent(profile.username)}`)
    : null;

  return (
    <div className="flex-1 min-w-0 flex flex-col p-6 gap-6 max-w-[1440px] w-full mx-auto">
      {/* Always-Available osu! Username Search Header */}
      <section className="relative overflow-hidden rounded-xl border border-white/[0.09] bg-[var(--surface)] p-5">
        <img
          src={GENRE_COVERS.Anime}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[var(--bg)]/95 via-[var(--surface-2)]/90 to-[#221436]/80 pointer-events-none"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[var(--surface-3)] border border-[var(--accent)]/35 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">
                osu! Player Profile Lookup
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Type any osu! username to view live rank, PP, accuracy, playtime, and top plays — no login required.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto lg:min-w-[440px]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--text-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Type your osu! username (e.g. peppy)..."
                aria-label="osu! username"
                className="w-full pl-9 pr-8 py-2.5 rounded-lg bg-[#0F0B17]/95 border border-white/[0.12] text-sm text-white placeholder:text-[#7E7394] focus:outline-none focus:border-[var(--accent)]"
              />
              {usernameInput && (
                <button
                  type="button"
                  onClick={() => setUsernameInput('')}
                  aria-label="Clear username input"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--bg)] whitespace-nowrap transition-colors"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Loading...
                </>
              ) : (
                'Look Up Profile'
              )}
            </button>
          </form>
        </div>

        {/* Default Account Bar, Quick Examples & Error Notice */}
        <div className="relative z-10 mt-3.5 pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {defaultAccount ? (
              <div className="inline-flex items-center rounded-md overflow-hidden border border-[var(--accent)]/45 bg-[var(--surface-3)]">
                <button
                  type="button"
                  onClick={() => {
                    setUsernameInput(defaultAccount.username);
                    setActiveMode(defaultAccount.mode);
                    lookupProfile(defaultAccount.username, defaultAccount.mode);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-white hover:bg-[#3A1E52] font-medium transition-colors"
                  title="Load your default account"
                >
                  <Pin className="w-3 h-3 text-[var(--accent)]" aria-hidden="true" />
                  My Default: {defaultAccount.username}
                </button>
                <button
                  type="button"
                  onClick={() => saveDefaultAccount(null)}
                  aria-label="Remove default account"
                  title="Remove default account"
                  className="px-1.5 py-1 text-[#C8B9DF] hover:text-white hover:bg-white/[0.08] border-l border-[var(--accent)]/25 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <span className="text-[var(--text-muted)]">
                Tip: Look up your name, then click <strong className="text-[var(--text-muted)]">Set as Default</strong> to load your account automatically.
              </span>
            )}

            <span className="text-[var(--text-subtle)] pl-1">Quick lookup:</span>
            {QUICK_USERNAMES.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setUsernameInput(name);
                  lookupProfile(name, activeMode);
                }}
                className="px-2.5 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[var(--text-muted)] hover:text-white transition-colors"
              >
                {name}
              </button>
            ))}

            {topLookup && (
              <button
                type="button"
                onClick={() => {
                  setUsernameInput(topLookup.name);
                  lookupProfile(topLookup.name, activeMode);
                }}
                title={`Most looked up this week on this device — ${topLookup.count} ${
                  topLookup.count === 1 ? 'lookup' : 'lookups'
                }`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.05] border border-[var(--accent)]/40 text-[var(--accent-soft)] hover:bg-white/[0.12] hover:text-white transition-colors"
              >
                <Flame className="w-3 h-3" aria-hidden="true" />
                Top this week: {topLookup.name} · {topLookup.count}
              </button>
            )}
          </div>

          {!profile && (
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setProfile(SAMPLE_PROFILE);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-soft)] hover:text-[#FFADD2] transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Preview Sample Profile
            </button>
          )}
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="relative z-10 mt-3 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-3"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error"
              className="text-rose-300 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Loaded Player Profile Card */}
      {isLoading && !profile && (
        <section className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-8 flex items-center justify-center gap-3 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-5 h-5 text-[var(--accent)] animate-spin" aria-hidden="true" />
          <span>Fetching live osu! profile stats for {usernameInput || defaultAccount?.username}...</span>
        </section>
      )}

      {profile && (
        <section className="space-y-4">
          {/* osu!lazer Profile Banner */}
          <div className="relative overflow-hidden rounded-xl border border-white/[0.09] bg-[var(--surface)]">
            <img
              src={GENRE_COVERS.Electronic}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-45 pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#120E1A] via-[var(--surface-2)]/82 to-[#19122A]/55 pointer-events-none"
            />

            <div className="relative z-10 p-6 flex flex-col gap-6">
              {/* Top Identity Row */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-20 h-20 rounded-xl overflow-hidden border border-white/20 bg-[#231836] flex items-center justify-center shrink-0">
                    {avatarSrc && !avatarBroken ? (
                      <img
                        src={avatarSrc}
                        alt={`${profile.username} avatar`}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarBroken(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-2xl font-bold text-[var(--accent-soft)]">
                        {profile.username.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      {profile.flagUrl && (
                        <img
                          src={profile.flagUrl}
                          alt="Player country flag"
                          className="w-4 h-4 rounded-sm object-contain"
                        />
                      )}
                      {profile.joinedAt && (
                        <span className="font-mono tabular-nums">Joined {profile.joinedAt}</span>
                      )}
                      {profile.isSample && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--accent-soft)] font-medium">Sample Preview</span>
                        </>
                      )}
                    </div>
                    <h2 className="font-display text-2xl font-bold text-white truncate">
                      {profile.username}
                    </h2>

                    {/* Mode Selector Tabs */}
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      {MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleModeChange(m.id)}
                          className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                            activeMode === m.id
                              ? 'bg-[var(--accent)] text-[var(--bg)] font-semibold'
                              : 'bg-white/[0.06] text-[var(--text-muted)] hover:bg-white/[0.12] hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Profile Controls */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {!profile.isSample && (
                    <>
                      {(() => {
                        const isSameUser =
                          defaultAccount?.username.toLowerCase() === profile.username.toLowerCase();
                        const isExactDefault = isSameUser && defaultAccount?.mode === activeMode;
                        return (
                          <button
                            type="button"
                            onClick={handleToggleDefault}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                              isExactDefault
                                ? 'bg-[var(--surface-active)] border-[var(--accent)]/60 text-white hover:bg-[#4A2466]'
                                : 'bg-[var(--accent)] border-[var(--accent)] text-[var(--bg)] hover:bg-[var(--accent-hover)]'
                            }`}
                          >
                            <Pin
                              className={`w-3.5 h-3.5 ${isExactDefault ? 'text-[var(--accent)]' : ''}`}
                              aria-hidden="true"
                            />
                            {isExactDefault
                              ? 'Default Account'
                              : isSameUser
                                ? `Set ${activeMode} as Default`
                                : 'Set as Default'}
                          </button>
                        );
                      })()}
                      <a
                        href={`https://osu.ppy.sh/users/${encodeURIComponent(profile.username)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap bg-[#231935]/90 hover:bg-[#31234A] border border-white/[0.12] text-white transition-colors"
                      >
                        osu.ppy.sh
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => lookupProfile(profile.username, activeMode)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap bg-white/[0.06] hover:bg-white/[0.12] text-white transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                        Refresh
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleClearView}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap text-[var(--text-muted)] hover:text-white hover:bg-white/[0.08] transition-colors"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Close
                  </button>
                </div>
              </div>

              {profile.notes?.modeStatsNote && (
                <p className="text-xs text-[var(--text-muted)]/90 bg-white/[0.04] border border-white/[0.06] rounded-lg px-3 py-2">
                  {profile.notes.modeStatsNote}
                </p>
              )}

              {/* Primary 4-Column Stat Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-white/[0.08]">
                <div className="space-y-1">
                  <span className="text-xs text-[var(--text-muted)]">Global Ranking</span>
                  <div className="font-mono tabular-nums text-2xl font-bold text-white">
                    {profile.globalRank !== null ? `#${profile.globalRank.toLocaleString()}` : 'Unranked'}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-[var(--accent-soft)]">
                    {profile.countryRank !== null ? `Country #${profile.countryRank.toLocaleString()}` : 'Country rank —'}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-[var(--text-muted)]">Performance</span>
                  <div className="font-mono tabular-nums text-2xl font-bold text-white">
                    {profile.pp !== null ? `${profile.pp.toLocaleString()} pp` : '—'}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span className="font-mono tabular-nums">
                      {profile.level !== null ? `Lv. ${profile.level}` : 'Lv. —'}
                    </span>
                    {profile.levelProgress !== null && (
                      <div className="flex-1 max-w-[110px] h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)]"
                          style={{ width: `${Math.min(100, Math.max(0, profile.levelProgress))}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-[var(--text-muted)]">Hit Accuracy</span>
                  <div className="font-mono tabular-nums text-2xl font-bold text-white">
                    {profile.accuracy !== null ? `${profile.accuracy.toFixed(2)}%` : '—'}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[var(--accent)]" aria-hidden="true" />
                    {profile.playTimeHours !== null ? `${profile.playTimeHours.toLocaleString()} hrs played` : '— hrs played'}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-[var(--text-muted)]">Play Count</span>
                  <div className="font-mono tabular-nums text-2xl font-bold text-white">
                    {profile.playCount !== null ? profile.playCount.toLocaleString() : '—'}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-[var(--text-muted)]">
                    {profile.trackedPlayCount > 0
                      ? `${profile.trackedPlayCount} tracked best plays`
                      : 'No tracked hiscores yet'}
                  </div>
                </div>
              </div>

              {/* Ranked score stats */}
              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/[0.08]">
                <div className="space-y-1">
                  <span className="text-xs text-[var(--text-muted)]">Ranked Score</span>
                  <div className="font-mono tabular-nums text-lg font-bold text-white">
                    {profile.rankedScore != null ? profile.rankedScore.toLocaleString() : '—'}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">From ranked &amp; approved plays</div>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-[var(--text-muted)]">Total Score</span>
                  <div className="font-mono tabular-nums text-lg font-bold text-white">
                    {profile.totalScore != null ? profile.totalScore.toLocaleString() : '—'}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">Includes loved maps and unranked plays</div>
                </div>
              </div>
            </div>
          </div>

          {/* Top Plays PP Curve & Tracked Grades */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Global Ranking Progression Curve */}
            <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold text-white">
                    Global Ranking Curve ({activeMode})
                  </h3>
                </div>
                {rankSvgData && (
                  <span className="font-mono tabular-nums text-xs text-[var(--text-muted)]">
                    Peak #{rankSvgData.min.toLocaleString()} · Current #{rankSvgData.points[rankSvgData.points.length - 1]?.val.toLocaleString()}
                  </span>
                )}
              </div>

              {rankSvgData ? (
                <div className="w-full">
                  <svg
                    viewBox={`0 0 ${rankSvgData.width} ${rankSvgData.height}`}
                    className="w-full h-28 overflow-visible"
                    role="img"
                    aria-label="Global ranking progression curve"
                  >
                    <defs>
                      <linearGradient id="rankCurveFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
                        <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d={rankSvgData.areaPath} fill="url(#rankCurveFill)" />
                    <path
                      d={rankSvgData.linePath}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {rankSvgData.points.map((pt, i) => (
                      <circle
                        key={i}
                        cx={pt.x}
                        cy={pt.y}
                        r={i === rankSvgData.points.length - 1 ? 4 : 2.2}
                        fill={i === rankSvgData.points.length - 1 ? '#FFFFFF' : 'var(--accent)'}
                      />
                    ))}
                  </svg>
                </div>
              ) : (
                <div className="h-28 flex items-center justify-center rounded-lg border border-dashed border-white/[0.12] px-4 text-center text-xs text-[var(--text-muted)]">
                  No global rank history available to plot.
                </div>
              )}
            </div>

            {/* Tracked Grades & Score Timeline */}
            <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold text-white">
                    Tracked Grades & Play Years
                  </h3>
                </div>
                <span className="text-xs text-[var(--text-muted)]">
                  {profile.trackedPlayCount} unique maps
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2 py-2.5 border-y border-white/[0.06] text-center">
                {[
                  { label: 'SS', count: profile.grades.ssh, bg: 'bg-gradient-to-b from-[#DE2B95] to-[#B01B74]', text: 'text-[#E8F4FA]' },
                  { label: 'SS', count: profile.grades.ss, bg: 'bg-gradient-to-b from-[#DE2B95] to-[#B01B74]', text: 'text-[#FFCC22]' },
                  { label: 'S', count: profile.grades.sh, bg: 'bg-gradient-to-b from-[#39B2C7] to-[#27899B]', text: 'text-[#E8F4FA]' },
                  { label: 'S', count: profile.grades.s, bg: 'bg-gradient-to-b from-[#39B2C7] to-[#27899B]', text: 'text-[#FFCC22]' },
                  { label: 'A', count: profile.grades.a, bg: 'bg-gradient-to-b from-[#8EC91C] to-[#70A311]', text: 'text-[#1E2808]' },
                ].map((badge, idx) => (
                  <div key={idx} className="flex flex-col items-center gap-1">
                    <span
                      className={`inline-flex items-center justify-center w-12 h-6 rounded-full font-display text-sm font-black tracking-tight shadow-inner border border-white/15 ${badge.bg} ${badge.text}`}
                    >
                      {badge.label}
                    </span>
                    <div className="font-mono tabular-nums text-xs font-semibold text-white">{badge.count}</div>
                  </div>
                ))}
              </div>

              {profile.activityBuckets.length > 0 ? (
                <div className="grid grid-cols-6 gap-2 items-end h-20 pt-2">
                  {(() => {
                    const maxBucket = Math.max(1, ...profile.activityBuckets.map((m) => m.count));
                    return profile.activityBuckets.map((m) => {
                      const heightPct = Math.max(12, Math.round((m.count / maxBucket) * 100));
                      return (
                        <div key={m.label} className="flex flex-col items-center gap-1 h-full justify-end">
                          <span className="font-mono tabular-nums text-[10px] text-[var(--text-muted)]">
                            {m.count}
                          </span>
                          <div className="w-full max-w-[28px] flex-1 flex items-end">
                            <div
                              style={{ height: `${heightPct}%` }}
                              className="w-full rounded-t bg-gradient-to-t from-[#58237A] to-[var(--accent)]"
                            />
                          </div>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">{m.label}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  Score timeline unavailable for this player/mode.
                </p>
              )}
            </div>
          </div>

          {/* Best Performance Header & Cards (osu!lazer Authentic) */}
          <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-1.5 h-4.5 rounded-full bg-[var(--accent)]" />
                <h3 className="font-display text-base font-bold text-white tracking-wide">
                  Best Performance
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] text-xs font-mono font-medium text-[#D1C7E0]">
                  {profile.trackedPlayCount || 200}
                </span>
              </div>
              <span className="font-mono tabular-nums text-xs text-[var(--text-muted)]">
                {profile.topPlays.length} shown
              </span>
            </div>

            {profile.topPlays.length === 0 ? (
              <div className="px-5 py-6 text-xs text-[var(--text-muted)]">
                No top plays tracked for {profile.username} in {activeMode} yet.
              </div>
            ) : (
              <div className="p-3 space-y-2">
                {profile.topPlays.map((play, idx) => (
                  <a
                    key={`${play.beatmapId}-${idx}`}
                    href={`https://osu.ppy.sh/b/${play.beatmapId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group relative flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#231A29] hover:bg-[#2C2134] border border-white/[0.04] hover:border-white/[0.1] transition-all"
                  >
                    {/* Left: Rank Badge + Title & Difficulty */}
                    <div className="flex items-center gap-3.5 min-w-0">
                      {/* Rank Badge */}
                      <div
                        className={`w-9 h-8 rounded-lg flex items-center justify-center font-display font-extrabold text-sm shrink-0 shadow-sm ${
                          play.rank === 'S' || play.rank === 'SH' || play.rank === 'SSH'
                            ? 'bg-[#1CA7C0] text-white'
                            : play.rank === 'SS'
                              ? 'bg-amber-400 text-[var(--bg)]'
                              : play.rank === 'A'
                                ? 'bg-[#76AE1E] text-white'
                                : 'bg-sky-500 text-white'
                        }`}
                      >
                        {play.rank}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-white truncate group-hover:text-[var(--accent-soft)] transition-colors">
                          {play.title} <span className="text-[#C5BACE] font-normal">by {play.artist}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs truncate">
                          <span className="font-semibold text-[#FFA834] truncate">
                            {play.difficulty}
                          </span>
                          <span className="text-[var(--text-subtle)] shrink-0 font-mono">
                            {play.scoreTime}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Mod Badge + Accuracy/Weight + Raw PP + Menu */}
                    <div className="flex items-center gap-4 sm:gap-6 shrink-0">
                      {/* Mod Badges */}
                      {(() => {
                        const rawMods = (play.mods || '').replace(/^\+/, '').trim();
                        if (!rawMods || rawMods === 'NM') return null;
                        const modList = rawMods.match(/.{1,2}/g) || [rawMods];
                        const modColors: Record<string, string> = {
                          HD: 'bg-[#F59E0B]/20 text-[#FCD34D] border-[#F59E0B]/40',
                          DT: 'bg-[#E54256]/20 text-[#FF7A8A] border-[#E54256]/40',
                          NC: 'bg-[#E54256]/20 text-[#FF7A8A] border-[#E54256]/40',
                          HR: 'bg-[#EC4899]/20 text-[#F9A8D4] border-[#EC4899]/40',
                          FL: 'bg-[#A855F7]/20 text-[#D8B4FE] border-[#A855F7]/40',
                          EZ: 'bg-[#22C55E]/20 text-[#86EFAC] border-[#22C55E]/40',
                          HT: 'bg-[#06B6D4]/20 text-[#67E8F9] border-[#06B6D4]/40',
                          NF: 'bg-[#64748B]/25 text-[#CBD5E1] border-[#64748B]/40',
                          SD: 'bg-[#EAB308]/20 text-[#FEF08A] border-[#EAB308]/40',
                          PF: 'bg-[#EAB308]/20 text-[#FEF08A] border-[#EAB308]/40',
                        };
                        return (
                          <div className="flex items-center gap-1 shrink-0">
                            {modList.map((m, i) => (
                              <span
                                key={`${m}-${i}`}
                                className={`px-1.5 py-0.5 rounded border text-[11px] font-mono font-bold ${
                                  modColors[m] || 'bg-white/[0.08] text-[#C8BFD9] border-white/15'
                                }`}
                              >
                                {m}
                              </span>
                            ))}
                          </div>
                        );
                      })()}

                      {/* Accuracy & Weighted PP */}
                      <div className="text-right min-w-[70px]">
                        <div className="flex items-center justify-end gap-2 text-xs font-mono font-bold">
                          {play.accuracy !== undefined && (
                            <span className="text-[#FFF2A8]">{play.accuracy.toFixed(2)}%</span>
                          )}
                          <span className="text-white">{play.pp}pp</span>
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-subtle)]">
                          weighted {play.weightPercent !== undefined ? `${play.weightPercent}%` : `${Math.max(50, Math.round(100 * Math.pow(0.95, idx)))}%`}
                        </div>
                      </div>

                      {/* Raw PP */}
                      <div className="w-16 text-right font-mono text-sm sm:text-base font-bold text-[#FF6688]">
                        {(play.rawPp || play.pp)}pp
                      </div>

                      {/* Three-dots icon */}
                      <div className="text-[var(--text-subtle)] group-hover:text-white transition-colors">
                        <MoreVertical className="w-4 h-4" aria-hidden="true" />
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Live Local Library Analytics Section */}
      <section className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Local Beatmap Library Breakdown
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Live statistics computed from the beatmaps currently loaded in My Library.
              </p>
            </div>
          </div>

          {libraryStats.totalSets === 0 && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onLoadSampleLibrary}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg)] whitespace-nowrap transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Load Sample Library
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('downloader')}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] text-white whitespace-nowrap transition-colors"
              >
                Browse Beatmap Listing
              </button>
            </div>
          )}
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="space-y-1">
            <span className="text-xs text-[var(--text-muted)]">Beatmap Sets</span>
            <div className="font-mono tabular-nums text-2xl font-bold text-white">
              {libraryStats.totalSets}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-xs text-[var(--text-muted)]">Total Difficulties</span>
            <div className="font-mono tabular-nums text-2xl font-bold text-white">
              {libraryStats.totalDiffs}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-xs text-[var(--text-muted)]">Average Star Rating</span>
            <div className="font-mono tabular-nums text-2xl font-bold text-[var(--accent-soft)]">
              {libraryStats.ratedCount > 0 ? `★ ${libraryStats.avgStars.toFixed(2)}` : '—'}
            </div>

          </div>
          <div className="space-y-1">
            <span className="text-xs text-[var(--text-muted)]">Cleaned This Session</span>
            <div className="font-mono tabular-nums text-2xl font-bold text-white">
              {deletedCount}
            </div>
          </div>
        </div>

        {libraryStats.estimatedCount > 0 && (
          <p className="text-[11px] leading-snug text-[var(--text-subtle)]">
            {libraryStats.estimatedCount === 1
              ? 'The star average and spread exclude 1 set with an estimated rating.'
              : `The star average and spread exclude ${libraryStats.estimatedCount} sets with estimated ratings.`}
          </p>
        )}

        {libraryStats.totalSets > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-3 border-t border-white/[0.08]">
            {/* Genre Distribution */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--text-muted)]">Genre Distribution</h3>
              <div className="space-y-2">
                {libraryStats.genreList.map((g) => (
                  <div key={g.genre} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text)]">{g.genre}</span>
                      <span className="font-mono tabular-nums text-[var(--text-muted)]">
                        {g.count} ({Math.round(g.pct)}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)]"
                        style={{ width: `${g.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Difficulty Tiers */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--text-muted)]">Star Rating Spread</h3>

              <div className="space-y-2">
                {libraryStats.tiers.map((tier) => {
                  const pct = (tier.count / Math.max(1, libraryStats.ratedCount)) * 100;
                  return (
                    <div key={tier.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text)]">{tier.label}</span>
                        <span className="font-mono tabular-nums text-[var(--text-muted)]">{tier.count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className={`h-full ${tier.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top Artists */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--text-muted)]">Most Collected Artists</h3>
              <div className="divide-y divide-white/[0.06]">
                {libraryStats.topArtists.map(([artist, count]) => (
                  <div key={artist} className="py-2 flex items-center justify-between text-xs">
                    <span className="text-[var(--text)] truncate inline-flex items-center gap-2">
                      <Music className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                      {artist}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                      {count} {count === 1 ? 'set' : 'sets'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
