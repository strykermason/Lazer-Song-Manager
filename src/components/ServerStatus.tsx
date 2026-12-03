import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  Server,
  Users,
  Wifi,
  XCircle,
} from 'lucide-react';

type ServiceHealth = 'checking' | 'operational' | 'laggy' | 'unreachable';

interface ServiceEndpoint {
  id: string;
  name: string;
  role: string;
  url: string;
  corsReadable: boolean;
}

interface ProbeResult {
  id: string;
  name: string;
  role: string;
  url: string;
  health: ServiceHealth;
  latencyMs: number | null;
  lastChecked: string | null;
  detail: string;
  historyMs: number[];
}

const OFFICIAL_STATUS_EMBED_URL =
  'https://p.datadoghq.com/sb/irf3GA-d0487cdd379b9a8548c02e26a504dd29?theme=dark&live=true';

const SERVICE_ENDPOINTS: ServiceEndpoint[] = [
  {
    id: 'osu-web',
    name: 'osu! Web & lazer Gateway',
    role: 'Account login, score submission & web API',
    url: 'https://osu.ppy.sh/favicon.ico',
    corsReadable: false,
  },
  {
    id: 'osu-assets',
    name: 'osu! Beatmap & Cover CDN',
    role: 'Beatmap thumbnails, covers & static assets',
    url: 'https://assets.ppy.sh/beatmaps/1011011/covers/cover.jpg',
    corsReadable: false,
  },
  {
    id: 'osu-preview',
    name: 'Audio Preview Edge',
    role: 'Song audio preview streaming (b.ppy.sh)',
    url: 'https://b.ppy.sh/preview/320118.mp3',
    corsReadable: false,
  },
  {
    id: 'osu-status',
    name: 'Official Status Website (status.ppy.sh)',
    role: 'Live osu!lazer player counts & server telemetry',
    url: 'https://status.ppy.sh/',
    corsReadable: false,
  },
  {
    id: 'mirror-catboy',
    name: 'Catboy Beatmap Mirror',
    role: 'Direct .osz mirror search & downloads',
    url: 'https://catboy.best/api/v2/search?limit=1',
    corsReadable: true,
  },
];

const LAG_THRESHOLD_MS = 450;
const TIMEOUT_MS = 5000;

