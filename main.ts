// main.ts — Teluk Senja 3D Grand Prix hand-in.
//
// Copies game/ and screenshots/ from this repository into the output
// directory, then writes /output/dossier.json: the dossier the make.fun
// gate rebuilds from the same files. Runs twice with identical bytes.
// Node 22 standard library only; no network, no installs.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)));
const OUTPUT_DIR = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const GAME_DIR = join(REPO_ROOT, 'game');
const SHOTS_DIR = join(REPO_ROOT, 'screenshots');

function clearOutputDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
  // Clear only the entries inside the directory, never the directory
  // itself: in the grader sandbox the output dir is a mount that cannot
  // be removed, so removing it would fail the run.
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function mustExist(path: string, label: string): void {
  if (!existsSync(path)) {
    throw new Error(`Teluk Senja 3D: ${label} missing at ${path}`);
  }
}

// The hand-in is only complete with at least one staged screenshot: the
// judge never plays the game, so a screenshot-less entry cannot be scored.
function mustHaveShots(dir: string): number {
  const shots = readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
  if (shots.length === 0) {
    throw new Error(`Teluk Senja 3D: no screenshots in ${dir}`);
  }
  if (shots.length > 4) {
    throw new Error(`Teluk Senja 3D: ${shots.length} screenshots in ${dir} (max 4)`);
  }
  return shots.length;
}

function main(): void {
  mustExist(GAME_DIR, 'game/');
  mustExist(join(GAME_DIR, 'index.html'), 'game/index.html');
  mustExist(join(GAME_DIR, 'vendor', 'three.min.js'), 'game/vendor/three.min.js');
  mustExist(join(GAME_DIR, 'src', 'main.js'), 'game/src/main.js');
  mustExist(SHOTS_DIR, 'screenshots/');
  const shotCount = mustHaveShots(SHOTS_DIR);

  clearOutputDir(OUTPUT_DIR);
  cpSync(GAME_DIR, join(OUTPUT_DIR, 'game'), { recursive: true });
  cpSync(SHOTS_DIR, join(OUTPUT_DIR, 'screenshots'), { recursive: true });

  // buildDossier is a pure function of the copied files, so two runs over
  // the same repo produce byte-identical dossier.json.
  const dossier = buildDossier(OUTPUT_DIR, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
  });
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossier);
  console.log(
    `Teluk Senja 3D Grand Prix: wrote game/ + ${shotCount} screenshots/ + dossier.json (${dossier.length} bytes) to ${OUTPUT_DIR}`,
  );
}

main();
