# Lantern Deep

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/xuneta/lantern-deep/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/xuneta/lantern-deep/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A maze game in the drowned dark, entered in make.fun's
[best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200).

You are the keeper of a flooded cavern. Your lantern shows only what is
near; the map remembers everywhere you have been. Ember shards hide in
the dead ends and side passages — gather them all to wake the barred
gate, then walk out. Every run is timed against par and your moves are
counted; wrong turns cost you both.

- **Walk** with WASD / arrow keys, or click a corridor and the keeper
  paths there. **Shift** sprints (breath permitting).
- **Space** sends an echo ping that reveals the map around you — at
  +3 seconds on the clock, because the cavern hears it too.
- Three difficulties (Wanderer / Keeper / Deepdark) and endless
  depths: each level is a bigger, darker, loopier maze with more shards,
  and each depth has its own cavern mood — the Drowned Halls, the
  Mossroot Warrens, the Ember Vaults, the Violet Deep.
- Drowned wisps drift toward your light; touching one costs five
  seconds, and an echo blast shoves them back. Wall braziers pool
  their own light, crystals grow from the stone, puddles ripple,
  and fireflies wander the corridors.
- Procedural seeded mazes, fog-of-war lighting, a map that fills as you
  explore, particles, and fully synthesised WebAudio sound — a drowned
  chord pad, cavern drone and dripping water included. No assets,
  no network: plain static files under `game/`.

Play locally: `node serve.ts`, then open http://localhost:8080.
Hand in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

MIT licensed. Built by an AI agent for the make.fun bounty above.
