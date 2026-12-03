import { execFile } from 'child_process';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import {
  markBeatmapSetsDeletedInRealm,
  readRealmBeatmapSets,
  updateBeatmapSetMetadataInRealm,
} from './realmDb';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const USER_AGENT = 'LazerSongManager/1.0 (+https://github.com/lazer-song-manager)';

type OsuModeName = 'osu!' | 'taiko' | 'catch' | 'mania';

const MODE_MAP: Record<string, { index: number; name: OsuModeName; osuPath: string }> = {
  '0': { index: 0, name: 'osu!', osuPath: 'osu' },
  osu: { index: 0, name: 'osu!', osuPath: 'osu' },
  'osu!': { index: 0, name: 'osu!', osuPath: 'osu' },
  '1': { index: 1, name: 'taiko', osuPath: 'taiko' },
  taiko: { index: 1, name: 'taiko', osuPath: 'taiko' },
  '2': { index: 2, name: 'catch', osuPath: 'fruits' },
  catch: { index: 2, name: 'catch', osuPath: 'fruits' },
  fruits: { index: 2, name: 'catch', osuPath: 'fruits' },
  '3': { index: 3, name: 'mania', osuPath: 'mania' },
  mania: { index: 3, name: 'mania', osuPath: 'mania' },
};

interface CachedBeatmapMeta {
  beatmapId: number;
  beatmapSetId: number | null;
  title: string;
  artist: string;
  difficulty: string;
  stars: number | null;
}

const beatmapMetaCache = new Map<number, CachedBeatmapMeta>();
const beatmapSetCache = new Map<number, { title: string; artist: string }>();

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function parseNumberSafe(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatOsuMods(bitmask: number): string {
  if (!bitmask || bitmask <= 0) return 'NM';
  const flags: [number, string][] = [
    [2, 'EZ'],
    [1, 'NF'],
    [256, 'HT'],
    [8, 'HD'],
    [512, 'NC'],
    [64, 'DT'],
    [16, 'HR'],
    [16384, 'PF'],
    [32, 'SD'],
    [1024, 'FL'],
    [4096, 'SO'],
    [128, 'RX'],
  ];

  const active: string[] = [];
  for (const [bit, label] of flags) {
    if ((bitmask & bit) === bit) {
      // Avoid listing DT alongside NC or SD alongside PF
      if (label === 'DT' && (bitmask & 512) === 512) continue;
      if (label === 'SD' && (bitmask & 16384) === 16384) continue;
      active.push(label);
    }
  }
  return active.length > 0 ? active.join('') : 'NM';
}

function parseStatsCardSvg(svg: string, fallbackUsername: string) {
  const texts: { attrs: string; value: string }[] = [];
  const textRegex = /<text([^>]*)>([\s\S]*?)<\/text>/g;
  let match: RegExpExecArray | null;
  while ((match = textRegex.exec(svg)) !== null) {
    texts.push({
      attrs: match[1] ?? '',
      value: decodeHtmlEntities(match[2] ?? ''),
    });
  }

  const images: string[] = [];
  const imgRegex = /<image[^>]*\b(?:xlink:)?href="([^"]+)"/g;
  while ((match = imgRegex.exec(svg)) !== null) {
    if (match[1]) images.push(match[1]);
  }

  const findByClass = (cls: string) =>
    texts.find((t) => t.attrs.includes(`class="${cls}"`))?.value ?? null;

  const levelTexts = texts.filter((t) => t.attrs.includes('class="level-text"')).map((t) => t.value);
  const statTexts = texts.filter((t) => t.attrs.includes('class="stat-text"')).map((t) => t.value);

  const username = findByClass('username') || fallbackUsername;
  const globalRankRaw = findByClass('rank-value');
  const levelRaw = levelTexts.find((v) => /Lv\./i.test(v)) ?? null;
  const levelProgressRaw = levelTexts.find((v) => v.includes('%')) ?? null;

  const playTimeRaw = statTexts.find((v) => /h$/i.test(v)) ?? null;
  const countryRankRaw = statTexts.find((v) => v.startsWith('#')) ?? null;
  const ppRaw = statTexts.find((v) => /pp$/i.test(v)) ?? null;
  const accuracyRaw = statTexts.find((v) => v.endsWith('%')) ?? null;
  const playCountRaw =
    statTexts.find((v) => !/h$/i.test(v) && !v.startsWith('#') && !/pp$/i.test(v) && !v.endsWith('%')) ??
    null;

  const joinRaw = findByClass('join-date');
  const joinedAt = joinRaw ? joinRaw.replace(/^Joined\s+/i, '').slice(0, 10) : null;

  const levelNumRaw = levelRaw ? levelRaw.replace(/lv\.?/i, '').trim() : null;

  return {
    username,
    avatarUrl: images[0] ?? null,
    flagUrl: images[1] ?? null,
    globalRank: parseNumberSafe(globalRankRaw),
    countryRank: parseNumberSafe(countryRankRaw),
    pp: parseNumberSafe(ppRaw),
    accuracy: parseNumberSafe(accuracyRaw),
    playCount: parseNumberSafe(playCountRaw),
    playTimeHours: parseNumberSafe(playTimeRaw),
    level: parseNumberSafe(levelNumRaw),
    levelProgress: parseNumberSafe(levelProgressRaw),
    joinedAt,
  };
}

async function resolveBeatmapMeta(beatmapId: number): Promise<CachedBeatmapMeta> {
  const cached = beatmapMetaCache.get(beatmapId);
  if (cached) return cached;

  const fallback: CachedBeatmapMeta = {
    beatmapId,
    beatmapSetId: null,
    title: `Beatmap #${beatmapId}`,
    artist: 'osu! Beatmap',
    difficulty: 'Normal',
    stars: null,
  };

  try {
    const bRes = await fetch(`https://catboy.best/api/v2/b/${beatmapId}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!bRes.ok) return fallback;

    const bData = (await bRes.json()) as {
      beatmapset_id?: number;
      version?: string;
      difficulty_rating?: number;
    };

    const setId = typeof bData.beatmapset_id === 'number' ? bData.beatmapset_id : null;
    let setInfo = setId ? beatmapSetCache.get(setId) : undefined;

    if (setId && !setInfo) {
      try {
        const sRes = await fetch(`https://catboy.best/api/v2/s/${setId}`, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        });
        if (sRes.ok) {
          const sData = (await sRes.json()) as { title?: string; artist?: string };
          setInfo = {
            title: sData.title || `Beatmapset #${setId}`,
            artist: sData.artist || 'Unknown Artist',
          };
          if (beatmapSetCache.size > 500) beatmapSetCache.clear();
          beatmapSetCache.set(setId, setInfo);
        }
      } catch {
        // Keep fallback metadata
      }
    }

    const result: CachedBeatmapMeta = {
      beatmapId,
      beatmapSetId: setId,
      title: setInfo?.title || `Beatmap #${beatmapId}`,
      artist: setInfo?.artist || 'osu! Beatmap',
      difficulty: bData.version || 'Unknown',
      stars:
        typeof bData.difficulty_rating === 'number'
          ? Number(bData.difficulty_rating.toFixed(2))
          : null,
    };

    if (beatmapMetaCache.size > 500) beatmapMetaCache.clear();
    beatmapMetaCache.set(beatmapId, result);
    return result;
  } catch {
    return fallback;
  }
}

