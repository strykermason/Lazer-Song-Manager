import { BeatmapSet, classifyGenre } from '../types/beatmap';

export interface ScanSourceInfo {
  mode: 'sample' | 'realm' | 'json' | 'downloader' | 'folder' | 'autopull' | 'bridge';
  fileName: string;
  fileSizeBytes?: number;
  realmHeaderValid?: boolean;
  detectedTables?: string[];
  folderPath?: string;
  osuRunning?: boolean;
  note?: string;
}

const KNOWN_REALM_TABLES = [
  'class_BeatmapSetInfo',
  'class_BeatmapInfo',
  'class_BeatmapMetadata',
  'class_RealmNamedFileUsage',
  'class_RealmFile',
];

// Matches "Artist - Title (Mapper) [Difficulty].osu" even when Title contains parentheses
const OSU_FILENAME_REGEX = /^(.+?)\s+-\s+(.+)\s+\(([^()]+)\)\s+\[([^\[\]]+)\]\.osu$/i;
// Fallback for beatmaps without "(Mapper)" in filename: "Artist - Title [Difficulty].osu"
const OSU_FILENAME_NO_CREATOR_REGEX = /^(.+?)\s+-\s+(.+?)\s+\[([^\[\]]+)\]\.osu$/i;

const SKIP_BINARY_EXTENSIONS = new Set([
  'mp3', 'ogg', 'wav', 'flac', 'm4a', 'aac',
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp',
  'mp4', 'avi', 'mkv', 'flv', 'wmv', 'webm',
  'osb', 'osz', 'osk', 'osr', 'db', 'realm', 'lock', 'log', 'ini', 'json',
]);