export default function ServerStatus() {
  const [probes, setProbes] = useState<ProbeResult[]>(() =>
    SERVICE_ENDPOINTS.map((ep) => ({
      id: ep.id,
      name: ep.name,
      role: ep.role,
      url: ep.url,
      health: 'checking',
      latencyMs: null,
      lastChecked: null,
      detail: 'Waiting for first check...',
      historyMs: [],
    }))
  );
  const [isChecking, setIsChecking] = useState(false);
  const [autoRefreshSec] = useState<number>(4);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [embedRefreshKey, setEmbedRefreshKey] = useState(0);
  // Collapsed by default: the official dashboard is a heavy 560px embed, so it
  // only loads once the user asks for it.
  const [showOfficialStatus, setShowOfficialStatus] = useState(false);

  const isCheckingRef = useRef(false);

  const runHealthChecks = useCallback(async () => {
    if (isCheckingRef.current) return;
    isCheckingRef.current = true;
    setIsChecking(true);

    const results = await Promise.all(
      SERVICE_ENDPOINTS.map(async (ep) => {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
        const started = performance.now();

        try {
          const cacheBuster = ep.url.includes('?') ? `&_t=${Date.now()}` : `?_t=${Date.now()}`;
          const response = await fetch(`${ep.url}${cacheBuster}`, {
            method: ep.corsReadable ? 'GET' : 'HEAD',
            mode: ep.corsReadable ? 'cors' : 'no-cors',
            cache: 'no-store',
            signal: controller.signal,
          });

          const elapsed = Math.max(1, Math.round(performance.now() - started));
          const nowLabel = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });

          if (ep.corsReadable && !response.ok) {
            return {
              id: ep.id,
              health: response.status >= 500 ? ('unreachable' as const) : ('laggy' as const),
              latencyMs: elapsed,
              lastChecked: nowLabel,
              detail: `HTTP ${response.status} response from endpoint.`,
            };
          }

          const health: ServiceHealth = elapsed >= LAG_THRESHOLD_MS ? 'laggy' : 'operational';
          return {
            id: ep.id,
            health,
            latencyMs: elapsed,
            lastChecked: nowLabel,
            detail:
              health === 'laggy'
                ? `High latency detected (${elapsed} ms >= ${LAG_THRESHOLD_MS} ms threshold).`
                : ep.corsReadable
                  ? `HTTP ${response.status} OK in ${elapsed} ms.`
                  : `Reachable from browser in ${elapsed} ms.`,
          };
        } catch (err) {
          const nowLabel = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          const isTimeout = err instanceof DOMException && err.name === 'AbortError';
          return {
            id: ep.id,
            health: 'unreachable' as const,
            latencyMs: null,
            lastChecked: nowLabel,
            detail: isTimeout
              ? `Timed out after ${TIMEOUT_MS / 1000}s.`
              : 'Blocked by network/CORS or endpoint offline.',
          };
        } finally {
          window.clearTimeout(timeoutId);
        }
      })
    );

    setProbes((prev) =>
      prev.map((item) => {
        const update = results.find((r) => r.id === item.id);
        if (!update) return item;
        const nextHistory =
          update.latencyMs !== null
            ? [...item.historyMs, update.latencyMs].slice(-12)
            : item.historyMs;
        return {
          ...item,
          health: update.health,
          latencyMs: update.latencyMs,
          lastChecked: update.lastChecked,
          detail: update.detail,
          historyMs: nextHistory,
        };
      })
    );

    setLastRunAt(
      new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
    setIsChecking(false);
    isCheckingRef.current = false;
  }, []);

  useEffect(() => {
    void runHealthChecks();
  }, [runHealthChecks]);

  useEffect(() => {
    if (autoRefreshSec === 0) return;
    const id = window.setInterval(() => {
      void runHealthChecks();
    }, autoRefreshSec * 1000);
    return () => window.clearInterval(id);
  }, [autoRefreshSec, runHealthChecks]);

  const summary = useMemo(() => {
    const operational = probes.filter((p) => p.health === 'operational').length;
    const laggy = probes.filter((p) => p.health === 'laggy').length;
    const unreachable = probes.filter((p) => p.health === 'unreachable').length;
    const latencies = probes
      .map((p) => p.latencyMs)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);

    const medianLatency =
      latencies.length > 0 ? latencies[Math.floor(latencies.length / 2)] : null;

    let overallLabel = 'Checking Services...';
    let overallTone: 'good' | 'warn' | 'down' = 'good';

    if (probes.every((p) => p.health === 'checking')) {
      overallLabel = 'Checking Services...';
    } else if (unreachable === probes.length) {
      overallLabel = 'External Endpoints Unreachable from Browser';
      overallTone = 'down';
    } else if (unreachable > 0 || laggy > 0) {
      overallLabel = laggy > 0 ? 'Partial Degradation / Elevated Latency' : 'Partial Service Disruption';
      overallTone = 'warn';
    } else {
      overallLabel = 'All Probed Services Operational';
      overallTone = 'good';
    }

    return { operational, laggy, unreachable, medianLatency, overallLabel, overallTone };
  }, [probes]);

  return (
    <div className="flex-1 min-w-0 flex flex-col p-6 gap-6 max-w-[1440px] w-full mx-auto">
      {/* Header & Controls */}
      <section className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 ${
              summary.overallTone === 'good'
                ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                : summary.overallTone === 'warn'
                  ? 'bg-amber-500/10 border-amber-400/30 text-amber-300'
                  : 'bg-red-500/10 border-red-400/30 text-red-300'
            }`}
          >
            <Activity className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h1 className="font-display text-xl font-bold text-white truncate">
              {summary.overallLabel}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              Live browser latency probes across osu! endpoints and beatmap mirrors
              {lastRunAt ? ` · Last checked ${lastRunAt}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-white/[0.1] text-xs font-medium text-[var(--text-muted)]">
            <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${isChecking ? 'animate-spin' : ''}`} aria-hidden="true" />
            Auto-checking every 4s
          </span>
        </div>
      </section>

      {/* Top Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-4 space-y-1">
          <span className="text-xs text-[var(--text-muted)]">Services Healthy</span>
          <div className="font-mono tabular-nums text-2xl font-bold text-emerald-300">
            {summary.operational} / {probes.length}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-4 space-y-1">
          <span className="text-xs text-[var(--text-muted)]">Laggy / High Latency</span>
          <div className="font-mono tabular-nums text-2xl font-bold text-amber-300">
            {summary.laggy}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-4 space-y-1">
          <span className="text-xs text-[var(--text-muted)]">Unreachable / Blocked</span>
          <div className="font-mono tabular-nums text-2xl font-bold text-red-400">
            {summary.unreachable}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[var(--surface)] p-4 space-y-1">
          <span className="text-xs text-[var(--text-muted)]">Median Latency</span>
          <div className="font-mono tabular-nums text-2xl font-bold text-white">
            {summary.medianLatency !== null ? `${summary.medianLatency} ms` : '—'}
          </div>
        </div>
      </section>

      {/* Live Official osu!lazer Status Dashboard (status.ppy.sh) */}
      <section className="rounded-xl border border-white/[0.08] bg-[var(--surface)] overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowOfficialStatus((open) => !open)}
            aria-expanded={showOfficialStatus}
            aria-controls="official-osu-status-embed"
            className="flex items-center gap-2.5 text-left min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            {showOfficialStatus ? (
              <ChevronDown className="w-4 h-4 text-[var(--text-subtle)] shrink-0" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[var(--text-subtle)] shrink-0" aria-hidden="true" />
            )}
            <Users className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block font-display text-sm font-semibold text-white">
                Official osu! Status & Live lazer Player Count
              </span>
              <span className="block text-xs text-[var(--text-muted)]">
                {showOfficialStatus
                  ? "Live feed from osu!'s official status dashboard (status.ppy.sh)"
                  : 'Collapsed — expand to load the official status dashboard'}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {showOfficialStatus && (
              <button
                type="button"
                onClick={() => setEmbedRefreshKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--surface-3)] hover:bg-[var(--surface-3)] border border-white/[0.1] text-white whitespace-nowrap transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                Reload Feed
              </button>
            )}

            <a
              href="https://status.ppy.sh/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--surface-2)] hover:bg-[#241B35] border border-white/[0.1] text-[var(--text)] whitespace-nowrap transition-colors"
            >
              <span>Open status.ppy.sh</span>
              <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            </a>
          </div>
        </div>

        {showOfficialStatus && (
          <div id="official-osu-status-embed" className="bg-[#1D1C1F] w-full h-[560px] border-t border-white/[0.08]">
            <iframe
              key={embedRefreshKey}
              src={OFFICIAL_STATUS_EMBED_URL}
              title="Official osu! server status and lazer player count"
              className="w-full h-full border-0"
              loading="lazy"
            />
          </div>
        )}
      </section>

      {/* Endpoint Latency Probes */}
      <section className="rounded-xl border border-white/[0.08] bg-[var(--surface)] overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white">
              osu! Infrastructure & Mirror Probes
            </h2>
          </div>
          <span className="font-mono tabular-nums text-xs text-[var(--text-muted)]">
            Lag threshold: {LAG_THRESHOLD_MS} ms
          </span>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {probes.map((probe) => (
            <div
              key={probe.id}
              className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-white/[0.02]"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-semibold text-white truncate">
                    {probe.name}
                  </span>
                </div>
                <div className="text-xs text-[var(--text-muted)] truncate">
                  {probe.role} · {probe.detail}
                </div>
              </div>

              {probe.historyMs.length > 1 && (
                <div
                  className="hidden sm:flex items-end gap-0.5 h-6 px-2"
                  title={`Recent latencies: ${probe.historyMs.join('ms, ')}ms`}
                >
                  {(() => {
                    const maxMs = Math.max(LAG_THRESHOLD_MS, ...probe.historyMs);
                    return probe.historyMs.map((ms, idx) => {
                      const pct = Math.max(18, Math.round((ms / maxMs) * 100));
                      return (
                        <span
                          key={idx}
                          style={{ height: `${pct}%` }}
                          className={`w-1.5 rounded-t ${
                            ms >= LAG_THRESHOLD_MS ? 'bg-amber-400' : 'bg-[var(--accent)]'
                          }`}
                        />
                      );
                    });
                  })()}
                </div>
              )}

              <div className="flex items-center gap-4 shrink-0">
                <span className="font-mono tabular-nums text-xs text-[var(--text-muted)] w-16 text-right">
                  {probe.latencyMs !== null ? `${probe.latencyMs} ms` : '—'}
                </span>

                <div className="w-28 flex items-center justify-end gap-1.5 text-xs font-medium whitespace-nowrap">
                  {probe.health === 'operational' && (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span className="text-emerald-300">Operational</span>
                    </>
                  )}
                  {probe.health === 'laggy' && (
                    <>
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                      <span className="text-amber-300">Laggy</span>
                    </>
                  )}
                  {probe.health === 'unreachable' && (
                    <>
                      <XCircle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
                      <span className="text-red-300">Unreachable</span>
                    </>
                  )}
                  {probe.health === 'checking' && (
                    <>
                      <Wifi className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                      <span className="text-[var(--text-muted)]">Checking</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
