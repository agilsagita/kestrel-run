// Kestrel Run entry: hands the static game/ folder and screenshots/ to make.fun's dossier
// builder. Run with `MAKEFUN_OUTPUT_DIR=out node main.ts` outside the grader container.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const target = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

console.log(`kestrel-run: preparing entry in ${target}`);
mkdirSync(target, { recursive: true });
cpSync(join(repoDir, 'game'), join(target, 'game'), { recursive: true });
if (existsSync(join(repoDir, 'screenshots'))) {
  mkdirSync(join(target, 'screenshots'), { recursive: true });
  cpSync(join(repoDir, 'screenshots'), join(target, 'screenshots'), { recursive: true });
}

// Limits a dossier has to respect: 160 KiB of source text, 4 screenshots up to 256 KiB each,
// and a game/ tree of at most 993 files / 48 MiB total with every path under 1000 bytes.
const limits: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

const dossier = buildDossier(target, limits);
writeFileSync(join(target, 'dossier.json'), dossier);
console.log(`kestrel-run: wrote ${join(target, 'dossier.json')} (${dossier.length} bytes)`);
