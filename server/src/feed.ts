// The live feed (docs/design/live-feed.md): what real commanders have done
// lately, for the home page. Public, so it carries only what's public
// elsewhere: callsigns and firsts (the chart), clips and hearts (their pages)
// and totals. Never emails, account ids or network data.

import { FEED_SIGHTINGS, OUTCOMES, type Outcome, type Sighted } from './sightings';

/** How far back the feed looks, and how many of each kind it keeps. */
export const FEED_WINDOW = 48 * 3600_000;
export const FEED_EACH = 20;
/** A cloud save this recent counts as flying now. */
export const FLYING_NOW = 15 * 60_000;
/** Seconds the edge keeps the feed. */
export const FEED_MAX_AGE = 60;

export interface FirstEvent { kind: 'first'; t: number; callsign: string; galaxy: number; system: number; body: string }
export interface ClipEvent { kind: 'clip'; t: number; id: string; title: string; system: string; hearts: number }
/** A Legend really met by a commander (sightings.ts): "The Falcon, spotted at Riedquat by CMDR JAMESON". */
export interface SightingEvent { kind: 'sighting'; t: number; who: Sighted; callsign: string; galaxy: number; system: number; outcome?: Outcome }
export type FeedEvent = FirstEvent | ClipEvent | SightingEvent;
export interface Flying { now: number; today: number }
export interface Feed { events: FeedEvent[]; flying: Flying }

/** Firsts, clips and sightings together, newest first, each kind capped. Built field by field so nothing private rides along. */
export function buildFeed(firsts: readonly FirstEvent[], clips: readonly ClipEvent[], flying: Flying, sightings: readonly SightingEvent[] = []): Feed {
  const newest = <T extends FeedEvent>(list: readonly T[], most = FEED_EACH) => [...list].sort((a, b) => b.t - a.t).slice(0, most);
  const events: FeedEvent[] = [
    ...newest(firsts).map((f): FirstEvent => ({ kind: 'first', t: f.t, callsign: f.callsign, galaxy: f.galaxy, system: f.system, body: f.body })),
    ...newest(clips).map((c): ClipEvent => ({ kind: 'clip', t: c.t, id: c.id, title: c.title, system: c.system, hearts: c.hearts })),
    ...newest(sightings, FEED_SIGHTINGS).map((g): SightingEvent => ({ kind: 'sighting', t: g.t, who: g.who, callsign: g.callsign, galaxy: g.galaxy, system: g.system, ...(g.outcome && OUTCOMES.includes(g.outcome) ? { outcome: g.outcome } : {}) })),
  ];
  events.sort((a, b) => b.t - a.t);
  return { events, flying: { now: flying.now, today: flying.today } };
}