function normalizeSongPart(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function cleanRealmOsuToken(rawToken: string): string {
  let cleaned = rawToken.replace(/[\uFFFD\x00-\x1F]+/g, '').trim();
  const slashIdx = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  if (slashIdx >= 0) {
    cleaned = cleaned.slice(slashIdx + 1).trim();
  }
  // Only strip Realm "AAAA" array header bytes when separated by non-letter header bytes
  if (/^AAAA[^A-Za-z]+/.test(cleaned)) {
    const stripped = cleaned.replace(/^AAAA[^A-Za-z]+/, '').trim();
    if (OSU_FILENAME_REGEX.test(stripped) || OSU_FILENAME_NO_CREATOR_REGEX.test(stripped)) {
      cleaned = stripped;
    }
  }
  return cleaned;
}

function parseOsuFilenameToken(rawToken: string): {
  artist: string;
  title: string;
  creator: string;
  difficulty: string;
} | null {
  const token = cleanRealmOsuToken(rawToken);
  if (!token.toLowerCase().endsWith('.osu')) return null;

  const fullMatch = OSU_FILENAME_REGEX.exec(token);
  if (fullMatch) {
    return {
      artist: fullMatch[1].trim(),
      title: fullMatch[2].trim(),
      creator: fullMatch[3].trim(),
      difficulty: fullMatch[4].trim(),
    };
  }

  const shortMatch = OSU_FILENAME_NO_CREATOR_REGEX.exec(token);
  if (shortMatch) {
    return {
      artist: shortMatch[1].trim(),
      title: shortMatch[2].trim(),
      creator: '',
      difficulty: shortMatch[3].trim(),
    };
  }

  return null;
}

function longestCommonSuffixCaseInsensitive(strings: string[]): string {
  if (strings.length === 0) return '';
  if (strings.length === 1) return strings[0];
  const minLen = Math.min(...strings.map((s) => s.length));
  let matched = 0;
  for (let offset = 1; offset <= minLen; offset++) {
    const refChar = strings[0][strings[0].length - offset].toLowerCase();
    const allMatch = strings.every(
      (s) => s[s.length - offset].toLowerCase() === refChar
    );
    if (!allMatch) break;
    matched = offset;
  }
  if (matched === 0) return '';
  // Prefer casing from the shortest string in the group
  const shortest = strings.reduce((a, b) => (a.length <= b.length ? a : b));
  return shortest.slice(shortest.length - matched).trim();
}

function getOsuDiffOrderWeight(name: string): number {
  const n = name.toLowerCase();
  if (/\b(easy|beginner|cup|salad)\b/.test(n)) return 1;
  if (/\b(normal|platter)\b/.test(n)) return 2;
  if (/\b(hard|hyper|rain)\b/.test(n)) return 3;
  if (/\b(insane|another|overdose)\b/.test(n)) return 4;
  if (/\b(extra|expert|extreme|master|lunatic|ultimate)\b/.test(n)) return 5;
  return 6;
}

interface RawExtractedRecord {
  artist: string;
  title: string;
  creator: string;
  difficulty: string;
  tags: string;
}

function groupExtractedRecordsToSets(
  records: RawExtractedRecord[],
  idPrefix: string
): BeatmapSet[] {
  // 1. Reconcile Realm binary prefix bytes on Artist within each (Title, Creator) bucket
  const byTitleCreator = new Map<string, RawExtractedRecord[]>();
  for (const rec of records) {
    const bucketKey = `${normalizeSongPart(rec.title)}::${normalizeSongPart(rec.creator)}`;
    const list = byTitleCreator.get(bucketKey);
    if (list) list.push(rec);
    else byTitleCreator.set(bucketKey, [rec]);
  }

  for (const bucket of byTitleCreator.values()) {
    if (bucket.length < 2) continue;
    const uniqueArtists = Array.from(new Set(bucket.map((b) => b.artist)));
    if (uniqueArtists.length < 2) continue;

    const minArtistLen = Math.min(...uniqueArtists.map((a) => a.length));
    const maxArtistLen = Math.max(...uniqueArtists.map((a) => a.length));
    const suffix = longestCommonSuffixCaseInsensitive(uniqueArtists);

    // If all artist variants share the same suffix and differ only by 1..6 leading binary bytes
    if (suffix.length >= 2 && minArtistLen - suffix.length <= 2 && maxArtistLen - suffix.length <= 6) {
      for (const rec of bucket) {
        rec.artist = suffix;
      }
    }
  }

  // 2. Also reconcile across guest creators sharing the same Title when one Artist is a 1..4 char prefixed variant of another
  const byTitle = new Map<string, RawExtractedRecord[]>();
  for (const rec of records) {
    const tKey = normalizeSongPart(rec.title);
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
      const normRecArtist = normalizeSongPart(rec.artist);
      for (const cleanCand of artistsByLen) {
        const normClean = normalizeSongPart(cleanCand);
        if (
          normClean.length >= 2 &&
          normRecArtist.length > normClean.length &&
          normRecArtist.length - normClean.length <= 4 &&
          normRecArtist.endsWith(normClean)
        ) {
          rec.artist = cleanCand;
          break;
        }
      }
    }
  }

  // 3. Group into osu!-style BeatmapSets keyed by normalized Artist + Title
  const setBuckets = new Map<
    string,
    {
      title: string;
      artist: string;
      creators: Set<string>;
      tags: string;
      diffs: Map<string, { name: string; creator?: string }>;
    }
  >();

  for (const rec of records) {
    const key = `${normalizeSongPart(rec.artist)}::${normalizeSongPart(rec.title)}`;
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

    const diffKey = `${normalizeSongPart(rec.difficulty)}::${normalizeSongPart(rec.creator)}`;
    if (!bucket.diffs.has(diffKey)) {
      bucket.diffs.set(diffKey, {
        name: rec.difficulty,
        creator: rec.creator || undefined,
      });
    }
  }

  const sets: BeatmapSet[] = [];
  for (const [key, bucket] of setBuckets.entries()) {
    const hashSeed = Array.from(key).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const pseudoStars = Number((3.5 + ((hashSeed % 520) / 100)).toFixed(2));
    const difficultyList = Array.from(bucket.diffs.values()).sort((a, b) => {
      const wa = getOsuDiffOrderWeight(a.name);
      const wb = getOsuDiffOrderWeight(b.name);
      return wa !== wb ? wa - wb : a.name.localeCompare(b.name);
    });
    const creatorsArr = Array.from(bucket.creators);
    const creatorLabel =
      creatorsArr.length === 0
        ? undefined
        : creatorsArr.length === 1
          ? creatorsArr[0]
          : `${creatorsArr[0]} (+${creatorsArr.length - 1})`;

    sets.push({
      id: `${idPrefix}-${sets.length + 1}-${hashSeed}`,
      onlineId: 100000 + (hashSeed % 1900000),
      title: bucket.title,
      artist: bucket.artist,
      creator: creatorLabel,
      starRating: pseudoStars,
      starRatingEstimated: true,
      tags: bucket.tags || `${bucket.artist.toLowerCase()} osu beatmap`,
      difficulties: difficultyList.length,
      difficultyList,
      genre: classifyGenre(bucket.tags),
    });
  }

  return sets;
}

/**
 * Chunked browser binary scanner for osu!lazer client.realm files.
 * Validates the Realm "T-DB" header, inspects schema table names, and extracts
 * osu!-grouped beatmap sets from embedded .osu filename records across up to 160 MB safely.
 */
