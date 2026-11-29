import type { BeatmapSet } from './beatmap';
import type { ScanSourceInfo } from '../utils/osuScanner';

export interface LsmAutoPullResponse {
  found: boolean;
  osuRunning?: boolean;
  sourcePath?: string;
  realmPath?: string;
  songs?: BeatmapSet[];
  info?: ScanSourceInfo;
}

export interface LsmPickFolderResponse extends LsmAutoPullResponse {
  canceled: boolean;
}

export interface LsmPickRealmResponse {
  canceled: boolean;
  kind?: 'json' | 'parsed' | 'buffer';
  fileName?: string;
  folderPath?: string;
  content?: string;
  buffer?: Uint8Array;
  found?: boolean;
  songs?: BeatmapSet[];
  info?: ScanSourceInfo;
}

export interface LsmDesktopAPI {
  isElectron: boolean;
  platform: string;
  autoPullOsu: (customPath?: string) => Promise<LsmAutoPullResponse>;
  pickOsuFolder: (initialPath?: string) => Promise<LsmPickFolderResponse>;
  pickRealmFile: (initialPath?: string) => Promise<LsmPickRealmResponse>;
  openOsuFolder: (folderPath?: string) => Promise<boolean>;
  openExternal: (url: string) => Promise<boolean>;
}

declare global {
  interface Window {
    lsmDesktop?: LsmDesktopAPI;
  }
}
