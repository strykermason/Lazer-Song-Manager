import { useCallback, useEffect, useState } from 'react';
import { Loader2, RotateCcw, Save, X } from 'lucide-react';

interface BackupEntry {
  name: string;
  sizeBytes: number;
  createdAtMs: number;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function RealmBackups({
  realmPath,
  onRestored,
  onClose,
}: {
  realmPath: string;
  /** Receives the realm path that was just restored, so it can be reloaded from its own folder. */
  onRestored: (restoredRealmPath: string) => void;
  onClose: () => void;
}) {
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(
        `/api/local-osu/realm/backups?realmPath=${encodeURIComponent(realmPath)}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not read the backup folder.');
      setBackups(Array.isArray(data.backups) ? data.backups : []);
    } catch (err: any) {
      setError(err?.message || 'Could not read the backup folder.');
    } finally {
      setIsLoading(false);
    }
  }, [realmPath]);

  useEffect(() => {
    void load();
  }, [load]);

  const createBackup = async () => {
    setBusyAction('create');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/local-osu/realm/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ realmPath }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not create a backup.');
      setBackups(Array.isArray(data.backups) ? data.backups : []);
      setNotice(`Saved ${String(data.created || 'a backup').replace('client.realm.lsm-backup-', '')}.`);
    } catch (err: any) {
      setError(err?.message || 'Could not create a backup.');
    } finally {
      setBusyAction(null);
    }
  };

  const restore = async (name: string) => {
    setBusyAction(name);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/local-osu/realm/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ realmPath, name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Restore failed.');
      setBackups(Array.isArray(data.backups) ? data.backups : []);
      setConfirming(null);
      setNotice('Library restored — reloading your beatmaps.');
      onRestored(realmPath);
    } catch (err: any) {
      setError(err?.message || 'Restore failed.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="realm-backups-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/[0.12] bg-[var(--surface)] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 id="realm-backups-title" className="font-display text-lg font-bold text-white">
              client.realm Backups
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              A snapshot is saved before every change. Restore one to undo a whole session.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backups"
            className="p-1 rounded-md text-[var(--text-subtle)] hover:text-white hover:bg-white/[0.08] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--text-subtle)] truncate" title={realmPath}>
            {backups.length} {backups.length === 1 ? 'backup' : 'backups'} · keeps the newest 10
          </span>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void createBackup()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--bg)] whitespace-nowrap transition-colors"
          >
            {busyAction === 'create' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Back up now
          </button>
        </div>

        {(error || notice) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`mx-5 mt-3 px-3 py-2 rounded-lg text-xs border ${
              error
                ? 'bg-[#E54256]/15 border-[#E54256]/40 text-[#FF7A8A]'
                : 'bg-[var(--surface-2)] border-white/[0.08] text-[var(--text-muted)]'
            }`}
          >
            {error || notice}
          </div>
        )}

        <div className="max-h-[52vh] overflow-y-auto px-5 py-3 space-y-1.5">
          {isLoading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Reading backups…
            </div>
          ) : backups.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              No backups yet. One is created automatically the first time you delete a set.
            </p>
          ) : (
            backups.map((backup) => (
              <div
                key={backup.name}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-white/[0.06]"
              >
                <div className="min-w-0">
                  <div className="text-sm text-[var(--text-strong)] font-medium tabular-nums">
                    {new Date(backup.createdAtMs).toLocaleString()}
                  </div>
                  <div className="text-[11px] text-[var(--text-subtle)] font-mono">
                    {formatSize(backup.sizeBytes)}
                  </div>
                </div>
                {confirming === backup.name ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void restore(backup.name)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[#E54256] hover:bg-[#E54256]/85 disabled:opacity-60 text-white whitespace-nowrap"
                    >
                      {busyAction === backup.name ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      Replace library
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming(null)}
                      className="px-2 py-1.5 rounded-md text-xs text-[var(--text-muted)] hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => setConfirming(backup.name)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[var(--surface-3)] hover:bg-[var(--surface-active)] border border-white/[0.1] text-[var(--text)] disabled:opacity-60 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                    Restore
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="px-5 py-3 border-t border-white/[0.08] text-[11px] text-[var(--text-subtle)]">
          Restoring needs osu!lazer closed, and snapshots the current library first — so you can put it
          back afterwards.
        </div>
      </div>
    </div>
  );
}