export function parseRealmBinaryBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  folderPath?: string
): {
  songs: BeatmapSet[];
  info: ScanSourceInfo;
} {
  const bytes = new Uint8Array(buffer);
  const realmHeaderValid =
    bytes.length >= 4 &&
    bytes[0] === 0x54 && // 'T'
    bytes[1] === 0x2d && // '-'
    bytes[2] === 0x44 && // 'D'
    bytes[3] === 0x42; // 'B'

  const scanLimit = Math.min(bytes.length, 160 * 1024 * 1024);
  const chunkSize = 8 * 1024 * 1024;
  const decoder = new TextDecoder('utf-8', { fatal: false });

  const detectedSet = new Set<string>();
  const rawRecords: RawExtractedRecord[] = [];

  for (let offset = 0; offset < scanLimit; offset += chunkSize) {
    const end = Math.min(scanLimit, offset + chunkSize);
    const chunk = bytes.subarray(offset, end);

    // Detect schema tables in the first chunk (and any subsequent chunks if uninitialized)
    if (detectedSet.size < KNOWN_REALM_TABLES.length) {
      const sampleText = decoder.decode(chunk.subarray(0, Math.min(chunk.length, 2 * 1024 * 1024)));
      for (const tbl of KNOWN_REALM_TABLES) {
        if (sampleText.includes(tbl)) detectedSet.add(tbl);
      }
    }

    const extractedStrings: string[] = [];
    let runStart = -1;
    for (let i = 0; i < chunk.length; i++) {
      const b = chunk[i];
      const isPrintable = (b >= 0x20 && b <= 0x7e) || b >= 0x80;
      if (isPrintable) {
        if (runStart === -1) runStart = i;
      } else if (runStart !== -1) {
        const len = i - runStart;
        if (len >= 3 && len <= 260) {
          const str = decoder
            .decode(chunk.subarray(runStart, i))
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
      const parsed = parseOsuFilenameToken(extractedStrings[i]);
      if (!parsed) continue;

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

      rawRecords.push({
        artist: parsed.artist,
        title: parsed.title,
        creator: parsed.creator,
        difficulty: parsed.difficulty,
        tags: nearbyTags,
      });
    }
  }

  const songs = groupExtractedRecordsToSets(rawRecords, 'realm');
  const detectedTables = Array.from(detectedSet);
  const note = !realmHeaderValid
    ? 'File did not begin with the standard Realm "T-DB" binary header.'
    : songs.length > 0
      ? `Pulled ${songs.length} grouped beatmap sets from osu!lazer client.realm.`
      : 'Verified Realm "T-DB" header, but no uncompressed .osu entries were found inside client.realm.';

  return {
    songs,
    info: {
      mode: folderPath ? 'folder' : 'realm',
      fileName,
      fileSizeBytes: bytes.length,
      realmHeaderValid,
      detectedTables,
      folderPath,
      note,
    },
  };
}

interface ParsedOsuBeatmapEntry {
  beatmapSetId: number | null;
  title: string;
  artist: string;
  creator: string;
  difficulty: string;
  tags: string;
  estimatedStars: number;
}

export function parseOsuTextMetadata(headerText: string): ParsedOsuBeatmapEntry | null {
  if (!/^osu file format v\d+/i.test(headerText.trimStart())) {
    return null;
  }

  const getField = (name: string): string => {
    const match = new RegExp(`^${name}\\s*:\\s*(.+)$`, 'im').exec(headerText);
    return match ? match[1].trim() : '';
  };

  const title = getField('Title') || getField('TitleUnicode');
  const artist = getField('Artist') || getField('ArtistUnicode');
  if (!title && !artist) return null;

  const creator = getField('Creator');
  const difficulty = getField('Version') || 'Normal';
  const tags = getField('Tags');
  const rawSetId = Number(getField('BeatmapSetID'));
  const beatmapSetId = Number.isFinite(rawSetId) && rawSetId > 0 ? rawSetId : null;

  const od = Number(getField('OverallDifficulty'));
  const ar = Number(getField('ApproachRate'));
  const baseVal = Number.isFinite(od) && Number.isFinite(ar) ? (od + ar) / 2 : 5.5;
  const estimatedStars = Number(Math.min(9.5, Math.max(1.5, baseVal * 0.68)).toFixed(2));

  return {
    beatmapSetId,
    title: title || 'Untitled Beatmap',
    artist: artist || 'Unknown Artist',
    creator,
    difficulty,
    tags,
    estimatedStars,
  };
}

function mergeOsuEntriesToSets(entries: ParsedOsuBeatmapEntry[]): BeatmapSet[] {
  const sets = new Map<
    string,
    BeatmapSet & { _diffKeys: Set<string>; _creators: Set<string> }
  >();

  for (const entry of entries) {
    // Always group by normalized Artist + Title so diffs with BeatmapSetID=-1 stay grouped with their song
    const key = `${normalizeSongPart(entry.artist)}::${normalizeSongPart(entry.title)}`;
    const diffKey = `${normalizeSongPart(entry.difficulty)}::${normalizeSongPart(entry.creator)}`;

    const existing = sets.get(key);
    if (existing) {
      if (entry.beatmapSetId && existing.onlineId < 0) {
        existing.onlineId = entry.beatmapSetId;
      }
      if (entry.creator) existing._creators.add(entry.creator);
      if (!existing._diffKeys.has(diffKey)) {
        existing._diffKeys.add(diffKey);
        existing.difficultyList = [
          ...(existing.difficultyList ?? []),
          {
            name: entry.difficulty,
            creator: entry.creator || undefined,
            starRating: entry.estimatedStars,
          },
        ];
        existing.difficulties = existing.difficultyList.length;
      }
      existing.starRating = Math.max(existing.starRating, entry.estimatedStars);
      if (!existing.tags && entry.tags) {
        existing.tags = entry.tags;
        existing.genre = classifyGenre(entry.tags);
      }
      continue;
    }

    const hashSeed = Array.from(key).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 11);
    const creators = new Set<string>(entry.creator ? [entry.creator] : []);
    sets.set(key, {
      id: `osufile-${sets.size + 1}-${hashSeed}`,
      onlineId: entry.beatmapSetId ?? 100000 + (hashSeed % 1900000),
      title: entry.title,
      artist: entry.artist,
      creator: entry.creator || undefined,
      starRating: entry.estimatedStars,
      starRatingEstimated: true,
      tags: entry.tags || `${entry.artist.toLowerCase()} osu beatmap`,
      difficulties: 1,
      difficultyList: [
        {
          name: entry.difficulty,
          creator: entry.creator || undefined,
          starRating: entry.estimatedStars,
        },
      ],
      genre: classifyGenre(entry.tags),
      _diffKeys: new Set([diffKey]),
      _creators: creators,
    });
  }

  return Array.from(sets.values()).map(({ _diffKeys: _d, _creators, difficultyList, ...rest }) => {
    const creatorsArr = Array.from(_creators);
    const sortedDiffs = [...(difficultyList ?? [])].sort((a, b) => {
      const wa = getOsuDiffOrderWeight(a.name);
      const wb = getOsuDiffOrderWeight(b.name);
      return wa !== wb ? wa - wb : a.name.localeCompare(b.name);
    });
    return {
      ...rest,
      creator:
        creatorsArr.length === 0
          ? undefined
          : creatorsArr.length === 1
            ? creatorsArr[0]
            : `${creatorsArr[0]} (+${creatorsArr.length - 1})`,
      difficultyList: sortedDiffs,
    };
  });
}

function isCandidateOsuFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.osu')) return true;
  if (lower.includes('.')) {
    const ext = lower.split('.').pop() || '';
    if (SKIP_BINARY_EXTENSIONS.has(ext)) return false;
  }
  // Hashed osu!lazer files have no extension (64-char sha256 hex) and reasonable text size
  return file.size >= 300 && file.size <= 160_000;
}

