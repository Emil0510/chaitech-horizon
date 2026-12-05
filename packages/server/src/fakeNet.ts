// Dev-only network conditioner: FAKE_LATENCY=80 JITTER=30 LOSS=0.02 npm run dev
// On localhost latency is ~0 ms, so prediction bugs hide; this makes them visible.
//
// - Latency is round-trip: half is added to each direction.
// - Order is preserved per socket and direction (like TCP): a message is never delivered
//   before an earlier one, even with jitter.
// - Loss only drops "lossy" messages (snapshots, inputs). Socket.IO runs over TCP, so real
//   loss shows up as delay; dropping these two simulates the visible effect without
//   breaking reliable room events and acks.

import type { FakeNetConfig } from './config';

type Fn = (...args: unknown[]) => void;

interface Lane {
  lastDeliverAt: number;
}

export class FakeNet {
  readonly enabled: boolean;
  private lanes = new WeakMap<object, { out: Lane; in: Lane }>();

  constructor(
    private readonly cfg: FakeNetConfig,
    private readonly random: () => number = Math.random,
  ) {
    this.enabled = cfg.latencyMs > 0 || cfg.jitterMs > 0 || cfg.loss > 0;
  }

  describe(): string {
    return this.enabled
      ? `fake net ON: latency ${this.cfg.latencyMs} ms RTT, jitter +-${this.cfg.jitterMs} ms, loss ${(this.cfg.loss * 100).toFixed(1)}%`
      : 'fake net off';
  }

  private lane(socket: object, dir: 'out' | 'in'): Lane {
    let l = this.lanes.get(socket);
    if (!l) {
      l = { out: { lastDeliverAt: 0 }, in: { lastDeliverAt: 0 } };
      this.lanes.set(socket, l);
    }
    return l[dir];
  }

  private schedule(socket: object, dir: 'out' | 'in', lossy: boolean, run: () => void): void {
    if (!this.enabled) return run();
    if (lossy && this.random() < this.cfg.loss) return;
    const oneWay = this.cfg.latencyMs / 2 + (this.random() * 2 - 1) * (this.cfg.jitterMs / 2);
    const lane = this.lane(socket, dir);
    const at = Math.max(Date.now() + Math.max(0, oneWay), lane.lastDeliverAt);
    lane.lastDeliverAt = at;
    const delay = at - Date.now();
    if (delay <= 0) run();
    else setTimeout(run, delay);
  }

  /** Server -> client. */
  emit(socket: { emit: (ev: string, ...args: unknown[]) => unknown }, ev: string, payload: unknown, lossy = false) {
    this.schedule(socket, 'out', lossy, () => socket.emit(ev, payload));
  }

  /** Wrap an incoming handler (client -> server). Ack callbacks are delayed on the way back. */
  incoming<T extends Fn>(socket: object, handler: T, lossy = false): Fn {
    if (!this.enabled) return handler;
    return (...args: unknown[]) => {
      const last = args[args.length - 1];
      if (typeof last === 'function') {
        const ack = last as Fn;
        args[args.length - 1] = (...res: unknown[]) => this.schedule(socket, 'out', false, () => ack(...res));
      }
      this.schedule(socket, 'in', lossy, () => handler(...args));
    };
  }
}
