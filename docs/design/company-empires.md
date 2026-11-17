---
title: Company empires
status: proposed
pillar: trade
summary: The four companies play the game. Each week a few worlds are contested between two of them; the companies' own ships cancel out, so commanders' ordinary work decides who wins. The losing side calls for help, the winner's presence grows and then fades unless it's held, and every week ends with a result worth telling.
card: bullsnake
stages:
  - Fronts from the seed and the clock - a few contested worlds a week, in the News, on the chart and in the traffic | proposed
  - The score - commanders' work for either side counted by the server, capped and weighted by how many are flying | proposed
  - Calls for help - the losing side radios its pilots, pays more and sends ships | proposed
  - Results - the winner's presence grows in that system, and fades unless it's held | proposed
  - Signing on - a company makes you an offer, and you fly a week under its mark | proposed
  - The week's dispatch - the result in each company's own voice, for the home page and for sharing | proposed
  - Later - a model chooses between the moves the rules allow; the Co-operative and the Compact on the same engine | idea
help:
  - Write a company's call for help, or its victory dispatch, in its own voice | writing
---

# Design: company empires

*Proposed, 17 November 2026, from Mark's idea. Nothing here is built. Change by pull request.*

Mark:

- "I was thinking about having the Vorg/HH/W-Y and CM actually play in game to further their 'empires' or recruit players."
- "Would it stay balanced enough to allow the users (real) to tip the balance, and/or would the companies call for help so the actual users or NPCs can participate?"
- "This is worth building to create content for the home page and socials."

This builds on [companies and contracts](companies-and-contracts.md) (the four companies, standing, the yards; its stage 3 already names "a company war as a world event"), [the trading companies](../companies.md) (who they are), [the world](the-world.md) (the seed and the clock, and exceptions), [the live feed](live-feed.md) and [radio and comms](radio-and-comms.md).

## The idea in one paragraph

Vorg, Hexon Holdings, Wexley-Yorozu and the Carriers' Mutual each want more of the galaxy. Every week a few worlds are **contested** between two of them. Left alone, neither side wins: their own ships cancel out. What commanders do there (contracts delivered, convoys defended or lost) is the only thing that moves the result. The side that's losing **calls for help**. At the end of the week one company has the world, everyone can see it, and there's a result with names in it.

## Principles

