import fs from 'fs';
import Realm from 'realm';

export interface RealmDifficultyInfo {
  name: string;
  creator?: string;
  starRating?: number;
  bpm?: number;
  lengthMs?: number;
}

export interface RealmPlayCounts {
  day: number;
  week: number;
  year: number;
  all: number;
}

export interface RealmBeatmapSetInfo {
  id: string;
  realmId?: string;
  onlineId: number;
  title: string;
  artist: string;
  creator?: string;
  starRating: number;
  tags: string;
  difficulties: number;
  difficultyList: RealmDifficultyInfo[];
  genre: string;
  coverUrl?: string;
  /** Epoch ms of the newest LastPlayed across this set's difficulties, or null if never played. */
  lastPlayed?: number | null;
  /** Locally stored score counts for this set, bucketed by how recent the play was. */
  playCounts?: RealmPlayCounts;
  /** osu! BeatmapSetOnlineStatus: -3 none, -2 graveyard, -1 wip, 0 pending, 1 ranked, 2 approved, 3 qualified, 4 loved. */
  status?: number;
  /** Longest difficulty in ms, when lazer has computed it. */
  lengthMs?: number;
  /** BPM of the first difficulty. */
  bpm?: number;
  deletePending?: boolean;
}

function classifyGenreServer(tags: string): string {
  const t = (tags || '').toLowerCase();
  if (/anime|anisong|opening|ending|vocaloid|touhou|j-pop|jpop|utaite|hatsune|miku|naruto|ghoul|kimetsu|chainsaw|oshi no ko|monogatari|love live/.test(t)) return 'Anime';
  if (/electronic|edm|dubstep|drumstep|dnb|drum and bass|hardcore|speedcore|artcore|trance|techno|house|electro|future bass|synth|camellia|hardstyle|chiptune|bms/.test(t)) return 'Electronic';
  if (/rock|metal|guitar|punk|j-rock|jrock|alternative|indie|band|melodic death|post-hardcore|screamo/.test(t)) return 'Rock';
  if (/pop|dance|k-pop|kpop|disco|electropop|hip hop|r&b|jazz|acoustic/.test(t)) return 'Pop';
  if (/video game|game|soundtrack|ost|undertale|persona|devil may cry|final fantasy|sonic|zelda|pokemon|genshin|blue archive|arknights/.test(t)) return 'Video Game';
  return 'Other';
}