export async function scanFileListForOsuLibrary(
  files: File[],
  folderName: string
): Promise<{ songs: BeatmapSet[]; info: ScanSourceInfo }> {
  const hasLockFile = files.some((f) => f.name.toLowerCase() === 'client.realm.lock');
  // 1. Check for client.realm first (instant O(n) name scan)
  const realmFile = files.find((f) => f.name.toLowerCase() === 'client.realm');
  let realmInfo: ScanSourceInfo | null = null;

  if (realmFile) {
    const buf = await realmFile.arrayBuffer();
    const parsed = parseRealmBinaryBuffer(buf, realmFile.name, folderName);
    if (parsed.songs.length > 0) {
      return {
        songs: parsed.songs,
        info: {
          ...parsed.info,
          mode: 'folder',
          folderPath: folderName,
          osuRunning: hasLockFile,
          note: `${hasLockFile ? 'osu!lazer detected open · ' : ''}Pulled ${parsed.songs.length} beatmap sets from ${folderName}/client.realm.`,
        },
      };
    }
    realmInfo = parsed.info;
  }

  // 2. Fall back to scanning .osu files or hashed osu!lazer files inside files/
  const candidates = files.filter(isCandidateOsuFile).slice(0, 2500);
  const parsedEntries: ParsedOsuBeatmapEntry[] = [];

  // Process in small concurrent batches so UI stays responsive
  const batchSize = 40;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (file) => {
        try {
          const headerText = await file.slice(0, 4096).text();
          return parseOsuTextMetadata(headerText);
        } catch {
          return null;
        }
      })
    );
    for (const r of results) {
      if (r) parsedEntries.push(r);
    }
  }

  const songs = mergeOsuEntriesToSets(parsedEntries);

  return {
    songs,
    info: {
      mode: 'folder',
      fileName: realmFile ? `${folderName}/client.realm` : folderName,
      fileSizeBytes: realmFile?.size,
      realmHeaderValid: realmInfo?.realmHeaderValid,
      detectedTables: realmInfo?.detectedTables,
      folderPath: folderName,
      osuRunning: hasLockFile,
      note:
        songs.length > 0
          ? `${hasLockFile ? 'osu!lazer detected open · ' : ''}Pulled ${songs.length} beatmap sets from ${parsedEntries.length} beatmap files in "${folderName}".`
          : `Scanned "${folderName}" (${files.length} files), but no osu! beatmap files or uncompressed client.realm entries were found. Make sure you select the osu!lazer data folder containing client.realm and files/.`,
    },
  };
}

