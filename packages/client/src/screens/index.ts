import { el, type App, type Screen, type ScreenId } from '../app';
import type { GameScene } from '../render/scene';
import { OfflineRace } from '../game/offlineRace';
import { DEFAULT_TRACK } from '../track/tracks';
import { CAR_MODELS, loadCarChoice, saveCarChoice } from '../render/carModels';

// Landing/lobby are B0 placeholders until B3. Race = B1 offline driving; full HUD in B5.

function panel(title: string, ...children: (Node | string)[]) {
  return el('div', { className: 'panel' }, el('h1', { textContent: title }), ...children);
}

function button(label: string, onClick: () => void) {
  return el('button', { textContent: label, onclick: onClick });
}

/** Car choice chips; the pick is remembered in this browser. */
function carPicker() {
  let current = loadCarChoice();
  const wrap = el('div', { className: 'car-picker', role: 'radiogroup' });
  wrap.setAttribute('aria-label', 'Car');
  const chips = CAR_MODELS.map((c) => {
    const b = el('button', { className: 'chip', type: 'button', textContent: c.name });
    b.setAttribute('role', 'radio');
    b.onclick = () => {
      current = c.id;
      saveCarChoice(c.id);
      sync();
    };
    return [c.id, b] as const;
  });
  const sync = () => chips.forEach(([id, b]) => b.setAttribute('aria-checked', String(id === current)));
  sync();
  wrap.append(el('span', { className: 'picker-label', textContent: 'Car' }), ...chips.map(([, b]) => b));
  return wrap;
}

export function createScreens(scene: GameScene) {
  return (app: App): Record<ScreenId, Screen> => ({
    landing: {
      enter(root) {
        root.append(
          panel(
            'Chaitech Horizon',
            el('p', { textContent: 'Arcade racing for 1–4 players.' }),
            carPicker(),
            button('Create room', () => app.go('lobby')),
            button('Drive offline', () => app.go('race')),
          ),
        );
      },
    },
    lobby: {
      enter(root) {
        root.append(
          panel(
            'Lobby',
            el('p', { textContent: 'Room code and player list arrive with A3/B3.' }),
            button('Start', () => app.go('race')),
            button('Back', () => app.go('landing')),
          ),
        );
      },
    },
    race: (() => {
      let race: OfflineRace | undefined;
      let onEsc: ((e: KeyboardEvent) => void) | undefined;
      return {
        enter(root: HTMLElement) {
          const speed = el('div', { className: 'speed' }, el('b', { textContent: '0' }), ' km/h');
          const lap = el('div', { className: 'lap' });
          const off = el('div', { className: 'tag off-track', textContent: 'OFF TRACK' });
          const wrong = el('div', { className: 'tag wrong-way', textContent: 'WRONG WAY' });
          off.hidden = wrong.hidden = true;
          root.append(
            el('div', { className: 'hud' }, wrong, off, lap, speed),
            el('div', { className: 'hud-help' }, 'WASD / arrows to drive · ` debug overlay · Esc menu'),
            el(
              'div',
              { className: 'hud-menu' },
              button('Menu', () => app.go('landing')),
            ),
          );
          const speedNum = speed.querySelector('b')!;
          race = new OfflineRace(
            scene,
            DEFAULT_TRACK,
            (h) => {
              speedNum.textContent = String(h.speedKmh);
              lap.textContent = `Lap ${h.lap}/${h.laps}`;
              off.hidden = !h.offTrack;
              wrong.hidden = !h.wrongWay;
            },
            loadCarChoice(),
          );
          race.start();
          onEsc = (e) => {
            if (e.code === 'Escape') app.go('landing');
          };
          window.addEventListener('keydown', onEsc);
        },
        leave() {
          race?.stop();
          race = undefined;
          if (onEsc) window.removeEventListener('keydown', onEsc);
        },
      };
    })(),
    results: {
      enter(root) {
        root.append(
          panel(
            'Results',
            el('p', { textContent: 'Positions and lap times come in B5.' }),
            button('Back to menu', () => app.go('landing')),
          ),
        );
      },
    },
  });
}
