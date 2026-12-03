import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileUp,
  FolderOpen,
  FolderSync,
  Loader2,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';

import BeatmapDownloader from './components/BeatmapDownloader';
import ProfileStats from './components/ProfileStats';
import RealmBackups from './components/RealmBackups';
import ServerStatus from './components/ServerStatus';
import ThemePicker from './components/ThemePicker';
import {
  BeatmapSet,
  COVER_POSITIONS,
  GENRE_BUTTONS,
  GENRE_COVERS,
  GenreCategory,
  classifyGenre,
  getBeatmapStatusLabel,
  getDifficultyDotColor,
  getStarRatingColor,
} from './types/beatmap';
import {
  ScanSourceInfo,
  WINDOWS_BRIDGE_URL,
  clearLinkedDirectoryHandle,
  generateWindowsAutoDetectBat,
  getOsDefaultOsuPath,
  loadLinkedDirectoryHandle,
  parseRealmBinaryBuffer,
  saveLinkedDirectoryHandle,
  scanDirectoryHandle,
  scanFileListForOsuLibrary,
} from './utils/osuScanner';

type AppTab = 'library' | 'downloader' | 'profile' | 'status';
type SortField =
  | 'title'
  | 'artist'
  | 'stars'
  | 'played'
  | 'plays-day'
  | 'plays-week'
  | 'plays-year'
  | 'plays-all';

type SortDirection = 'asc' | 'desc';
type PlayFilter = 'any' | 'played' | 'never';
type StatusFilter = 'any' | 'ranked' | 'loved' | 'graveyard' | 'pending' | 'unsubmitted';

function parseRange(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function RangeRow({
  label,
  unit,
  min,
  max,
  setMin,
  setMax,
  step,
  minPlaceholder,
  maxPlaceholder,
}: {
  label: string;
  unit: string;
  min: string;
  max: string;
  setMin: (value: string) => void;
  setMax: (value: string) => void;
  step: number;
  minPlaceholder: string;
  maxPlaceholder: string;
}) {
  const inputClass =
    'w-full min-w-0 px-2 py-1 rounded-md bg-[var(--surface-2)] border border-white/[0.08] text-xs text-[var(--text)] tabular-nums placeholder:text-[var(--text-subtle)] focus:outline-none focus:border-[var(--accent)]';
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-12 shrink-0 text-[11px] text-[var(--text-subtle)]">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={min}
        onChange={(e) => setMin(e.target.value)}
        placeholder={minPlaceholder}
        aria-label={`Minimum ${label}`}
        className={inputClass}
      />
      <span className="text-[10px] text-[var(--text-subtle)]">–</span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={max}
        onChange={(e) => setMax(e.target.value)}
        placeholder={maxPlaceholder}
        aria-label={`Maximum ${label}`}
        className={inputClass}
      />
      <span className="w-6 shrink-0 text-[10px] text-[var(--text-subtle)]">{unit}</span>
    </div>
  );
}

/** A set removed from the library list, and whether client.realm was really written. */
interface RemovedBeatmapSet {
  set: BeatmapSet;
  realmWritten: boolean;
}

const RAW_SAMPLE_SONGS: Omit<BeatmapSet, 'genre'>[] = [
  { id: 'set-01', onlineId: 1011011, title: 'Idol', artist: 'YOASOBI', starRating: 5.92, tags: 'anime oshi no ko opening j-pop', difficulties: 6 },
  { id: 'set-02', onlineId: 1258492, title: 'KICK BACK', artist: 'Kenshi Yonezu', starRating: 6.34, tags: 'anime chainsaw man opening j-rock', difficulties: 5 },
  { id: 'set-03', onlineId: 894883, title: 'Gurenge', artist: 'LiSA', starRating: 5.45, tags: 'anime demon slayer kimetsu no yaiba opening', difficulties: 4 },
  { id: 'set-04', onlineId: 478405, title: 'Harumachi Clover', artist: 'Will Stetson', starRating: 4.88, tags: 'anime opening short tv size', difficulties: 7 },
  { id: 'set-05', onlineId: 320118, title: 'FREEDOM DiVE', artist: 'xi', starRating: 7.57, tags: 'electronic happy hardcore artcore piano', difficulties: 5 },
  { id: 'set-06', onlineId: 756794, title: 'The Big Black', artist: 'The Quick Brown Fox', starRating: 6.80, tags: 'electronic speedcore hardcore lapfox', difficulties: 2 },
  { id: 'set-07', onlineId: 993412, title: 'Galaxy Collapse', artist: 'Kurokotei', starRating: 9.15, tags: 'electronic speedcore hardcore stream', difficulties: 3 },
  { id: 'set-08', onlineId: 292301, title: 'Blue Zenith', artist: 'xi', starRating: 7.89, tags: 'electronic artcore trance piano', difficulties: 4 },
  { id: 'set-09', onlineId: 39804, title: 'Through the Fire and Flames', artist: 'DragonForce', starRating: 7.42, tags: 'rock power metal speed guitar', difficulties: 4 },
  { id: 'set-10', onlineId: 41823, title: 'The Pretender', artist: 'Foo Fighters', starRating: 5.64, tags: 'rock alternative hard rock guitar', difficulties: 5 },
  { id: 'set-11', onlineId: 72474, title: 'Everything Will Freeze', artist: 'UNDEAD CORPORATION', starRating: 8.04, tags: 'metal rock doujin melodic death', difficulties: 6 },
  { id: 'set-12', onlineId: 612890, title: 'Inferno', artist: 'Mrs. GREEN APPLE', starRating: 5.78, tags: 'j-rock rock band guitar', difficulties: 5 },
  { id: 'set-13', onlineId: 1072433, title: 'Yoru ni Kakeru', artist: 'YOASOBI', starRating: 5.31, tags: 'pop j-pop dance', difficulties: 5 },
  { id: 'set-14', onlineId: 1349021, title: 'Dynamite', artist: 'BTS', starRating: 4.65, tags: 'pop k-pop dance disco', difficulties: 4 },
  { id: 'set-15', onlineId: 921045, title: 'Bad Guy', artist: 'Billie Eilish', starRating: 4.12, tags: 'pop electropop dance', difficulties: 3 },
  { id: 'set-16', onlineId: 1548290, title: 'Levitating', artist: 'Dua Lipa', starRating: 4.94, tags: 'pop dance disco', difficulties: 4 },
  { id: 'set-17', onlineId: 482019, title: 'MEGALOVANIA', artist: 'Toby Fox', starRating: 6.24, tags: 'video game undertale soundtrack chiptune', difficulties: 6 },
  { id: 'set-18', onlineId: 658120, title: 'U.N. Owen Was Her?', artist: 'ZUN', starRating: 6.51, tags: 'video game touhou bullet hell soundtrack', difficulties: 5 },
  { id: 'set-19', onlineId: 719340, title: 'Last Surprise', artist: 'Lyn', starRating: 5.19, tags: 'video game persona 5 soundtrack jazz', difficulties: 4 },
  { id: 'set-20', onlineId: 1482091, title: 'Bury the Light', artist: 'Casey Edwards', starRating: 6.73, tags: 'video game devil may cry 5 soundtrack', difficulties: 4 },
];

const SAMPLE_SONGS: BeatmapSet[] = RAW_SAMPLE_SONGS.map((s) => ({
  ...s,
  genre: classifyGenre(s.tags),
}));

