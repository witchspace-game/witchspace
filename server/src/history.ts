// The history (Mark, 29 November 2026: "I'd also keep a history ... the history of kills ... and
// promotions would be an interesting thing to put into the history as well, so we just need to know"):
// what commanders have done, kept for good, by kind. The live feed (feed.ts) shows the newest of it.
//
//   kill       one commander destroyed another in shared space. The room decides every hit itself
//              (index.ts), so this is the server's own word, not a player's claim. Both are named.
//   promotion  a commander's combat rating went up. Told by the game, so it is a claim: taken only
//              upwards, and a few a day.
//
// Bounty kills will be a third kind when a wanted commander carries a price; today destroying a
// commander is always a crime (src/flight/sharedSpace.ts).

import { RANKS } from './protocol';

export type HistoryKind = 'kill' | 'promotion';
export type KillCause = 'laser' | 'missile';
/** How many of each the feed carries. */
export const FEED_KILLS = 5;
export const FEED_PROMOTIONS = 5;
/** A promotion is news from this rating up; every one is kept in the history. */
export const NEWS_FROM = 'Competent';
/** Promotions taken from one commander in a day: the first ranks come quickly, nothing comes this quickly. */
export const PROMOTIONS_A_DAY = 3;

export const rankOf = (rating: unknown) => (typeof rating === 'string' ? RANKS.indexOf(rating) : -1);
/** A promotion worth keeping: a real rating, above Harmless, and above the last one we have for them. */
export const isPromotion = (rating: unknown, last: string | null) => rankOf(rating) > Math.max(0, rankOf(last));
export const isNews = (rating: string) => rankOf(rating) >= rankOf(NEWS_FROM);