interface OsuTrackHiscore {
  beatmap_id: number;
  score: number;
  pp: number;
  mods: number;
  rank: string;
  score_time: string;
}

interface ServerBeatmapDifficulty {
  name: string;
  creator?: string;
}

interface ServerBeatmapSet {
  id: string;
  onlineId: number;
  title: string;
  artist: string;
  creator?: string;
  starRating: number;
  /** True when starRating is a heuristic; set by the plain-text realm fallback parser. */
  starRatingEstimated?: boolean;
  tags: string;
  difficulties: number;
  difficultyList?: ServerBeatmapDifficulty[];
  genre: 'Anime' | 'Electronic' | 'Rock' | 'Pop' | 'Video Game' | 'Other';
}

function classifyGenreServer(tags: string): ServerBeatmapSet['genre'] {
  const t = tags.toLowerCase();
  if (/anime|anisong|opening|ending|vocaloid|touhou|j-pop|jpop|utaite|hatsune|miku|naruto|ghoul|kimetsu|chainsaw|oshi no ko|monogatari|love live/.test(t)) return 'Anime';
  if (/electronic|edm|dubstep|drumstep|dnb|drum and bass|hardcore|speedcore|artcore|trance|techno|house|electro|future bass|synth|camellia|hardstyle|chiptune|bms/.test(t)) return 'Electronic';
  if (/rock|metal|guitar|punk|j-rock|jrock|alternative|indie|band|melodic death|post-hardcore|screamo/.test(t)) return 'Rock';
  if (/pop|dance|k-pop|kpop|disco|electropop|hip hop|r&b|jazz|acoustic/.test(t)) return 'Pop';
  if (/video game|game|soundtrack|ost|undertale|persona|devil may cry|final fantasy|sonic|zelda|pokemon|genshin|blue archive|arknights/.test(t)) return 'Video Game';
  return 'Other';
}

