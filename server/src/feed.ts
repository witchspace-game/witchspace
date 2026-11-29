// The live feed (docs/design/live-feed.md): what real commanders have done
// lately, for the home page. Public, so it carries only what's public
// elsewhere: callsigns and firsts (the chart), clips and hearts (their pages)
// and totals. Never emails, account ids or network data.

import { FEED_KILLS, FEED_PROMOTIONS, type KillCause } from './history';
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
/** One commander destroyed another in shared space (history.ts): the room's own verdict. Both are named (Mark). */
export interface KillEvent { kind: 'kill'; t: number; callsign: string; victim: string; galaxy: number; system: number; cause: KillCause }
/** A commander's combat rating went up (history.ts), from Competent. */
export interface PromotionEvent { kind: 'promotion'; t: number; callsign: string; rating: string }
export type FeedEvent = FirstEvent | ClipEvent | SightingEvent | KillEvent | PromotionEvent;
/** The newer kinds, each optional so the feed builds without them. */
export interface More { sightings?: readonly SightingEvent[]; kills?: readonly KillEvent[]; promotions?: readonly PromotionEvent[] }
export interface Flying { now: number; today: number }
export interface Feed { events: FeedEvent[]; flying: Flying }

/** Firsts, clips, sightings, kills and promotions together, newest first, each kind capped. Built field by field so nothing private rides along. */
export function buildFeed(firsts: readonly FirstEvent[], clips: readonly ClipEvent[], flying: Flying, more: More = {}): Feed {
  const newest = <T extends FeedEvent>(list: readonly T[], most = FEED_EACH) => [...list].sort((a, b) => b.t - a.t).slice(0, most);
  const events: FeedEvent[] = [
    ...newest(firsts).map((f): FirstEvent => ({ kind: 'first', t: f.t, callsign: f.callsign, galaxy: f.galaxy, system: f.system, body: f.body })),
    ...newest(clips).map((c): ClipEvent => ({ kind: 'clip', t: c.t, id: c.id, title: c.title, system: c.system, hearts: c.hearts })),
    ...newest(more.sightings ?? [], FEED_SIGHTINGS).map((g): SightingEvent => ({ kind: 'sighting', t: g.t, who: g.who, callsign: g.callsign, galaxy: g.galaxy, system: g.system, ...(g.outcome && OUTCOMES.includes(g.outcome) ? { outcome: g.outcome } : {}) })),
    ...newest(more.kills ?? [], FEED_KILLS).map((k): KillEvent => ({ kind: 'kill', t: k.t, callsign: k.callsign, victim: k.victim, galaxy: k.galaxy, system: k.system, cause: k.cause })),
    ...newest(more.promotions ?? [], FEED_PROMOTIONS).map((p): PromotionEvent => ({ kind: 'promotion', t: p.t, callsign: p.callsign, rating: p.rating })),
  ];
  events.sort((a, b) => b.t - a.t);
  return { events, flying: { now: flying.now, today: flying.today } };
}
