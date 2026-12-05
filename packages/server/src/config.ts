import { SERVER_PORT } from '@chaitech/shared';

const num = (v: string | undefined, def: number): number => {
  if (v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

export interface FakeNetConfig {
  /** Round-trip latency to add, ms (applied half per direction). */
  latencyMs: number;
  /** +- random extra round-trip latency, ms. */
  jitterMs: number;
  /** 0..1 chance to drop a lossy message (snapshots and inputs only). */
  loss: number;
}

export interface ServerConfig {
  port: number;
  host: string;
  /** '*' = any origin. Otherwise localhost + private LAN ranges are allowed. */
  corsOrigin: string | undefined;
  fakeNet: FakeNetConfig;
  /** Log tick metrics every N seconds (0 = off). */
  metricsIntervalSec: number;
  /** Extra folder with track JSON files. Default: repo-root/tracks. */
  tracksDir: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: num(env.PORT, SERVER_PORT),
    host: env.HOST ?? '0.0.0.0',
    corsOrigin: env.CORS_ORIGIN,
    fakeNet: {
      latencyMs: Math.max(0, num(env.FAKE_LATENCY, 0)),
      jitterMs: Math.max(0, num(env.JITTER, 0)),
      loss: Math.min(1, Math.max(0, num(env.LOSS, 0))),
    },
    metricsIntervalSec: Math.max(0, num(env.METRICS_INTERVAL, 30)),
    tracksDir: env.TRACKS_DIR,
  };
}