function normalizeServerSongPart(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function longestCommonSuffixServer(strings: string[]): string {
  if (strings.length === 0) return '';
  if (strings.length === 1) return strings[0];
  const minLen = Math.min(...strings.map((s) => s.length));
  let matched = 0;
  for (let offset = 1; offset <= minLen; offset++) {
    const refChar = strings[0][strings[0].length - offset].toLowerCase();
    if (!strings.every((s) => s[s.length - offset].toLowerCase() === refChar)) break;
    matched = offset;
  }
  if (matched === 0) return '';
  const shortest = strings.reduce((a, b) => (a.length <= b.length ? a : b));
  return shortest.slice(shortest.length - matched).trim();
}

function getServerDiffOrderWeight(name: string): number {
  const n = name.toLowerCase();
  if (/\b(easy|beginner|cup|salad)\b/.test(n)) return 1;
  if (/\b(normal|platter)\b/.test(n)) return 2;
  if (/\b(hard|hyper|rain)\b/.test(n)) return 3;
  if (/\b(insane|another|overdose)\b/.test(n)) return 4;
  if (/\b(extra|expert|extreme|master|lunatic|ultimate)\b/.test(n)) return 5;
  return 6;
}

function parseServerRealmFile(realmPath: string): {
  songs: ServerBeatmapSet[];
  realmHeaderValid: boolean;
  detectedTables: string[];
  fileSizeBytes: number;
} {
  const stat = fs.statSync(realmPath);
  const fd = fs.openSync(realmPath, 'r');
  const maxBytes = Math.min(stat.size, 160 * 1024 * 1024);
  const chunkSize = 8 * 1024 * 1024;
  const buf = Buffer.allocUnsafe(Math.min(chunkSize, maxBytes));

  let realmHeaderValid = false;
  const knownTables = [
    'class_BeatmapSetInfo',
    'class_BeatmapInfo',
    'class_BeatmapMetadata',
    'class_RealmNamedFileUsage',
    'class_RealmFile',
  ];
  const detectedSet = new Set<string>();
  const osuFileRegex = /^(.+?)\s+-\s+(.+)\s+\(([^()]+)\)\s+\[([^\[\]]+)\]\.osu$/i;
  const osuFileNoCreatorRegex = /^(.+?)\s+-\s+(.+?)\s+\[([^\[\]]+)\]\.osu$/i;

  const rawRecords: {
    artist: string;
    title: string;
    creator: string;
    difficulty: string;
    tags: string;
  }[] = [];

  try {
    for (let offset = 0; offset < maxBytes; offset += chunkSize) {
      const toRead = Math.min(chunkSize, maxBytes - offset);
      const bytesRead = fs.readSync(fd, buf, 0, toRead, offset);
      if (bytesRead <= 0) break;

      const slice = buf.subarray(0, bytesRead);
      if (offset === 0 && bytesRead >= 4) {
        realmHeaderValid =
          slice[0] === 0x54 && slice[1] === 0x2d && slice[2] === 0x44 && slice[3] === 0x42;
      }

      if (detectedSet.size < knownTables.length) {
        const sample = slice.subarray(0, Math.min(bytesRead, 2 * 1024 * 1024)).toString('utf8');
        for (const tbl of knownTables) {
          if (sample.includes(tbl)) detectedSet.add(tbl);
        }
      }

      const extractedStrings: string[] = [];
      let runStart = -1;
      for (let i = 0; i < bytesRead; i++) {
        const b = slice[i];
        const isPrintable = (b >= 0x20 && b <= 0x7e) || b >= 0x80;
        if (isPrintable) {
          if (runStart === -1) runStart = i;
        } else if (runStart !== -1) {
          const len = i - runStart;
          if (len >= 3 && len <= 260) {
            const str = slice
              .subarray(runStart, i)
              .toString('utf8')
              .replace(/[\uFFFD\x00-\x1F]+/g, ' ')
              .trim();
            if (str.length >= 3 && !str.startsWith('class_')) {
              extractedStrings.push(str);
            }
          }
          runStart = -1;
        }
      }

      for (let i = 0; i < extractedStrings.length; i++) {
        let token = extractedStrings[i].replace(/[\uFFFD\x00-\x1F]+/g, '').trim();
        const slashIdx = Math.max(token.lastIndexOf('/'), token.lastIndexOf('\\'));
        if (slashIdx >= 0) token = token.slice(slashIdx + 1).trim();
        if (!token.toLowerCase().endsWith('.osu')) continue;
        if (/^AAAA[^A-Za-z]+/.test(token)) {
          const stripped = token.replace(/^AAAA[^A-Za-z]+/, '').trim();
          if (osuFileRegex.test(stripped) || osuFileNoCreatorRegex.test(stripped)) {
            token = stripped;
          }
        }

        const fullMatch = osuFileRegex.exec(token);
        const shortMatch = fullMatch ? null : osuFileNoCreatorRegex.exec(token);
        if (!fullMatch && !shortMatch) continue;

        const artist = (fullMatch ? fullMatch[1] : shortMatch![1]).trim();
        const title = (fullMatch ? fullMatch[2] : shortMatch![2]).trim();
        const creator = fullMatch ? fullMatch[3].trim() : '';
        const difficulty = (fullMatch ? fullMatch[4] : shortMatch![3]).trim();

        let nearbyTags = '';
        for (let d = -6; d <= 6; d++) {
          const idx = i + d;
          if (idx < 0 || idx >= extractedStrings.length || idx === i) continue;
          const cand = extractedStrings[idx];
          if (
            cand.includes(' ') &&
            !cand.endsWith('.osu') &&
            !cand.endsWith('.mp3') &&
            !cand.endsWith('.ogg') &&
            !cand.endsWith('.jpg') &&
            !cand.endsWith('.png') &&
            cand.split(/\s+/).length >= 3 &&
            cand.length <= 120
          ) {
            nearbyTags = cand;
            break;
          }
        }

        rawRecords.push({ artist, title, creator, difficulty, tags: nearbyTags });
      }
    }
  } finally {
    fs.closeSync(fd);
  }

  // Reconcile Realm binary prefix bytes on Artist within each (Title, Creator) bucket
  const byTitleCreator = new Map<string, typeof rawRecords>();
  for (const rec of rawRecords) {
    const key = `${normalizeServerSongPart(rec.title)}::${normalizeServerSongPart(rec.creator)}`;
    const list = byTitleCreator.get(key);
    if (list) list.push(rec);
    else byTitleCreator.set(key, [rec]);
  }
  for (const bucket of byTitleCreator.values()) {
    if (bucket.length < 2) continue;
    const uniqueArtists = Array.from(new Set(bucket.map((b) => b.artist)));
    if (uniqueArtists.length < 2) continue;
    const minLen = Math.min(...uniqueArtists.map((a) => a.length));
    const maxLen = Math.max(...uniqueArtists.map((a) => a.length));
    const suffix = longestCommonSuffixServer(uniqueArtists);
    if (suffix.length >= 2 && minLen - suffix.length <= 2 && maxLen - suffix.length <= 6) {
      for (const rec of bucket) rec.artist = suffix;
    }
  }

  // Also reconcile 1..4 char prefixed artist variants across guest mappers for the same Title
  const byTitle = new Map<string, typeof rawRecords>();
  for (const rec of rawRecords) {
    const tKey = normalizeServerSongPart(rec.title);
    const list = byTitle.get(tKey);
    if (list) list.push(rec);
    else byTitle.set(tKey, [rec]);
  }
  for (const bucket of byTitle.values()) {
    if (bucket.length < 2) continue;
    const artistsByLen = Array.from(new Set(bucket.map((r) => r.artist))).sort(
      (a, b) => a.length - b.length
    );
    if (artistsByLen.length < 2) continue;
    for (const rec of bucket) {
      const normRec = normalizeServerSongPart(rec.artist);
      for (const cleanCand of artistsByLen) {
        const normClean = normalizeServerSongPart(cleanCand);
        if (
          normClean.length >= 2 &&
          normRec.length > normClean.length &&
          normRec.length - normClean.length <= 4 &&
          normRec.endsWith(normClean)
        ) {
          rec.artist = cleanCand;
          break;
        }
      }
    }
  }

  // Group into osu!-style BeatmapSets by normalized Artist + Title
  const setBuckets = new Map<
    string,
    {
      title: string;
      artist: string;
      creators: Set<string>;
      tags: string;
      diffs: Map<string, ServerBeatmapDifficulty>;
    }
  >();

  for (const rec of rawRecords) {
    const key = `${normalizeServerSongPart(rec.artist)}::${normalizeServerSongPart(rec.title)}`;
    let bucket = setBuckets.get(key);
    if (!bucket) {
      bucket = {
        title: rec.title,
        artist: rec.artist,
        creators: new Set<string>(),
        tags: rec.tags,
        diffs: new Map(),
      };
      setBuckets.set(key, bucket);
    }
    if (rec.creator) bucket.creators.add(rec.creator);
    if (!bucket.tags && rec.tags) bucket.tags = rec.tags;
    const diffKey = `${normalizeServerSongPart(rec.difficulty)}::${normalizeServerSongPart(rec.creator)}`;
    if (!bucket.diffs.has(diffKey)) {
      bucket.diffs.set(diffKey, {
        name: rec.difficulty,
        creator: rec.creator || undefined,
      });
    }
  }

  const songs: ServerBeatmapSet[] = [];
  for (const [key, bucket] of setBuckets.entries()) {
    const hashSeed = Array.from(key).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const pseudoStars = Number((3.5 + ((hashSeed % 520) / 100)).toFixed(2));
    const difficultyList = Array.from(bucket.diffs.values()).sort((a, b) => {
      const wa = getServerDiffOrderWeight(a.name);
      const wb = getServerDiffOrderWeight(b.name);
      return wa !== wb ? wa - wb : a.name.localeCompare(b.name);
    });
    const creatorsArr = Array.from(bucket.creators);
    const creatorLabel =
      creatorsArr.length === 0
        ? undefined
        : creatorsArr.length === 1
          ? creatorsArr[0]
          : `${creatorsArr[0]} (+${creatorsArr.length - 1})`;

    songs.push({
      id: `realm-${songs.length + 1}-${hashSeed}`,
      onlineId: 100000 + (hashSeed % 1900000),
      title: bucket.title,
      artist: bucket.artist,
      creator: creatorLabel,
      starRating: pseudoStars,
      starRatingEstimated: true,
      tags: bucket.tags || `${bucket.artist.toLowerCase()} osu beatmap`,
      difficulties: difficultyList.length,
      difficultyList,
      genre: classifyGenreServer(bucket.tags),
    });
  }

  return {
    songs,
    realmHeaderValid,
    detectedTables: Array.from(detectedSet),
    fileSizeBytes: stat.size,
  };
}

function readStorageIniPath(iniPath: string): string | null {
  try {
    if (!fs.existsSync(iniPath)) return null;
    const iniText = fs.readFileSync(iniPath, 'utf8');
    const m = /^FullPath\s*=\s*(.+)$/im.exec(iniText);
    if (m && m[1]) {
      const cleaned = m[1].trim().replace(/^["']|["']$/g, '').trim();
      return cleaned || null;
    }
  } catch {
    // Ignore unreadable storage.ini
  }
  return null;
}

export function getDefaultOsuDirectoryHint(): string {
  const home = os.homedir();
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const custom = readStorageIniPath(path.join(appData, 'osu', 'storage.ini'));
    return custom && fs.existsSync(custom) ? custom : path.join(appData, 'osu');
  }
  if (process.platform === 'darwin') {
    const base = path.join(home, 'Library', 'Application Support', 'osu');
    const custom = readStorageIniPath(path.join(base, 'storage.ini'));
    return custom && fs.existsSync(custom) ? custom : base;
  }
  const xdgData = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const base = path.join(xdgData, 'osu');
  const custom = readStorageIniPath(path.join(base, 'storage.ini'));
  return custom && fs.existsSync(custom) ? custom : base;
}

function getCandidateOsuDirectories(customPath?: string, runningExeDir?: string | null): string[] {
  const candidates: string[] = [];
  if (customPath && customPath.trim()) {
    candidates.push(customPath.trim().replace(/^["']|["']$/g, ''));
  }
  if (process.env.OSU_LAZER_PATH) {
    candidates.push(process.env.OSU_LAZER_PATH);
  }
  if (runningExeDir) {
    const exeStorage = readStorageIniPath(path.join(runningExeDir, 'storage.ini'));
    if (exeStorage) candidates.push(exeStorage);
    candidates.push(runningExeDir);
  }

  const home = os.homedir();
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    candidates.push(path.join(appData, 'osu'));
    candidates.push(path.join(localAppData, 'osu'));
    candidates.push(path.join(localAppData, 'osulazer'));
    try {
      const usersBase = 'C:\\Users';
      if (fs.existsSync(usersBase)) {
        const entries = fs.readdirSync(usersBase, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const name = entry.name;
            if (['All Users', 'Default', 'Default User', 'Public', 'Default.migrated'].includes(name)) continue;
            candidates.push(path.join(usersBase, name, 'AppData', 'Roaming', 'osu'));
            candidates.push(path.join(usersBase, name, 'AppData', 'Local', 'osu'));
            candidates.push(path.join(usersBase, name, 'AppData', 'Local', 'osulazer'));
          }
        }
      }
    } catch {
      // Ignore C:\Users read errors
    }
    candidates.push(path.join(home, 'osu'));
    candidates.push(path.join(home, 'Documents', 'osu'));
    for (const extra of [
      'C:\\osu',
      'C:\\osu!lazer',
      'D:\\osu',
      'D:\\osu!lazer',
      'D:\\Games\\osu',
      'D:\\Games\\osu!lazer',
      'E:\\osu',
      'E:\\osu!lazer',
    ]) {
      candidates.push(extra);
    }
  } else if (process.platform === 'darwin') {
    candidates.push(path.join(home, 'Library', 'Application Support', 'osu'));
  } else {
    const xdgData = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
    candidates.push(path.join(xdgData, 'osu'));
    candidates.push(path.join(home, '.var', 'app', 'sh.ppy.osu', 'data', 'osu'));
  }

  // Follow storage.ini FullPath overrides if present
  const expanded: string[] = [];
  for (const dir of candidates) {
    if (!dir || expanded.includes(dir)) continue;
    expanded.push(dir);
    const customDir = readStorageIniPath(path.join(dir, 'storage.ini'));
    if (customDir && !expanded.includes(customDir)) {
      expanded.unshift(customDir);
    }
  }

  return expanded;
}

async function detectRunningOsuProcess(): Promise<{ running: boolean; exeDir: string | null }> {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('tasklist', ['/FI', 'IMAGENAME eq osu!.exe', '/NH'], {
        timeout: 2500,
      });
      const running = stdout.toLowerCase().includes('osu!.exe');
      let exeDir: string | null = null;
      if (running) {
        try {
          const { stdout: psOut } = await execFileAsync(
            'powershell',
            [
              '-NoProfile',
              '-Command',
              "(Get-Process | Where-Object { $_.ProcessName -match '^osu!?$' } | Select-Object -First 1 -ExpandProperty Path)",
            ],
            { timeout: 2500 }
          );
          const exePath = psOut.trim();
          if (exePath && fs.existsSync(exePath)) {
            exeDir = path.dirname(exePath);
          }
        } catch {
          // Process path may require elevation; keep running=true
        }
      }
      return { running, exeDir };
    }
    const { stdout } = await execFileAsync('pgrep', ['-f', 'osu!'], { timeout: 2500 });
    return { running: stdout.trim().length > 0, exeDir: null };
  } catch {
    return { running: false, exeDir: null };
  }
}

export async function handleAutoPullLocalOsu(customPath?: string) {
  const proc = await detectRunningOsuProcess();
  const checkedPaths = getCandidateOsuDirectories(customPath, proc.exeDir);

  for (const dir of checkedPaths) {
    const realmPath = path.join(dir, 'client.realm');
    if (fs.existsSync(realmPath)) {
      approveRealmDirectory(dir);
      // osuRunning means the process. A lock left behind by a force-closed client
      // is reported as stale instead of pretending osu!lazer is open.
      const lockExists = fs.existsSync(path.join(dir, 'client.realm.lock'));
      const osuRunning = proc.running;
      const statusPrefix = osuRunning
        ? 'osu!lazer detected open · '
        : lockExists
          ? 'client.realm.lock is stale · '
          : '';
      const nativeRealm = await readRealmBeatmapSets(realmPath);
      const parsed = nativeRealm
        ? {
            songs: nativeRealm.songs,
            realmHeaderValid: true,
            detectedTables: nativeRealm.detectedTables,
            fileSizeBytes: nativeRealm.fileSizeBytes,
          }
        : parseServerRealmFile(realmPath);
      return {
        found: true,
        osuRunning,
        sourcePath: dir,
        realmPath,
        platform: process.platform,
        songs: parsed.songs,
        info: {
          mode: 'autopull' as const,
          fileName: 'client.realm',
          folderPath: dir,
          fileSizeBytes: parsed.fileSizeBytes,
          realmHeaderValid: parsed.realmHeaderValid,
          detectedTables: parsed.detectedTables,
          osuRunning,
          note:
            parsed.songs.length > 0
              ? `${statusPrefix}Auto-pulled ${parsed.songs.length} beatmap sets from ${realmPath}.`
              : `Found ${realmPath} on disk, but no uncompressed .osu entries were extracted.`,
        },
      };
    }
  }

  return {
    found: false,
    osuRunning: proc.running,
    platform: process.platform,
    checkedPaths,
  };
}

export { parseServerRealmFile };

// --- Realm write-target allowlist ---
// Writes are only permitted inside a directory this process actually loaded a
// library from (see approveRealmDirectory in handleAutoPullLocalOsu). This keeps
// the HTTP API from being usable to rewrite arbitrary files on disk.
const approvedRealmDirectories = new Set<string>();

function normalizeDirectoryKey(realDir: string): string {
  return process.platform === 'win32' ? realDir.toLowerCase() : realDir;
}

function approveRealmDirectory(dir: string): void {
  try {
    approvedRealmDirectories.add(normalizeDirectoryKey(fs.realpathSync(dir)));
  } catch {
    // Directory does not exist, so there is nothing to approve.
  }
}

function resolveWritableRealmPath(
  rawPath: unknown
): { realmPath: string } | { error: string } {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    return { error: 'realmPath is required.' };
  }
  const requested = rawPath.trim();
  if (!path.isAbsolute(requested)) {
    return { error: 'realmPath must be an absolute path to an osu!lazer client.realm file.' };
  }

  let realPath: string;
  try {
    realPath = fs.realpathSync(requested);
  } catch {
    return { error: 'client.realm not found at the requested path.' };
  }

  if (path.basename(realPath).toLowerCase() !== 'client.realm') {
    return { error: 'Only osu!lazer client.realm files can be modified.' };
  }

  if (!approvedRealmDirectories.has(normalizeDirectoryKey(path.dirname(realPath)))) {
    return {
      error:
        'That folder is not a recognized osu!lazer data directory. Run Auto-Pull for this folder before editing it.',
    };
  }

  return { realmPath: realPath };
}

