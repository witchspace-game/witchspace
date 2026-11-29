import { hash } from '../economy/seed';
import { systemAt, type StarSystem } from '../galaxy/generate';
import type { Commander } from './commander';
import { photoBoard, TICK, withinJumps, type Contract } from './contracts';
import { yardsOf } from './yards';

// Photo assignments that need the world's clock as well as its seed: the Titanoboa at work
// (docs/design/flight-recorder.md, "Photo assignments"; Mark, 28 November 2026: "snap a picture
// of the Titanoboa on a particular moon"). Kept apart from contracts.ts, which the yards read.

const MOON = ['I', 'II', 'III'];
const TITAN_EVERY = 8; // ticks
const TITAN_CHANCE = 0.7;
/** From the yard's centre: she is over two kilometres long, so from here she fills a good part of the frame. */
export const TITAN_WITHIN = 6000;
export const TITAN_PAY = { base: 260, jump: 70 } as const;

/** Wexley-Yorozu wants a picture of a Titanoboa at work, when one is building within two jumps. */
function titanOffer(c: Commander, here: StarSystem, now: number): Contract[] {
  if (c.difficulty !== 'modern') return [];
  const tick = Math.floor(now / TICK);
  const offset = Math.floor(hash(here, 12800, 0) * TITAN_EVERY);
  const t = tick - ((((tick - offset) % TITAN_EVERY) + TITAN_EVERY) % TITAN_EVERY);
  if (hash(here, 12000 + (t % 1_000_000) * 7, 40) >= TITAN_CHANCE) return [];
  const near = withinJumps(here, 2);
  // The nearest yard still building when the job was posted (and now: she moves on when the station is finished).
  const yards = yardsOf(here.galaxy, now).filter((y) => y.stage !== 'finished');
  const found = [{ s: here, n: 0 }, ...near].map(({ s, n }) => ({ yard: yards.find((y) => y.system === s.index), s, n })).filter((x) => x.yard).sort((a, b) => a.n - b.n)[0];
  if (!found?.yard) return [];
  const id = `photo-titan:${here.galaxy}:${here.index}:${found.yard.slot}.${found.yard.build}:${t}`;
  if (c.contracts?.some((a) => a.id === id) || c.contractsDone?.includes(id)) return [];
  const over = `${found.s.name} ${MOON[found.yard.moon] ?? ''}`.trim();
  return [
    {
      id,
      company: 'wy',
      good: 'photo',
      label: `Photograph of the Titanoboa over ${over}`,
      photo: { ship: 'titanoboa', name: 'Titanoboa', within: TITAN_WITHIN, at: found.s.index, over },
      qty: 0,
      from: { galaxy: here.galaxy, system: here.index },
      to: { galaxy: here.galaxy, system: found.s.index },
      jumps: found.n + 3,
      pay: TITAN_PAY.base + TITAN_PAY.jump * found.n,
      danger: 0,
      rush: false,
      needs: 'Casual',
      posted: t * TICK,
      until: (t + TITAN_EVERY) * TICK,
    },
  ];
}

/** Every photo assignment on a station's board now: a ship in traffic, and a Titanoboa when one is near. */
export const photoJobs = (c: Commander, here: StarSystem, now: number): Contract[] => [...titanOffer(c, here, now), ...photoBoard(c, here, now)];

/** Where a photo assignment sends you, if it names a place. */
export const photoPlace = (a: Contract): StarSystem | null => (a.photo?.at === undefined ? null : systemAt(a.to.galaxy, a.photo.at));