export async function readRealmBeatmapSets(realmPath: string): Promise<{
  songs: RealmBeatmapSetInfo[];
  detectedTables: string[];
  fileSizeBytes: number;
} | null> {
  if (!fs.existsSync(realmPath)) return null;
  const stat = fs.statSync(realmPath);

  let realm: Realm | null = null;
  try {
    realm = await Realm.open({
      path: realmPath,
      readOnly: true,
    });

    const detectedTables = realm.schema.map((s) => s.name);
    const beatmapSets = realm.objects<any>('BeatmapSet');
    const songs: RealmBeatmapSetInfo[] = [];

    // Lazer stores local scores with their play dates, so day/week/year counts
    // come from real play history rather than lifetime play counts.
    const playCountsByRealmId = new Map<string, RealmPlayCounts>();
    try {
      const now = Date.now();
      const dayMs = 86_400_000;
      for (const score of realm.objects<any>('Score')) {
        if (score.DeletePending) continue;
        const setId = score.BeatmapInfo?.BeatmapSet?.ID;
        const playedAt = score.Date ? new Date(score.Date).getTime() : NaN;
        if (!setId || !Number.isFinite(playedAt)) continue;
        const key = String(setId);
        const counts = playCountsByRealmId.get(key) ?? { day: 0, week: 0, year: 0, all: 0 };
        counts.all += 1;
        const age = now - playedAt;
        if (age <= dayMs) counts.day += 1;
        if (age <= dayMs * 7) counts.week += 1;
        if (age <= dayMs * 365) counts.year += 1;
        playCountsByRealmId.set(key, counts);
      }
    } catch (err) {
      console.warn('[realmDb] Could not read local scores for play counts:', err);
    }

    for (const setObj of beatmapSets) {
      if (setObj.DeletePending) continue;

      const beatmaps = Array.from(setObj.Beatmaps || []) as any[];
      if (beatmaps.length === 0) continue;

      const firstMeta = beatmaps[0]?.Metadata;
      const title = firstMeta?.Title || firstMeta?.TitleUnicode || 'Unknown Title';
      const artist = firstMeta?.Artist || firstMeta?.ArtistUnicode || 'Unknown Artist';
      const tags = firstMeta?.Tags || '';
      const creator = firstMeta?.Author?.Username || undefined;

      let maxStar = 0;
      let lastPlayed: number | null = null;
      let maxLengthMs = 0;
      let primaryBpm: number | undefined;
      const difficultyList: RealmDifficultyInfo[] = beatmaps.map((bm: any, diffIndex: number) => {
        const star = typeof bm.StarRating === 'number' && bm.StarRating > 0 ? Number(bm.StarRating.toFixed(2)) : undefined;
        if (star && star > maxStar) maxStar = star;
        if (typeof bm.BPM === 'number' && bm.BPM > 0 && diffIndex === 0) primaryBpm = Math.round(bm.BPM);
        if (typeof bm.Length === 'number' && bm.Length > maxLengthMs) maxLengthMs = Math.round(bm.Length);
        if (bm.LastPlayed) {
          const playedAt = new Date(bm.LastPlayed).getTime();
          if (Number.isFinite(playedAt) && (lastPlayed === null || playedAt > lastPlayed)) {
            lastPlayed = playedAt;
          }
        }
        return {
          name: bm.DifficultyName || 'Normal',
          creator: bm.Metadata?.Author?.Username || creator,
          starRating: star,
          bpm: typeof bm.BPM === 'number' ? Math.round(bm.BPM) : undefined,
          lengthMs: typeof bm.Length === 'number' ? Math.round(bm.Length) : undefined,
        };
      });

      const realmId = setObj.ID ? String(setObj.ID) : undefined;
      const onlineId = typeof setObj.OnlineID === 'number' ? setObj.OnlineID : -1;
      songs.push({
        id: realmId || `realm-${songs.length + 1}`,
        realmId,
        onlineId,
        title,
        artist,
        creator,
        starRating: maxStar > 0 ? maxStar : 0,
        tags,
        difficulties: difficultyList.length,
        difficultyList,
        genre: classifyGenreServer(tags),
        coverUrl: onlineId > 0 ? `https://assets.ppy.sh/beatmaps/${onlineId}/covers/card.jpg` : undefined,
        lastPlayed,
        playCounts: realmId ? playCountsByRealmId.get(realmId) : undefined,
        status: typeof setObj.Status === 'number' ? setObj.Status : undefined,
        lengthMs: maxLengthMs > 0 ? maxLengthMs : undefined,
        bpm: primaryBpm,
        deletePending: Boolean(setObj.DeletePending),
      });
    }

    return {
      songs,
      detectedTables,
      fileSizeBytes: stat.size,
    };
  } catch (err) {
    console.warn('[realmDb] Failed to open realm with native realm package, falling back:', err);
    return null;
  } finally {
    if (realm && !realm.isClosed) {
      realm.close();
    }
  }
}

export async function markBeatmapSetsDeletedInRealm(
  realmPath: string,
  realmIds: string[]
): Promise<{ updated: number; error?: string }> {
  if (!fs.existsSync(realmPath)) {
    return { updated: 0, error: 'client.realm not found' };
  }
  let realm: Realm | null = null;
  try {
    realm = await Realm.open({ path: realmPath });
    const idSet = new Set(realmIds);
    let updated = 0;
    realm.write(() => {
      const sets = realm!.objects<any>('BeatmapSet');
      for (const s of sets) {
        if (s.ID && idSet.has(String(s.ID))) {
          s.DeletePending = true;
          updated += 1;
        }
      }
    });
    return { updated };
  } catch (err: any) {
    return { updated: 0, error: err?.message || 'Failed to write to client.realm' };
  } finally {
    if (realm && !realm.isClosed) {
      realm.close();
    }
  }
}

export async function updateBeatmapSetMetadataInRealm(
  realmPath: string,
  realmId: string,
  updates: { title?: string; artist?: string; tags?: string }
): Promise<{ updated: boolean; error?: string }> {
  if (!fs.existsSync(realmPath)) {
    return { updated: false, error: 'client.realm not found' };
  }
  let realm: Realm | null = null;
  try {
    realm = await Realm.open({ path: realmPath });
    let updated = false;
    realm.write(() => {
      const sets = realm!.objects<any>('BeatmapSet');
      for (const s of sets) {
        if (s.ID && String(s.ID) === realmId) {
          const beatmaps = Array.from(s.Beatmaps || []) as any[];
          for (const bm of beatmaps) {
            if (bm.Metadata) {
              if (typeof updates.title === 'string') bm.Metadata.Title = updates.title;
              if (typeof updates.artist === 'string') bm.Metadata.Artist = updates.artist;
              if (typeof updates.tags === 'string') bm.Metadata.Tags = updates.tags;
              updated = true;
            }
          }
          break;
        }
      }
    });
    return { updated };
  } catch (err: any) {
    return { updated: false, error: err?.message || 'Failed to update metadata in client.realm' };
  } finally {
    if (realm && !realm.isClosed) {
      realm.close();
    }
  }
}