// --- File System Access API + IndexedDB Handle Persistence ---

interface DirectoryHandleLike {
  name: string;
  kind: 'directory';
  getFileHandle(name: string): Promise<{ getFile(): Promise<File> }>;
  getDirectoryHandle(name: string): Promise<DirectoryHandleLike>;
  values(): AsyncIterable<
    | { kind: 'file'; name: string; getFile(): Promise<File> }
    | DirectoryHandleLike
  >;
  queryPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
}

const IDB_NAME = 'lsm_folder_handles_v1';
const IDB_STORE = 'handles';
const IDB_KEY = 'osu_lazer_dir';

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLinkedDirectoryHandle(handle: unknown): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB errors
  }
}

export async function loadLinkedDirectoryHandle(): Promise<DirectoryHandleLike | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  try {
    const db = await openHandleDb();
    const result = await new Promise<DirectoryHandleLike | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as DirectoryHandleLike) || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearLinkedDirectoryHandle(): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
}

async function collectOsuFilesFromDir(
  dirHandle: DirectoryHandleLike,
  entries: ParsedOsuBeatmapEntry[],
  maxFiles = 2500,
  depth = 0
): Promise<void> {
  if (depth > 4 || entries.length >= maxFiles) return;

  for await (const entry of dirHandle.values()) {
    if (entries.length >= maxFiles) break;
    if (entry.kind === 'directory') {
      await collectOsuFilesFromDir(entry, entries, maxFiles, depth + 1);
    } else if (entry.kind === 'file') {
      const lower = entry.name.toLowerCase();
      if (lower.includes('.')) {
        const ext = lower.split('.').pop() || '';
        if (ext !== 'osu' && SKIP_BINARY_EXTENSIONS.has(ext)) continue;
      }
      try {
        const file = await entry.getFile();
        if (file.size < 300 || file.size > 160_000) continue;
        const header = await file.slice(0, 4096).text();
        const parsed = parseOsuTextMetadata(header);
        if (parsed) entries.push(parsed);
      } catch {
        // Ignore unreadable file
      }
    }
  }
}

export async function scanDirectoryHandle(
  dirHandle: DirectoryHandleLike
): Promise<{ songs: BeatmapSet[]; info: ScanSourceInfo }> {
  let hasLockFile = false;
  try {
    await dirHandle.getFileHandle('client.realm.lock');
    hasLockFile = true;
  } catch {
    hasLockFile = false;
  }

  // 1. O(1) check for client.realm right inside the linked folder
  let realmInfo: ScanSourceInfo | null = null;
  let realmFileSize: number | undefined;

  try {
    const realmHandle = await dirHandle.getFileHandle('client.realm');
    const realmFile = await realmHandle.getFile();
    realmFileSize = realmFile.size;
    const buf = await realmFile.arrayBuffer();
    const parsed = parseRealmBinaryBuffer(buf, 'client.realm', dirHandle.name);
    if (parsed.songs.length > 0) {
      return {
        songs: parsed.songs,
        info: {
          ...parsed.info,
          mode: 'folder',
          folderPath: dirHandle.name,
          osuRunning: hasLockFile,
          note: `${hasLockFile ? 'osu!lazer detected open · ' : ''}Auto-pulled ${parsed.songs.length} beatmap sets from linked "${dirHandle.name}/client.realm".`,
        },
      };
    }
    realmInfo = parsed.info;
  } catch {
    // No client.realm at root; try files/ or subdirectories
  }

  // 2. Fallback: walk `files/` subfolder if present, otherwise root
  const entries: ParsedOsuBeatmapEntry[] = [];
  try {
    const filesSubDir = await dirHandle.getDirectoryHandle('files');
    await collectOsuFilesFromDir(filesSubDir, entries);
  } catch {
    await collectOsuFilesFromDir(dirHandle, entries);
  }

  const songs = mergeOsuEntriesToSets(entries);
  return {
    songs,
    info: {
      mode: 'folder',
      fileName: realmFileSize ? `${dirHandle.name}/client.realm` : dirHandle.name,
      fileSizeBytes: realmFileSize,
      realmHeaderValid: realmInfo?.realmHeaderValid,
      detectedTables: realmInfo?.detectedTables,
      folderPath: dirHandle.name,
      osuRunning: hasLockFile,
      note:
        songs.length > 0
          ? `${hasLockFile ? 'osu!lazer detected open · ' : ''}Auto-pulled ${songs.length} beatmap sets from "${dirHandle.name}".`
          : `Connected "${dirHandle.name}", but no beatmaps were found. Choose your osu!lazer data folder containing client.realm and files/.`,
    },
  };
}

