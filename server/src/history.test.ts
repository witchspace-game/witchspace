import { describe, expect, it } from 'vitest';
import { buildFeed, type KillEvent, type PromotionEvent } from './feed';
import { FEED_KILLS, isNews, isPromotion } from './history';

describe('the history', () => {
  it('takes a promotion only upwards, and only to a real rating', () => {
    expect(isPromotion('Mostly Harmless', null)).toBe(true);
    expect(isPromotion('Dangerous', 'Competent')).toBe(true);
    expect(isPromotion('Competent', 'Competent')).toBe(false);
    expect(isPromotion('Poor', 'Competent')).toBe(false);
    expect(isPromotion('Harmless', null)).toBe(false);
    expect(isPromotion('Supreme Being', null)).toBe(false);
    expect(isPromotion(7, null)).toBe(false);
  });

  it('makes news of a promotion from Competent up', () => {
    expect(isNews('Average')).toBe(false);
    expect(isNews('Competent')).toBe(true);
    expect(isNews('Elite')).toBe(true);
  });

  it('puts kills and promotions in the feed, both commanders named, with only their agreed fields', () => {
    const kill = (t: number): KillEvent => ({ kind: 'kill', t, callsign: 'JAMESON', victim: 'MOXON', galaxy: 0, system: 7, cause: 'laser', ...({ account: 'acc_secret' } as object) });
    const up: PromotionEvent = { kind: 'promotion', t: 50, callsign: 'JAMESON', rating: 'Deadly' };
    const f = buildFeed([], [], { now: 0, today: 0 }, { kills: Array.from({ length: 9 }, (_, i) => kill(i)), promotions: [up] });
    expect(f.events[0]).toEqual(up);
    const kills = f.events.filter((e) => e.kind === 'kill');
    expect(kills).toHaveLength(FEED_KILLS);
    expect(Object.keys(kills[0]).sort()).toEqual(['callsign', 'cause', 'galaxy', 'kind', 'system', 't', 'victim']);
    expect(JSON.stringify(f)).not.toContain('acc_secret');
  });
});
