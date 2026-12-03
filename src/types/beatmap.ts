export type GenreCategory = 'All' | 'Anime' | 'Electronic' | 'Rock' | 'Pop' | 'Video Game' | 'Other';

export interface BeatmapDifficultyItem {
  name: string;
  creator?: string;
  starRating?: number;
}

export interface BeatmapSet {
  id: string;
  /** Realm object ID, present only for sets read from client.realm. */
  realmId?: string;
  onlineId: number;
  title: string;
  artist: string;
  creator?: string;
  starRating: number;
  /** True when starRating is a heuristic for sources without real difficulty data (folder scans). */
  starRatingEstimated?: boolean;
  tags: string;
  difficulties: number;
  difficultyList?: BeatmapDifficultyItem[];
  genre: Exclude<GenreCategory, 'All'>;
  coverUrl?: string;
  /** Epoch ms of the newest play across the set, or null/absent when never played. */
  lastPlayed?: number | null;
  /** Locally recorded play counts per window, from client.realm scores. */
  playCounts?: { day: number; week: number; year: number; all: number };
  /** osu! BeatmapSetOnlineStatus: -3 none, -2 graveyard, -1 wip, 0 pending, 1 ranked, 2 approved, 3 qualified, 4 loved. */
  status?: number;
  /** Longest difficulty in ms, present only for sets read from client.realm. */
  lengthMs?: number;
  /** BPM of the set's first difficulty. */
  bpm?: number;
}

const BEATMAP_STATUS_LABELS: Record<number, string> = {
  [-3]: 'Unsubmitted',
  [-2]: 'Graveyard',
  [-1]: 'WIP',
  0: 'Pending',
  1: 'Ranked',
  2: 'Approved',
  3: 'Qualified',
  4: 'Loved',
};

export function getBeatmapStatusLabel(status?: number): string {
  if (typeof status !== 'number') return '';
  return BEATMAP_STATUS_LABELS[status] ?? '';
}

export const GENRE_BUTTONS: GenreCategory[] = [
  'All',
  'Anime',
  'Electronic',
  'Rock',
  'Pop',
  'Video Game',
  'Other',
];

export const GENRE_COVERS: Record<Exclude<GenreCategory, 'All'>, string> = {
  Anime: '/src/assets/images/bg_anime_beatmap_1795952538110.jpg',
  Electronic: '/src/assets/images/bg_electronic_beatmap_1795952538321.jpg',
  Rock: '/src/assets/images/bg_rock_beatmap_1795952538128.jpg',
  Pop: '/src/assets/images/bg_pop_beatmap_1795952540172.jpg',
  'Video Game': '/src/assets/images/bg_videogame_beatmap_1795952539505.jpg',
  Other: '/src/assets/images/bg_other_beatmap_1795952537402.jpg',
};

export const COVER_POSITIONS = ['object-[50%_28%]', 'object-center', 'object-[50%_72%]'] as const;

export function classifyGenre(tags: string): Exclude<GenreCategory, 'All'> {
  const t = tags.toLowerCase();
  if (!t.trim()) return 'Other';

  const has = (keywords: string[]) => keywords.some((kw) => t.includes(kw));

  if (has(['anime', 'opening', 'ending', 'anisong', 'ost', 'vocaloid'])) {
    return 'Anime';
  }
  if (has(['video game', 'videogame', 'game', 'vgm', 'soundtrack', 'touhou', 'undertale', 'persona'])) {
    return 'Video Game';
  }
  if (has(['electronic', 'edm', 'dubstep', 'trance', 'techno', 'house', 'dnb', 'hardcore', 'speedcore', 'artcore', 'future bass', 'eurobeat', 'camellia'])) {
    return 'Electronic';
  }
  if (has(['rock', 'metal', 'punk', 'alternative', 'indie', 'grunge', 'j-rock', 'jrock', 'guitar'])) {
    return 'Rock';
  }
  if (has(['pop', 'j-pop', 'jpop', 'k-pop', 'kpop', 'c-pop', 'dance', 'disco'])) {
    return 'Pop';
  }
  return 'Other';
}

export function getStarRatingColor(stars: number): string {
  if (stars < 2.0) return 'text-emerald-400';
  if (stars < 2.7) return 'text-sky-400';
  if (stars < 4.0) return 'text-amber-300';
  if (stars < 5.3) return 'text-[var(--accent)]';
  if (stars < 6.5) return 'text-purple-400';
  return 'text-fuchsia-300';
}

export function getDifficultyDotColor(stars: number): string {
  if (stars < 2.0) return 'bg-emerald-400';
  if (stars < 2.7) return 'bg-sky-400';
  if (stars < 4.0) return 'bg-amber-300';
  if (stars < 5.3) return 'bg-[var(--accent)]';
  if (stars < 6.5) return 'bg-purple-400';
  return 'bg-fuchsia-300';
}
