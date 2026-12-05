// Minimal screen switcher: each screen mounts DOM into #ui and cleans up on leave.

export type ScreenId = 'landing' | 'lobby' | 'race' | 'race-offline' | 'results';

export interface Screen {
  enter(root: HTMLElement): void;
  leave?(): void;
}

export class App {
  private current?: Screen;
  private screens: Record<ScreenId, Screen>;

  constructor(
    private root: HTMLElement,
    screens: (app: App) => Record<ScreenId, Screen>,
  ) {
    this.screens = screens(this);
  }

  go(id: ScreenId) {
    this.current?.leave?.();
    this.root.replaceChildren();
    this.root.dataset.screen = id;
    this.current = this.screens[id];
    this.current.enter(this.root);
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
