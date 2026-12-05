import { el, type App, type Screen, type ScreenId } from '../app';
import type { GameScene } from '../render/scene';

// B0 placeholders. Real landing/lobby come in B3, race HUD + results in B5.

function panel(title: string, ...children: (Node | string)[]) {
  return el('div', { className: 'panel' }, el('h1', { textContent: title }), ...children);
}

function button(label: string, onClick: () => void) {
  return el('button', { textContent: label, onclick: onClick });
}

export function createScreens(scene: GameScene) {
  return (app: App): Record<ScreenId, Screen> => ({
    landing: {
      enter(root) {
        root.append(
          panel(
            'Chaitech Horizon',
            el('p', { textContent: 'Arcade racing for 1–4 players.' }),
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
    race: {
      enter(root) {
        scene.start();
        root.append(
          el(
            'div',
            { className: 'hud' },
            button('Finish (debug)', () => app.go('results')),
          ),
        );
      },
      leave() {
        scene.stop();
      },
    },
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
