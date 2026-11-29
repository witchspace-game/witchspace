import { API, currentAccount, sessionToken } from './account';

// Sightings of a Legend, for the home page's live feed (docs/design/live-feed.md; Mark, 29 November
// 2026: "real sightings like I just had makes more sense"). Told to the server when you really meet
// her, if you're signed in with a callsign; signed out, nothing is sent. The server keeps one an hour.

/** You have just read the Falcon's hull here. Never throws: news is not worth a hiccup in a fight. */
/** How it ended, when the game knows: she passed you by, you paid her price, she beat you and took it, or you drove her off. */
export type Outcome = 'passed' | 'paid' | 'robbed' | 'drove-off';

export function reportSighting(who: 'falcon', galaxy: number, system: number, outcome?: Outcome): void {
  const session = sessionToken();
  if (!session || !currentAccount()?.callsign) return;
  void fetch(`${API}/me/sightings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session}` },
    body: JSON.stringify({ who, galaxy, system, ...(outcome ? { outcome } : {}) }),
    keepalive: true,
  }).catch(() => {});
}
