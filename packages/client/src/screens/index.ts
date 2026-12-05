import { el, type App, type Screen, type ScreenId } from '../app';
import type { GameScene } from '../render/scene';
import { OfflineRace } from '../game/offlineRace';
import { DEFAULT_TRACK } from '../track/tracks';
import { CAR_MODELS, loadCarChoice, saveCarChoice } from '../render/carModels';
import { OnlineRace } from '../game/onlineRace';
import { getTrack } from '../track/tracks';
import { ROOM_CODE_LENGTH, NAME_MAX_LENGTH, type RaceEvent, type RoomState } from '@chaitech/shared';
import {
  addBot,
  createRoom,
  joinRoom,
  leaveRoom,
  onRaceEvent,
  onRoom,
  removeBot,
  restartRoom,
  session,
  setTrack,
  startRace,
} from '../net/session';

const NAME_KEY = 'chaitech.name';
function loadName() {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}
function saveName(n: string) {
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    /* ignore */
  }
}
function fmtTime(ms: number | null | undefined) {
  if (ms == null) return '–';
  const s = ms / 1000;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`;
}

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
  return (app: App): Record<ScreenId, Screen> => {
    return {
      landing: {
        enter(root) {
          scene.setTrack(DEFAULT_TRACK);
          const name = el('input', {
            className: 'text',
            placeholder: 'Your name',
            maxLength: NAME_MAX_LENGTH,
            value: loadName(),
          });
          const code = el('input', {
            className: 'text code',
            placeholder: 'ROOM CODE',
            maxLength: ROOM_CODE_LENGTH,
            autocapitalize: 'characters',
          });
          const err = el('div', { className: 'error' });
          err.hidden = true;
          const fail = (m: string | undefined) => {
            err.textContent = m ?? '';
            err.hidden = !m;
            return !m;
          };
          const cleanName = () => {
            const n = name.value.trim();
            if (!n) return fail('Enter your name first.') && '';
            saveName(n);
            return n;
          };
          const create = button('Create room', async () => {
            const n = cleanName();
            if (!n) return;
            if (fail(await createRoom(n))) app.go('lobby');
          });
          const join = async () => {
            const n = cleanName();
            if (!n) return;
            if (!code.value.trim()) return void fail('Enter the room code.');
            if (fail(await joinRoom(code.value.trim().toUpperCase(), n))) app.go('lobby');
          };
          code.onkeydown = (e) => {
            if (e.key === 'Enter') void join();
          };
          root.append(
            panel(
              'Chaitech Horizon',
              el('p', { textContent: 'Arcade racing for 1–4 players.' }),
              name,
              carPicker(),
              create,
              el(
                'div',
                { className: 'join-row' },
                code,
                button('Join', () => void join()),
              ),
              err,
              button('Drive offline', () => app.go('race-offline')),
            ),
          );
        },
      },
      lobby: (() => {
        let off: (() => void) | undefined;
        return {
          enter(root: HTMLElement) {
            if (!session.room) return void app.go('landing');
            const box = el('div', { className: 'panel lobby' });
            root.append(box);
            const err = el('div', { className: 'error' });
            const run = async (p: Promise<string | undefined>) => {
              const m = await p;
              err.textContent = m ?? '';
              err.hidden = !m;
            };
            const render = (r: RoomState | undefined) => {
              if (!r) return void app.go('landing');
              if (r.phase === 'countdown' || r.phase === 'racing') return void app.go('race');
              scene.setTrack(getTrack(r.trackId));
              const host = session.isHost;
              const url = `${location.protocol}//${location.host}`;
              const players = r.players.map((p) =>
                el(
                  'li',
                  {},
                  el('span', { className: `dot slot${p.slot}` }),
                  el('span', { className: 'pname', textContent: p.name + (p.isBot ? ' (bot)' : '') }),
                  p.isHost ? el('span', { className: 'tag host', textContent: 'HOST' }) : '',
                  p.id === session.playerId ? el('span', { className: 'tag you', textContent: 'YOU' }) : '',
                  host && p.isBot ? button('✕', () => void run(removeBot(p.id))) : '',
                ),
              );
              const trackSel = el('select', { className: 'text', disabled: !host });
              for (const t of r.tracks)
                trackSel.append(el('option', { value: t.id, textContent: t.name, selected: t.id === r.trackId }));
              trackSel.onchange = () => void run(setTrack(trackSel.value));
              const copy = button('Copy link', () => {
                void navigator.clipboard?.writeText(url).catch(() => undefined);
                copy.textContent = 'Copied';
              });
              box.replaceChildren(
                el('h1', { textContent: 'Lobby' }),
                el('div', { className: 'roomcode', textContent: r.code }),
                el('p', { textContent: `Friends on this network open ${url} and join with this code.` }),
                copy,
                el('ul', { className: 'players' }, ...players),
                el('label', { className: 'row' }, 'Track', trackSel),
                host ? button('Add bot', () => void run(addBot())) : '',
                host
                  ? button('Start race', () => void run(startRace()))
                  : el('p', { textContent: 'Waiting for the host to start…' }),
                button('Leave', () => {
                  leaveRoom();
                  app.go('landing');
                }),
                err,
              );
              err.hidden = !err.textContent;
            };
            render(session.room);
            off = onRoom(render);
          },
          leave() {
            off?.();
          },
        };
      })(),
      race: (() => {
        let race: OnlineRace | undefined;
        let offs: (() => void)[] = [];
        return {
          enter(root: HTMLElement) {
            const room = session.room;
            if (!room) return void app.go('landing');
            const track = getTrack(room.trackId);
            scene.setTrack(track);
            const speed = el('div', { className: 'speed' }, el('b', { textContent: '0' }), ' km/h');
            const lap = el('div', { className: 'lap' });
            const place = el('div', { className: 'lap place' });
            const clock = el('div', { className: 'clock' });
            const off = el('div', { className: 'tag off-track', textContent: 'OFF TRACK' });
            const wrong = el('div', { className: 'tag wrong-way', textContent: 'WRONG WAY' });
            const banner = el('div', { className: 'banner' });
            off.hidden = wrong.hidden = banner.hidden = true;
            root.append(
              el('div', { className: 'hud' }, wrong, off, place, lap, clock, speed),
              banner,
              el('div', { className: 'hud-help' }, 'WASD / arrows to drive · ` debug overlay'),
              el(
                'div',
                { className: 'hud-menu' },
                button('Leave', () => {
                  leaveRoom();
                  app.go('landing');
                }),
              ),
            );
            const speedNum = speed.querySelector('b')!;
            let bannerTimer: ReturnType<typeof setTimeout> | undefined;
            const show = (t: string, ms = 0) => {
              banner.textContent = t;
              banner.hidden = false;
              clearTimeout(bannerTimer);
              if (ms) bannerTimer = setTimeout(() => (banner.hidden = true), ms);
            };
            race = new OnlineRace(
              scene,
              track,
              () => session.room,
              (h) => {
                speedNum.textContent = String(h.speedKmh);
                lap.textContent = `Lap ${h.lap}/${h.laps}`;
                place.textContent = `P${h.place}/${h.players}`;
                clock.textContent = fmtTime(h.raceTimeMs);
                off.hidden = !h.offTrack;
                wrong.hidden = !h.wrongWay;
                if (h.finished) show('Finished! Waiting for the others…');
              },
              loadCarChoice(),
            );
            race.start();
            offs = [
              onRaceEvent((e: RaceEvent) => {
                if (e.type === 'countdown') show(String(e.value));
                else if (e.type === 'go') show('GO!', 900);
                else if (e.type === 'timeout-started') show(`Race ends in ${Math.round(e.endsInMs / 1000)}s`, 3000);
                else if (e.type === 'results') app.go('results');
                else if (e.type === 'player-left') show(`${e.name} left`, 2500);
              }),
              onRoom((r) => {
                if (!r) app.go('landing');
                else if (r.phase === 'lobby') app.go('lobby');
              }),
            ];
          },
          leave() {
            offs.forEach((f) => f());
            offs = [];
            race?.stop();
            race = undefined;
          },
        };
      })(),
      'race-offline': (() => {
        let race: OfflineRace | undefined;
        let onEsc: ((e: KeyboardEvent) => void) | undefined;
        return {
          enter(root: HTMLElement) {
            scene.setTrack(DEFAULT_TRACK);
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
      results: (() => {
        let off: (() => void) | undefined;
        return {
          enter(root: HTMLElement) {
            const rows = (session.results ?? []).map((r) =>
              el(
                'tr',
                {},
                el('td', { textContent: String(r.place) }),
                el('td', { textContent: r.name }),
                el('td', { textContent: r.finished ? fmtTime(r.totalTimeMs) : 'DNF' }),
                el('td', { textContent: fmtTime(r.bestLapMs) }),
              ),
            );
            const head = el('tr', {}, ...['#', 'Player', 'Time', 'Best lap'].map((t) => el('th', { textContent: t })));
            const wait = el('p', { textContent: 'Waiting for the host to restart…' });
            root.append(
              panel(
                'Results',
                el('table', { className: 'results' }, head, ...rows),
                session.isHost ? button('Back to lobby', () => void restartRoom()) : wait,
                button('Leave', () => {
                  leaveRoom();
                  app.go('landing');
                }),
              ),
            );
            off = onRoom((r) => {
              if (!r) app.go('landing');
              else if (r.phase === 'lobby') app.go('lobby');
            });
          },
          leave() {
            off?.();
          },
        };
      })(),
    };
  };
}
