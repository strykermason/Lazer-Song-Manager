export type GenreCategory = 'All' | 'Anime' | 'Electronic' | 'Rock' | 'Pop' | 'Video Game' | 'Other';

export interface BeatmapDifficultyItem {
  name: string;
  creator?: string;
  starRating?: number;
}

export interface BeatmapSet {
  id: string;
  onlineId: number;
  title: string;
  artist: string;
  creator?: string;
  starRating: number;
  tags: string;
  difficulties: number;
  difficultyList?: BeatmapDifficultyItem[];
  genre: Exclude<GenreCategory, 'All'>;
  coverUrl?: string;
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
  if (stars < 5.3) return 'text-[#FF66AA]';
  if (stars < 6.5) return 'text-purple-400';
  return 'text-fuchsia-300';
}

export function getDifficultyDotColor(stars: number): string {
  if (stars < 2.0) return 'bg-emerald-400';
  if (stars < 2.7) return 'bg-sky-400';
  if (stars < 4.0) return 'bg-amber-300';
  if (stars < 5.3) return 'bg-[#FF66AA]';
  if (stars < 6.5) return 'bg-purple-400';
  return 'bg-fuchsia-300';
}
