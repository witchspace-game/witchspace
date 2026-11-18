// Which Titans carry a section today (docs/design/system-infrastructure.md, "Where is mine?").
// Worked out from the clock and the module files it's given. Pure, with nothing from Vite, so the
// site's build (tsx) can run it as well as the game and the browser: pass it the module files.

import type { ModuleDef } from '../content/types';
import { systemAt } from '../galaxy/generate';
import { lineUpOf, yardsOf, type InService, type YardStage } from './yards';

const GALAXIES = 8;
const dayOf = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** The community modules in service among these files, in the order they went in. */
export function inServiceOf(mods: readonly ModuleDef[]): InService[] {
  return mods
    .filter((m) => m.inService)
    .map((m) => ({ id: m.id, zone: m.zone, from: dayOf(m.inService!.from), replaces: m.inService!.replaces, share: m.inService!.share ?? 0.5, suits: m.suits }))
    .sort((a, b) => a.from - b.from || a.id.localeCompare(b.id));
}

/** A Titan carrying a section today. */
export interface Carrying {
  galaxy: number;
  system: number;
  /** The system's name. */
  where: string;
  /** What the Titan is there to do. */
  job: 'station';
  stage: YardStage;
}

/** Every Titan at work at `now` that carries the section, galaxy by galaxy. */
export function titansCarrying(id: string, now: number, mods: readonly ModuleDef[]): Carrying[] {
  const extras = inServiceOf(mods);
  const out: Carrying[] = [];
  for (let g = 0; g < GALAXIES; g++)
    for (const y of yardsOf(g, now)) if (lineUpOf(y, extras).includes(id)) out.push({ galaxy: g, system: y.system, where: systemAt(g, y.system).name, job: 'station', stage: y.stage });
  return out;
}