- **No new machinery where an old one will do.** A company's empire is its **presence** in each system, which the game already has (`presence()` in `src/game/companies.ts`) and which already decides whose contracts are posted and whose ships fly. Winning a world moves that number. Nothing else is needed for the win to show.
- **Commanders tip it; the companies don't win by themselves.**
- **It can't run away.** A win fades unless it's held, and the losing side gets more help. No company is ever wiped off the chart.
- **Complete with one commander.** It makes sense with one player and no server, and gets richer as more arrive ([growing with use](companies-and-contracts.md#growing-with-use)).
- **Rules decide; words are written.** The moves are rules, the same for everyone and testable, as [the world](the-world.md#principles) says. A model may write a company's words. See [where a model comes in](#7-where-a-model-comes-in).
- **Honest.** No invented commanders and no invented battles. If nobody flew for either side, the result says so.

---

## 1. Fronts

A **front** is one system, two companies and one week.

- **Which worlds:** from the seed and the week number, so everyone sees the same fronts without a server. A system qualifies when two companies both have real presence there. Three fronts a week in galaxy 1 to start; other galaxies when commanders are flying in them.
- **Which companies:** weighted by who is already rivals. Hexon against Vorg is the commonest, on the worlds between the safe core and the frontier. The Mutual defends routes its members fly. Wexley-Yorozu's fronts are worlds where it has a yard, or wants one.
- **When:** opens Monday, closes Sunday night (UTC). The same week for everyone.
- **What you see with no server at all:**
  - The News and the chart name the front: "Hexon Holdings and Vorg Industries are contesting Zaonce."
  - Both companies' ships and escorts fly there in greater numbers than usual, in their colours.
  - Both post more work there, and it pays a little over the usual rate.
- **What a front is not:** a war zone you can't trade through. The law is the same as ever. Firing on either side's ships is still a crime where there's a witness.

## 2. The score

Each front has one number, from −100 (one company) to +100 (the other), starting at 0.

- **The companies' own ships net to nothing.** Their traffic is from the seed and the clock and is matched by rule. Left alone the score drifts back towards 0.
- **Commanders push it.** For either side:

| What you do on a front | Push |
|---|---|
| Deliver a contract for a company | For it, by the contract's size |
| Defend its convoy or its yard (an escort contract, or answering its distress call) | For it |
| Destroy or rob its convoy | Against it (and the usual price in law and standing) |
| Deliver to its yard, on a Wexley-Yorozu front | For it |

- **Weighted by the crowd.** A day's movement is each side's share of that day's work on the front, not a raw count:

  `move = 12 × (A − B) / (A + B + 4)`

  where A and B are the two sides' points that day. With one commander flying, one delivery moves the score a little; with a hundred, a hundred deliveries one way still move it no more than 12 points in a day. So a week can't be decided on Monday.
- **A daily cap for each commander** (about ten contracts' worth), so one keen pilot, or a few friends, can't decide a front alone once others are flying.
- **Who counts:** signed-in commanders with a callsign, as on [the renowned pirates' record](pirate-career.md). Guests see the front and can fly the work for the pay; their work isn't added to the shared score. (See [open question 1](#open-questions-for-mark).)

## 3. Calls for help

The side that's behind asks. This is what makes the front feel alive, and it's also the balance.

- **When:** a company more than 30 points behind calls. More than 60 behind, it calls again, louder.
- **To whom:** commanders with standing at Contractor or better get it as a message, in the company's voice ([contracts by notification](companies-and-contracts.md#contracts-by-notification) already does this). Everyone else hears it in the station's News and on the radio in that system.
- **What it offers:** the same kinds of contract, paying more the further behind the company is (up to half as much again), and danger pay for all ranks.
- **Ships answer too.** The call adds company ships and escorts to that system by rule, so a commander who turns up alone still finds a fight worth joining. They're enough to make it a contest and never enough to win it.
- **The other side hears it.** A call for help tells the rival's pilots where the weak point is.
- **In their own voices:**
  - Hexon: "Hexon Holdings would be grateful for your prompt attention at Zaonce. Terms attached."
  - Vorg: "Mr Vorg is losing Zaonce and he does not lose. Danger pay doubled. Bring guns."
  - The Mutual: "Members' call, Zaonce. Come when called."
  - Wexley-Yorozu: "Your file has been updated. Report to the yard at Zaonce."

## 4. Results

When the week closes, the side ahead has the world.

- **Presence moves.** The winner's presence in that system goes up a step and the loser's down. From then on more of the contracts there are the winner's, more of the ships are in its colours, and its Partner perks (Hexon's docking priority, Vorg's friendly fences, the Mutual's lower excess) are worth more there.
- **A draw** (within 10 points of 0) changes nothing, and the News says the world held.
- **A Wexley-Yorozu win** brings a yard to that world next, where there's a moon.
- **Holdings fade.** A win lasts six weeks, then presence returns to what the seed gives. A company keeps a world only by winning it again. This keeps the chart moving, stops any company snowballing, and follows the rule that [an exception is kept only while it changes something](the-world.md#51-how-long-an-exception-is-kept-11-november-2026).
- **A ceiling and a floor.** No company's presence in a system goes above a set share or below a small one. Nobody is ever shut out of a world, so there's always work for a commander loyal to the loser.
- **The chart shows it.** A system held by a win carries the company's mark on the galaxy chart, in the interface's green, for as long as it lasts.

## 5. Signing on

This is the recruiting half of Mark's idea. A company notices how you fly and makes an offer.

- **The offer:** at Contractor standing, or after your first delivery on a front, the company writes to you. One tap signs you on for that front, for the week.
- **What you get:** a share of a campaign purse if your side wins, by how much you carried; standing; and your callsign in the week's dispatch. (Do Mr Vorg a favour and he'll mention your name in a speech. This is where that comes true.)
- **What it costs:** while signed on, work for the other side on that front doesn't count and loses you standing with your own. Walking away mid-week costs standing, by each company's own terms.
- **The rival courts you.** Lose standing with one company and its rival writes to you: Hexon politely, Vorg with a number.
- **Never forced.** A commander who signs nothing can still fly for either side by the job, or ignore the whole thing.
- **Your record:** fronts flown and fronts won, by company, kept with your standing and shown on your callsign card if you choose.

## 6. What it gives the home page and the socials

Mark's reason for building it. A week has a shape, so there's always something true to say:

| When | The line |
|---|---|
| Monday | "This week: Hexon and Vorg contest Zaonce. Both are hiring." |
| Midweek | "Vorg is losing Zaonce. Danger pay doubled." |
| Sunday | "The Mutual held Tionisla. Nine commanders flew for it; CMDR Jameson carried the most." |

- **From stage 1, before any server work,** the fronts are worked out from the clock, so the website can show this week's fronts the same way it shows the galaxy's other events.
- **The feed.** Calls for help and results join [the live feed](live-feed.md) as lines. One small public, cached endpoint supplies the scores (`GET /fronts`).
- **A picture a week.** The winning company's ship over the contested world, with the result line, as a share card. Paint stays on the ship; if the chart is shown, a held world carries the company's mark in the interface's green, never a colour fill. (Marketing's advice.) This needs [the companies' own ships](../companies.md) first: today every company trader is a Cobra in company paint.
- **Until the score exists,** the home page says only which worlds are contested, never who's ahead. Results go on the home page once a week has commanders in it. (Website's advice.)
- **Names:** a callsign only, never a transponder number and never with a ship's name, and only commanders who signed on and ticked a separate box to be named. On the site's results only; whether a post or a picture ever names a commander is [open question 5](#open-questions-for-mark).
- **Who does what:** the game dev session builds the game and the endpoint, and Mark deploys it. The home page is the website session's. Posts are the marketing session's, and Mark approves each one.
- **Honestly, for now:** most weeks the commanders named will be few, and one of them will be Mark. The lines above still hold with one commander: "Vorg took Zaonce. One commander flew for it." If nobody flew: "Zaonce held."

## 7. Where a model comes in

[The world](the-world.md#principles) says: rules, not a live AI. This design keeps that for every move.

- **Now:** each company's calls and dispatches are written lines with the week's facts filled in, like the rest of the game's radio.
- **Next, if Mark wants it:** once a week a model writes each company's dispatch from the result (Mr Vorg's speech, Hexon's polite letter, the Mutual's minutes, Wexley-Yorozu's file note). It's given only the facts and the company's voice, and Mark reads it before it's published. A few calls a week, so the cost is pennies, but it's spending and it's public, so it's his decision each time until he says otherwise.
- **Later, as an idea only:** a model chooses between moves the rules already allow (which world to contest next). The rules still decide what's allowed and who wins.

## 8. Solo and shared

- **With no server,** the fronts, the traffic, the extra work and the calls (worked out from a score of 0) all happen. A commander offline still has a front to fly.
- **Signed in,** your work is added to the one shared score, and you see the real score, calls and results.
- **This departs a little from** [the world's starting point](the-world.md#5-what-players-change-exceptions) (solo changes stay yours; shared-space changes are everyone's). The reason: while the galaxy is small, very few commanders are in shared space at once, and a front nobody can move is no front. The renowned pirates' record already works this way. See [open question 1](#open-questions-for-mark).

## 9. Cost

- **Stage 1:** nothing. Seed and clock.
- **The score:** two counters a day for each front, and one small row for each commander who flew that day, to hold the cap. Three fronts a week is a few dozen rows, deleted when the result's six weeks are up.
- **Results:** one row for each world held, gone after six weeks.
- **A model, if used:** four short pieces a week.

## 10. Steps

Each is complete on its own.

| Step | What | Server |
|---|---|---|
| 1 | **Fronts you can see:** this week's contested worlds from the seed and the clock; in the News, on the chart, in the traffic and the contracts | None |
| 2 | **The score:** work counted, weighted and capped; `GET /fronts`; the score shown at the station and on the chart | Small |
| 3 | **Calls for help:** messages, premiums, ships answering | None beyond step 2 |
| 4 | **Results:** presence moves, fades after six weeks; the chart shows who holds what | A row a world |
| 5 | **Signing on:** the offer, the purse, the record | A row a commander a week |
| 6 | **The dispatch and the weekly card,** and the lines in the live feed | With the website and marketing sessions |
| 7 | **Later:** a model's choice of moves; [the Co-operative against the Compact](../lore.md) as a slower contest on the same engine | To be designed |

Step 1 alone gives the game a reason to go somewhere this week, and gives the home page a line every Monday.

## Open questions for Mark

1. **Whose work counts:** every signed-in commander's, in solo or shared space (proposed, so the fronts can move while the galaxy is small), or only work done in shared space, where the server sees it happen (stricter, but nearly empty for now)? Work done in solo is reported by the game, not watched by the server, so it's easier to fake; the daily cap limits what a cheat could do.
2. **What a company winning looks like:** presence only, as here (more of its contracts and ships, its mark on the chart), or more: prices, who polices the system, a company station?
3. **How many fronts, and how long:** three a week in galaxy 1 (proposed).
4. **Signing on:** for one front for a week (proposed), or a longer allegiance to one company?
5. **Naming commanders:** on the site's results, only those who signed on and chose to be named (proposed). In posts and pictures, today's rule is no real callsigns, so a post would say "nine commanders" unless Mark changes it.
6. **A model writing the dispatches:** worth trying at step 6, or keep to written lines?
7. **The name.** "Fronts" and "company empires" are working words.
8. **The order.** Marketing and the website session both advise the companies' own ships first, then step 1, then the score.
