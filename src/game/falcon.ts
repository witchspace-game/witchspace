import { commodityById } from '../economy/commodities';
import type { Commander } from './commander';

// What the Falcon reads in your hold (docs/design/legends-the-falcon.md; Mark, 29 November 2026):
// she is a robber with a code, so a hold with nothing valuable in it is no reason for a fight.

/** Goods she goes out of her way for, in any quantity. */
export const FALCON_PRIZES = ['gold', 'platinum', 'gems'];
/** Anything else has to be worth more than this in all, at list prices (Cr). */
export const FALCON_WORTH = 1000;

/** Your own goods: what's in the hold less company cargo, which she leaves alone. */
export function ownGoods(c: Commander): Record<string, number> {
  const own = { ...c.cargo };
  for (const a of c.contracts ?? []) if (!a.adrift && !a.reserved && own[a.good] !== undefined) own[a.good] -= a.qty;
  for (const id of Object.keys(own)) if (own[id] <= 0) delete own[id];
  return own;
}

/** Is your hold worth her while? Gold, platinum or gem-stones, or goods of your own worth more than FALCON_WORTH. */
export function worthHerWhile(c: Commander): boolean {
  const own = ownGoods(c);
  if (FALCON_PRIZES.some((id) => own[id] > 0)) return true;
  return Object.entries(own).reduce((v, [id, qty]) => v + qty * (commodityById(id)?.basePrice ?? 0), 0) > FALCON_WORTH;
}
