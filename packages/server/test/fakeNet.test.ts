import { describe, expect, it, vi } from 'vitest';
import { FakeNet } from '../src/fakeNet';

describe('FakeNet', () => {
  it('is a pass-through when off', () => {
    const net = new FakeNet({ latencyMs: 0, jitterMs: 0, loss: 0 });
    const sent: unknown[] = [];
    net.emit({ emit: (_e, p) => sent.push(p) }, 'x', 1);
    expect(sent).toEqual([1]);
    const h = () => {};
    expect(net.incoming({}, h)).toBe(h);
  });

  it('delays by half the RTT each way, keeps order, drops only lossy messages', () => {
    vi.useFakeTimers();
    let r = 0;
    const randoms = [0.9, 0.0, 0.5]; // jitter: +, -, 0
    const net = new FakeNet({ latencyMs: 80, jitterMs: 30, loss: 0.5 }, () => randoms[r++ % 3]!);
    const sent: number[] = [];
    const sock = { emit: (_e: string, p: unknown) => sent.push(p as number) };
    // reliable: never dropped even though random < loss
    net.emit(sock, 'a', 1);
    net.emit(sock, 'a', 2);
    vi.advanceTimersByTime(30);
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(40);
    expect(sent).toEqual([1, 2]); // second had less jitter but still arrives after the first
    vi.useRealTimers();
  });

  it('drops lossy messages at the configured rate', () => {
    const net = new FakeNet({ latencyMs: 0, jitterMs: 0, loss: 1 });
    const sent: unknown[] = [];
    net.emit({ emit: (_e, p) => sent.push(p) }, 'snapshot', 1, true);
    net.emit({ emit: (_e, p) => sent.push(p) }, 'room:state', 2, false);
    expect(sent).toEqual([2]);
  });
});
