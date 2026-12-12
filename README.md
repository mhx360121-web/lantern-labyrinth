# Lantern Labyrinth 🏮

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/mhx360121-web/lantern-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/mhx360121-web/lantern-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Five floors of night maze. One lantern. Every key, then the gate.

You are the night-watch keeper of a labyrinth that rearranges itself each
run. Your lantern lights a small circle of corridor; beyond it, the maze
is memory and guesswork. Each floor chains its exit gate shut until you
have gathered every key hidden in its far corners — and hooded sentinels
patrol the dark, hunting by scent when you stray too close.

![The title over the first floor](screenshots/1-title.jpg)
![Floor 3, mid-hunt](screenshots/2-play.jpg)
![Dawn over the Labyrinth](screenshots/3-escape.jpg)

## How to play

| Input | Action |
| --- | --- |
| **WASD / arrow keys** | Walk the corridors |
| **Mouse click** | Pathfind to a corridor (a dashed gold route previews the walk; hovering previews it too) |
| **P / Esc** | Pause |
| **M** | Mute |
| **Enter** | Start, descend to the next floor, restart |

- **Keys** open the gate. The chained portal turns green and throws a
  beam of light once the last key is in hand; step through to descend.
- **Gems** (+50) glitter in dead ends, rewarding detours. Keys are +150.
- **Sentinels** patrol at random, but within 6 cells they catch your
  scent and hunt along the shortest corridor. A touch costs one heart
  and 10 seconds, and sends every sentinel back to its post.
- **The night map** (right panel) fills in as you explore: gold dots are
  keys you have seen, ✦ is the way out, red dots are sentinels in your
  light, and the bar tracks how much of the floor you have charted.
- Clearing a floor scores **+500**, plus **10 points per second** you
  beat its par time by. Three hearts must last all five floors.
- Your best score is kept in `localStorage`.

## The five floors

| Floor | Name | Maze | Keys | Sentinels | Lantern | Par |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | The Gatehouse Yard | 15×11 | 1 | 1 | wide | 0:55 |
| 2 | The Cistern Rows | 19×13 | 1 | 2 | | 1:15 |
| 3 | The Bell Foundry | 23×15 | 2 | 3 | | 1:40 |
| 4 | The Widow's Arcade | 27×17 | 2 | 4 | | 2:10 |
| 5 | The Lantern Deep | 31×21 | 3 | 5 | narrow | 2:50 |

Every floor is generated fresh: a recursive-backtracker carve, then a
"braid" pass that knocks out some walls to create loops — so chases are
escapable and routes are choices, not a single forced path. Fog of war
keeps unexplored corridors black, remembered ones cold blue-grey, and
the lantern's circle warm.

## Run it

The game is static files with zero external references — no build step,
no network, no assets. Every sound is synthesized with WebAudio.

```sh
node serve.ts            # then open http://localhost:4173/
# or serve game/ with any static file server
```

Add `?seed=1234` to replay a particular night's labyrinth, and
`?shot=start|play|end&seed=1` for the deterministic states the
screenshots were rendered from.

## Build the submission

```sh
node main.ts             # assembles out/ (or $MAKEFUN_OUTPUT_DIR)
```

This copies `game/` and `screenshots/` into the output directory and
writes `dossier.json` with the vendored make.fun library
(`vendor/makefun-game.ts`, copied unchanged from the bounty kit).

## Layout

```
game/index.html     the page (inline styles, one module script)
game/src/rng.js     seeded RNG — same seed, same labyrinth
game/src/maze.js    floor generation, BFS pathfinding, placement
game/src/audio.js   WebAudio synth: pickups, gate, hits, ambient pad
game/src/render.js  all canvas drawing: maze, fog, minimap, HUD, screens
game/src/main.js    game state, rules, sentinel AI, input, shot states
main.ts             submission assembler (Node 22)
serve.ts            tiny static server for local play
shots.json          the three screenshot states
screenshots/        1-title.jpg · 2-play.jpg · 3-escape.jpg
vendor/             make.fun's dossier library, unchanged
```

## Scoring at a glance

| Feat | Points |
| --- | --- |
| Gem | +50 |
| Key | +150 |
| Floor cleared | +500 |
| Each second under par | +10 |
| Sentinel touch | −1 heart, +10 seconds on the clock |

## License

MIT — see [LICENSE](LICENSE).
