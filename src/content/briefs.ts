// Briefs: what's wanted, said precisely enough to design to (docs/design/system-infrastructure.md).
// A brief names who is asking, what the thing is for, its limits, and a sentence to start from.
// One shape for a Titan's sections and, later, for ships, so one page and one tool serve both.
//
// Pure: the site, the game and the AI connector all read the same list.

import type { ModuleDef, ModuleZone, Suits } from './types';

export interface Brief {
  /** Stable: it goes in web addresses (/briefs/prison-cells/) and in a module file's `brief`. */
  id: string;
  kind: 'section' | 'ship';
  title: string;
  /** What it's part of, in a few words. */
  for: string;
  /** A section's place in the line-up, and which ends must couple. */
  zone: ModuleZone;
  couples: { fore: boolean; aft: boolean };
  /** What a design answering it must say it suits. */
  suits: Suits;
  /** Metres, and how many flat panels at most: clean, one clear shape. */
  limits: { length: [number, number]; across: number; tall: number; panels: number };
  /** What it is, in Wexley-Yorozu's catalogue voice. */
  catalogue: string;
  /** A sentence of story to begin from. */
  starter: string;
}

/** The limits every prison section shares: no bigger than the core sections beside it, and no busier. */
const SECTION = { across: 800, tall: 800, panels: 36 };
const PRISON: Pick<Brief, 'kind' | 'for' | 'suits'> = { kind: 'section', for: 'The first prison', suits: { job: ['prison'] } };
const BOTH = { fore: true, aft: true };

/** The first prison's six sections, the ones that stay and run it (Mark, 1 and 18 November 2026; the words are Marketing's). */
export const BRIEFS: Brief[] = [
  {
    ...PRISON,
    id: 'prison-cells',
    title: 'Cells',
    zone: 'crew',
    couples: BOTH,
    limits: { ...SECTION, length: [200, 400] },
    catalogue: 'Secure accommodation, standard pattern. Four hundred places, expandable. Doors open from one side only.',
    starter: 'The Marshals bring them in faster than Wexley-Yorozu can weld. What does a cell look like when the company that built it charges by the occupant?',
  },
  {
    ...PRISON,
    id: 'prison-accommodation',
    title: 'Accommodation',
    zone: 'crew',
    couples: BOTH,
    limits: { ...SECTION, length: [160, 320] },
    catalogue: 'Staff quarters, long-tour pattern. Galley, chapel, recreation deck. Windows face outward.',
    starter: "The guards serve six-month tours and are paid well not to ask questions. Design where they sleep, and where they go to forget what's next door.",
  },
  {
    ...PRISON,
    id: 'prison-gym',
    title: 'The gym',
    zone: 'crew',
    couples: BOTH,
    limits: { ...SECTION, length: [160, 320] },
    catalogue: 'Exercise complex, supervised. One hour per inmate per day, by contract. Spin gravity at 0.9 g.',
    starter: 'The only room on the Titan where anyone runs. Design the place where four hundred people get one hour of a ring that turns, under guard.',
  },
  {
    ...PRISON,
    id: 'prison-science',
    title: 'The science station',
    zone: 'add-on',
    couples: BOTH,
    limits: { ...SECTION, length: [160, 320] },
    catalogue: 'Research wing, sealed. Participation is voluntary and fully documented. The documents are on file.',
    starter: 'Sentences can be shortened, and the form explains how. Design the cleanest section on the Titan, and the one nobody visits twice.',
  },
  {
    ...PRISON,
    id: 'prison-dock',
    title: 'The prisoner dock',
    zone: 'logistics',
    couples: BOTH,
    limits: { ...SECTION, length: [200, 400] },
    catalogue: 'Transfer dock, two berths. Bullsnake-compatible. Inbound only, as a rule.',
    starter: 'Every inmate arrives through here, in a Bullsnake from the surface below. Design the last door they see from outside.',
  },
  {
    ...PRISON,
    id: 'prison-warden',
    title: "The warden's block",
    zone: 'crew',
    couples: BOTH,
    limits: { ...SECTION, length: [160, 320] },
    catalogue: 'Command section with integral flight bridge. Takes the helm when she is on station.',
    starter: 'Someone runs this place, and steers it. Design the section where decisions are made, with the best view on the Titan and nobody to share it with.',
  },
];

export const briefById = (id: string): Brief | undefined => BRIEFS.find((b) => b.id === id);

/** A blank module file to start a design from: the brief's zone, couplings and what it must suit, already filled in. */
export function startFrom(brief: Brief): Pick<ModuleDef, 'zone' | 'couples' | 'suits' | 'length'> & { brief: string } {
  return { brief: brief.id, zone: brief.zone, couples: { ...brief.couples }, suits: structuredClone(brief.suits), length: brief.limits.length[0] };
}

/** Why a section doesn't answer the brief it names, in plain words; nothing if it does. */
export function answersBrief(m: ModuleDef, brief: Brief): string[] {
  const out: string[] = [];
  const { limits } = brief;
  if (m.zone !== brief.zone) out.push(`it must be a ${brief.zone} section (it's ${m.zone})`);
  if (m.couples.fore !== brief.couples.fore || m.couples.aft !== brief.couples.aft) out.push(`it must couple ${brief.couples.fore && brief.couples.aft ? 'at both ends' : brief.couples.fore ? 'at the fore end only' : 'at the aft end only'}`);
  for (const key of ['job', 'world', 'condition'] as const) {
    const want = brief.suits[key];
    if (want && !(m.suits?.[key] && want.every((w) => (m.suits![key] as string[]).includes(w)))) out.push(`it must say it suits ${key}: ${want.join(', ')}`);
  }
  if (m.length < limits.length[0] || m.length > limits.length[1]) out.push(`its length must be ${limits.length[0]} to ${limits.length[1]} m (it's ${m.length} m)`);
  const v = m.geometry?.vertices ?? [];
  const span = (i: number) => (v.length ? Math.max(...v.map((p) => p[i])) - Math.min(...v.map((p) => p[i])) : 0);
  if (span(0) > limits.across) out.push(`it's ${Math.round(span(0))} m across: ${limits.across} m at most`);
  if (span(1) > limits.tall) out.push(`it's ${Math.round(span(1))} m tall: ${limits.tall} m at most`);
  const panels = m.geometry?.faces.length ?? 0;
  if (panels > limits.panels) out.push(`it has ${panels} panels: ${limits.panels} at most, so she stays one clear shape`);
  return out;
}

/** Which briefs are still open: no section in service answers them yet. */
export function openBriefs(modules: readonly ModuleDef[], briefs: readonly Brief[] = BRIEFS): Brief[] {
  return briefs.filter((b) => !modules.some((m) => m.brief === b.id && m.inService));
}