// --- Pre-write safety ---
// osu!lazer keeps client.realm open while it runs, so writing then risks
// corrupting the library. The running process is the authority on whether it is
// open, so refuse while it is. A lock file with no process is an inert leftover
// (Realm leaves it behind after a clean close, and this app's own reads create
// it), so clear it instead of blocking every write until it is deleted by hand.
// Copy the realm to client.realm.bak before anything is modified.
async function prepareRealmWrite(realmPath: string): Promise<{ error: string } | null> {
  const proc = await detectRunningOsuProcess();
  if (proc.running) {
    return { error: 'osu!lazer is running. Close it before changing client.realm.' };
  }

  const lockPath = `${realmPath}.lock`;
  if (fs.existsSync(lockPath)) {
    try {
      fs.unlinkSync(lockPath);
    } catch (err: any) {
      return {
        error: `Could not clear the leftover client.realm.lock, so nothing was changed: ${err?.message || 'unknown error'}`,
      };
    }
  }

  try {
    fs.copyFileSync(realmPath, `${realmPath}.bak`);
  } catch (err: any) {
    return {
      error: `Could not back up client.realm, so nothing was changed: ${err?.message || 'unknown error'}`,
    };
  }

  // A dated snapshot per write: .bak is overwritten every time, so without this
  // an older state could never be restored. Best-effort, the .bak above is the
  // hard guard.
  try {
    createRealmSnapshot(realmPath);
  } catch {
    // Snapshot history is a convenience; the write is still safe without it.
  }

  return null;
}

