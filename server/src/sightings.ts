// Sightings of a Legend (docs/design/live-feed.md, "Sightings"; Mark, 29 November 2026): when a
// commander really meets the Falcon, that is the news, for the home page: "Spotted at Riedquat by
// CMDR JAMESON". Reported by the game at the hull read, by signed-in commanders with a callsign.

/** Who can be sighted. */
export const SIGHTED = ['falcon'] as const;
export type Sighted = (typeof SIGHTED)[number];
/** One sighting a commander an hour: she is rare, and the feed isn't a place to shout. */
export const SIGHTING_EVERY = 3_600_000;
/** How long a sighting is kept: a little longer than the feed looks back. */
export const SIGHTING_KEPT = 72 * 3_600_000;
/** How many the feed carries. */
export const FEED_SIGHTINGS = 5;

/**
 * How the meeting ended, when the game knows (Mark, 29 November 2026): she read your hold and passed you by, you
 * handed over her price, she beat you and took it, or you drove her off. Without one she was only seen.
 */
export const OUTCOMES = ['passed', 'paid', 'robbed', 'drove-off'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export interface SightingClaim { who: Sighted; galaxy: number; system: number; outcome?: Outcome }

/** A report worth keeping: a Legend we know, in a real system. */
export function isRealSighting(c: unknown): c is SightingClaim {
  const s = c as Partial<SightingClaim> | null;
  return (
    !!s &&
    SIGHTED.includes(s.who as Sighted) &&
    Number.isInteger(s.galaxy) && s.galaxy! >= 0 && s.galaxy! <= 7 &&
    Number.isInteger(s.system) && s.system! >= 0 && s.system! <= 255 &&
    (s.outcome === undefined || OUTCOMES.includes(s.outcome))
  );
}
