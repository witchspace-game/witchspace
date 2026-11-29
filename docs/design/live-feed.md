---
title: The live feed
status: building
pillar: build
summary: The home page's "right now in the galaxy" mixes the galaxy's own events, worked out from the clock, with what real commanders have done in the last two days - first discoveries, shared clips and their hearts, and how many are flying. One small public endpoint on the server supplies the commanders' half.
card: coriolis
stages:
  - GET /feed - firsts, clips and how many are flying, public and cached | built
  - The home page feed and ticker, mixing it with the galaxy's events | built
  - Latest flight - the most hearted clip of the two days (the newest of equals) on its own card, and each clip line with its card small beside it (Mark) | built
  - Best flights this week - a page ranked by hearts, for Latest flight to link to (needs a list from the server) | idea
  - Milestones - "a clip passed 10 hearts" (needs hearts with timestamps) | idea
  - Editions handed over - "Dark Edition 001 left Zorgon Petterson's yard", with the edition's card; no callsign unless the owner chose to be named (Mark) | planned
---

# Design: the live feed

*Design, 27 October 2026, step 2 of Mark's site notes. This document is the contract between the game dev session (which builds and owns the endpoint) and the website session (which builds the feed on the home page).*

## Why

"Right now in the galaxy" on the home page is worked out entirely from the clock when the page loads, so it feels static, and every news line has to say "may be over by now". Real commanders do things worth showing: they bring a world's data home first, share clips, heart each other's clips. The feed puts those beside the galaxy's own events, so the page feels lived in.

**Honestly, for now** nearly every real event will be Mark's (CMDR Jameson). The page shouldn't dress that up: no invented commanders, no padding. When there's nothing real in the last 48 hours the commanders' half is simply empty and the galaxy's events carry the feed.

## Who does what

- **The galaxy's events** (news, yard stages, the Bitcoin price, jobs posted) come from the clock and the existing endpoints, on the client. The website session builds them.
- **Commanders' events** come from `GET /feed` below. The game dev session builds it; Mark deploys it.
- The website mixes the two by time.

## GET /feed

```
GET https://space.witchspace.org.uk/feed        public, no sign-in, cached 60 s

{
  "events": [
    { "kind": "clip",  "t": 1761550200000, "id": "a1b2c3d4e5", "title": "JAMESON: fighting Krait at Lave", "system": "Lave", "hearts": 3 },
    { "kind": "first", "t": 1761550000000, "callsign": "JAMESON", "galaxy": 0, "system": 7, "body": "moon0" }
  ],
  "flying": { "now": 1, "today": 2 }
}
```

`events` is newest first, firsts and clips together, at most 40 (up to 20 of each), with up to 5 each of sightings, kills and promotions (below).

### Firsts

From the `firsts` table in `server/src/accounts.ts`: the first commander to bring a body's data home.

- Only commanders with a callsign, as `GET /firsts/<galaxy>` already does. The callsign shown is the account's callsign now, so a rename follows and a deleted account drops out.
- The last 48 hours, newest first, up to 20.
- `t` is when the claim was accepted (ms since 1970). `galaxy` is 0-7 and `system` 0-255: the client has the galaxy generator, so it turns these into names.
- `body` is the claim's body id, exactly as in `/firsts/<galaxy>`: `planet`, `star`, `moon0`…, `poi0`…, `courier`, or `trail:<…>`.
- One trip home usually claims several bodies at once, and they share the same `t` and callsign. The website should group them ("JAMESON charted Lave: the planet, its moon and a signal") rather than list each.

### Clips

From the clips database in `server/src/clips.ts`.

- Never hidden ones (reported by enough browsers, or hidden by the admin key).
- Shared in the last 48 hours, newest first, up to 20.
- `t` is when it was shared. `title` and `system` are the server-written words, the same as the clip's own page. `hearts` is its heart count now. The clip's page is `https://witchspace.org.uk/clip/<id>`.
- Hearts carry no timestamp, so "a clip passed 10 hearts" isn't possible yet. That would need a time on each heart (or the moment a clip crosses a milestone); it's a later option, not built.

### Flying

Counts only, never names.

- **`now`**: signed-in commanders whose cloud save changed in the last 15 minutes. The game sends a save to the cloud a few seconds after any local save (docking, trading, jumping and so on), so this is a fair "playing right now" for signed-in commanders. It misses anyone playing without an account, and anyone who has flown for more than 15 minutes without anything being saved.
- **`today`**: devices that opened the game today (UTC), signed in or not: the `devices` total from the anonymous daily pings, which count each device (and each network) at most once a day. It resets at midnight UTC, so it's small early in the day.

