// Fixed 60 Hz loop with an accumulator: setInterval alone drifts (Windows timers are ~15 ms),
// so we wake often and run as many fixed steps as real time requires.

import { TICK_MS } from '@chaitech/shared';
import { performance } from 'node:perf_hooks';
import { log } from './log';

/** At most this many steps per wake-up; beyond that we drop time instead of spiralling. */
const MAX_CATCHUP_STEPS = 5;

export interface TickStats {
  ticks: number;
  avgMs: number;
  maxMs: number;
  droppedMs: number;
}

export class GameLoop {
  private timer: NodeJS.Timeout | null = null;
  private last = 0;
  private acc = 0;
  private statTicks = 0;
  private statSum = 0;
  private statMax = 0;
  private statDropped = 0;

  constructor(private readonly onTick: () => void) {}

  start(): void {
    if (this.timer) return;
    this.last = performance.now();
    this.acc = 0;
    this.timer = setInterval(() => this.wake(), 4);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private wake(): void {
    const now = performance.now();
    this.acc += now - this.last;
    this.last = now;
    let steps = 0;
    while (this.acc >= TICK_MS && steps < MAX_CATCHUP_STEPS) {
      const t0 = performance.now();
      try {
        this.onTick();
      } catch (e) {
        log.error('tick failed', e);
      }
      const dt = performance.now() - t0;
      this.statTicks++;
      this.statSum += dt;
      if (dt > this.statMax) this.statMax = dt;
      this.acc -= TICK_MS;
      steps++;
    }
    if (this.acc >= TICK_MS) {
      this.statDropped += this.acc;
      this.acc = 0;
    }
  }

  /** Stats since the last call (then reset). */
  takeStats(): TickStats {
    const s: TickStats = {
      ticks: this.statTicks,
      avgMs: this.statTicks ? this.statSum / this.statTicks : 0,
      maxMs: this.statMax,
      droppedMs: this.statDropped,
    };
    this.statTicks = this.statSum = this.statMax = this.statDropped = 0;
    return s;
  }
}