export function getOsDefaultOsuPath(): {
  osLabel: string;
  defaultPath: string;
  altNote: string;
} {
  if (typeof navigator === 'undefined') {
    return {
      osLabel: 'Windows',
      defaultPath: '%AppData%\\osu',
      altNote: 'macOS: ~/Library/Application Support/osu · Linux: ~/.local/share/osu',
    };
  }
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('win')) {
    return {
      osLabel: 'Windows',
      defaultPath: '%AppData%\\osu',
      altNote: 'Paste %AppData%\\osu into the folder picker address bar',
    };
  }
  if (ua.includes('mac')) {
    return {
      osLabel: 'macOS',
      defaultPath: '~/Library/Application Support/osu',
      altNote: 'Press Cmd+Shift+G in Finder picker and paste the path',
    };
  }
  return {
    osLabel: 'Linux',
    defaultPath: '~/.local/share/osu',
    altNote: 'Or check storage.ini if you moved osu!lazer storage',
  };
}

export const WINDOWS_BRIDGE_URL = 'http://127.0.0.1:37215';

/**
 * Generates a self-contained, zero-admin Windows .bat + PowerShell loopback bridge
 * that detects running osu!.exe, resolves storage.ini / %AppData%\osu, and streams
 * client.realm (using FileShare.ReadWrite so it works while osu! is open) to LSM.
 */
