# Chaitech Horizon

Simple 3D multiplayer arcade car racing game. Runs on localhost (and LAN). 2-4 players, lap race, join by room code.

**Status:** server + shared simulation implemented (Dev A, steps A0-A6). Client (Dev B) not started yet.

## Stack (decided)
- Client: Three.js (3D, WebGL) + TypeScript + Vite
- Server: Node.js + TypeScript + Socket.IO (server-authoritative)
- Shared: TypeScript package for types, constants, physics step

## Run
Needs Node.js 20+.

```bash
npm install
npm run dev        # server :3000 (+ client :5173 once packages/client exists)
npm test           # unit + socket integration tests
npm run typecheck
npm run lint
```

Health check: open http://localhost:3000 (shows rooms/players count).

### LAN play
1. Start `npm run dev` on one machine. The server log prints its LAN address.
2. Others open `http://<that-ip>:5173`. The client connects to `<that-ip>:3000`.
3. Allow Node.js through the firewall (ports 3000 and 5173) if Windows asks.

### Server options (environment variables)
| Var | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | Socket port |
| `HOST` | 0.0.0.0 | Bind address |
| `CORS_ORIGIN` | localhost + private LAN ranges | `*` or comma-separated origins |
| `FAKE_LATENCY` / `JITTER` / `LOSS` | 0 | Dev network conditioner, see [netcode](docs/netcode.md) |
| `METRICS_INTERVAL` | 30 | Tick-time/heap log interval in seconds (0 = off) |
| `TRACKS_DIR` | `<repo>/tracks` | Extra track JSON folder |

`npm run loadtest` runs 10 rooms x 4 cars for 3 rounds and reports tick time and heap (leak check).

## Docs
- [Vision & scope](docs/vision.md)
- [Gameplay](docs/gameplay.md)
- [Architecture](docs/architecture.md)
- [Netcode](docs/netcode.md)
- [Track format](docs/track-format.md)
- [Roadmap](docs/roadmap.md)
- [Team plan: Dev A / Dev B](docs/plans/README.md)
- [Open questions](docs/open-questions.md)
- [Decisions (ADRs)](docs/decisions/) (0001-0005)
- [Glossary](docs/glossary.md)

## Credits
- 3D models: [Car Kit](https://kenney.nl/assets/car-kit) and [Nature Kit](https://kenney.nl/assets/nature-kit) by [Kenney](https://www.kenney.nl) (CC0). License files in `packages/client/public/models/`.
