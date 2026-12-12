// main.ts — entrypoint for the make.fun "best maze game" bounty.
//
// Running `node main.ts` assembles the submission into an output
// directory (MAKEFUN_OUTPUT_DIR, or ./out by default):
//
//   <out>/game/          the playable static game, copied verbatim
//   <out>/screenshots/   the three renders of the game
//   <out>/dossier.json   built by the vendored make.fun library, exactly
//                        as the scorer rebuilds it from game/ + screenshots/
//
// Node 22 runs this file directly: erasable TypeScript, standard library
// only, no build step and no install.

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || join(here, 'out'));

/** Caps from the bounty gate; passing them makes local runs fail exactly
 *  where the scorer would, instead of surprising us after submission. */
const GATE_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function requireDir(path: string, what: string): void {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new Error(`${what} is missing: expected a directory at ${path}`);
  }
}

function countFiles(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    total += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1;
  }
  return total;
}

/** Empty a directory without removing the directory itself. In the
 *  grader, MAKEFUN_OUTPUT_DIR is a mount point owned by another user:
 *  rmSync on it fails with EACCES, but its contents are ours to clear. */
function clearContents(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

/** cpSync preserves source modes; the grader mounts the repo read-only
 *  (0444), so copied files would stay unwritable. Normalize modes so
 *  the output is readable/writable regardless of the source mount. */
function normalizeModes(dir: string): void {
  chmodSync(dir, 0o755);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      normalizeModes(path);
    } else {
      chmodSync(path, 0o644);
    }
  }
}

function main(): void {
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');
  requireDir(gameDir, 'game/');
  requireDir(shotsDir, 'screenshots/');
  if (!existsSync(join(gameDir, 'index.html'))) {
    throw new Error('game/index.html is missing: the game needs its page');
  }

  // Start from a clean output so stale files can never ride along.
  // Never remove outDir itself: in the grader it is a mount point.
  clearContents(outDir);
  cpSync(gameDir, join(outDir, 'game'), { recursive: true });
  cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });
  normalizeModes(join(outDir, 'game'));
  normalizeModes(join(outDir, 'screenshots'));

  const dossier = buildDossier(outDir, GATE_CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  const shots = readdirSync(shotsDir).filter((name) => /\.(png|jpe?g)$/i.test(name)).sort();
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`screenshots/ holds ${shots.length} images: the bounty wants 3 or 4`);
  }
  console.log(`Lantern Labyrinth assembled in ${outDir} (output dir cleared in place, modes normalized)`);
  console.log(`  game/        ${countFiles(gameDir)} files`);
  console.log(`  screenshots/ ${shots.join(', ')}`);
  console.log(`  dossier.json ${dossier.length} bytes`);
}

main();
