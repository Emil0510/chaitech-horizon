import type { InputFrame } from '@chaitech/shared';

// Keyboard sampler: WASD / arrows -> InputFrame. Steering ramps so tapping a key gives small
// corrections instead of full lock (keyboards are digital).
const STEER_IN = 5; // per second towards full lock
const STEER_OUT = 9; // per second back to centre

const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const BLOCK_SCROLL = new Set([...UP, ...DOWN, ...LEFT, ...RIGHT, 'Space']);

export class KeyboardInput {
  private down = new Set<string>();
  private steer = 0;
  private seq = 0;

  private onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    if (BLOCK_SCROLL.has(e.code)) e.preventDefault();
    if (e.type === 'keydown') this.down.add(e.code);
    else this.down.delete(e.code);
  };
  private onBlur = () => this.down.clear();

  attach() {
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);
  }

  detach() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
    this.down.clear();
  }

  private any(codes: string[]) {
    return codes.some((c) => this.down.has(c));
  }

  /** Call once per simulation tick. */
  sample(dt: number): InputFrame {
    const target = (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0);
    const rate = target === 0 || Math.sign(target) !== Math.sign(this.steer) ? STEER_OUT : STEER_IN;
    const step = rate * dt;
    this.steer += Math.max(-step, Math.min(step, target - this.steer));
    return {
      seq: ++this.seq,
      throttle: this.any(UP) ? 1 : 0,
      brake: this.any(DOWN) ? 1 : 0,
      steer: this.steer,
    };
  }
}