export function generateWindowsAutoDetectBat(): string {
  const lines = [
    '@echo off',
    'title Lazer Song Manager - Windows Auto-Detect Bridge',
    'set "LSM_BAT=%~f0"',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$c = [System.IO.File]::ReadAllText($env:LSM_BAT); $m = \'#===PS_\' + \'START===\'; $i = $c.IndexOf($m); if ($i -ge 0) { Invoke-Expression $c.Substring($i + $m.Length) }"',
    'pause',
    'exit /b',
    '',
    '#===PS_START===',
    "$ErrorActionPreference = 'Continue'",
    "$crlf = [char]13 + [char]10",
    '',
    'function Get-OsuProcessInfo {',
    '  $procs = @(Get-Process | Where-Object { $_.ProcessName -match "^osu!?$" -or $_.ProcessName -eq "osu!lazer" } -ErrorAction SilentlyContinue)',
    '  $exeDir = $null',
    '  foreach ($p in $procs) {',
    '    try {',
    '      if ($p.Path) { $exeDir = Split-Path $p.Path -Parent; break }',
    '    } catch {}',
    '  }',
    '  return @{ running = ($procs.Count -gt 0); exeDir = $exeDir }',
    '}',
    '',
    'function Read-StorageIniPath([string]$iniPath) {',
    '  if (-not (Test-Path -LiteralPath $iniPath)) { return $null }',
    '  try {',
    '    $m = Select-String -LiteralPath $iniPath -Pattern "^FullPath\\s*=\\s*(.+)$"',
    '    if ($m) {',
    '      $p = $m.Matches[0].Groups[1].Value.Trim().Trim([char]34, [char]39)',
    '      if ($p) { return $p }',
    '    }',
    '  } catch {}',
    '  return $null',
    '}',
    '',
    'function Resolve-OsuFolder([string]$overrideFolder, [string]$exeDir) {',
    '  $candidates = New-Object System.Collections.Generic.List[string]',
    '  if ($overrideFolder -and $overrideFolder.Trim()) {',
    '    $candidates.Add($overrideFolder.Trim().Trim([char]34, [char]39))',
    '  }',
    '  $roamingOsu = Join-Path $env:APPDATA "osu"',
    '  $localOsu = Join-Path $env:LOCALAPPDATA "osu"',
    '  $localLazer = Join-Path $env:LOCALAPPDATA "osulazer"',
    '  foreach ($iniDir in @($roamingOsu, $localLazer, $localOsu)) {',
    '    $custom = Read-StorageIniPath (Join-Path $iniDir "storage.ini")',
    '    if ($custom) { $candidates.Add($custom) }',
    '  }',
    '  if ($exeDir) {',
    '    $customExe = Read-StorageIniPath (Join-Path $exeDir "storage.ini")',
    '    if ($customExe) { $candidates.Add($customExe) }',
    '    $candidates.Add($exeDir)',
    '  }',
    '  $candidates.Add($roamingOsu)',
    '  $candidates.Add($localOsu)',
    '  $candidates.Add($localLazer)',
    '  $candidates.Add((Join-Path $env:USERPROFILE "osu"))',
    '  $candidates.Add((Join-Path $env:USERPROFILE "Documents\\osu"))',
    '  foreach ($extra in @("C:\\osu", "C:\\osu!lazer", "D:\\osu", "D:\\osu!lazer", "D:\\Games\\osu", "D:\\Games\\osu!lazer", "E:\\osu", "E:\\osu!lazer")) {',
    '    $candidates.Add($extra)',
    '  }',
    '  $checked = New-Object System.Collections.Generic.List[string]',
    '  foreach ($dir in $candidates) {',
    '    if (-not $dir -or $checked.Contains($dir)) { continue }',
    '    $checked.Add($dir)',
    '    $realm = Join-Path $dir "client.realm"',
    '    if (Test-Path -LiteralPath $realm) {',
    '      return @{ found = $true; folder = $dir; realmPath = $realm; checked = @($checked) }',
    '    }',
    '  }',
    '  return @{ found = $false; folder = $roamingOsu; realmPath = (Join-Path $roamingOsu "client.realm"); checked = @($checked) }',
    '}',
    '',
    '$startupProc = Get-OsuProcessInfo',
    '$startupRes = Resolve-OsuFolder "" $startupProc.exeDir',
    'Write-Host "======================================================" -ForegroundColor Magenta',
    'Write-Host " Lazer Song Manager - Windows Auto-Detect Bridge" -ForegroundColor White',
    'Write-Host "======================================================" -ForegroundColor Magenta',
    'Write-Host ("osu!.exe running : " + $startupProc.running)',
    'if ($startupRes.found) {',
    '  $mb = [math]::Round((Get-Item -LiteralPath $startupRes.realmPath).Length / 1MB, 2)',
    '  Write-Host ("client.realm     : FOUND (" + $mb + " MB) at " + $startupRes.folder) -ForegroundColor Green',
    '} else {',
    '  Write-Host ("client.realm     : NOT FOUND in default folders (last checked: " + $startupRes.folder + ")") -ForegroundColor Yellow',
    '  Write-Host "Tip: Paste your osu!lazer Data folder path in Lazer Song Manager if you moved it." -ForegroundColor Yellow',
    '}',
    'Write-Host ""',
    'Write-Host "Note: If using the AI Studio preview frame, click Open Standalone Tab first"',
    'Write-Host "so Chrome allows connections to http://127.0.0.1:37215 ." -ForegroundColor Cyan',
    'Write-Host ""',
    '',
    '$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 37215)',
    '$listener.Start()',
    'Write-Host "Listening on http://127.0.0.1:37215 ... Keep this window open." -ForegroundColor Green',
    '',
    'while ($true) {',
    '  $client = $listener.AcceptTcpClient()',
    '  $reqLine = $null',
    '  try {',
    '    $client.ReceiveTimeout = 1000',
    '    $client.SendTimeout = 25000',
    '    $stream = $client.GetStream()',
    '    $stream.ReadTimeout = 1000',
    '    $stream.WriteTimeout = 25000',
    '    $waited = 0',
    '    while (-not $stream.DataAvailable -and $waited -lt 300) {',
    '      Start-Sleep -Milliseconds 10',
    '      $waited += 10',
    '    }',
    '    if (-not $stream.DataAvailable) { continue }',
    '    $reader = [System.IO.StreamReader]::new($stream)',
    '    $reqLine = $reader.ReadLine()',
    '    if (-not $reqLine) { continue }',
    '    $origin = ""',
    '    # StreamReader buffers the rest of the request, so NetworkStream.DataAvailable',
    '    # reads false while headers are still pending: read lines to the blank line.',
    '    for ($h = 0; $h -lt 64; $h++) {',
    '      $line = $reader.ReadLine()',
    '      if ($null -eq $line -or $line -eq "") { break }',
    '      if ($line -match \'^(?i)Origin:\\s*(.+)$\') { $origin = $Matches[1].Trim() }',
    '    }',
    '    $parts = $reqLine.Split(" ")',
    '    $method = $parts[0].ToUpperInvariant()',
    '    $rawUrl = if ($parts.Length -ge 2) { $parts[1] } else { "/" }',
    '    $qIdx = $rawUrl.IndexOf("?")',
    '    $reqPath = if ($qIdx -ge 0) { $rawUrl.Substring(0, $qIdx) } else { $rawUrl }',
    '    $overrideFolder = ""',
    '    if ($qIdx -ge 0) {',
    '      $qs = $rawUrl.Substring($qIdx + 1)',
    '      foreach ($kv in $qs.Split("&")) {',
    '        if ($kv.StartsWith("folder=")) {',
    '          $overrideFolder = [System.Uri]::UnescapeDataString($kv.Substring(7).Replace("+", " "))',
    '        }',
    '      }',
    '    }',
    '    $isLoopbackOrigin = ($origin -match \'^(?i)https?://(127\\.0\\.0\\.1|localhost|\\[::1\\])(:\\d+)?$\')',
    '    $cors = "Vary: Origin$crlf" + "Connection: close$crlf"',
    '    if ($isLoopbackOrigin) {',
    '      $cors = "Access-Control-Allow-Origin: $origin$crlf" + "Vary: Origin$crlf" + "Access-Control-Allow-Methods: GET, OPTIONS$crlf" + "Access-Control-Allow-Headers: *$crlf" + "Access-Control-Allow-Private-Network: true$crlf" + "Access-Control-Expose-Headers: X-Osu-Running, X-Osu-Folder$crlf" + "Connection: close$crlf"',
    '    }',
    '    if (-not $isLoopbackOrigin) {',
    '      $hdr = [System.Text.Encoding]::UTF8.GetBytes("HTTP/1.1 403 Forbidden$crlf" + $cors + "Content-Length: 0$crlf$crlf")',
    '      $stream.Write($hdr, 0, $hdr.Length)',
    '      $stream.Flush()',
    '    } elseif ($method -eq "OPTIONS") {',
    '      $hdr = [System.Text.Encoding]::UTF8.GetBytes("HTTP/1.1 204 No Content$crlf" + $cors + "Content-Length: 0$crlf$crlf")',
    '      $stream.Write($hdr, 0, $hdr.Length)',
    '      $stream.Flush()',
    '    } else {',
    '      $procInfo = Get-OsuProcessInfo',
    '      $res = Resolve-OsuFolder $overrideFolder $procInfo.exeDir',
    '      $hasLock = Test-Path -LiteralPath (Join-Path $res.folder "client.realm.lock")',
    '      # The process decides: a lock with no process is a leftover from a force-closed',
    '      # client, so it is reported as stale instead of pretending osu! is open.',
    '      $osuRunning = [bool]$procInfo.running',
    '      $staleLock = ($hasLock -and -not $osuRunning)',
    '      Write-Host ("[" + (Get-Date -Format "HH:mm:ss") + "] " + $method + " " + $reqPath + " -> found=" + $res.found + ", osuRunning=" + $osuRunning + ", staleLock=" + $staleLock)',
    '      if ($reqPath -eq "/realm" -and $res.found) {',
    '        $fs = [System.IO.FileStream]::new($res.realmPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)',
    '        try {',
    '          $runVal = if ($osuRunning) { "true" } else { "false" }',
    '          $encFolder = [System.Uri]::EscapeDataString($res.folder)',
    '          $hdrStr = "HTTP/1.1 200 OK$crlf" + $cors + "Content-Type: application/octet-stream$crlf" + "X-Osu-Running: $runVal$crlf" + "X-Osu-Folder: $encFolder$crlf" + "Content-Length: $($fs.Length)$crlf$crlf"',
    '          $hdr = [System.Text.Encoding]::UTF8.GetBytes($hdrStr)',
    '          $stream.Write($hdr, 0, $hdr.Length)',
    '          $fs.CopyTo($stream)',
    '          $stream.Flush()',
    '        } finally {',
    '          $fs.Close()',
    '        }',
    '      } else {',
    '        $json = @{ ok = $true; osuRunning = $osuRunning; folderFound = $res.found; folderPath = $res.folder; hasLock = $hasLock; checkedPaths = $res.checked } | ConvertTo-Json -Compress',
    '        $body = [System.Text.Encoding]::UTF8.GetBytes($json)',
    '        $hdr = [System.Text.Encoding]::UTF8.GetBytes("HTTP/1.1 200 OK$crlf" + $cors + "Content-Type: application/json$crlf" + "Content-Length: $($body.Length)$crlf$crlf")',
    '        $stream.Write($hdr, 0, $hdr.Length)',
    '        $stream.Write($body, 0, $body.Length)',
    '        $stream.Flush()',
    '      }',
    '    }',
    '  } catch {',
    '    if ($reqLine) {',
    '      Write-Host ("[" + (Get-Date -Format "HH:mm:ss") + "] Connection closed early: " + $_.Exception.Message) -ForegroundColor DarkGray',
    '    }',
    '  } finally {',
    '    $client.Close()',
    '  }',
    '}',
  ];
  return lines.join('\r\n');
}

