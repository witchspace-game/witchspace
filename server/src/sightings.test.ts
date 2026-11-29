import { describe, expect, it } from 'vitest';
import { buildFeed, type SightingEvent } from './feed';
import { FEED_SIGHTINGS, isRealSighting } from './sightings';

const sighting = (t: number, extra: object = {}): SightingEvent => ({ kind: 'sighting', t, who: 'falcon', callsign: 'JAMESON', galaxy: 0, system: 46, ...extra });

describe('sightings of the Falcon', () => {
  it('takes a Legend we know in a real system, and nothing else', () => {
    expect(isRealSighting({ who: 'falcon', galaxy: 0, system: 46 })).toBe(true);
    for (const bad of [null, {}, { who: 'dragon', galaxy: 0, system: 1 }, { who: 'falcon', galaxy: 8, system: 1 }, { who: 'falcon', galaxy: 0, system: 256 }, { who: 'falcon', galaxy: 0.5, system: 1 }, { who: 'falcon', galaxy: '0', system: 1 }])
      expect(isRealSighting(bad)).toBe(false);
  });

  it('are in the feed with the rest, newest first, a few at most, and only their agreed fields', () => {
    const many = Array.from({ length: 9 }, (_, i) => sighting(i, { account: 'acc_secret' }));
    const f = buildFeed([], [], { now: 0, today: 0 }, many);
    const seen = f.events.filter((e) => e.kind === 'sighting');
    expect(seen).toHaveLength(FEED_SIGHTINGS);
    expect(seen[0].t).toBe(8);
    expect(JSON.stringify(f)).not.toContain('acc_secret');
    expect(Object.keys(seen[0]).sort()).toEqual(['callsign', 'galaxy', 'kind', 'system', 't', 'who']);
  });
});
