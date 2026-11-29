import { API, currentAccount, sessionToken } from './account';

// The history (server/src/history.ts; Mark, 29 November 2026): your combat rating going up is kept, and
// from Competent it is news for the home page. Sent only if you're signed in with a callsign. (A kill
// of another commander needs no telling: the shared-space room decides those itself.)

/** Your combat rating has just gone up. Never throws. */
export function reportPromotion(rating: string): void {
  const session = sessionToken();
  if (!session || !currentAccount()?.callsign) return;
  void fetch(`${API}/me/promotions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session}` },
    body: JSON.stringify({ rating }),
    keepalive: true,
  }).catch(() => {});
}
