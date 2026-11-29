import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import ServerStatus from './components/ServerStatus';
import {
  BeatmapSet,
  COVER_POSITIONS,
  GENRE_BUTTONS,
  GENRE_COVERS,
  GenreCategory,
  classifyGenre,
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
type SortField = 'title' | 'artist' | 'stars';
type SortDirection = 'asc' | 'desc';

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
  const [deletedHistory, setDeletedHistory] = useState<BeatmapSet[]>([]);
  const [lastUndoBatch, setLastUndoBatch] = useState<BeatmapSet[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeGenre, setActiveGenre] = useState<GenreCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('title');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [isDragging, setIsDragging] = useState(false);
  const [isDragSelecting, setIsDragSelecting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [updateCountdown, setUpdateCountdown] = useState<number | null>(null);
  const [sourceInfo, setSourceInfo] = useState<ScanSourceInfo | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [brokenImageIds, setBrokenImageIds] = useState<Set<string>>(new Set());
  const [expandedSetIds, setExpandedSetIds] = useState<Set<string>>(new Set());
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
      if (!q) return true;
      return (
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q) ||
        song.tags.toLowerCase().includes(q) ||
        String(song.onlineId).includes(q)
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'title') {
        cmp = a.title.localeCompare(b.title);
      } else if (sortField === 'artist') {
        cmp = a.artist.localeCompare(b.artist);
      } else {
        cmp = a.starRating - b.starRating;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [songs, activeGenre, searchQuery, sortField, sortDirection]);

  const selectedInViewCount = useMemo(
    () => filteredSongs.filter((s) => selectedIds.has(s.id)).length,
    [filteredSongs, selectedIds]
  );

  const allInViewSelected = filteredSongs.length > 0 && selectedInViewCount === filteredSongs.length;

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

  const handleAutoDetectOpenOsu = useCallback(async () => {
    setIsAutoPulling(true);
    try {
      // Try host OS + native Electron backend first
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
        // Ignore
      }

      // In Electron desktop app, fall back directly to the native folder picker instead of the browser .bat modal
      if (window.lsmDesktop?.isElectron) {
        const picked = await window.lsmDesktop.pickOsuFolder();
        if (!picked.canceled && Array.isArray(picked.songs) && picked.info) {
          applyScannedLibrary(picked.songs, picked.info);
        }
        setIsAutoPulling(false);
        return;
      }

      const pulled = await pullFromWindowsBridge();
      if (pulled) {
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
  }, [allInViewSelected, filteredSongs]);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const songsToDelete = useMemo(
    () => songs.filter((s) => selectedIds.has(s.id)),
    [songs, selectedIds]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (songsToDelete.length === 0) return;

    const deleteSet = new Set(songsToDelete.map((s) => s.id));
    if (sourceInfo?.folderPath) {
      try {
        const realmPath = `${sourceInfo.folderPath.replace(/[\\/]+$/, '')}/client.realm`;
        const resp = await fetch('/api/local-osu/realm/delete-sets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            realmPath,
            realmIds: songsToDelete.map((s) => (s as any).realmId || s.id),
          }),
        });
        const data = await resp.json();
        if (!resp.ok || data.error) {
          setFeedbackMessage(
            `Could not delete from client.realm: ${data.error || 'Close osu!lazer and try again.'}`
          );
          setShowDeleteModal(false);
          return;
        }
      } catch (err: any) {
        setFeedbackMessage(`Failed to update client.realm: ${err?.message || 'Unknown error'}`);
        setShowDeleteModal(false);
        return;
      }
    }

    setSongs((prev) => prev.filter((s) => !deleteSet.has(s.id)));
    setDeletedHistory((prev) => [...prev, ...songsToDelete]);
    setLastUndoBatch(songsToDelete);
    setSelectedIds(new Set());
    setShowDeleteModal(false);
    setFeedbackMessage(`Deleted ${songsToDelete.length} beatmap set(s) from client.realm.`);
  }, [songsToDelete, sourceInfo]);

  const handleUndoLastDelete = useCallback(() => {
    if (!lastUndoBatch || lastUndoBatch.length === 0) return;
    const restoredIds = new Set(lastUndoBatch.map((s) => s.id));
    setSongs((prev) => [...lastUndoBatch, ...prev]);
    setDeletedHistory((prev) => prev.filter((s) => !restoredIds.has(s.id)));
    setFeedbackMessage(`Restored ${lastUndoBatch.length} beatmap set(s).`);
    setLastUndoBatch(null);
  }, [lastUndoBatch]);

  const handleExportDatabase = useCallback(() => {
    if (songs.length === 0 && deletedHistory.length === 0) {
      setFeedbackMessage('Load a library or client.realm file before exporting.');
      return;
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      sourceFile: sourceInfo?.fileName ?? 'osu-library',
      remainingCount: songs.length,
      deletedCount: deletedHistory.length,
      deletedOnlineIds: deletedHistory.map((s) => s.onlineId),
      beatmapSets: songs,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `lsm-cleaned-library-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);

    setFeedbackMessage(
      `Exported cleaned library (${songs.length} kept, ${deletedHistory.length} removed) as JSON.`
    );
  }, [songs, deletedHistory, sourceInfo]);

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
    <div className="min-h-screen bg-[#0E0C13] text-[#F4F1F8] flex flex-col">
      {/* Top Workspace Bar */}
      <header className="h-16 px-6 border-b border-white/[0.08] bg-[#13101B] flex items-center justify-between gap-8 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#FF66AA] to-[#6B21A8] flex items-center justify-center shrink-0">
            <Database className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            <span className="hidden sm:inline">Lazer Song Manager</span>
            <span className="sm:hidden">LSM</span>
          </span>
          <button
            type="button"
            onClick={() => {
              if (updateCountdown !== null) return;
              setUpdateCountdown(5);
              let remaining = 5;
              const timer = window.setInterval(async () => {
                remaining -= 1;
                if (remaining <= 0) {
                  window.clearInterval(timer);
                  let targetUrl = 'https://github.com/strykermason/Lazer-Song-Manager/releases/latest';
                  try {
                    const res = await fetch('https://api.github.com/repos/strykermason/Lazer-Song-Manager/releases/latest');
                    if (res.ok) {
                      const data = await res.json();
                      const exeAsset = Array.isArray(data?.assets)
                        ? data.assets.find((a: any) => typeof a?.browser_download_url === 'string' && a.browser_download_url.endsWith('.exe'))
                        : null;
                      if (exeAsset?.browser_download_url) {
                        targetUrl = exeAsset.browser_download_url;
                      }
                    }
                  } catch {
                    // Fallback to releases/latest page
                  }
                  if (window.lsmDesktop?.openExternal) {
                    await window.lsmDesktop.openExternal(targetUrl);
                  } else {
                    window.open(targetUrl, '_blank');
                  }
                  window.close();
                } else {
                  setUpdateCountdown(remaining);
                }
              }, 1000);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#1B1527] hover:bg-[#271E38] border border-[#FF66AA]/35 text-[#FF8EC0] transition-colors shrink-0"
            title="Update from GitHub Releases"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Update
          </button>
        </div>

        {/* Navigation Tabs */}
        <nav aria-label="Primary workspace tabs" className="flex items-center gap-6 h-full">
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`relative h-full inline-flex items-center gap-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'library' ? 'text-white' : 'text-[#A99FBC] hover:text-white'
            }`}
          >
            <span>My Library</span>
            {songs.length > 0 && (
              <span className="font-mono tabular-nums text-xs text-[#FF8EC0]">{songs.length}</span>
            )}
            {activeTab === 'library' && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[#FF66AA]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('downloader')}
            className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'downloader' ? 'text-white' : 'text-[#A99FBC] hover:text-white'
            }`}
          >
            Beatmap Listing
            {activeTab === 'downloader' && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[#FF66AA]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'profile' ? 'text-white' : 'text-[#A99FBC] hover:text-white'
            }`}
          >
            Profile Stats
            {activeTab === 'profile' && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[#FF66AA]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'status' ? 'text-white' : 'text-[#A99FBC] hover:text-white'
            }`}
          >
            Server Status
            {activeTab === 'status' && (
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[#FF66AA]" />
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
        <aside className="w-full lg:w-68 shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#14101C] p-5 flex flex-col gap-6">
          {/* Compact File Loader & Auto-Pull Controls */}
          <div className="flex flex-col gap-2.5">
            <span className="text-xs font-medium text-[#A99FBC]">Library Source</span>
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
            <button
              type="button"
              disabled={isAutoPulling}
              onClick={() => void handleAutoDetectOpenOsu()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold whitespace-nowrap bg-[#FF66AA] hover:bg-[#FF7CB7] disabled:opacity-60 text-[#0E0C13] transition-colors focus-visible:outline-2 focus-visible:outline-[#FF66AA]"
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
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap bg-[#221933] hover:bg-[#2D2144] border border-white/[0.1] text-white transition-colors focus-visible:outline-2 focus-visible:outline-[#FF66AA]"
            >
              <FolderOpen className="w-4 h-4 text-[#FF66AA]" aria-hidden="true" />
              Select client.realm File
            </button>
            <button
              type="button"
              disabled={isAutoPulling}
              onClick={() => void handleAutoPullFromSystem()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap bg-[#221933] hover:bg-[#2D2144] border border-white/[0.1] disabled:opacity-60 text-white transition-colors focus-visible:outline-2 focus-visible:outline-[#FF66AA]"
            >
              <FolderSync className="w-4 h-4 text-[#FF66AA]" aria-hidden="true" />
              {linkedFolderName ? `Sync ${linkedFolderName}` : 'Select osu! Folder'}
            </button>
            {isElectronApp && (
              <button
                type="button"
                onClick={() => void window.lsmDesktop?.openOsuFolder(sourceInfo?.folderPath)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap bg-[#1B1527] hover:bg-[#271E38] border border-white/[0.08] text-[#D6CEE4] transition-colors focus-visible:outline-2 focus-visible:outline-[#FF66AA]"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#FF8EC0]" aria-hidden="true" />
                Open osu! Folder in Explorer
              </button>
            )}

            {/* Windows / OS Hidden AppData Helper (browser mode only) */}
            {!isElectronApp && (
              <div className="pt-2 border-t border-white/[0.06] space-y-1.5 text-[11px] text-[#9B90B0]">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[#CFC6E0]" title={defaultRealmFilePath}>
                    {defaultRealmFilePath}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyRealmFilePath()}
                    title="Copy full client.realm path to paste into File name box"
                    className="inline-flex items-center gap-1 text-[#FF8EC0] hover:text-[#FFB3D4] shrink-0 font-medium"
                  >
                    {copiedRealmPath ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedRealmPath ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="leading-snug text-[#877C9B]">
                  On Windows, <span className="text-[#B8AECB]">AppData</span> is hidden—copy this path, click <span className="text-[#B8AECB]">Select client.realm File</span>, and paste it into the File name box.
                </p>
              </div>
            )}
            {linkedFolderName && (
              <div className="flex items-center justify-between text-[11px] text-[#B8AECB]">
                <span className="truncate">Linked: {linkedFolderName}</span>
                <button
                  type="button"
                  onClick={() => void handleUnlinkFolder()}
                  className="text-[#8E82A4] hover:text-white shrink-0"
                >
                  Unlink
                </button>
              </div>
            )}
          </div>

          {/* Genre Filters */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#A99FBC] mb-1">Filter by Genre</span>
            <nav aria-label="Genre filter" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-1">
              {GENRE_BUTTONS.map((genre) => {
                const isActive = activeGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setActiveGenre(genre)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#FF66AA] ${
                      isActive
                        ? 'bg-[#3D1E54] text-white border border-[#FF66AA]/50'
                        : 'text-[#C8C0D8] hover:bg-white/[0.04] hover:text-white border border-transparent'
                    }`}
                  >
                    <span className="truncate">{genre}</span>
                    <span
                      className={`font-mono tabular-nums text-xs ${
                        isActive ? 'text-[#FF8EC0]' : 'text-[#877C9B]'
                      }`}
                    >
                      {genreCounts[genre]}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Quiet Summary Metrics (no boxes or pills) */}
          <div className="pt-4 border-t border-white/[0.08] flex flex-col gap-2 text-xs text-[#9B90B0]">
            <div className="flex items-center justify-between">
              <span>Total beatmap sets</span>
              <span className="font-mono tabular-nums text-[#E9E4F2]">{songs.length}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Visible in view</span>
              <span className="font-mono tabular-nums text-[#E9E4F2]">{filteredSongs.length}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Selected</span>
              <span className="font-mono tabular-nums text-[#FF8EC0]">{selectedIds.size}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Removed this session</span>
              <span className="font-mono tabular-nums text-[#E9E4F2]">{deletedHistory.length}</span>
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 flex flex-col p-6 gap-4">
          {/* Feedback Banner */}
          {feedbackMessage && (
            <div className="px-4 py-2.5 rounded-lg bg-[#1C1629] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-sm text-[#E4DDF0]">
              <span className="min-w-0">{feedbackMessage}</span>
              <div className="flex items-center gap-3 shrink-0">
                {lastUndoBatch && lastUndoBatch.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoLastDelete}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF8EC0] hover:text-[#FFB3D4] whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Undo Delete
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFeedbackMessage(null)}
                  aria-label="Dismiss notification"
                  className="text-[#8E82A4] hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Linked Folder One-Click Sync Prompt */}
          {linkedNeedsPermission && linkedFolderName && (
            <div className="px-4 py-3 rounded-xl bg-[#221433] border border-[#FF66AA]/40 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-[#EFEBF7]">
                Previously linked osu! folder <strong className="font-mono text-white">{linkedFolderName}</strong> is ready to sync.
              </span>
              <button
                type="button"
                disabled={isAutoPulling}
                onClick={() => void handleAutoPullFromSystem()}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#FF66AA] hover:bg-[#FF7CB7] text-[#0E0C13] whitespace-nowrap transition-colors"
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
                ? 'border-[#FF66AA] bg-[#2D173D]/70'
                : 'border-white/[0.14] bg-[#15111E]'
            } ${songs.length === 0 ? 'p-10 flex flex-col items-center justify-center text-center gap-5 my-auto' : 'px-4 py-3 flex flex-wrap items-center justify-between gap-3'}`}
          >
            {songs.length === 0 ? (
              <>
                <div className="w-12 h-12 rounded-xl bg-[#271B3B] border border-[#FF66AA]/30 flex items-center justify-center">
                  <FileUp className="w-6 h-6 text-[#FF66AA]" aria-hidden="true" />
                </div>
                <div className="max-w-xl space-y-1.5">
                  <h1 className="font-display text-2xl font-bold text-white text-balance">
                    Select or drop your osu!lazer client.realm file
                  </h1>
                  <p className="text-sm text-[#A99FBC] leading-relaxed">
                    Load <span className="font-mono text-[#E9E4F2]">client.realm</span> directly, select your osu! data folder, or drop either onto this zone.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isAutoPulling}
                    onClick={() => void handleAutoDetectOpenOsu()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#FF66AA] hover:bg-[#FF7CB7] disabled:opacity-60 text-[#0E0C13] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#FF66AA]"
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
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#2A1D40] hover:bg-[#362552] border border-white/[0.12] text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#FF66AA]"
                  >
                    <FolderOpen className="w-4 h-4 text-[#FF66AA]" aria-hidden="true" />
                    Select client.realm File
                  </button>
                  <button
                    type="button"
                    disabled={isAutoPulling}
                    onClick={() => void handleAutoPullFromSystem()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-[#221933] hover:bg-[#2D2144] border border-white/[0.1] disabled:opacity-60 text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#FF66AA]"
                  >
                    <FolderSync className="w-4 h-4 text-[#FF66AA]" aria-hidden="true" />
                    Select osu! Folder
                  </button>
                </div>

                {/* Windows Hidden AppData Guidance Box (browser mode only) */}
                {!isElectronApp && (
                  <div className="w-full max-w-xl rounded-xl bg-[#110D19] border border-white/[0.08] p-4 text-left space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        Can&apos;t see <span className="font-mono text-[#FF8EC0]">AppData</span> or <span className="font-mono text-[#FF8EC0]">client.realm</span> on Windows?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyRealmFilePath()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#26183A] hover:bg-[#34214F] border border-[#FF66AA]/35 text-xs font-medium text-[#FF8EC0] transition-colors"
                        >
                          {copiedRealmPath ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedRealmPath ? 'Copied!' : `Copy ${defaultRealmFilePath}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyDefaultPath()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] text-xs text-[#D6CEE4] transition-colors"
                        >
                          {copiedOsuPath ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedOsuPath ? 'Copied!' : `Copy ${osPathInfo.defaultPath}`}
                        </button>
                      </div>
                    </div>
                    <ol className="text-xs text-[#B8AECB] space-y-1 list-decimal list-inside">
                      <li>
                        <strong className="text-[#E9E4F2]">Paste path directly:</strong> Click <strong className="text-white">Copy {defaultRealmFilePath}</strong>, click <strong className="text-white">Select client.realm File</strong>, paste into the <strong className="text-white">File name</strong> box, and press <strong className="text-white">Enter</strong>.
                      </li>
                      <li>
                        <strong className="text-[#E9E4F2]">Or drag from Explorer:</strong> Press <span className="font-mono text-white">Win + R</span>, enter <span className="font-mono text-[#FF8EC0]">%AppData%\osu</span>, and drag <span className="font-mono text-white">client.realm</span> onto this page.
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
                      <p className="font-mono text-[#FF8EC0]">
                        Detected schema tables: {sourceInfo.detectedTables.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center gap-2.5 text-xs text-[#A99FBC] min-w-0">
                  <FileUp className="w-4 h-4 text-[#FF66AA] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Active source: <strong className="text-[#F4F1F8] font-medium">{sourceInfo?.fileName}</strong>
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
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#221933] hover:bg-[#2D2144] border border-white/[0.1] text-white transition-colors"
                  >
                    Select client.realm File
                  </button>
                  <span className="text-xs text-[#877C9B] whitespace-nowrap hidden sm:inline">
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
                      className="w-4 h-4 text-[#877C9B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search title, artist, tags, or OnlineID..."
                      aria-label="Search beatmap sets"
                      className="w-full pl-9 pr-8 py-2 rounded-lg bg-[#171222] border border-white/[0.1] text-sm text-white placeholder:text-[#7D7291] focus:outline-none focus:border-[#FF66AA]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#877C9B] hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Sort songs by"
                      value={sortField}
                      onChange={(e) => setSortField(e.target.value as SortField)}
                      className="px-3 py-2 rounded-lg bg-[#171222] border border-white/[0.1] text-sm text-[#E9E4F2] focus:outline-none focus:border-[#FF66AA]"
                    >
                      <option value="title">Sort by Title</option>
                      <option value="artist">Sort by Artist</option>
                      <option value="stars">Sort by Star Rating</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}
                      title={`Direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
                      aria-label={`Toggle sort direction, currently ${sortDirection === 'asc' ? 'ascending' : 'descending'}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171222] border border-white/[0.1] text-sm text-[#D6CEE4] hover:bg-[#221A32] whitespace-nowrap shrink-0"
                    >
                      <ArrowDownUp className="w-3.5 h-3.5 text-[#FF66AA]" aria-hidden="true" />
                      <span className="font-mono text-xs uppercase">{sortDirection}</span>
                    </button>
                  </div>
                </div>

                {/* Mass Selection & Deletion Controls */}
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleSelectAllInView}
                    disabled={filteredSongs.length === 0}
                    className="px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 bg-[#211832] hover:bg-[#2D2144] border border-white/[0.1] text-[#F4F1F8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {allInViewSelected ? 'Deselect Current View' : 'Select All in Current View'}
                  </button>

                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className="px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 text-[#B8AECB] hover:text-white hover:bg-white/[0.05] transition-colors"
                    >
                      Clear ({selectedIds.size})
                    </button>
                  )}

                  <span className="text-xs text-[#9B90B0] hidden sm:inline">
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
              <div className="flex-1 min-h-0 rounded-xl border border-white/[0.08] bg-[#14101C] overflow-hidden flex flex-col">
                <div
                  role="table"
                  aria-label="Beatmap sets"
                  className={`overflow-x-auto flex-1 flex flex-col min-h-0 ${isDragSelecting ? 'select-none' : ''}`}
                >
                  <div className="min-w-[780px] flex-1 flex flex-col min-h-0">
                    {/* Table Header */}
                    <div
                      role="rowgroup"
                      className="border-b border-white/[0.08] bg-[#191424] text-xs font-medium text-[#9B90B0] shrink-0"
                    >
                      <div
                        role="row"
                        className="grid grid-cols-[44px_92px_minmax(220px,1.5fr)_92px_112px_minmax(160px,1fr)] items-center"
                      >
                        <div role="columnheader" className="py-3 pl-4 pr-2">
                          <span className="sr-only">Select</span>
                        </div>
                        <div role="columnheader" className="py-3 px-3">OnlineID</div>
                        <div role="columnheader" className="py-3 px-3">Title & Artist</div>
                        <div role="columnheader" className="py-3 px-3 text-right">Stars</div>
                        <div role="columnheader" className="py-3 px-3">Genre</div>
                        <div role="columnheader" className="py-3 px-4">Tags</div>
                      </div>
                    </div>

                    {/* Song Rows with Cover Artwork Overlay */}
                    <div role="rowgroup" className="flex-1 overflow-y-auto divide-y divide-white/[0.08]">
                      {filteredSongs.length === 0 ? (
                        <div className="py-16 text-center text-sm text-[#9B90B0]">
                          No beatmap sets match the current genre filter and search query.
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
                            <div key={song.id} className="flex flex-col">
                              <div
                                role="row"
                                aria-selected={isChecked}
                                onPointerDown={(e) => handleRowPointerDown(rowIndex, e)}
                                onPointerEnter={() => handleRowPointerEnter(rowIndex)}
                                className={`group relative overflow-hidden grid grid-cols-[44px_92px_minmax(220px,1.5fr)_92px_112px_minmax(160px,1fr)] items-center min-h-[60px] cursor-pointer transition-colors ${
                                  isChecked ? 'ring-1 ring-inset ring-[#FF66AA]/70' : ''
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
                                    className="absolute inset-0 bg-gradient-to-r from-[#1A1328] via-[#2B1942] to-[#171124] pointer-events-none"
                                  />
                                )}

                                {/* Scrim Overlay for High-Contrast UI Readability */}
                                <div
                                  aria-hidden="true"
                                  className={`absolute inset-0 pointer-events-none transition-colors duration-150 ${
                                    isChecked
                                      ? 'bg-gradient-to-r from-[#241030]/92 via-[#351649]/78 to-[#FF66AA]/24'
                                      : 'bg-gradient-to-r from-[#0E0C13]/94 via-[#141020]/80 to-[#1A1329]/45 group-hover:from-[#120F1B]/90 group-hover:via-[#1B132B]/72 group-hover:to-[#24163B]/35'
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
                                      className={`w-4 h-4 rounded flex items-center justify-center border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#FF66AA] ${
                                        isChecked
                                          ? 'bg-[#FF66AA] border-[#FF66AA] text-[#0E0C13]'
                                          : 'border-white/45 bg-[#0E0C13]/80 text-transparent'
                                      }`}
                                    >
                                      <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                                    </span>
                                  </label>
                                </div>

                                <div role="cell" className="relative z-10 py-2.5 px-3 font-mono tabular-nums text-xs text-[#C4BAD6]">
                                  {song.onlineId}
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
                                        className="p-1 -ml-1 rounded text-[#B8AECB] hover:text-white hover:bg-white/[0.08] shrink-0 transition-colors"
                                      >
                                        {isExpanded ? (
                                          <ChevronDown className="w-4 h-4 text-[#FF8EC0]" aria-hidden="true" />
                                        ) : (
                                          <ChevronRight className="w-4 h-4" aria-hidden="true" />
                                        )}
                                      </button>
                                    )}
                                    <div className="flex flex-col min-w-0">
                                      <span className="text-sm font-semibold text-white truncate drop-shadow-sm">
                                        {song.title}
                                      </span>
                                      <span className="text-xs text-[#CFC6E0] truncate">
                                        {song.artist}
                                        {song.creator ? ` · mapped by ${song.creator}` : ''} · {song.difficulties}{' '}
                                        {song.difficulties === 1 ? 'diff' : 'diffs'}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div role="cell" className="relative z-10 py-2.5 px-3 text-right font-mono tabular-nums text-sm font-semibold whitespace-nowrap">
                                  <span className={`inline-flex items-center justify-end gap-1 ${getStarRatingColor(song.starRating)}`}>
                                    <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                                    {song.starRating.toFixed(2)}
                                  </span>
                                </div>

                                <div role="cell" className="relative z-10 py-2.5 px-3 text-sm text-[#EFEBF7] whitespace-nowrap">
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
                                        className="flex items-center justify-between gap-4 py-1 px-3 rounded-md bg-[#171124]/80 border border-white/[0.05] text-xs"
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
                                            <span className="text-[#9B90B0] truncate">
                                              mapped by {diff.creator}
                                            </span>
                                          )}
                                        </div>
                                        {diff.starRating !== undefined && (
                                          <span
                                            className={`font-mono tabular-nums font-semibold shrink-0 ${getStarRatingColor(diff.starRating)}`}
                                          >
                                            ★ {diff.starRating.toFixed(2)}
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

      {/* Update Countdown Modal */}
      {updateCountdown !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#161221] p-6 shadow-2xl text-center space-y-3">
            <RefreshCw className="w-8 h-8 text-[#FF66AA] mx-auto animate-spin" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-white">Updating Lazer Song Manager</h2>
            <p className="text-sm text-[#B8AECB]">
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
          <div className="w-full max-w-md rounded-xl bg-[#181224] border border-white/[0.12] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <h2 id="delete-modal-title" className="font-display text-lg font-bold text-white">
                Delete {songsToDelete.length} selected beatmap {songsToDelete.length === 1 ? 'set' : 'sets'}?
              </h2>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                aria-label="Close modal"
                className="text-[#8E82A4] hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#B8AECB] leading-relaxed">
              This removes the selected beatmap sets from your active library list and marks their OnlineIDs as removed in your exported file. Remember to close osu!lazer before modifying local files.
            </p>

            <div className="rounded-lg bg-[#110D1A] border border-white/[0.06] p-3 space-y-1.5 text-xs text-[#D6CEE4] max-h-36 overflow-y-auto">
              {songsToDelete.slice(0, 6).map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-white">{s.title} — {s.artist}</span>
                  <span className="font-mono tabular-nums text-[#8E82A4] shrink-0">{s.onlineId}</span>
                </div>
              ))}
              {songsToDelete.length > 6 && (
                <div className="text-[#9B90B0] pt-1">
                  and {songsToDelete.length - 6} more beatmap set(s)...
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[#241B36] hover:bg-[#312549] text-[#E9E4F2] whitespace-nowrap transition-colors"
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
          <div className="w-full max-w-lg rounded-xl bg-[#181224] border border-white/[0.12] p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#2B173D] border border-[#FF66AA]/40 flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5 text-[#FF66AA]" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="autodetect-modal-title" className="font-display text-lg font-bold text-white">
                    Auto-Detect Open osu!lazer on Windows
                  </h2>
                  <p className="text-xs text-[#A99FBC]">
                    Bridge endpoint: <span className="font-mono text-[#FF8EC0]">127.0.0.1:37215</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAutoDetectModal(false)}
                aria-label="Close modal"
                className="text-[#8E82A4] hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="rounded-lg bg-[#2A1432] border border-[#FF66AA]/45 p-3.5 space-y-2.5">
                <p className="text-xs text-[#F5D6E6] leading-relaxed">
                  <span className="font-semibold text-white">Preview frame detected:</span> Chrome and Edge block local <span className="font-mono">127.0.0.1</span> bridge connections inside embedded preview frames. Open LSM in a standalone tab first, then click <span className="font-semibold text-white">Auto-Detect Open osu!</span>.
                </p>
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#FF66AA] hover:bg-[#FF7CB7] text-[#0E0C13] transition-colors"
                >
                  Open Standalone Tab
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            )}

            <div className="rounded-lg bg-[#110D1A] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-white">
                  1. Windows Auto-Detect Helper (.bat)
                </span>
                <span
                  className={`font-mono text-[11px] ${
                    bridgeStatus?.connected ? 'text-emerald-400' : 'text-[#FF8EC0]'
                  }`}
                >
                  {bridgeStatus?.connected ? 'Bridge Connected' : 'Waiting for bridge...'}
                </span>
              </div>
              <p className="text-xs text-[#9B90B0] leading-relaxed">
                Detects running <span className="font-mono text-[#E9E4F2]">osu!.exe</span>, checks <span className="font-mono text-[#E9E4F2]">storage.ini</span>, <span className="font-mono text-[#E9E4F2]">%AppData%\osu</span>, and common drive paths, then reads <span className="font-mono text-[#E9E4F2]">client.realm</span> even while osu! is open.
              </p>
              <button
                type="button"
                onClick={handleDownloadBridgeBat}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                  isInIframe
                    ? 'bg-[#2B1F3F] hover:bg-[#382952] text-white border border-white/10'
                    : 'bg-[#FF66AA] hover:bg-[#FF7CB7] text-[#0E0C13]'
                }`}
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download Updated lsm-osu-bridge.bat
              </button>
              <p className="text-[11px] text-[#877C9B]">
                Double-click <span className="font-mono text-[#CFC6E0]">lsm-osu-bridge.bat</span> (click More info → Run anyway if Windows SmartScreen prompts) and leave the terminal window open.
              </p>
            </div>

            {/* Live Bridge Diagnostics & Custom Folder Override */}
            <div className="rounded-lg bg-[#110D1A] border border-white/[0.08] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#D6CEE4]">Connection Diagnostics</span>
                <button
                  type="button"
                  onClick={() => void pullFromWindowsBridge()}
                  className="px-2.5 py-1 rounded bg-[#241B36] hover:bg-[#312549] text-[11px] font-medium text-white transition-colors"
                >
                  Test Connection
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                <span className="text-[#8E82A4]">Bridge (127.0.0.1:37215)</span>
                <span className={`font-mono text-right ${bridgeStatus?.connected ? 'text-emerald-400' : 'text-[#CFC6E0]'}`}>
                  {bridgeStatus?.connected ? 'Reachable' : 'Not reachable'}
                </span>
                <span className="text-[#8E82A4]">osu!.exe Process</span>
                <span className={`font-mono text-right ${bridgeStatus?.osuRunning ? 'text-emerald-400' : 'text-[#CFC6E0]'}`}>
                  {bridgeStatus ? (bridgeStatus.osuRunning ? 'Running' : 'Not detected') : '—'}
                </span>
                <span className="text-[#8E82A4]">client.realm Found</span>
                <span className={`font-mono text-right ${bridgeStatus?.folderFound ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {bridgeStatus ? (bridgeStatus.folderFound ? 'Yes' : 'No') : '—'}
                </span>
              </div>
              {bridgeStatus?.folderPath && (
                <div className="text-[11px] font-mono text-[#B8AECB] truncate" title={bridgeStatus.folderPath}>
                  Checked: {bridgeStatus.folderPath}
                </div>
              )}
              {bridgeError && (
                <p className="text-[11px] text-amber-300 leading-relaxed">
                  {bridgeError}
                </p>
              )}

              <div className="pt-1 space-y-1.5">
                <label htmlFor="custom-bridge-folder" className="block text-[11px] text-[#9B90B0]">
                  Custom osu!lazer data folder (optional, if stored outside AppData):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="custom-bridge-folder"
                    type="text"
                    value={customBridgeFolder}
                    onChange={(e) => setCustomBridgeFolder(e.target.value)}
                    placeholder="e.g. D:\osu-lazer"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-[#181224] border border-white/[0.12] text-xs font-mono text-white placeholder-[#6D6285] focus:outline-none focus:border-[#FF66AA]"
                  />
                  <button
                    type="button"
                    onClick={() => void pullFromWindowsBridge(customBridgeFolder)}
                    className="px-3 py-1.5 rounded-md bg-[#FF66AA] hover:bg-[#FF7CB7] text-[#0E0C13] text-xs font-semibold whitespace-nowrap transition-colors"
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
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#241B36] hover:bg-[#312549] text-white transition-colors"
              >
                Select client.realm Manually
              </button>
              <button
                type="button"
                onClick={() => setShowAutoDetectModal(false)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-[#B8AECB] hover:text-white"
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
