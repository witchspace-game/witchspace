import { commodityById, UNITS_PER_TONNE } from '../economy/commodities';
import { contrabandAt, stolenAt } from '../economy/legality';
import type { StarSystem } from '../galaxy/generate';
import { stolenQty, tidyStolen, type Commander } from './commander';
import { ownGoods } from './falcon';

// Jettison (Mark, 29 November 2026): a canister scooped from a pirate can be narcotics, and until
// now there was no way to be rid of it short of a station. Your own goods go out of the cargo bay
// as canisters; company cargo stays aboard (docs/design/companies-and-contracts.md).

/** The most that goes out at once: a dozen canisters, as many as a wreck spills. */
const AT_ONCE = 12;

export interface Jettisonable {
  id: string;
  /** Units that would go: all of it that's yours, up to a dozen canisters. */
  qty: number;
  /** "Narcotics 1 t · illegal here". */
  label: string;
}

const amount = (id: string, qty: number) => {
  const unit = commodityById(id)?.unit ?? 't';
  return `${qty.toLocaleString()}${unit === 't' ? ' t' : ' ' + unit}`;
};

/** What you could jettison here: what the law objects to first (contraband, then stolen goods), then the cheapest. */
export function jettisonable(c: Commander, system: StarSystem): Jettisonable[] {
  const contraband = new Set(contrabandAt(c, system));
  const stolen = new Set(stolenAt(c, system));
  const rank = (id: string) => (contraband.has(id) ? 0 : stolen.has(id) ? 1 : 2);
  const worth = (id: string, qty: number) => qty * (commodityById(id)?.basePrice ?? 0);
  return Object.entries(ownGoods(c))
    .map(([id, own]) => ({ id, qty: Math.min(own, AT_ONCE * UNITS_PER_TONNE[commodityById(id)?.unit ?? 't']) }))
    .sort((a, b) => rank(a.id) - rank(b.id) || worth(a.id, a.qty) - worth(b.id, b.qty))
    .map(({ id, qty }) => ({ id, qty, label: `${commodityById(id)?.name ?? id} ${amount(id, qty)}${contraband.has(id) ? ' · illegal here' : stolen.has(id) ? ' · stolen' : ''}` }));
}

/** Put a good out of the cargo bay (all of it that's yours, or `atMost` units): stolen units first. Returns what went, or null if none of it is yours to jettison. */
export function jettison(c: Commander, id: string, system: StarSystem, atMost = Infinity): { stolen: number; clean: number; text: string } | null {
  const found = jettisonable(c, system).find((j) => j.id === id);
  if (!found || atMost <= 0) return null;
  const item = { ...found, qty: Math.min(found.qty, atMost) };
  const stolen = Math.min(item.qty, stolenQty(c, id));
  c.cargo[id] -= item.qty;
  if (c.cargo[id] <= 0) delete c.cargo[id];
  if (stolen && c.stolen) c.stolen[id] -= stolen;
  tidyStolen(c);
  return { stolen, clean: item.qty - stolen, text: `Jettisoned ${amount(id, item.qty)} of ${(commodityById(id)?.name ?? id).toLowerCase()}` };
}
