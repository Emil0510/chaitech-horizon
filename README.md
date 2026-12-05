# Chaitech Horizon

Simple 3D multiplayer arcade car racing game. Runs on localhost (and LAN). 2-4 players, lap race, join by room code.

**Status:** planning / knowledge base phase. No code yet.

## Stack (decided)
- Client: Three.js (3D, WebGL) + TypeScript + Vite
- Server: Node.js + TypeScript + Socket.IO (server-authoritative)
- Shared: TypeScript package for types, constants, physics step

## Docs
- [Vision & scope](docs/vision.md)
- [Gameplay](docs/gameplay.md)
- [Architecture](docs/architecture.md)
- [Netcode](docs/netcode.md)
- [Roadmap](docs/roadmap.md)
- [Team plan: Dev A / Dev B](docs/plans/README.md)
- [Open questions](docs/open-questions.md)
- [Decisions (ADRs)](docs/decisions/) (0001-0005)
- [Glossary](docs/glossary.md)

## Run (planned)
```bash
npm install
npm run dev   # server :3000 + client :5173
```