### Editions handed over

*Planned, 29 October 2026 (Marketing, on Mark's yes; the plan checked with Mark the same day).* When a numbered special edition is collected in the game (the handover, where her owner sees her certificate and chooses whether to be named), it makes the news: in the station news (the game's) and here.

```
{ "kind": "edition", "t": 1761700000000, "editionId": "dark", "edition": "Dark Edition", "shipId": "fer-de-lance",
  "number": 1, "limit": 50, "yard": "Goddard Ring", "maker": "Zorgon Petterson", "system": "Onrira",
  "callsign": "MARK" }   // callsign only if the owner chose, at the handover, to be named; otherwise absent
```

- **When:** at collection, not when the maker signs her over (her owner hasn't chosen yet then). Nothing is backfilled, with one exception: Mark collected Dark Edition 001 on 28 October, before this existed, and it's announced once when edition news is built, dated then, unnamed unless he asks (Mark; ships-and-classes.md §5). Witch-fire 001 makes the news when it's collected.
- **Never a callsign by default.** The server leaves it out unless the owner said yes at the handover; the site never has it to show. Mark Moxon's Witch-fire 001 is never named unless he agrees to publicity.
- **No prices,** ever: editions are by invitation. "One of N", from the edition's own limit, is fine.
- Within the last 48 hours, newest first, like the others.

On the home page: a *Shipyard* line, "Dark Edition 001 left Zorgon Petterson's yard" (or, named, "Dark Edition 001 signed over to Commander MARK"), its note "Goddard Ring, Onrira · 2 h ago · One of 50" (the number from the edition's own `limit`, never fixed), beside it the edition's public share card (`/share/ships-<ship>-<edition>.jpg`), linked to the edition's public page (`/ships/<ship>/<edition>/`), never to her private certificate. The ticker opens with it while it's the newest commander line.

### Named ships *(Mark, 12 November 2026; proposed)*

Registered ships whose owners ticked *"Let the galaxy talk about her"* can be named in the feed and the station news by her name rather than her commander's: *"The Brass Neck made the first survey of Xeesle."*, *"The Last Orders left the yard at Lave in Zaonce Neon."* Unticked, she's *"a Cobra"*. See [shared-space.md, her name](shared-space.md#step-4a-registering-your-ship-mark-9-november-2026).

### Sightings *(Mark, 29 November 2026)*

Mark met the Falcon and found the home page silent: "Surely it should be 'Falcon spotted' in whatever system it was, no?" And, offered a clock-set circuit with a "last seen" line: "real sightings like I just had makes more sense."

```
{ "kind": "sighting", "t": 1795936596543, "who": "falcon", "callsign": "JAMESON", "galaxy": 0, "system": 46, "outcome": "drove-off" }
```

- **What it is:** a commander really met a Legend. The game reports it at the hull read ("Hull read · FALCON"), whether or not it came to a fight (`src/net/sightings.ts`, `POST /me/sightings {who, galaxy, system, outcome?}`).
- **Who:** signed-in commanders with a callsign only. Signed out, the game sends nothing, so there is nothing anonymous to fake.
- **How many:** one a commander an hour; the feed carries the five newest inside its 48 hours. Rows are deleted after 72 hours, and with the account.
- **`outcome`** *(Mark, 29 November 2026: news written by the game, never typed by a player)*, when the game knows how it ended; absent when she was only seen (you ran, or left the system). A second report within the hour sets it on the same sighting.

  | `outcome` | What happened | Suggested line |
  |---|---|---|
  | absent | She was seen | "The Falcon, spotted at Riedquat by CMDR JAMESON" |
  | `passed` | She read the hold, found nothing worth her while, and left | "The Falcon looked over CMDR JAMESON's hold at Riedquat and passed by" |
  | `paid` | The commander handed over her price | "The Falcon took her price from CMDR JAMESON at Riedquat" |
  | `robbed` | She won the fight and took it | "The Falcon beat CMDR JAMESON at Riedquat and took her price" |
  | `drove-off` | The commander beat her | "CMDR JAMESON drove off the Falcon at Riedquat" |

  A page should treat an outcome it doesn't know as absent.
- **`who`** is `falcon` for now; other Legends would be new values. `galaxy` and `system` are numbers, as for a first: the page names the system.
- **Suggested line for the home page:** "The Falcon, spotted at Riedquat by CMDR JAMESON · 2 hours ago". Callsign only, never a transponder number.
- **It can be faked** by someone who writes their own request, as a first can. It is tied to an account, limited to one an hour, and an admin wipe of a cheat's firsts takes their sightings too.

### The history: kills and promotions *(Mark, 29 November 2026)*

Asked whether one commander taking down another in shared space would be reported ("because that would be great"), and whether to name the loser: "both are fine. I'd also keep a history because this could be interesting to see the history of kills ... and promotions would be an interesting thing to put into the history as well, so we just need to know."

So the server keeps a **history** (`server/src/history.ts`, table `history`): every kill between commanders and every promotion, for good, not just the feed's 48 hours. The feed shows the newest of each. Nothing reads the whole history yet; a page that wants it needs a `GET` adding.

```
{ "kind": "kill",      "t": 1795936596543, "callsign": "JAMESON", "victim": "MOXON", "galaxy": 0, "system": 7, "cause": "laser" }
{ "kind": "promotion", "t": 1795936596543, "callsign": "JAMESON", "rating": "Deadly" }
```

- **`kill`:** one commander destroyed another in shared space, by `laser` or `missile`. The shared-space room decides every hit itself, so this is the server's own word and can't be claimed by a player. A collision is nobody's kill. Both commanders are named, by callsign. Up to 5 in the feed. Suggested line: "CMDR JAMESON destroyed CMDR MOXON at Lave".
- **`promotion`:** a commander's combat rating went up, told by the game (`POST /me/promotions {rating}`), signed-in commanders with a callsign only. It is a claim, so it is taken only upwards and at most three a day. Every one is kept; the feed carries those from **Competent** up, at most 5. Suggested line: "CMDR JAMESON is now rated Deadly".
- **Bounty kills** are not in the game yet: destroying a commander is always a crime today. When a wanted commander carries a price, a bounty kill becomes a third kind (or a `bounty` on the kill), so the news can tell a hunter from a murderer.
- **Deleting an account** takes its history with it (archived for the 90 days, as its firsts are), and the kills where it was the one destroyed.

### Privacy

Nothing that isn't already public elsewhere: callsigns and firsts are on the galaxy chart, clips and their hearts are on their pages, and the counts are totals. No emails, no account ids, no network data, no clip's owner beyond what its title already says.

### Caching and CORS

- The Worker caches the whole response at the edge for 60 seconds (`Cache-Control: public, max-age=60`), so however often the home page asks, the Durable Objects are asked at most about once a minute per Cloudflare location. A copy served from the cache comes back with the zone's browser TTL (four hours) in its place, so the Worker sets the 60 seconds again on the way out; otherwise a returning visitor's browser would show a feed hours old.
- Anyone may read it (it's public, and `curl` works), but the browser CORS header is only sent to witchspace.org.uk and localhost, so other sites can't build on it from a browser.
- Only `GET` (and the `OPTIONS` preflight).

## As built on the home page

- **Live from the galaxy** (the tall card under "Right now in the galaxy"): newest first, each line labelled where it comes from. *Contracts* is the newest contract posted at Lave (the rolling board); *News* is what Lave has heard; *Commander* is real, from `/feed`: up to two lines, a clip (linked to its page) or a trip home, its firsts grouped ("CMDR JAMESON charted Lave first: the planet, a moon and a derelict"). Under the heading, how many are flying, leaving out noughts ("1 player today"). Lines that weren't there a minute ago slide in.
- **First to get there**: the latest commander to chart somewhere first, and how many other systems were charted first in two days, by whom ("by CMDR JAMESON" when it's one commander, never "by commanders").
- **The ticker** opens with the latest commander's line and the newest contract.
- The caption says which is which: the galaxy's lines are worked out from its clock; lines marked Commander are real players.
- Fetched on load and every minute (`cache: 'no-cache'`, so the browser always asks the edge). If it fails, the commanders' lines are left out and the galaxy carries the page. Unknown kinds and malformed events are dropped (`src/site/feed.ts`, tested).

## Later

- **Milestones**: a clip passing 10 hearts, a commander's 100th first. Needs hearts with times (above).
- **Other real events** as they're built: a station finished, a commander's new rank, a legend sighted. Each would be a new `kind`; the website should ignore kinds it doesn't know, so they can be added without breaking it.
- **Into the game's news boards** *(idea, Mark, 29 October 2026)*: a published first becomes station news where it was filed and spreads at the speed of news, one line per explorer, only when they publish ([exploration.md](exploration.md#discoveries-make-the-news-idea-mark-29-october-2026)).