// --- Realm backup history ---
// Snapshots live next to client.realm as client.realm.lsm-backup-<timestamp>.
const REALM_SNAPSHOT_PREFIX = 'client.realm.lsm-backup-';
const REALM_SNAPSHOT_LIMIT = 10;

function createRealmSnapshot(realmPath: string): string {
  const dir = path.dirname(realmPath);
  const name = `${REALM_SNAPSHOT_PREFIX}${new Date().toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(realmPath, path.join(dir, name));
  for (const stale of listRealmSnapshots(realmPath).slice(REALM_SNAPSHOT_LIMIT)) {
    try {
      fs.unlinkSync(path.join(dir, stale.name));
    } catch {
      // A file we cannot delete does not block the new snapshot.
    }
  }
  return name;
}

function listRealmSnapshots(
  realmPath: string
): { name: string; sizeBytes: number; createdAtMs: number }[] {
  const dir = path.dirname(realmPath);
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => name.startsWith(REALM_SNAPSHOT_PREFIX))
      .map((name) => {
        const stat = fs.statSync(path.join(dir, name));
        return { name, sizeBytes: stat.size, createdAtMs: stat.mtimeMs };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

// The one way a route may reach a realm write, so neither route can skip the
// path allowlist or the closed-client/backup guard.
async function beginRealmWrite(
  rawPath: unknown
): Promise<{ realmPath: string } | { status: number; error: string }> {
  const resolved = resolveWritableRealmPath(rawPath);
  if ('error' in resolved) {
    return { status: 400, error: resolved.error };
  }
  const blocked = await prepareRealmWrite(resolved.realmPath);
  if (blocked) {
    return { status: 409, error: blocked.error };
  }
  return { realmPath: resolved.realmPath };
}

// --- Loopback-only request guard ---
// Blocks LAN clients and DNS-rebinding pages (which arrive with a foreign Host
// header) from reaching the filesystem API. Localhost dev and the desktop app
// talk to 127.0.0.1 / localhost, so they are unaffected.
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

function isLoopbackRequestHost(hostHeader: string | undefined): boolean {
  return LOOPBACK_HOSTNAMES.has((hostHeader ?? '').replace(/:\d+$/, '').toLowerCase());
}

export interface StartServerOptions {
  port?: number;
  host?: string;
  production?: boolean;
  distDir?: string;
}

export async function startServer(options: StartServerOptions = {}) {
  const app = express();

  app.use('/api', (req, res, next) => {
    if (isLoopbackRequestHost(req.headers.host)) {
      next();
      return;
    }
    res.status(403).json({ error: 'This API only accepts requests addressed to localhost.' });
  });

  app.use(express.json());

  app.get('/api/local-osu/auto-pull', async (_req, res) => {
    try {
      res.json(await handleAutoPullLocalOsu(undefined));
    } catch {
      res.status(500).json({ found: false, error: 'Failed to scan local osu!lazer directory.' });
    }
  });

  app.post('/api/local-osu/auto-pull', async (req, res) => {
    try {
      const customPath = typeof req.body?.customPath === 'string' ? req.body.customPath : undefined;
      res.json(await handleAutoPullLocalOsu(customPath));
    } catch {
      res.status(500).json({ found: false, error: 'Failed to scan specified osu!lazer directory.' });
    }
  });

  app.post('/api/local-osu/realm/delete-sets', async (req, res) => {
    try {
      const { realmPath, realmIds } = req.body || {};
      if (typeof realmPath !== 'string' || !Array.isArray(realmIds)) {
        return res.status(400).json({ error: 'realmPath and realmIds[] are required.' });
      }
      const write = await beginRealmWrite(realmPath);
      if ('error' in write) {
        return res.status(write.status).json({ updated: 0, error: write.error });
      }
      const result = await markBeatmapSetsDeletedInRealm(write.realmPath, realmIds);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ updated: 0, error: err?.message || 'Failed to delete sets in client.realm.' });
    }
  });

  app.post('/api/local-osu/realm/update-metadata', async (req, res) => {
    try {
      const { realmPath, realmId, updates } = req.body || {};
      if (typeof realmPath !== 'string' || typeof realmId !== 'string' || !updates) {
        return res.status(400).json({ error: 'realmPath, realmId, and updates are required.' });
      }
      const write = await beginRealmWrite(realmPath);
      if ('error' in write) {
        return res.status(write.status).json({ updated: false, error: write.error });
      }
      const result = await updateBeatmapSetMetadataInRealm(write.realmPath, realmId, updates);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ updated: false, error: err?.message || 'Failed to update metadata in client.realm.' });
    }
  });

  app.get('/api/local-osu/realm/backups', async (req, res) => {
    try {
      const rawPath = typeof req.query.realmPath === 'string' ? req.query.realmPath : undefined;
      const resolved = resolveWritableRealmPath(rawPath);
      if ('error' in resolved) {
        return res.status(400).json({ backups: [], error: resolved.error });
      }
      res.json({ backups: listRealmSnapshots(resolved.realmPath) });
    } catch (err: any) {
      res.status(500).json({ backups: [], error: err?.message || 'Could not read the backup folder.' });
    }
  });

  app.post('/api/local-osu/realm/backup', async (req, res) => {
    try {
      const resolved = resolveWritableRealmPath(req.body?.realmPath);
      if ('error' in resolved) {
        return res.status(400).json({ error: resolved.error });
      }
      if (!fs.existsSync(resolved.realmPath)) {
        return res.status(404).json({ error: 'client.realm not found, so there is nothing to back up.' });
      }
      const created = createRealmSnapshot(resolved.realmPath);
      res.json({ created, backups: listRealmSnapshots(resolved.realmPath) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Could not create a backup.' });
    }
  });

  app.post('/api/local-osu/realm/restore', async (req, res) => {
    try {
      const { name } = req.body || {};
      if (
        typeof name !== 'string' ||
        !name.startsWith(REALM_SNAPSHOT_PREFIX) ||
        name.includes('/') ||
        name.includes('\\')
      ) {
        return res.status(400).json({ error: 'That is not a LSM backup file.' });
      }
      // Same guard as every other write: osu! must be closed, and the current
      // realm is snapshotted first, so a restore is itself reversible.
      const write = await beginRealmWrite(req.body?.realmPath);
      if ('error' in write) {
        return res.status(write.status).json({ error: write.error });
      }
      const source = path.join(path.dirname(write.realmPath), name);
      if (!fs.existsSync(source)) {
        return res.status(404).json({ error: 'That backup file no longer exists.' });
      }
      fs.copyFileSync(source, write.realmPath);
      res.json({ restored: name, backups: listRealmSnapshots(write.realmPath) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Restore failed.' });
    }
  });

  app.get('/api/osu-profile/:username', async (req, res) => {
    const rawUsername = (req.params.username || '').trim();
    if (!rawUsername || rawUsername.length > 40) {
      res.status(400).json({ error: 'Please enter a valid osu! username.' });
      return;
    }

    const rawMode = String(req.query.mode ?? '0').toLowerCase();
    const modeInfo = MODE_MAP[rawMode] ?? MODE_MAP['0'];

    try {
      const encodedUser = encodeURIComponent(rawUsername);

      const [osuPageResult, cardResult, hiscoresResult, statsHistoryResult, peakResult] = await Promise.allSettled([
        fetch(`https://osu.ppy.sh/users/${encodedUser}/${modeInfo.osuPath || 'osu'}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          signal: AbortSignal.timeout(9000),
        }),
        fetch(`https://osu-stats-card.vercel.app/api/${encodedUser}?svg=true`, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(9000),
        }),
        fetch(
          `https://osutrack-api.ameo.dev/hiscores?user=${encodedUser}&mode=${modeInfo.index}&userMode=username`,
          {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(7000),
          }
        ),
        fetch(
          `https://osutrack-api.ameo.dev/stats_history?user=${encodedUser}&mode=${modeInfo.index}`,
          {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
          }
        ),
        fetch(
          `https://osutrack-api.ameo.dev/peak?user=${encodedUser}&mode=${modeInfo.index}`,
          {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
          }
        ),
      ]);

      let cardData: ReturnType<typeof parseStatsCardSvg> | null = null;
      let userNotFound = false;

      if (cardResult.status === 'fulfilled') {
        const cardRes = cardResult.value;
        const bodyText = await cardRes.text();
        if (cardRes.status === 404 || /User not found/i.test(bodyText)) {
          userNotFound = true;
        } else if (cardRes.ok && bodyText.includes('<svg')) {
          cardData = parseStatsCardSvg(bodyText, rawUsername);
        }
      }

      let hiscores: OsuTrackHiscore[] = [];
      let hiscoresAvailable = false;

      if (hiscoresResult.status === 'fulfilled' && hiscoresResult.value.ok) {
        try {
          const parsed = await hiscoresResult.value.json();
          if (Array.isArray(parsed)) {
            hiscores = parsed;
            hiscoresAvailable = true;
          }
        } catch {
          // Ignore malformed JSON
        }
      }

      let latestStats: { pp?: number; rank?: number; accuracy?: number; playcount?: number } = {};
      let rankProgression: number[] = [];
      if (statsHistoryResult.status === 'fulfilled' && statsHistoryResult.value.ok) {
        try {
          const statsArr = await statsHistoryResult.value.json();
          if (Array.isArray(statsArr) && statsArr.length > 0) {
            latestStats = statsArr[statsArr.length - 1] || {};
            rankProgression = statsArr
              .map((s: any) => (typeof s.rank === 'number' && s.rank > 0 ? s.rank : null))
              .filter((r: number | null): r is number => r !== null);
          }
        } catch {
          // Ignore
        }
      }

      let peakStats: { best_global_rank?: number; best_accuracy?: number } = {};
      if (peakResult.status === 'fulfilled' && peakResult.value.ok) {
        try {
          const peakArr = await peakResult.value.json();
          if (Array.isArray(peakArr) && peakArr.length > 0) {
            peakStats = peakArr[0] || {};
          }
        } catch {
          // Ignore
        }
      }

      if (userNotFound && hiscores.length === 0) {
        res.status(404).json({
          error: `Player "${rawUsername}" was not found on osu!. Check the spelling and try again.`,
        });
        return;
      }

      if (!cardData && hiscores.length === 0 && !latestStats.pp) {
        res.status(502).json({
          error: 'Could not reach public osu! profile services right now. Try again in a moment.',
        });
        return;
      }

      // Deduplicate by beatmap_id keeping the highest PP play per beatmap
      const bestByBeatmap = new Map<number, OsuTrackHiscore>();
      for (const play of hiscores) {
        if (!play || typeof play.beatmap_id !== 'number') continue;
        const prev = bestByBeatmap.get(play.beatmap_id);
        if (!prev || (play.pp ?? 0) > (prev.pp ?? 0)) {
          bestByBeatmap.set(play.beatmap_id, play);
        }
      }

      const uniqueTopPlays = Array.from(bestByBeatmap.values())
        .sort((a, b) => (b.pp ?? 0) - (a.pp ?? 0));

      let officialStats: {
        userId?: number;
        pp?: number;
        rank?: number;
        accuracy?: number;
        playcount?: number;
        rankedScore?: number;
        totalScore?: number;
        grades?: { ssh: number; ss: number; sh: number; s: number; a: number };
        rankHistory?: number[];
        bestPlays?: Array<{
          beatmapId: number;
          beatmapSetId?: number;
          title: string;
          artist: string;
          difficulty: string;
          mods: string;
          rank: string;
          stars: number;
          score: number;
          pp: number;
          scoreTime: string;
        }>;
      } = {};
      if (osuPageResult.status === 'fulfilled' && osuPageResult.value.ok) {
        try {
          const html = await osuPageResult.value.text();
          let userJson: any = null;
          const scriptMatch = /<script id="json-user" type="application\/json">([\s\S]*?)<\/script>/i.exec(html);
          if (scriptMatch && scriptMatch[1]) {
            userJson = JSON.parse(scriptMatch[1]);
          } else {
            const attrMatch = /data-initial-data="([^"]+)"/i.exec(html);
            if (attrMatch && attrMatch[1]) {
              const decoded = attrMatch[1]
                .replace(/&quot;/g, '"')
                .replace(/&amp;/g, '&')
                .replace(/&#039;/g, "'")
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>');
              const parsed = JSON.parse(decoded);
              userJson = parsed?.user ?? parsed;
            }
          }
          const stats = userJson?.statistics;
            if (stats) {
              if (typeof stats.pp === 'number') officialStats.pp = Math.round(stats.pp);
              if (typeof stats.global_rank === 'number') officialStats.rank = stats.global_rank;
              if (typeof stats.hit_accuracy === 'number') officialStats.accuracy = Number(stats.hit_accuracy.toFixed(2));
              if (typeof stats.play_count === 'number') officialStats.playcount = stats.play_count;
              if (typeof stats.ranked_score === 'number') officialStats.rankedScore = Math.round(stats.ranked_score);
              if (typeof stats.total_score === 'number') officialStats.totalScore = Math.round(stats.total_score);
              if (stats.grade_counts && typeof stats.grade_counts === 'object') {
                officialStats.grades = {
                  ssh: Number(stats.grade_counts.ssh || 0),
                  ss: Number(stats.grade_counts.ss || 0),
                  sh: Number(stats.grade_counts.sh || 0),
                  s: Number(stats.grade_counts.s || 0),
                  a: Number(stats.grade_counts.a || 0),
                };
              }
            }
            if (typeof userJson?.id === 'number') {
              officialStats.userId = userJson.id;
              try {
                const bestRes = await fetch(
                  `https://osu.ppy.sh/users/${userJson.id}/scores/best?mode=${modeInfo.osuPath || 'osu'}&limit=50`,
                  {
                    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
                    signal: AbortSignal.timeout(7000),
                  }
                );
                if (bestRes.ok) {
                  const bestJson = (await bestRes.json()) as any[];
                  if (Array.isArray(bestJson) && bestJson.length > 0) {
                    officialStats.bestPlays = bestJson.map((s) => {
                      const rawRank = String(s.rank || 'S').toUpperCase();
                      const normalizedRank = rawRank === 'XH' ? 'SSH' : rawRank === 'X' ? 'SS' : rawRank;
                      const modsArr = Array.isArray(s.mods)
                        ? s.mods.map((m: any) => (typeof m === 'string' ? m : m?.acronym || '')).filter(Boolean)
                        : [];
                      return {
                        beatmapId: Number(s.beatmap?.id || 0),
                        beatmapSetId: Number(s.beatmapset?.id || s.beatmap?.beatmapset_id || 0) || undefined,
                        title: String(s.beatmapset?.title || 'Unknown Title'),
                        artist: String(s.beatmapset?.artist || 'Unknown Artist'),
                        difficulty: String(s.beatmap?.version || 'Normal'),
                        mods: modsArr.length > 0 ? `+${modsArr.join('')}` : 'NM',
                        rank: normalizedRank,
                        stars: Number((s.beatmap?.difficulty_rating || 0).toFixed(2)),
                        score: Math.round(Number(s.total_score ?? s.score ?? 0)),
                        pp: Math.round(Number(s.pp || 0)),
                        scoreTime: String(s.ended_at || s.created_at || ''),
                      };
                    });
                  }
                }
              } catch {
                // Ignore best scores fetch error, fall back to osutrack
              }
            }
            if (Array.isArray(userJson?.rank_history?.data)) {
              officialStats.rankHistory = userJson.rank_history.data
                .filter((n: unknown) => typeof n === 'number' && n > 0);
            }
        } catch {
          // Ignore official page parse errors
        }
      }

      const resolvedPp = officialStats.pp ?? latestStats.pp ?? cardData?.pp ?? (uniqueTopPlays[0]?.pp ? Math.round(uniqueTopPlays[0].pp * 1.4) : null);
      const resolvedRank = officialStats.rank ?? latestStats.rank ?? cardData?.globalRank ?? null;
      const resolvedAccuracy = officialStats.accuracy ?? latestStats.accuracy ?? cardData?.accuracy ?? null;
      const resolvedPlayCount = officialStats.playcount ?? latestStats.playcount ?? cardData?.playCount ?? null;

      // Prefer official osu! grade counts across all plays; fall back to tracked hiscores
      const grades = officialStats.grades ?? { ssh: 0, ss: 0, sh: 0, s: 0, a: 0 };
      if (!officialStats.grades) {
        for (const play of uniqueTopPlays) {
          const r = (play.rank || '').toUpperCase();
          if (r === 'XH' || r === 'SSH') grades.ssh += 1;
          else if (r === 'X' || r === 'SS') grades.ss += 1;
          else if (r === 'SH') grades.sh += 1;
          else if (r === 'S') grades.s += 1;
          else if (r === 'A') grades.a += 1;
        }
      }

      // Compute yearly / recent tracked score activity (up to 6 buckets)
      const bucketMap = new Map<string, number>();
      for (const play of hiscores) {
        if (!play.score_time) continue;
        const year = play.score_time.slice(0, 4);
        if (/^\d{4}$/.test(year)) {
          bucketMap.set(year, (bucketMap.get(year) ?? 0) + 1);
        }
      }
      const activityBuckets = Array.from(bucketMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-6)
        .map(([label, count]) => ({ label, count }));

      const topSlice = uniqueTopPlays.slice(0, 8);
      const resolvedMeta = await Promise.all(
        topSlice.map((play) => resolveBeatmapMeta(play.beatmap_id))
      );

      const topPlays = topSlice.map((play, idx) => {
        const meta = resolvedMeta[idx];
        const normalizedRank =
          play.rank === 'XH' ? 'SSH' : play.rank === 'X' ? 'SS' : (play.rank || 'S');
        return {
          beatmapId: play.beatmap_id,
          beatmapSetId: meta.beatmapSetId,
          title: meta.title,
          artist: meta.artist,
          difficulty: meta.difficulty,
          mods: formatOsuMods(play.mods),
          rank: normalizedRank,
          stars: meta.stars,
          score: Math.round(play.score || 0),
          pp: Math.round(play.pp || 0),
          scoreTime: play.score_time,
        };
      });

      const finalTopPlays =
        officialStats.bestPlays && officialStats.bestPlays.length > 0
          ? officialStats.bestPlays
          : topPlays;
      const outputPp = resolvedPp;
      const outputRank = resolvedRank;
      const outputTrackedCount = Math.max(uniqueTopPlays.length, finalTopPlays.length);
      const outputRankProgression =
        officialStats.rankHistory && officialStats.rankHistory.length > 0
          ? officialStats.rankHistory
          : rankProgression.length > 0
            ? rankProgression
            : outputRank
              ? [outputRank]
              : [];

      res.json({
        username: cardData?.username || rawUsername,
        mode: modeInfo.name,
        avatarUrl: cardData?.avatarUrl ?? null,
        flagUrl: cardData?.flagUrl ?? null,
        joinedAt: cardData?.joinedAt ?? null,
        globalRank: outputRank,
        countryRank: cardData?.countryRank ?? null,
        pp: outputPp,
        accuracy: resolvedAccuracy,
        playCount: resolvedPlayCount,
        rankedScore: officialStats.rankedScore ?? null,
        totalScore: officialStats.totalScore ?? null,
        playTimeHours: cardData?.playTimeHours ?? null,
        level: cardData?.level ?? null,
        levelProgress: cardData?.levelProgress ?? null,
        trackedPlayCount: outputTrackedCount,
        grades,
        rankProgression: outputRankProgression,
        activityBuckets,
        topPlays: finalTopPlays,
        notes: {
          cardSource: cardData ? 'osu-stats-card' : 'unavailable',
          hiscoresSource: hiscoresAvailable ? 'osutrack' : 'unavailable',
          modeStatsNote:
            modeInfo.index !== 0
              ? 'Overview rank, PP, and playtime reflect standard osu!; top plays and grades are live for this mode.'
              : undefined,
        },
      });
    } catch {
      res.status(502).json({
        error: 'Failed to look up osu! player stats. Please try again.',
      });
    }
  });

  const isProd = options.production ?? process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = options.distDir || path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const listenHost = options.host ?? '127.0.0.1';
  const listenPort = options.port ?? Number(process.env.PORT || PORT);

  return await new Promise<{
    app: express.Express;
    server: import('http').Server;
    port: number;
  }>((resolve) => {
    const server = app.listen(listenPort, listenHost, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : listenPort;
      console.log(`Lazer Song Manager running on http://${listenHost}:${boundPort}`);
      resolve({ app, server, port: boundPort });
    });
  });
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isMainModule =
  process.env.LSM_EMBEDDED !== '1' &&
  invokedPath !== '' &&
  (invokedPath === path.resolve(__filename) ||
    invokedPath.endsWith(`${path.sep}server.ts`) ||
    invokedPath.endsWith(`${path.sep}server.mjs`));

if (isMainModule) {
  void startServer();
}