function formatBytes(bytes?: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('library');
  const [songs, setSongs] = useState<BeatmapSet[]>([]);
  const [deletedHistory, setDeletedHistory] = useState<RemovedBeatmapSet[]>([]);
  const [lastUndoBatch, setLastUndoBatch] = useState<BeatmapSet[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeGenre, setActiveGenre] = useState<GenreCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('title');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [playFilter, setPlayFilter] = useState<PlayFilter>('any');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('any');
  const [starMin, setStarMin] = useState('');
  const [starMax, setStarMax] = useState('');
  const [lengthMin, setLengthMin] = useState('');
  const [lengthMax, setLengthMax] = useState('');
  const [bpmMin, setBpmMin] = useState('');
  const [bpmMax, setBpmMax] = useState('');
  const [showBackups, setShowBackups] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isDragSelecting, setIsDragSelecting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [updateCountdown, setUpdateCountdown] = useState<number | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<{
    latestVersion: string;
    currentVersion: string;
    downloadUrl: string;
    fileName: string;
  } | null>(null);
  const [sourceInfo, setSourceInfo] = useState<ScanSourceInfo | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [brokenImageIds, setBrokenImageIds] = useState<Set<string>>(new Set());
  const [expandedSetIds, setExpandedSetIds] = useState<Set<string>>(new Set());
  const [showSourceControls, setShowSourceControls] = useState(false);
  const [isAutoPulling, setIsAutoPulling] = useState(false);
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const [linkedNeedsPermission, setLinkedNeedsPermission] = useState(false);
  const [copiedOsuPath, setCopiedOsuPath] = useState(false);
  const [copiedRealmPath, setCopiedRealmPath] = useState(false);
  const [showAutoDetectModal, setShowAutoDetectModal] = useState(false);
  const [customBridgeFolder, setCustomBridgeFolder] = useState('');
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [bridgeStatus, setBridgeStatus] = useState<{
    connected: boolean;
    osuRunning: boolean;
    folderFound: boolean;
    folderPath?: string;
    checkedPaths?: string[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const dragStartIndexRef = useRef<number | null>(null);
  const dragModeRef = useRef<'select' | 'deselect'>('select');
  const preDragSelectedRef = useRef<Set<string>>(new Set());
  const osPathInfo = useMemo(() => getOsDefaultOsuPath(), []);
  const defaultRealmFilePath = useMemo(() => {
    const sep = osPathInfo.osLabel === 'Windows' ? '\\' : '/';
    return `${osPathInfo.defaultPath}${sep}client.realm`;
  }, [osPathInfo]);
  const isElectronApp = useMemo(
    () => typeof window !== 'undefined' && Boolean(window.lsmDesktop?.isElectron),
    []
  );
  const isInIframe = useMemo(() => {
    if (isElectronApp) return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, [isElectronApp]);

  // Ask GitHub once on launch; the header only advertises an update when there
  // really is a newer release, instead of showing a permanent button.
  useEffect(() => {
    const lsm = window.lsmDesktop as any;
    if (!lsm?.checkForUpdate) return;
    let cancelled = false;
    void (async () => {
      try {
        const info = await lsm.checkForUpdate();
        if (!cancelled && info?.updateAvailable) {
          setAvailableUpdate({
            latestVersion: info.latestVersion,
            currentVersion: info.currentVersion,
            downloadUrl: info.downloadUrl,
            fileName: info.fileName,
          });
        }
      } catch {
        // Offline or GitHub unreachable: no badge is better than an error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const genreCounts = useMemo(() => {
    const counts: Record<GenreCategory, number> = {
      All: songs.length,
      Anime: 0,
      Electronic: 0,
      Rock: 0,
      Pop: 0,
      'Video Game': 0,
      Other: 0,
    };
    for (const song of songs) {
      counts[song.genre] += 1;
    }
    return counts;
  }, [songs]);

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = songs.filter((song) => {
      if (activeGenre !== 'All' && song.genre !== activeGenre) {
        return false;
      }
      if (playFilter === 'played' && !song.lastPlayed) {
        return false;
      }
      if (playFilter === 'never' && song.lastPlayed) {
        return false;
      }
      if (statusFilter !== 'any') {
        const status = song.status;
        const matchesStatus =
          statusFilter === 'ranked'
            ? status === 1 || status === 2 || status === 3
            : statusFilter === 'loved'
              ? status === 4
              : statusFilter === 'graveyard'
                ? status === -2
                : statusFilter === 'pending'
                  ? status === 0 || status === -1
                  : statusFilter === 'unsubmitted'
                    ? status === -3
                    : false;
        if (!matchesStatus) return false;
      }

      const minStar = parseRange(starMin);
      const maxStar = parseRange(starMax);
      // An estimated rating is a heuristic, so a star range cannot honestly act on it.
      if ((minStar !== null || maxStar !== null) && song.starRatingEstimated) return false;
      if (minStar !== null && song.starRating < minStar) return false;
      if (maxStar !== null && song.starRating > maxStar) return false;

      const minMinutes = parseRange(lengthMin);
      const maxMinutes = parseRange(lengthMax);
      if (minMinutes !== null && (!song.lengthMs || song.lengthMs < minMinutes * 60000)) return false;
      if (maxMinutes !== null && (!song.lengthMs || song.lengthMs > maxMinutes * 60000)) return false;

      const minBpm = parseRange(bpmMin);
      const maxBpm = parseRange(bpmMax);
      if (minBpm !== null && (!song.bpm || song.bpm < minBpm)) return false;
      if (maxBpm !== null && (!song.bpm || song.bpm > maxBpm)) return false;
      if (!q) return true;
      return (
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q) ||
        song.tags.toLowerCase().includes(q) ||
        String(song.onlineId).includes(q)
      );
    });

    list.sort((a, b) => {
      // Estimated ratings never rank against real ones: they stay after the real
      // ratings in both directions.
      if (sortField === 'stars') {
        const groupA = a.starRatingEstimated ? 1 : 0;
        const groupB = b.starRatingEstimated ? 1 : 0;
        if (groupA !== groupB) return groupA - groupB;
      }

      let cmp = 0;
      if (sortField === 'title') {
        cmp = a.title.localeCompare(b.title);
      } else if (sortField === 'artist') {
        cmp = a.artist.localeCompare(b.artist);
      } else if (sortField === 'played') {
        // Never-played sets count as 0, so ascending puts them first.
        cmp = (a.lastPlayed ?? 0) - (b.lastPlayed ?? 0);
      } else if (
        sortField === 'plays-day' ||
        sortField === 'plays-week' ||
        sortField === 'plays-year' ||
        sortField === 'plays-all'
      ) {
        const window = sortField.slice(6) as 'day' | 'week' | 'year' | 'all';
        // Sets without local scores (folder scans, unplayed maps) count as 0.
        cmp = (a.playCounts?.[window] ?? 0) - (b.playCounts?.[window] ?? 0);
      } else {
        cmp = a.starRating - b.starRating;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [
    songs,
    activeGenre,
    searchQuery,
    sortField,
    sortDirection,
    playFilter,
    statusFilter,
    starMin,
    starMax,
    lengthMin,
    lengthMax,
    bpmMin,
    bpmMax,
  ]);

  const clearRangeFilters = useCallback(() => {
    setStarMin('');
    setStarMax('');
    setLengthMin('');
    setLengthMax('');
    setBpmMin('');
    setBpmMax('');
  }, []);

  const selectedInViewCount = useMemo(
    () => filteredSongs.filter((s) => selectedIds.has(s.id)).length,
    [filteredSongs, selectedIds]
  );

  const allInViewSelected = filteredSongs.length > 0 && selectedInViewCount === filteredSongs.length;

  // A library read out of the user's own osu! install makes the loader buttons
  // clutter, so they collapse behind a link until another source is wanted.
  const hasDetectedOsuLibrary =
    songs.length > 0 &&
    (sourceInfo?.mode === 'realm' ||
      sourceInfo?.mode === 'folder' ||
      sourceInfo?.mode === 'autopull' ||
      sourceInfo?.mode === 'bridge');
  const showSourceButtons = !hasDetectedOsuLibrary || showSourceControls;

  const activeRangeCount = [starMin, starMax, lengthMin, lengthMax, bpmMin, bpmMax].filter(
    (value) => value.trim() !== ''
  ).length;

  const hasEstimatedStarRatings = useMemo(
    () => songs.some((song) => song.starRatingEstimated),
    [songs]
  );

  const hasActiveStarRange = parseRange(starMin) !== null || parseRange(starMax) !== null;

  // Only sets read from client.realm carry a realm ID, so only they can be written back.
  const realmPathForWrites = sourceInfo?.folderPath
    ? `${sourceInfo.folderPath.replace(/[\\/]+$/, '')}/client.realm`
    : null;

  const handleLoadSampleLibrary = useCallback(() => {
    setSongs(SAMPLE_SONGS);
    setDeletedHistory([]);
    setLastUndoBatch(null);
    setSelectedIds(new Set());
    setActiveGenre('All');
    setSearchQuery('');
    setSourceInfo({
      mode: 'sample',
      fileName: 'sample-library (20 beatmap sets)',
    });
    setFeedbackMessage('Loaded 20 sample osu! beatmap sets across Anime, Electronic, Rock, Pop, and Video Game.');
  }, []);

  const applyImportedJsonText = useCallback(
    (text: string, fileName: string, fileSizeBytes?: number, folderPath?: string) => {
      const parsed = JSON.parse(text);
      const rawList: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.beatmapSets)
          ? parsed.beatmapSets
          : [];

      const imported: BeatmapSet[] = rawList
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const tags = typeof item.tags === 'string' ? item.tags : '';
          return {
            id: typeof item.id === 'string' ? item.id : `json-${idx + 1}`,
            onlineId: typeof item.onlineId === 'number' ? item.onlineId : 100000 + idx,
            title: typeof item.title === 'string' ? item.title : 'Untitled',
            artist: typeof item.artist === 'string' ? item.artist : 'Unknown Artist',
            starRating: typeof item.starRating === 'number' ? item.starRating : 4.5,
            tags,
            difficulties: typeof item.difficulties === 'number' ? item.difficulties : 1,
            genre: classifyGenre(tags),
          };
        });

      setSongs(imported);
      setDeletedHistory([]);
      setLastUndoBatch(null);
      setSelectedIds(new Set());
      setActiveGenre('All');
      setSourceInfo({
        mode: 'json',
        fileName,
        fileSizeBytes,
        folderPath,
      });
      setFeedbackMessage(`Imported ${imported.length} beatmap sets from ${fileName}.`);
    },
    []
  );

  const handleFile = useCallback(
    async (file: File) => {
      try {
        if (file.name.toLowerCase().endsWith('.json')) {
          const text = await file.text();
          applyImportedJsonText(text, file.name, file.size);
          return;
        }

        const buffer = await file.arrayBuffer();
        const { songs: parsedSongs, info } = parseRealmBinaryBuffer(buffer, file.name);

        setSongs(parsedSongs);
        setDeletedHistory([]);
        setLastUndoBatch(null);
        setSelectedIds(new Set());
        setActiveGenre('All');
        setSourceInfo(info);
        setFeedbackMessage(info.note ?? `Loaded ${file.name}.`);
      } catch (err) {
        setFeedbackMessage(
          err instanceof Error ? `Failed to read file: ${err.message}` : 'Failed to read the selected file.'
        );
      }
    },
    [applyImportedJsonText]
  );

  const applyScannedLibrary = useCallback(
    (parsedSongs: BeatmapSet[], info: ScanSourceInfo) => {
      setSongs(parsedSongs);
      setDeletedHistory([]);
      setLastUndoBatch(null);
      setSelectedIds(new Set());
      setActiveGenre('All');
      setShowSourceControls(false);
      setSourceInfo(info);
      setFeedbackMessage(info.note ?? `Pulled ${parsedSongs.length} beatmap sets.`);
    },
    []
  );

  const customBridgeFolderRef = useRef(customBridgeFolder);
  customBridgeFolderRef.current = customBridgeFolder;

  const pullFromWindowsBridge = useCallback(
    async (folderOverride?: string): Promise<boolean> => {
      const folderParam = (folderOverride ?? customBridgeFolderRef.current).trim();
      const query = folderParam ? `?folder=${encodeURIComponent(folderParam)}` : '';
      try {
        const statusRes = await fetch(`${WINDOWS_BRIDGE_URL}/status${query}`, {
          signal: AbortSignal.timeout(4500),
        });
        if (!statusRes.ok) {
          setBridgeError(`Bridge responded with HTTP ${statusRes.status}.`);
          return false;
        }
        const statusData = (await statusRes.json()) as {
          ok?: boolean;
          osuRunning?: boolean;
          folderFound?: boolean;
          folderPath?: string;
          checkedPaths?: string[];
        };
        setBridgeStatus({
          connected: Boolean(statusData.ok),
          osuRunning: Boolean(statusData.osuRunning),
          folderFound: Boolean(statusData.folderFound),
          folderPath: statusData.folderPath,
          checkedPaths: statusData.checkedPaths,
        });

        if (!statusData.folderFound) {
          setBridgeError(
            `Bridge connected${statusData.osuRunning ? ' (osu!.exe is running)' : ''}, but client.realm was not found in ${statusData.folderPath || 'default folders'}. Paste your osu!lazer data folder path below.`
          );
          return false;
        }

        const realmRes = await fetch(`${WINDOWS_BRIDGE_URL}/realm${query}`, {
          signal: AbortSignal.timeout(45000),
        });
        if (!realmRes.ok) {
          setBridgeError(`Bridge failed to read client.realm (HTTP ${realmRes.status}).`);
          return false;
        }

        const buf = await realmRes.arrayBuffer();
        const rawHdrFolder = realmRes.headers.get('X-Osu-Folder');
        let decodedHdrFolder = '';
        if (rawHdrFolder) {
          try {
            decodedHdrFolder = decodeURIComponent(rawHdrFolder);
          } catch {
            decodedHdrFolder = rawHdrFolder;
          }
        }
        const folderPath =
          statusData.folderPath || decodedHdrFolder || '%AppData%\\osu';
        const osuRunning =
          realmRes.headers.get('X-Osu-Running') === 'true' || Boolean(statusData.osuRunning);

        const { songs: parsedSongs, info } = parseRealmBinaryBuffer(buf, 'client.realm', folderPath);
        const updatedInfo: ScanSourceInfo = {
          ...info,
          mode: 'bridge',
          folderPath,
          osuRunning,
          note: `${osuRunning ? 'osu!lazer detected open · ' : ''}Auto-pulled ${parsedSongs.length} beatmap sets from ${folderPath}.`,
        };
        setBridgeError(null);
        applyScannedLibrary(parsedSongs, updatedInfo);
        try {
          window.localStorage.setItem('lsm_windows_bridge_v1', '1');
        } catch {
          // Ignore storage error
        }
        return true;
      } catch (err) {
        setBridgeStatus((prev) => (prev ? { ...prev, connected: false } : null));
        if (isInIframe) {
          setBridgeError(
            'Blocked inside embedded preview frame — click "Open Standalone Tab" above so Chrome/Edge allows connecting to http://127.0.0.1:37215.'
          );
        } else if (err instanceof Error && err.name === 'TimeoutError') {
          setBridgeError('Timed out waiting for http://127.0.0.1:37215. Make sure lsm-osu-bridge.bat is open.');
        } else {
          setBridgeError(
            'Cannot reach http://127.0.0.1:37215. Make sure lsm-osu-bridge.bat is running and click Allow if your browser asks for Local Network Access.'
          );
        }
        return false;
      }
    },
    [applyScannedLibrary, isInIframe]
  );

  // Auto-pull on app launch: check host local osu!lazer path, Windows bridge (if previously enabled), or saved IndexedDB folder handle
  useEffect(() => {
    let cancelled = false;
    const autoPullOnStartup = async () => {
      try {
        const res = await fetch('/api/local-osu/auto-pull');
        if (!cancelled && res.ok) {
          const data = (await res.json()) as {
            found?: boolean;
            songs?: BeatmapSet[];
            info?: ScanSourceInfo;
          };
          if (data.found && Array.isArray(data.songs) && data.songs.length > 0 && data.info) {
            applyScannedLibrary(data.songs, data.info);
            return;
          }
        }
      } catch {
        // Ignore if backend auto-pull is unavailable
      }

      let bridgeEnabled = false;
      try {
        bridgeEnabled = window.localStorage.getItem('lsm_windows_bridge_v1') === '1';
      } catch {
        bridgeEnabled = false;
      }

      if (bridgeEnabled && !cancelled) {
        const pulled = await pullFromWindowsBridge();
        if (pulled || cancelled) return;
      }

      const handle = await loadLinkedDirectoryHandle();
      if (cancelled || !handle) return;

      setLinkedFolderName(handle.name);
      try {
        const perm = handle.queryPermission
          ? await handle.queryPermission({ mode: 'read' })
          : 'prompt';
        if (perm === 'granted') {
          setIsAutoPulling(true);
          const { songs: parsedSongs, info } = await scanDirectoryHandle(handle);
          if (!cancelled) {
            setLinkedNeedsPermission(false);
            if (parsedSongs.length > 0 || !info.note?.includes('no beatmaps')) {
              applyScannedLibrary(parsedSongs, info);
            }
          }
        } else if (!cancelled) {
          setLinkedNeedsPermission(true);
        }
      } catch {
        if (!cancelled) setLinkedNeedsPermission(true);
      } finally {
        if (!cancelled) setIsAutoPulling(false);
      }
    };

    void autoPullOnStartup();
    return () => {
      cancelled = true;
    };
  }, [applyScannedLibrary, pullFromWindowsBridge]);

  // Re-sync automatically when returning focus from osu!lazer if a folder handle, Electron autopull, or bridge is active
  useEffect(() => {
    const handleFocus = async () => {
      if (isAutoPulling) return;
      if (isElectronApp && sourceInfo?.mode === 'autopull') {
        try {
          const res = await window.lsmDesktop!.autoPullOsu(sourceInfo.folderPath);
          if (res.found && Array.isArray(res.songs) && res.info) {
            setSongs(res.songs);
            setSourceInfo(res.info);
          }
        } catch {
          // Ignore focus re-sync failure
        }
        return;
      }
      if (sourceInfo?.mode === 'bridge') {
        await pullFromWindowsBridge();
        return;
      }
      const handle = await loadLinkedDirectoryHandle();
      if (!handle) return;
      try {
        const perm = handle.queryPermission
          ? await handle.queryPermission({ mode: 'read' })
          : 'denied';
        if (perm === 'granted') {
          const { songs: parsedSongs, info } = await scanDirectoryHandle(handle);
          if (parsedSongs.length > 0) {
            setSongs(parsedSongs);
            setSourceInfo(info);
          }
        }
      } catch {
        // Ignore focus re-sync failure
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [isAutoPulling, isElectronApp, pullFromWindowsBridge, sourceInfo?.folderPath, sourceInfo?.mode]);

  // Live poll Windows auto-detect bridge while the setup modal is open
  useEffect(() => {
    if (!showAutoDetectModal) return;
    let active = true;
    const checkBridge = async () => {
      if (!active) return;
      const pulled = await pullFromWindowsBridge();
      if (pulled && active) {
        setShowAutoDetectModal(false);
      }
    };
    void checkBridge();
    const id = window.setInterval(() => {
      void checkBridge();
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [pullFromWindowsBridge, showAutoDetectModal]);

  const handleFolderFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      const firstRelPath = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const folderName = firstRelPath.includes('/') ? firstRelPath.split('/')[0] : 'osu';

      setIsAutoPulling(true);
      try {
        const { songs: parsedSongs, info } = await scanFileListForOsuLibrary(files, folderName);
        applyScannedLibrary(parsedSongs, info);
      } catch {
        setFeedbackMessage('Failed to scan the selected osu! folder.');
      } finally {
        setIsAutoPulling(false);
      }
    },
    [applyScannedLibrary]
  );

  const handleSelectRealmFile = useCallback(async () => {
    if (window.lsmDesktop?.isElectron) {
      setIsAutoPulling(true);
      try {
        const picked = await window.lsmDesktop.pickRealmFile(sourceInfo?.folderPath);
        if (picked.canceled) return;
        if (picked.kind === 'json' && picked.content && picked.fileName) {
          applyImportedJsonText(picked.content, picked.fileName, picked.content.length, picked.folderPath);
          return;
        }
        if (picked.kind === 'parsed' && Array.isArray(picked.songs) && picked.info) {
          applyScannedLibrary(picked.songs, picked.info);
          return;
        }
        if (picked.kind === 'buffer' && picked.buffer && picked.fileName) {
          const copy = new Uint8Array(picked.buffer.byteLength);
          copy.set(picked.buffer);
          const { songs: parsedSongs, info } = parseRealmBinaryBuffer(
            copy.buffer,
            picked.fileName,
            picked.folderPath
          );
          applyScannedLibrary(parsedSongs, info);
          return;
        }
      } catch {
        setFeedbackMessage('Failed to open the selected file.');
      } finally {
        setIsAutoPulling(false);
      }
      return;
    }
    fileInputRef.current?.click();
  }, [applyImportedJsonText, applyScannedLibrary, sourceInfo?.folderPath]);

  const handleAutoPullFromSystem = useCallback(async () => {
    setIsAutoPulling(true);
    try {
      // 0. If running inside the Electron desktop app, use native folder picker directly if requested or auto-pull first
      if (window.lsmDesktop?.isElectron) {
        const picked = await window.lsmDesktop.pickOsuFolder(sourceInfo?.folderPath);
        if (!picked.canceled && Array.isArray(picked.songs) && picked.info) {
          applyScannedLibrary(picked.songs, picked.info);
        }
        setIsAutoPulling(false);
        return;
      }

      // 1. Try host filesystem auto-detect (works immediately when running LSM locally on your PC)
      try {
        const res = await fetch('/api/local-osu/auto-pull');
        if (res.ok) {
          const data = (await res.json()) as {
            found?: boolean;
            songs?: BeatmapSet[];
            info?: ScanSourceInfo;
          };
          if (data.found && Array.isArray(data.songs) && data.info) {
            applyScannedLibrary(data.songs, data.info);
            setIsAutoPulling(false);
            return;
          }
        }
      } catch {
        // Fall through
      }

      // 2. Try Windows loopback bridge if running on user's PC
      const pulledFromBridge = await pullFromWindowsBridge();
      if (pulledFromBridge) {
        setIsAutoPulling(false);
        return;
      }

      // 3. If user already linked a folder handle in IndexedDB, request permission & re-scan
      const savedHandle = await loadLinkedDirectoryHandle();
      if (savedHandle) {
        try {
          const currentPerm = savedHandle.queryPermission
            ? await savedHandle.queryPermission({ mode: 'read' })
            : 'prompt';
          const finalPerm =
            currentPerm === 'granted'
              ? 'granted'
              : savedHandle.requestPermission
                ? await savedHandle.requestPermission({ mode: 'read' })
                : 'denied';
          if (finalPerm === 'granted') {
            setLinkedFolderName(savedHandle.name);
            setLinkedNeedsPermission(false);
            const { songs: parsedSongs, info } = await scanDirectoryHandle(savedHandle);
            applyScannedLibrary(parsedSongs, info);
            setIsAutoPulling(false);
            return;
          }
        } catch {
          // Saved handle expired or denied; open a fresh picker
        }
      }

      // 4. Try modern File System Access API (persists handle when not inside cross-origin iframe)
      const pickerWindow = window as Window & {
        showDirectoryPicker?: (opts?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<unknown>;
      };
      if (typeof pickerWindow.showDirectoryPicker === 'function') {
        try {
          const handle = (await pickerWindow.showDirectoryPicker({
            id: 'osu-lazer-data',
            mode: 'read',
          })) as Parameters<typeof scanDirectoryHandle>[0];
          await saveLinkedDirectoryHandle(handle);
          setLinkedFolderName(handle.name);
          setLinkedNeedsPermission(false);
          const { songs: parsedSongs, info } = await scanDirectoryHandle(handle);
          applyScannedLibrary(parsedSongs, info);
          setIsAutoPulling(false);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            setIsAutoPulling(false);
            return;
          }
          // SecurityError (cross-origin iframe) or unsupported -> fall back to webkitdirectory input
        }
      }

      // 5. Universal fallback: <input webkitdirectory> works inside iframes & all browsers
      setIsAutoPulling(false);
      folderInputRef.current?.click();
    } catch {
      setIsAutoPulling(false);
      folderInputRef.current?.click();
    }
  }, [applyScannedLibrary, pullFromWindowsBridge, sourceInfo?.folderPath]);

  const handleAutoDetectOpenOsu = useCallback(async (customPath?: string) => {
    setIsAutoPulling(true);
    try {
      // Try host OS + native Electron backend first. customPath pins the lookup
      // to one folder, which is how a restored realm is reloaded from its own
      // directory instead of whatever auto-detection happens to find first.
      try {
        const res = await fetch(
          '/api/local-osu/auto-pull',
          customPath
            ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ customPath }),
              }
            : undefined
        );
        if (res.ok) {
          const data = (await res.json()) as {
            found?: boolean;
            songs?: BeatmapSet[];
            info?: ScanSourceInfo;
          };
          if (data.found && Array.isArray(data.songs) && data.info) {
            applyScannedLibrary(data.songs, data.info);
            setIsAutoPulling(false);
            return;
          }
        }
        if (customPath) {
          setFeedbackMessage(`Could not reload client.realm from ${customPath}.`);
          setIsAutoPulling(false);
          return;
        }
      } catch {
        // Ignore
      }

      // In Electron desktop app, fall back directly to the native folder picker instead of the browser .bat modal
      if (!customPath && window.lsmDesktop?.isElectron) {
        const picked = await window.lsmDesktop.pickOsuFolder();
        if (!picked.canceled && Array.isArray(picked.songs) && picked.info) {
          applyScannedLibrary(picked.songs, picked.info);
        }
        setIsAutoPulling(false);
        return;
      }

      const pulled = customPath ? false : await pullFromWindowsBridge();
      if (pulled) {
        setIsAutoPulling(false);
        return;
      }

      if (customPath) {
        setFeedbackMessage(`Could not reload client.realm from ${customPath}.`);
        setIsAutoPulling(false);
        return;
      }

      setBridgeStatus(null);
      setIsAutoPulling(false);
      setShowAutoDetectModal(true);
    } catch {
      setIsAutoPulling(false);
      setShowAutoDetectModal(true);
    }
  }, [applyScannedLibrary, pullFromWindowsBridge]);

  const handleDownloadBridgeBat = useCallback(() => {
    const content = generateWindowsAutoDetectBat();
    const blob = new Blob([content], { type: 'application/bat' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lsm-osu-bridge.bat';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleUnlinkFolder = useCallback(async () => {
    await clearLinkedDirectoryHandle();
    setLinkedFolderName(null);
    setLinkedNeedsPermission(false);
    setFeedbackMessage('Unlinked saved osu! folder handle.');
  }, []);

  const handleCopyDefaultPath = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(osPathInfo.defaultPath);
      setCopiedOsuPath(true);
      window.setTimeout(() => setCopiedOsuPath(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }, [osPathInfo.defaultPath]);

  const handleCopyRealmFilePath = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(defaultRealmFilePath);
      setCopiedRealmPath(true);
      window.setTimeout(() => setCopiedRealmPath(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }, [defaultRealmFilePath]);

  const handleDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);

      // Support dropping an entire osu!lazer folder via DataTransferItem.webkitGetAsEntry
      const items = Array.from(e.dataTransfer.items || []);
      const entries = items
        .map((item) => (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.())
        .filter((entry): entry is FileSystemEntry => Boolean(entry));

      if (entries.some((entry) => entry.isDirectory)) {
        setIsAutoPulling(true);
        try {
          const collectedFiles: File[] = [];
          const walkEntry = async (entry: FileSystemEntry, depth = 0): Promise<void> => {
            if (depth > 4 || collectedFiles.length >= 3500) return;
            if (entry.isFile) {
              const fileEntry = entry as FileSystemFileEntry;
              const file = await new Promise<File>((resolve, reject) =>
                fileEntry.file(resolve, reject)
              );
              collectedFiles.push(file);
            } else if (entry.isDirectory) {
              const dirEntry = entry as FileSystemDirectoryEntry;
              const reader = dirEntry.createReader();
              const readBatch = () =>
                new Promise<FileSystemEntry[]>((resolve, reject) =>
                  reader.readEntries(resolve, reject)
                );
              let batch = await readBatch();
              while (batch.length > 0 && collectedFiles.length < 3500) {
                for (const child of batch) {
                  await walkEntry(child, depth + 1);
                }
                batch = await readBatch();
              }
            }
          };

          for (const entry of entries) {
            await walkEntry(entry);
          }
          const dirName = entries.find((en) => en.isDirectory)?.name || 'osu';
          const { songs: parsedSongs, info } = await scanFileListForOsuLibrary(collectedFiles, dirName);
          applyScannedLibrary(parsedSongs, info);
        } catch {
          setFeedbackMessage('Failed to read the dropped osu! folder.');
        } finally {
          setIsAutoPulling(false);
        }
        return;
      }

      const file = e.dataTransfer.files?.[0];
      if (file) void handleFile(file);
    },
    [applyScannedLibrary, handleFile]
  );

  const toggleSelectOne = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!isDragSelecting) return;

    const endDragSelect = () => {
      setIsDragSelecting(false);
      dragStartIndexRef.current = null;
    };

    window.addEventListener('pointerup', endDragSelect);
    window.addEventListener('pointercancel', endDragSelect);
    return () => {
      window.removeEventListener('pointerup', endDragSelect);
      window.removeEventListener('pointercancel', endDragSelect);
    };
  }, [isDragSelecting]);

  const handleRowPointerDown = useCallback(
    (index: number, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const targetSong = filteredSongs[index];
      if (!targetSong) return;

      e.preventDefault();
      const snapshot = new Set(selectedIds);
      const mode: 'select' | 'deselect' = snapshot.has(targetSong.id) ? 'deselect' : 'select';

      preDragSelectedRef.current = snapshot;
      dragStartIndexRef.current = index;
      dragModeRef.current = mode;
      setIsDragSelecting(true);

      const next = new Set(snapshot);
      if (mode === 'select') {
        next.add(targetSong.id);
      } else {
        next.delete(targetSong.id);
      }
      setSelectedIds(next);
    },
    [filteredSongs, selectedIds]
  );

  const handleRowPointerEnter = useCallback(
    (hoverIndex: number) => {
      const startIndex = dragStartIndexRef.current;
      if (!isDragSelecting || startIndex === null) return;

      const next = new Set(preDragSelectedRef.current);
      const from = Math.min(startIndex, hoverIndex);
      const to = Math.max(startIndex, hoverIndex);

      for (let i = from; i <= to; i++) {
        const song = filteredSongs[i];
        if (!song) continue;
        if (dragModeRef.current === 'select') {
          next.add(song.id);
        } else {
          next.delete(song.id);
        }
      }

      setSelectedIds(next);
    },
    [filteredSongs, isDragSelecting]
  );

  const handleSelectAllInView = useCallback(() => {
    // Toggling the whole view re-renders every row; running it as a transition
    // lets the browser keep painting (and the click stay responsive) while the
    // checkboxes fill in, instead of freezing for about a second.
    startTransition(() => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (allInViewSelected) {
          for (const song of filteredSongs) {
            next.delete(song.id);
          }
        } else {
          for (const song of filteredSongs) {
            next.add(song.id);
          }
        }
        return next;
      });
    });
  }, [allInViewSelected, filteredSongs]);

  const handleClearSelection = useCallback(() => {
    startTransition(() => setSelectedIds(new Set()));
  }, []);

  const songsToDelete = useMemo(
    () => songs.filter((s) => selectedIds.has(s.id)),
    [songs, selectedIds]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (songsToDelete.length === 0) return;

    const deleteSet = new Set(songsToDelete.map((s) => s.id));
    const realmIds = songsToDelete.map((s) => s.realmId);
    const folderPath = sourceInfo?.folderPath;
    // Only sets read from client.realm carry a realmId; bridge scans, folder
    // scans and JSON imports cannot be written back to it.
    const realmPath =
      folderPath && songsToDelete.every((s) => Boolean(s.realmId))
        ? `${folderPath.replace(/[\\/]+$/, '')}/client.realm`
        : null;

    // Applies the removal to the in-app list. Undo is only offered when nothing
    // was written to client.realm, because a written delete cannot be reverted here.
    const removeFromLibrary = (realmWritten: boolean) => {
      setSongs((prev) => prev.filter((s) => !deleteSet.has(s.id)));
      setDeletedHistory((prev) => [
        ...prev,
        ...songsToDelete.map((set) => ({ set, realmWritten })),
      ]);
      setLastUndoBatch(realmWritten ? null : songsToDelete);
      setSelectedIds(new Set());
      setShowDeleteModal(false);
    };

    if (realmPath) {
      let updated = 0;
      try {
        const resp = await fetch('/api/local-osu/realm/delete-sets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ realmPath, realmIds }),
        });
        const data = await resp.json();
        if (!resp.ok || data.error) {
          setFeedbackMessage(
            `Could not delete from client.realm: ${data.error || 'Close osu!lazer and try again.'}`
          );
          setShowDeleteModal(false);
          return;
        }
        updated = typeof data.updated === 'number' ? data.updated : 0;
      } catch (err: any) {
        setFeedbackMessage(`Failed to update client.realm: ${err?.message || 'Unknown error'}`);
        setShowDeleteModal(false);
        return;
      }

      if (updated > 0 && updated < songsToDelete.length) {
        // Partly written, so the list on screen no longer matches the realm.
        setLastUndoBatch(null);
        setShowDeleteModal(false);
        setFeedbackMessage(
          `Only ${updated} of ${songsToDelete.length} selected set(s) were marked deleted in client.realm. Re-run Auto-Pull to resync your library.`
        );
        return;
      }

      if (updated > 0) {
        // Written to client.realm, so this is permanent and cannot be undone here.
        removeFromLibrary(true);
        setFeedbackMessage(
          `Deleted ${updated} beatmap set(s) from client.realm (backup saved as client.realm.bak).`
        );
        return;
      }
    }

    // Nothing reached client.realm, so this is a view-only removal.
    removeFromLibrary(false);
    setFeedbackMessage(
      `Removed ${songsToDelete.length} beatmap set(s) from this view only — nothing was written to client.realm.`
    );
  }, [songsToDelete, sourceInfo]);

  const handleUndoLastDelete = useCallback(() => {
    if (!lastUndoBatch || lastUndoBatch.length === 0) return;
    const restoredIds = new Set(lastUndoBatch.map((s) => s.id));
    setSongs((prev) => [...lastUndoBatch, ...prev]);
    setDeletedHistory((prev) => prev.filter((entry) => !restoredIds.has(entry.set.id)));
    setFeedbackMessage(`Restored ${lastUndoBatch.length} beatmap set(s).`);
    setLastUndoBatch(null);
  }, [lastUndoBatch]);

  const existingOnlineIds = useMemo(
    () => new Set(songs.map((s) => s.onlineId).filter((id): id is number => typeof id === 'number' && id > 0)),
    [songs]
  );

  const existingSongKeys = useMemo(
    () =>
      new Set(
        songs.map(
          (s) => `${(s.title || '').trim().toLowerCase()}::${(s.artist || '').trim().toLowerCase()}`
        )
      ),
    [songs]
  );

  const handleAddBeatmap = useCallback((beatmap: BeatmapSet) => {
    setSongs((prev) => {
      if (prev.some((s) => s.onlineId === beatmap.onlineId)) return prev;
      return [beatmap, ...prev];
    });
    setSourceInfo((prev) =>
      prev ?? {
        mode: 'downloader',
        fileName: 'Beatmap Listing downloads',
      }
    );
    setFeedbackMessage(`Downloaded "${beatmap.title}" by ${beatmap.artist} into My Library.`);
  }, []);

  const handleAddMultipleBeatmaps = useCallback((beatmaps: BeatmapSet[]) => {
    let addedCount = 0;
    setSongs((prev) => {
      const existing = new Set(prev.map((s) => s.onlineId));
      const fresh = beatmaps.filter((b) => !existing.has(b.onlineId));
      addedCount = fresh.length;
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev];
    });
    if (addedCount > 0) {
      setSourceInfo((prev) =>
        prev ?? {
          mode: 'downloader',
          fileName: 'Beatmap Listing downloads',
        }
      );
      setFeedbackMessage(`Added ${addedCount} beatmap set(s) from Beatmap Listing into My Library.`);
    }
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text-strong)] flex flex-col">
      {/* Top Workspace Bar */}
      <header className="h-16 px-6 border-b border-white/[0.08] bg-[#13101B] flex items-center justify-between gap-8 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[var(--accent)] to-[#6B21A8] flex items-center justify-center shrink-0">
            <Database className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            <span className="hidden sm:inline">Lazer Song Manager</span>
            <span className="sm:hidden">LSM</span>
          </span>
          {availableUpdate && (
            <button
              type="button"
              onClick={async () => {
                if (updateCountdown !== null) return;
                const lsm = window.lsmDesktop as any;
                if (!lsm?.installUpdate) return;
                try {
                  setUpdateCountdown(5);
                  let remaining = 5;
                  const timer = window.setInterval(async () => {
                    remaining -= 1;
                    if (remaining <= 0) {
                      window.clearInterval(timer);
                      try {
                        await lsm.installUpdate(
                          availableUpdate.downloadUrl,
                          availableUpdate.fileName
                        );
                      } catch (err: any) {
                        setUpdateCountdown(null);
                        setFeedbackMessage(
                          `Update failed: ${err?.message || 'Could not download the update.'}`
                        );
                      }
                    } else {
                      setUpdateCountdown(remaining);
                    }
                  }, 1000);
                } catch (err: any) {
                  setUpdateCountdown(null);
                  setFeedbackMessage(`Update failed: ${err?.message || 'Could not start the update.'}`);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-[var(--accent)]/35 text-[var(--accent-soft)] transition-colors shrink-0"
              title={`Update available: v${availableUpdate.latestVersion} (you have v${availableUpdate.currentVersion})`}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Update v{availableUpdate.latestVersion}
            </button>
          )}
          <ThemePicker />
        </div>

        {/* Navigation Tabs */}
        <nav aria-label="Primary workspace tabs" className="flex items-center gap-6 h-full">
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`relative h-full inline-flex items-center gap-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'library' ? 'text-white' : 'text-[var(--text-muted)] hover:text-white'
            }`}
          >
            <span>My Library</span>
            {songs.length > 0 && (
              <span className="font-mono tabular-nums text-xs text-[var(--accent-soft)]">{songs.length}</span>
            )}
            {activeTab === 'library' && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('downloader')}
            className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'downloader' ? 'text-white' : 'text-[var(--text-muted)] hover:text-white'
            }`}
          >
            Beatmap Listing
            {activeTab === 'downloader' && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'profile' ? 'text-white' : 'text-[var(--text-muted)] hover:text-white'
            }`}
          >
            Profile Stats
            {activeTab === 'profile' && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'status' ? 'text-white' : 'text-[var(--text-muted)] hover:text-white'
            }`}
          >
            Server Status
            {activeTab === 'status' && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)]" />
            )}
          </button>
        </nav>
      </header>

      {/* Main Workspace: Library, Beatmap Listing, Profile Stats, or Server Status */}
      {activeTab === 'downloader' ? (
        <BeatmapDownloader
          existingOnlineIds={existingOnlineIds}
          existingSongKeys={existingSongKeys}
          onAddBeatmap={handleAddBeatmap}
          onAddMultipleBeatmaps={handleAddMultipleBeatmaps}
          onSwitchToLibrary={() => setActiveTab('library')}
        />
      ) : activeTab === 'profile' ? (
        <ProfileStats
          songs={songs}
          deletedCount={deletedHistory.length}
          onLoadSampleLibrary={() => {
            handleLoadSampleLibrary();
            setActiveTab('library');
          }}
          onSwitchTab={(tab) => setActiveTab(tab)}
        />
      ) : activeTab === 'status' ? (
        <ServerStatus />
      ) : (
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Left Sidebar */}
        <aside className="w-full lg:w-68 shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[var(--surface)] p-5 flex flex-col gap-6">
          {/* Compact File Loader & Auto-Pull Controls */}
          <div className="flex flex-col gap-2.5">
            <span className="text-xs font-medium text-[var(--text-muted)]">Library Source</span>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = '';
              }}
            />
            <input
              ref={(el) => {
                folderInputRef.current = el;
                if (el) {
                  el.setAttribute('webkitdirectory', '');
                  el.setAttribute('directory', '');
                }
              }}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleFolderFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            {showSourceButtons && (
              <>
            <button
              type="button"
              disabled={isAutoPulling}
              onClick={() => void handleAutoDetectOpenOsu()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold whitespace-nowrap bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--bg)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              {isAutoPulling ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Detecting Open osu!...
                </>
              ) : (
                <>
                  <Radio className="w-4 h-4" aria-hidden="true" />
                  Auto-Detect Open osu!
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleSelectRealmFile()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] text-white transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <FolderOpen className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              Select client.realm File
            </button>
            <button
              type="button"
              disabled={isAutoPulling}
              onClick={() => void handleAutoPullFromSystem()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] disabled:opacity-60 text-white transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <FolderSync className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              {linkedFolderName ? `Sync ${linkedFolderName}` : 'Select osu! Folder'}
            </button>
              </>
            )}
            {hasDetectedOsuLibrary && (
              <button
                type="button"
                onClick={() => setShowSourceControls((open) => !open)}
                className="self-start inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-subtle)] hover:text-[var(--accent-soft)] transition-colors"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                {showSourceControls ? 'Hide library options' : 'Change library source'}
              </button>
            )}
            {isElectronApp && (
              <button
                type="button"
                onClick={() => void window.lsmDesktop?.openOsuFolder(sourceInfo?.folderPath)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-white/[0.08] text-[var(--text-muted)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-soft)]" aria-hidden="true" />
                Open osu! Folder in Explorer
              </button>
            )}

            {realmPathForWrites && (
              <button
                type="button"
                onClick={() => setShowBackups(true)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-white/[0.08] text-[var(--text)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <Database className="w-3.5 h-3.5 text-[var(--accent-soft)]" aria-hidden="true" />
                Backups &amp; Restore
              </button>
            )}

            {/* Windows / OS Hidden AppData Helper (browser mode only) */}
            {!isElectronApp && showSourceButtons && (
              <div className="pt-2 border-t border-white/[0.06] space-y-1.5 text-[11px] text-[var(--text-muted)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[var(--text-muted)]" title={defaultRealmFilePath}>
                    {defaultRealmFilePath}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyRealmFilePath()}
                    title="Copy full client.realm path to paste into File name box"
                    className="inline-flex items-center gap-1 text-[var(--accent-soft)] hover:text-[var(--accent-soft)] shrink-0 font-medium"
                  >
                    {copiedRealmPath ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedRealmPath ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="leading-snug text-[var(--text-subtle)]">
                  On Windows, <span className="text-[var(--text-muted)]">AppData</span> is hidden—copy this path, click <span className="text-[var(--text-muted)]">Select client.realm File</span>, and paste it into the File name box.
                </p>
              </div>
            )}
            {linkedFolderName && (
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span className="truncate">Linked: {linkedFolderName}</span>
                <button
                  type="button"
                  onClick={() => void handleUnlinkFolder()}
                  className="text-[var(--text-subtle)] hover:text-white shrink-0"
                >
                  Unlink
                </button>
              </div>
            )}
          </div>

          {/* Genre Filters */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[var(--text-muted)] mb-1">Filter by Genre</span>
            <nav aria-label="Genre filter" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-1">
              {GENRE_BUTTONS.map((genre) => {
                const isActive = activeGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setActiveGenre(genre)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                      isActive
                        ? 'bg-[var(--surface-active)] text-white border border-[var(--accent)]/50'
                        : 'text-[var(--text-muted)] hover:bg-white/[0.04] hover:text-white border border-transparent'
                    }`}
                  >
                    <span className="truncate">{genre}</span>
                    <span
                      className={`font-mono tabular-nums text-xs ${
                        isActive ? 'text-[var(--accent-soft)]' : 'text-[var(--text-subtle)]'
                      }`}
                    >
                      {genreCounts[genre]}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Numeric Range Filters */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-muted)]">Range Filters</span>
              {activeRangeCount > 0 && (
                <button
                  type="button"
                  onClick={clearRangeFilters}
                  className="text-[11px] font-medium text-[var(--text-subtle)] hover:text-[var(--accent-soft)] transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
            <RangeRow
              label="Stars"
              unit="★"
              min={starMin}
              max={starMax}
              setMin={setStarMin}
              setMax={setStarMax}
              step={0.25}
              minPlaceholder="0"
              maxPlaceholder="10"
            />
            <RangeRow
              label="Length"
              unit="min"
              min={lengthMin}
              max={lengthMax}
              setMin={setLengthMin}
              setMax={setLengthMax}
              step={0.5}
              minPlaceholder="1"
              maxPlaceholder="10"
            />
            <RangeRow
              label="BPM"
              unit="bpm"
              min={bpmMin}
              max={bpmMax}
              setMin={setBpmMin}
              setMax={setBpmMax}
              step={1}
              minPlaceholder="120"
              maxPlaceholder="220"
            />
            {hasEstimatedStarRatings && (
              <p className="text-[11px] leading-snug text-[var(--text-subtle)]">
                A ★ marked ~ is estimated from the map files, not real difficulty.
              </p>
            )}
          </div>

          {/* Quiet Summary Metrics (no boxes or pills) */}
          <div className="pt-4 border-t border-white/[0.08] flex flex-col gap-2 text-xs text-[var(--text-muted)]">
            <div className="flex items-center justify-between">
              <span>Total beatmap sets</span>
              <span className="font-mono tabular-nums text-[var(--text)]">{songs.length}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Visible in view</span>
              <span className="font-mono tabular-nums text-[var(--text)]">{filteredSongs.length}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Selected</span>
              <span className="font-mono tabular-nums text-[var(--accent-soft)]">{selectedIds.size}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Removed this session</span>
              <span className="font-mono tabular-nums text-[var(--text)]">{deletedHistory.length}</span>
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 flex flex-col p-6 gap-4">
          {/* Feedback Banner */}
          {feedbackMessage && (
            <div className="px-4 py-2.5 rounded-lg bg-[#1C1629] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--text-muted)]">
              <span className="min-w-0">{feedbackMessage}</span>
              <div className="flex items-center gap-3 shrink-0">
                {lastUndoBatch && lastUndoBatch.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoLastDelete}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-soft)] hover:text-[var(--accent-soft)] whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Undo Delete
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFeedbackMessage(null)}
                  aria-label="Dismiss notification"
                  className="text-[var(--text-subtle)] hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Linked Folder One-Click Sync Prompt */}
          {linkedNeedsPermission && linkedFolderName && (
            <div className="px-4 py-3 rounded-xl bg-[#221433] border border-[var(--accent)]/40 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-[var(--text-strong)]">
                Previously linked osu! folder <strong className="font-mono text-white">{linkedFolderName}</strong> is ready to sync.
              </span>
              <button
                type="button"
                disabled={isAutoPulling}
                onClick={() => void handleAutoPullFromSystem()}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg)] whitespace-nowrap transition-colors"
              >
                <FolderSync className="w-3.5 h-3.5" aria-hidden="true" />
                Sync Songs Now
              </button>
            </div>
          )}

          {/* Drag-and-Drop Zone (prominent when empty, compact drop bar when populated) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-xl border border-dashed transition-colors ${
              isDragging
                ? 'border-[var(--accent)] bg-[#2D173D]/70'
                : 'border-white/[0.14] bg-[#15111E]'
            } ${songs.length === 0 ? 'p-10 flex flex-col items-center justify-center text-center gap-5 my-auto' : 'px-4 py-3 flex flex-wrap items-center justify-between gap-3'}`}
          >
            {songs.length === 0 ? (
              <>
                <div className="w-12 h-12 rounded-xl bg-[var(--surface-3)] border border-[var(--accent)]/30 flex items-center justify-center">
                  <FileUp className="w-6 h-6 text-[var(--accent)]" aria-hidden="true" />
                </div>
                <div className="max-w-xl space-y-1.5">
                  <h1 className="font-display text-2xl font-bold text-white text-balance">
                    Select or drop your osu!lazer client.realm file
                  </h1>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                    Load <span className="font-mono text-[var(--text)]">client.realm</span> directly, select your osu! data folder, or drop either onto this zone.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isAutoPulling}
                    onClick={() => void handleAutoDetectOpenOsu()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--bg)] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    {isAutoPulling ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        Detecting Open osu!...
                      </>
                    ) : (
                      <>
                        <Radio className="w-4 h-4" aria-hidden="true" />
                        Auto-Detect Open osu!
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSelectRealmFile()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#2A1D40] hover:bg-[#362552] border border-white/[0.12] text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    <FolderOpen className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                    Select client.realm File
                  </button>
                  <button
                    type="button"
                    disabled={isAutoPulling}
                    onClick={() => void handleAutoPullFromSystem()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] disabled:opacity-60 text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    <FolderSync className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                    Select osu! Folder
                  </button>
                </div>

                {/* Windows Hidden AppData Guidance Box (browser mode only) */}
                {!isElectronApp && (
                  <div className="w-full max-w-xl rounded-xl bg-[#110D19] border border-white/[0.08] p-4 text-left space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        Can&apos;t see <span className="font-mono text-[var(--accent-soft)]">AppData</span> or <span className="font-mono text-[var(--accent-soft)]">client.realm</span> on Windows?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyRealmFilePath()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#26183A] hover:bg-[#34214F] border border-[var(--accent)]/35 text-xs font-medium text-[var(--accent-soft)] transition-colors"
                        >
                          {copiedRealmPath ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedRealmPath ? 'Copied!' : `Copy ${defaultRealmFilePath}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyDefaultPath()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] text-xs text-[var(--text-muted)] transition-colors"
                        >
                          {copiedOsuPath ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedOsuPath ? 'Copied!' : `Copy ${osPathInfo.defaultPath}`}
                        </button>
                      </div>
                    </div>
                    <ol className="text-xs text-[var(--text-muted)] space-y-1 list-decimal list-inside">
                      <li>
                        <strong className="text-[var(--text)]">Paste path directly:</strong> Click <strong className="text-white">Copy {defaultRealmFilePath}</strong>, click <strong className="text-white">Select client.realm File</strong>, paste into the <strong className="text-white">File name</strong> box, and press <strong className="text-white">Enter</strong>.
                      </li>
                      <li>
                        <strong className="text-[var(--text)]">Or drag from Explorer:</strong> Press <span className="font-mono text-white">Win + R</span>, enter <span className="font-mono text-[var(--accent-soft)]">%AppData%\osu</span>, and drag <span className="font-mono text-white">client.realm</span> onto this page.
                      </li>
                    </ol>
                  </div>
                )}

                {(sourceInfo?.mode === 'realm' || sourceInfo?.mode === 'folder') && (
                  <div className="mt-1 max-w-xl text-xs text-[#B7ACCB] space-y-1">
                    <p>
                      Last inspected: <span className="font-mono text-white">{sourceInfo.fileName}</span>
                      {sourceInfo.fileSizeBytes ? ` (${formatBytes(sourceInfo.fileSizeBytes)})` : ''}
                    </p>
                    {sourceInfo.detectedTables && sourceInfo.detectedTables.length > 0 && (
                      <p className="font-mono text-[var(--accent-soft)]">
                        Detected schema tables: {sourceInfo.detectedTables.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center gap-2.5 text-xs text-[var(--text-muted)] min-w-0">
                  <FileUp className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Active source: <strong className="text-[var(--text-strong)] font-medium">{sourceInfo?.fileName}</strong>
                    {sourceInfo?.fileSizeBytes ? ` · ${formatBytes(sourceInfo.fileSizeBytes)}` : ''}
                  </span>
                  {sourceInfo?.osuRunning && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                      osu! open
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleSelectRealmFile()}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] text-white transition-colors"
                  >
                    Select client.realm File
                  </button>
                  <span className="text-xs text-[var(--text-subtle)] whitespace-nowrap hidden sm:inline">
                    or drop file/folder here
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Search, Sort & Bulk Action Toolbar */}
          {songs.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Search + Sort */}
                <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
                  <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search
                      className="w-4 h-4 text-[var(--text-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search title, artist, or tags..."
                      aria-label="Search beatmap sets"
                      className="w-full pl-9 pr-8 py-2 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-sm text-white placeholder:text-[var(--text-subtle)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleSelectAllInView}
                    disabled={filteredSongs.length === 0}
                    className="px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] text-[var(--text-strong)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {allInViewSelected ? 'Deselect Current View' : 'Select All in Current View'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Filter by play history"
                      title="Show only songs you have played, or only songs you never played"
                      value={playFilter}
                      onChange={(e) => setPlayFilter(e.target.value as PlayFilter)}
                      className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="any">Played: Any</option>
                      <option value="played">Played before</option>
                      <option value="never">Never played</option>
                    </select>

                    <select
                      aria-label="Filter by ranked status"
                      title="Show only ranked, loved, graveyarded or unsubmitted maps"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                      className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="any">Status: Any</option>
                      <option value="ranked">Ranked</option>
                      <option value="loved">Loved</option>
                      <option value="graveyard">Graveyard</option>
                      <option value="pending">Pending / WIP</option>
                      <option value="unsubmitted">Unsubmitted</option>
                    </select>

                    <select
                      aria-label="Sort songs by"
                      value={sortField}
                      onChange={(e) => {
                        const next = e.target.value as SortField;
                        setSortField(next);
                        // A "most played" sort is useless ascending from zero.
                        if (next.startsWith('plays-')) setSortDirection('desc');
                      }}
                      className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="title">Sort by Title</option>
                      <option value="artist">Sort by Artist</option>
                      <option value="stars">Sort by Star Rating</option>
                      <option value="played">Sort by Last Played</option>
                      <option value="plays-day">Most Played · Today</option>
                      <option value="plays-week">Most Played · This Week</option>
                      <option value="plays-year">Most Played · This Year</option>
                      <option value="plays-all">Most Played · All Time</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}
                      title={`Direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
                      aria-label={`Toggle sort direction, currently ${sortDirection === 'asc' ? 'ascending' : 'descending'}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-sm text-[var(--text-muted)] hover:bg-[#221A32] whitespace-nowrap shrink-0"
                    >
                      <ArrowDownUp className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                      <span className="font-mono text-xs uppercase">{sortDirection}</span>
                    </button>
                  </div>
                </div>

                {/* Mass Selection & Deletion Controls */}
                <div className="flex items-center gap-2.5 shrink-0">
                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className="px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 text-[var(--text-muted)] hover:text-white hover:bg-white/[0.05] transition-colors"
                    >
                      Clear ({selectedIds.size})
                    </button>
                  )}

                  <span className="text-xs text-[var(--text-muted)] hidden sm:inline">
                    Close osu!lazer before deleting songs
                  </span>

                  <button
                    type="button"
                    onClick={() => setShowDeleteModal(true)}
                    disabled={selectedIds.size === 0}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 bg-red-600 hover:bg-red-500 text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-red-400"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Delete Selected{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
                  </button>
                </div>
              </div>

              {/* Song Library List with Overlaid Song Pictures */}
              <div className="flex-1 min-h-0 rounded-xl border border-white/[0.08] bg-[var(--surface)] overflow-hidden flex flex-col">
                <div
                  role="table"
                  aria-label="Beatmap sets"
                  className={`overflow-x-auto flex-1 flex flex-col min-h-0 ${isDragSelecting ? 'select-none' : ''}`}
                >
                  <div className="min-w-[688px] flex-1 flex flex-col min-h-0">
                    {/* Table Header */}
                    <div
                      role="rowgroup"
                      className="border-b border-white/[0.08] bg-[#191424] text-xs font-medium text-[var(--text-muted)] shrink-0"
                    >
                      <div
                        role="row"
                        className="grid grid-cols-[44px_minmax(220px,1.5fr)_92px_112px_minmax(160px,1fr)] items-center"
                      >
                        <div role="columnheader" className="py-3 pl-4 pr-2">
                          <span className="sr-only">Select</span>
                        </div>
                        <div role="columnheader" className="py-3 px-3">Title & Artist</div>
                        <div role="columnheader" className="py-3 px-3 text-right">Stars</div>
                        <div role="columnheader" className="py-3 px-3">Genre</div>
                        <div role="columnheader" className="py-3 px-4">Tags</div>
                      </div>
                    </div>

                    {/* Song Rows with Cover Artwork Overlay */}
                    <div role="rowgroup" className="flex-1 overflow-y-auto divide-y divide-white/[0.08]">
                      {filteredSongs.length === 0 ? (
                        <div className="py-16 text-center text-sm text-[var(--text-muted)]">
                          No beatmap sets match the current filters and search query.
                          {hasActiveStarRange && hasEstimatedStarRatings && (
                            <span className="mt-1.5 block text-xs text-[var(--text-subtle)]">
                              Star ranges skip estimated ratings.
                            </span>
                          )}
                        </div>
                      ) : (
                        filteredSongs.map((song, rowIndex) => {
                          const isChecked = selectedIds.has(song.id);
                          const isExpanded = expandedSetIds.has(song.id);
                          const hasDiffsList = Boolean(song.difficultyList && song.difficultyList.length > 0);
                          const coverSrc = song.coverUrl || GENRE_COVERS[song.genre];
                          const isBroken = brokenImageIds.has(song.id);
                          const posClass = COVER_POSITIONS[song.onlineId % COVER_POSITIONS.length];

                          return (
                            <div key={song.id} className="library-row flex flex-col">
                              <div
                                role="row"
                                aria-selected={isChecked}
                                onPointerDown={(e) => handleRowPointerDown(rowIndex, e)}
                                onPointerEnter={() => handleRowPointerEnter(rowIndex)}
                                className={`group relative overflow-hidden grid grid-cols-[44px_minmax(220px,1.5fr)_92px_112px_minmax(160px,1fr)] items-center min-h-[60px] cursor-pointer transition-colors ${
                                  isChecked ? 'ring-1 ring-inset ring-[var(--accent)]/70' : ''
                                }`}
                              >
                                {/* Song Background Picture */}
                                {!isBroken ? (
                                  <img
                                    src={coverSrc}
                                    alt=""
                                    aria-hidden="true"
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                    onError={() => {
                                      setBrokenImageIds((prev) => {
                                        const next = new Set(prev);
                                        next.add(song.id);
                                        return next;
                                      });
                                    }}
                                    className={`absolute inset-0 w-full h-full object-cover ${posClass} pointer-events-none transition-opacity duration-150 ${
                                      isChecked
                                        ? 'opacity-65'
                                        : 'opacity-45 group-hover:opacity-65'
                                    }`}
                                  />
                                ) : (
                                  <div
                                    aria-hidden="true"
                                    className="absolute inset-0 bg-gradient-to-r from-[#1A1328] via-[#2B1942] to-[var(--surface-2)] pointer-events-none"
                                  />
                                )}

                                {/* Scrim Overlay for High-Contrast UI Readability */}
                                <div
                                  aria-hidden="true"
                                  className={`absolute inset-0 pointer-events-none transition-colors duration-150 ${
                                    isChecked
                                      ? 'bg-gradient-to-r from-[#241030]/92 via-[#351649]/78 to-[var(--accent)]/24'
                                      : 'bg-gradient-to-r from-[var(--bg)]/94 via-[#141020]/80 to-[#1A1329]/45 group-hover:from-[#120F1B]/90 group-hover:via-[var(--surface-2)]/72 group-hover:to-[#24163B]/35'
                                  }`}
                                />

                                {/* Song UI Content Layer */}
                                <div role="cell" className="relative z-10 py-2.5 pl-4 pr-2 select-none">
                                  <label
                                    onClick={(e) => e.preventDefault()}
                                    className="inline-flex items-center justify-center w-10 h-10 -my-2 -ml-2 cursor-pointer rounded-md hover:bg-white/[0.08]"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => {}}
                                      onKeyDown={(e) => {
                                        if (e.key === ' ') {
                                          e.preventDefault();
                                          toggleSelectOne(song.id);
                                        }
                                      }}
                                      aria-label={`Select ${song.title} by ${song.artist}`}
                                      className="sr-only peer"
                                    />
                                    <span
                                      className={`w-4 h-4 rounded flex items-center justify-center border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent)] ${
                                        isChecked
                                          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--bg)]'
                                          : 'border-white/45 bg-[var(--bg)]/80 text-transparent'
                                      }`}
                                    >
                                      <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                                    </span>
                                  </label>
                                </div>

                                <div role="cell" className="relative z-10 py-2.5 px-3 min-w-0">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {hasDiffsList && (
                                      <button
                                        type="button"
                                        aria-expanded={isExpanded}
                                        aria-label={
                                          isExpanded
                                            ? `Collapse difficulties for ${song.title}`
                                            : `Expand ${song.difficulties} difficulties for ${song.title}`
                                        }
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setExpandedSetIds((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(song.id)) next.delete(song.id);
                                            else next.add(song.id);
                                            return next;
                                          });
                                        }}
                                        className="p-1 -ml-1 rounded text-[var(--text-muted)] hover:text-white hover:bg-white/[0.08] shrink-0 transition-colors"
                                      >
                                        {isExpanded ? (
                                          <ChevronDown className="w-4 h-4 text-[var(--accent-soft)]" aria-hidden="true" />
                                        ) : (
                                          <ChevronRight className="w-4 h-4" aria-hidden="true" />
                                        )}
                                      </button>
                                    )}
                                    <div className="flex flex-col min-w-0">
                                      <span className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-sm font-semibold text-white truncate drop-shadow-sm">
                                          {song.title}
                                        </span>
                                        {typeof song.status === 'number' && song.status <= 0 && (
                                          <span
                                            className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                                              song.status === -2 || song.status === -3
                                                ? 'bg-[#E54256]/20 text-[#FF7A8A]'
                                                : 'bg-[#EAB308]/20 text-[#EAB308]'
                                            }`}
                                          >
                                            {getBeatmapStatusLabel(song.status)}
                                          </span>
                                        )}
                                      </span>
                                      <span className="text-xs text-[var(--text-muted)] truncate">
                                        {song.artist}
                                        {song.creator ? ` · mapped by ${song.creator}` : ''} · {song.difficulties}{' '}
                                        {song.difficulties === 1 ? 'diff' : 'diffs'}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div role="cell" className="relative z-10 py-2.5 px-3 text-right font-mono tabular-nums text-sm font-semibold whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center justify-end gap-1 ${getStarRatingColor(song.starRating)}`}
                                    title={
                                      song.starRatingEstimated
                                        ? 'Estimated from the map file — not a real star rating'
                                        : undefined
                                    }
                                  >
                                    <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                                    {song.starRatingEstimated ? '~' : ''}
                                    {song.starRating.toFixed(2)}
                                  </span>
                                </div>

                                <div role="cell" className="relative z-10 py-2.5 px-3 text-sm text-[var(--text-strong)] whitespace-nowrap">
                                  {song.genre}
                                </div>

                                <div
                                  role="cell"
                                  className="relative z-10 py-2.5 px-4 text-xs text-[#CEC4E0] truncate"
                                  title={song.tags}
                                >
                                  {song.tags || '—'}
                                </div>
                              </div>

                              {/* Expanded osu!lazer-style Grouped Difficulties Drawer */}
                              {isExpanded && song.difficultyList && song.difficultyList.length > 0 && (
                                <div className="bg-[#100C18] border-t border-white/[0.06] pl-[136px] pr-6 py-2.5 space-y-1.5">
                                  {song.difficultyList.map((diff, idx) => {
                                    const approxStar = diff.starRating ?? song.starRating;
                                    return (
                                      <div
                                        key={`${song.id}-diff-${idx}-${diff.name}`}
                                        className="flex items-center justify-between gap-4 py-1 px-3 rounded-md bg-[var(--surface-2)]/80 border border-white/[0.05] text-xs"
                                      >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <span
                                            className={`w-2 h-2 rounded-full shrink-0 ${getDifficultyDotColor(approxStar)}`}
                                            aria-hidden="true"
                                          />
                                          <span className="font-medium text-white truncate">
                                            [{diff.name}]
                                          </span>
                                          {diff.creator && (
                                            <span className="text-[var(--text-muted)] truncate">
                                              mapped by {diff.creator}
                                            </span>
                                          )}
                                        </div>
                                        {diff.starRating !== undefined && (
                                          <span
                                            className={`font-mono tabular-nums font-semibold shrink-0 ${getStarRatingColor(diff.starRating)}`}
                                          >
                                            ★ {song.starRatingEstimated ? '~' : ''}
                                            {diff.starRating.toFixed(2)}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
      )}

      {showBackups && realmPathForWrites && (
        <RealmBackups
          realmPath={realmPathForWrites}
          onClose={() => setShowBackups(false)}
          onRestored={(restoredRealmPath) => {
            // Reload from the restored realm's own directory: a custom osu!
            // install must come back from where it came, not from auto-detect.
            const folder = restoredRealmPath.replace(/[\\/]client\.realm$/i, '');
            void handleAutoDetectOpenOsu(folder);
          }}
        />
      )}

      {/* Update Countdown Modal */}
      {updateCountdown !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#161221] p-6 shadow-2xl text-center space-y-3">
            <RefreshCw className="w-8 h-8 text-[var(--accent)] mx-auto animate-spin" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-white">Updating Lazer Song Manager</h2>
            <p className="text-sm text-[var(--text-muted)]">
              The app will close in <span className="font-mono font-bold text-white">{updateCountdown}</span> second{updateCountdown === 1 ? '' : 's'} to update.
            </p>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="w-full max-w-md rounded-xl bg-[var(--surface-2)] border border-white/[0.12] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <h2 id="delete-modal-title" className="font-display text-lg font-bold text-white">
                Delete {songsToDelete.length} selected beatmap {songsToDelete.length === 1 ? 'set' : 'sets'}?
              </h2>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                aria-label="Close modal"
                className="text-[var(--text-subtle)] hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              This removes the selected beatmap sets from My Library. Sets read from client.realm are deleted from the file too — remember to close osu!lazer before modifying local files.
            </p>

            <div className="rounded-lg bg-[var(--surface-2)] border border-white/[0.06] p-3 space-y-1.5 text-xs text-[var(--text-muted)] max-h-36 overflow-y-auto">
              {songsToDelete.slice(0, 6).map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-white">{s.title} — {s.artist}</span>
                  <span className="font-mono tabular-nums text-[var(--text-subtle)] shrink-0">{s.onlineId}</span>
                </div>
              ))}
              {songsToDelete.length > 6 && (
                <div className="text-[var(--text-muted)] pt-1">
                  and {songsToDelete.length - 6} more beatmap set(s)...
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--surface-3)] hover:bg-[var(--surface-3)] text-[var(--text)] whitespace-nowrap transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-500 text-white whitespace-nowrap transition-colors"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Detect Open osu!lazer Modal */}
      {showAutoDetectModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="autodetect-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-[var(--surface-2)] border border-white/[0.12] p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[var(--surface-3)] border border-[var(--accent)]/40 flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="autodetect-modal-title" className="font-display text-lg font-bold text-white">
                    Auto-Detect Open osu!lazer on Windows
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Bridge endpoint: <span className="font-mono text-[var(--accent-soft)]">127.0.0.1:37215</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAutoDetectModal(false)}
                aria-label="Close modal"
                className="text-[var(--text-subtle)] hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="rounded-lg bg-[var(--surface-3)] border border-white/[0.08] px-3 py-2 text-xs leading-relaxed text-[var(--text-muted)]">
              LSM only reads <span className="font-mono text-[var(--text)]">client.realm</span> from
              osu!lazer. The osu!stable client (<span className="font-mono">osu!.db</span>) is not
              supported.
            </p>

            {isInIframe && (
              <div className="rounded-lg bg-[#2A1432] border border-[var(--accent)]/45 p-3.5 space-y-2.5">
                <p className="text-xs text-[#F5D6E6] leading-relaxed">
                  <span className="font-semibold text-white">Preview frame detected:</span> Chrome and Edge block local <span className="font-mono">127.0.0.1</span> bridge connections inside embedded preview frames. Open LSM in a standalone tab first, then click <span className="font-semibold text-white">Auto-Detect Open osu!</span>.
                </p>
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg)] transition-colors"
                >
                  Open Standalone Tab
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            )}

            <div className="rounded-lg bg-[var(--surface-2)] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-white">
                  1. Windows Auto-Detect Helper (.bat)
                </span>
                <span
                  className={`font-mono text-[11px] ${
                    bridgeStatus?.connected ? 'text-emerald-400' : 'text-[var(--accent-soft)]'
                  }`}
                >
                  {bridgeStatus?.connected ? 'Bridge Connected' : 'Waiting for bridge...'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Detects running <span className="font-mono text-[var(--text)]">osu!.exe</span>, checks <span className="font-mono text-[var(--text)]">storage.ini</span>, <span className="font-mono text-[var(--text)]">%AppData%\osu</span>, and common drive paths, then reads <span className="font-mono text-[var(--text)]">client.realm</span> even while osu! is open.
              </p>
              <button
                type="button"
                onClick={handleDownloadBridgeBat}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                  isInIframe
                    ? 'bg-[#2B1F3F] hover:bg-[#382952] text-white border border-white/10'
                    : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg)]'
                }`}
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download Updated lsm-osu-bridge.bat
              </button>
              <p className="text-[11px] text-[var(--text-subtle)]">
                Double-click <span className="font-mono text-[var(--text-muted)]">lsm-osu-bridge.bat</span> (click More info → Run anyway if Windows SmartScreen prompts) and leave the terminal window open.
              </p>
            </div>

            {/* Live Bridge Diagnostics & Custom Folder Override */}
            <div className="rounded-lg bg-[var(--surface-2)] border border-white/[0.08] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--text-muted)]">Connection Diagnostics</span>
                <button
                  type="button"
                  onClick={() => void pullFromWindowsBridge()}
                  className="px-2.5 py-1 rounded bg-[var(--surface-3)] hover:bg-[var(--surface-3)] text-[11px] font-medium text-white transition-colors"
                >
                  Test Connection
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                <span className="text-[var(--text-subtle)]">Bridge (127.0.0.1:37215)</span>
                <span className={`font-mono text-right ${bridgeStatus?.connected ? 'text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                  {bridgeStatus?.connected ? 'Reachable' : 'Not reachable'}
                </span>
                <span className="text-[var(--text-subtle)]">osu!.exe Process</span>
                <span className={`font-mono text-right ${bridgeStatus?.osuRunning ? 'text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                  {bridgeStatus ? (bridgeStatus.osuRunning ? 'Running' : 'Not detected') : '—'}
                </span>
                <span className="text-[var(--text-subtle)]">client.realm Found</span>
                <span className={`font-mono text-right ${bridgeStatus?.folderFound ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {bridgeStatus ? (bridgeStatus.folderFound ? 'Yes' : 'No') : '—'}
                </span>
              </div>
              {bridgeStatus?.folderPath && (
                <div className="text-[11px] font-mono text-[var(--text-muted)] truncate" title={bridgeStatus.folderPath}>
                  Checked: {bridgeStatus.folderPath}
                </div>
              )}
              {bridgeError && (
                <p className="text-[11px] text-amber-300 leading-relaxed">
                  {bridgeError}
                </p>
              )}

              <div className="pt-1 space-y-1.5">
                <label htmlFor="custom-bridge-folder" className="block text-[11px] text-[var(--text-muted)]">
                  Custom osu!lazer data folder (optional, if stored outside AppData):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="custom-bridge-folder"
                    type="text"
                    value={customBridgeFolder}
                    onChange={(e) => setCustomBridgeFolder(e.target.value)}
                    placeholder="e.g. D:\osu-lazer"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-[var(--surface-2)] border border-white/[0.12] text-xs font-mono text-white placeholder-[#6D6285] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => void pullFromWindowsBridge(customBridgeFolder)}
                    className="px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg)] text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    Scan Path
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setShowAutoDetectModal(false);
                  void handleSelectRealmFile();
                }}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[var(--surface-3)] hover:bg-[var(--surface-3)] text-white transition-colors"
              >
                Select client.realm Manually
              </button>
              <button
                type="button"
                onClick={() => setShowAutoDetectModal(false)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-[var(--text-muted)] hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
