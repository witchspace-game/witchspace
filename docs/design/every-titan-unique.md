---
title: Every Titan unique
status: proposed
pillar: build
summary: A Titan is fitted for the world she's at and the job she's doing, from a catalogue of sections anyone can design. Bullsnake tugs move sections within a system and between stars, so a Titan changes as her work does. The galaxy itself says which sections are wanted, and the prison Titan is the first one the community builds.
card: titanoboa
stages:
  - Each section says what it suits - a kind of world, a job, a condition | built
  - A Titan fitted for where she is - a common spine, and sections chosen by the system and the job | proposed
  - Wanted by the galaxy - the sections Titans are waiting for, counted, as briefs on the site and in the AI connector | proposed
  - The prison Titan - the first Titan the community builds, section by section, at a named system | proposed
  - Sections on the move - a home yard, Bullsnake stacks between stars and refits in place, on a timetable you can see | proposed
  - What she leaves behind - permanent structures made of the sections left coupled, and the galaxy filling in over months | proposed
  - Titans for a mission - a relief Titan, a hospital Titan, a yard brought in for a company | idea
help:
  - Design a section for the prison Titan - cells, accommodation, the gym, the science station, the prisoner dock | ships
  - Write what a section is for and who works in it, in Wexley-Yorozu's catalogue voice | writing
  - Name a kind of world and the section its Titan would need | design
---

# Design: every Titan unique

*Proposed, 18 November 2026, from Mark's idea. Nothing here is built. Change by pull request.*

Mark:

- "My bigger idea is that every 'Titan' becomes unique. Different systems would potentially have or require different modules. The 'Titan' is modular and can then be configured for different uses/conditions or even for in game missions."
- "Modular design allows the Bullsnake tugs to reposition modules or ship modules between systems."
- "Designing modules for our Titanoboa ship is genius because it invites more lore."
- On the tools: "It needs to be fun to use and then share their designs."

This builds on [the Titanoboa](ship-the-titanoboa.md), where most of the parts are already written down: the coupling standard, the commission, [every job its own line-up](ship-the-titanoboa.md#every-section-its-own-page-every-job-its-own-line-up-mark-27-october-2026), [what the Bullsnakes do](ship-the-titanoboa.md#what-the-bullsnakes-do-mark-1-november-2026) and Mark's prison Titan of 1 November. It also builds on [the world](the-world.md) (the seed and the clock), [companies and contracts](companies-and-contracts.md#4b-building-worlds) (the yards), [the AI connector](mcp-server.md) and [submissions](submissions.md).

## Where the game is today

Checked against the code on 18 November 2026 (`src/game/yards.ts`, `src/game/traffic.ts`, `src/game/commissions.ts`).

- **Five Titans work each galaxy,** each building a station at a Wexley-Yorozu world with a moon: thirteen days in six stages, then two days away, then another world. All from the seed and the clock.
- **She's supplied by traders,** one about every eight minutes with what the stage needs, and a lost supply ship puts the build behind.
- **Every Titan is nearly the same:** seven sections (maw, two furnaces, hold, habitat, fabricator, reactor), and about one build in three adds a science module by a roll of the dice. No Titan carries a drive.
- **A community section can already take its share** of new builds from a set date, and its designer is paid when it's first fitted. No community section yet: yours could be the first.
- **There is no logistics for sections.** A Titan appears assembled and vanishes when the build ends. Nothing makes sections, stores them or moves them; the Titan at the next world is a fresh one from the clock, not the same sections arriving. Bullsnakes carry ore and nothing else.
- **Nothing she builds lasts.** The finished station goes when the yard does.
- **The prison module was asked for and never drawn.** It has been one line on the help-wanted list since 1 November.

## Principles

- **She always reads as a Titan.** A common spine stays; what varies is what she's there to do.
- **The world decides.** A Titan's sections follow from her system and her job, the same for every player, from the seed and the clock. Nothing new runs on the server.
- **Every accepted section flies somewhere.** A designer can always find their work in the game.
- **The galaxy asks; the community answers.** A brief is a real need, counted from the game, not a list we keep up by hand.
- **A section is a story.** Each one answers "what kind of world needs this, and who works in it?"
- **Original by nature.** There's nothing to trace: a brief for a prison's exercise yard has no picture on the internet to copy.

---

## 1. Each section says what it suits

A module's file gains one small part: what it's for.

| It says | For example |
|---|---|
| **The job** it serves | a station build, a refinery, a prison, relief, a survey |
| **The world** it suits | an ice moon, a lawless system, an agricultural world, a low tech level |
| **The condition** that calls for it | a plague, a famine, a find of something living, a company's claim |
| **What it stands in for,** if anything | an ice refinery in place of a furnace |

- All of these are things the game already knows about a system: its government, economy, tech level and moons, its events, and which companies work there.
- A section that says nothing suits any Titan, as the core eight do today.
- The checks (`npm run validate`, the connector, the site) read the same part, so a designer learns at once whether a section has anywhere to go.
- **As built (18 November 2026):** a module file's `suits` names any of a job (`station`, `prison`), kinds of world (`lawless`, `farming`, `industrial`, `low-tech`, `high-tech`, `ringed`) and conditions (the galaxy's events: `plague`, `famine` and the rest). Any entry of a list will do; every list given must be met. A yard's Titan carries a community section only where it suits (`suitsTitan` in `src/content/modules.ts`, `titanFacts` in `src/game/yards.ts`). Every Titan's job is `station` today, so a section for a prison waits for the prison Titan. The core sections say nothing and go everywhere, as before, so no Titan in the game has changed.

## 2. A Titan fitted for where she is

- **The spine is fixed:** maw, hold and reactor. She can always eat, store and power herself. She has no drive of her own, as now: a Drive is coupled on, with a tug as her bridge, when she moves (section 5).
- **Two to four sections vary,** chosen in order:
  1. what her **job** needs (a prison needs cells);
  2. what her **world** needs (an ice moon needs an ice refinery);
  3. what's **happening** there (a plague brings a hospital section);
  4. then anything that suits, by the seed, so two Titans on the same job still differ.
- **Several designs for one job.** If three commanders have each designed a hold, different Titans carry different ones, by the seed. This is the share that's already built, used more widely.
- **You can read her from a distance.** A refinery Titan, a prison Titan and a hospital Titan have different outlines, because each section is one clear shape.
- **Where is mine?** For any accepted section, the game can list the Titans carrying it today: "CMDR X's greenhouse is fitted at Zaonce and Tionisla." That's on the section's page, and it's a link worth sharing.

Examples, to show the idea (the right-hand column is mostly sections nobody has designed yet):

| The Titan is at | She carries |
|---|---|
| A moon of ice | An ice refinery in place of a furnace |
| A lawless system | A guard section, and fewer open bays |
| A world with a plague | A hospital section |
| A world where something living was found | The science pod, on its long mast (built) |
| Where the Marshals have asked for one | Cells |
| A farming world with nothing to eat in orbit | A greenhouse |

## 3. Wanted by the galaxy

This is the part that makes it a community project.

- **The game counts what's missing.** For each kind of section a Titan's world or job calls for and nobody has designed, it counts the Titans waiting: "Fourteen Titans are waiting for an ice refinery."
- **That count is the brief.** It appears on the site's help-wanted list and jobs board, and in the AI connector, with the section's size, where it sits in the line-up, and a sentence of story to start from.
- **It's never empty and never stale.** A section accepted today comes off the list today, and its Titans start carrying it.
- **Asking for a new kind is also wanted:** "name a kind of world and the section its Titan would need" is a contribution with no drawing in it.

## 4. The prison Titan: the first build

Mark, 1 November: a Titan that is a prison, with accommodation, a gym complex and science stations, and Bullsnakes ferrying prisoners between it and the surface ([the Titanoboa](ship-the-titanoboa.md#every-section-its-own-page-every-job-its-own-line-up-mark-27-october-2026) has his words in full).

- **One named Titan, at one named system,** that everyone can fly out to.
- **She starts as a spine and a sign.** The first picture is the gap: a reactor, a drive, and places waiting.
- **Each brief is one section:**

| Section | What it's for |
|---|---|
| Cells | Where the Marshals' captures are held |
| Accommodation | Where the staff live, and try not to think about the rest |
| The gym | Exercise, by the hour, under guard |
| The science station | A sealed research wing. Participation is voluntary and fully documented. |
| The prisoner dock | Where the Bullsnakes bring them up from the surface |
| The warden's block | Where someone decides. This is her pilot section (section 5). |

- **The briefs are data** *(built, 18 November 2026)*: `src/content/briefs.ts` has the six, each with its zone, its couplings, what a design must suit, its limits (length, 800 m across and tall at most, 36 panels at most) and Marketing's words. A section names the brief it answers (`brief` in its file) and the checks say plainly if it doesn't meet it. The AI connector's `briefs` tool lists them, open or filled, with the first lines of the file. `titansCarrying` (`src/game/fitted.ts`, which the site's build can load) answers "where is mine?".
- **She grows as sections are accepted.** A new section is coupled on where players can see it, with the yard's news: "Wexley-Yorozu fits CMDR X's cells at …".
- **The designer is paid and named,** as the commission already works: 5,000 Cr on the day it's first fitted, and their name in the catalogue, credited as they choose (a callsign, a handle or a name).
- **The empty places are drawn and named** before anything is fitted: a faint outline for each section still wanted, with its name and a count ("0 of 6"). A labelled gap is an invitation. *(Marketing's advice.)*
- **When she's whole,** the next Titan is chosen, and the briefs come from section 3.

## 5. Sections on the move

Mark set this out on 1 November ([what the Bullsnakes do](ship-the-titanoboa.md#what-the-bullsnakes-do-mark-1-november-2026)); this is how it shows in the game.

- **Within a system,** Bullsnakes move sections in place: a Titan refitted for a new job, a failed reactor towed clear and a new one fitted.
- **Between stars,** a section travels as a stack: the Drive, a fuel module and a Bullsnake docked in the ring as its bridge.
- **A journey is a timetable,** like a convoy in [the world](the-world.md#32-a-convoy-is-a-timetable-not-a-ship): it leaves one Titan at a set time and reaches another, the same for everyone. You can meet a section crossing a system, hail the tug, escort it or go after it.
- **So a Titan changes while you watch.** A plague is announced; a hospital section sets out from the nearest yard; it arrives days later and is coupled on. The gap in the line-up, and then the new outline, are the news.
- **Who flies her: a tug, or a pilot section** *(Mark, 18 November 2026)*. "Or we design a specialist 'pilot' module. My original idea was to allow the Bullsnake tug to dock and become the 'bridge' module." Both, under one rule (agreed by Mark, 18 November 2026). **Anything that moves needs one bridge: a Bullsnake docked in its ring, or a pilot section.** A docked Bullsnake shows at the ring, so you can see who is flying her.
  - **A Bullsnake is the bridge of anything in transit:** a section crossing between stars, a refit, a Titan being moved. This is Mark's original idea and stays the rule. It's why the tug matters, and it's the part a commander could one day fly.
  - **A pilot section is the bridge of a Titan that stays.** A prison or a yard that works one system for months has her own, so her tugs are free to work. It's also a section for the community to design, and the one with the most story in it: who commands here?
  - **The two meet when something goes wrong.** A pilot section has a ring like any other, so if it fails, a tug docks and takes her. That's a mission.
- **A section has a history.** Where it was built, where it has served, who designed it: "CMDR X's greenhouse left Zaonce for Lave this morning."
- **And it can stay** when the Titan leaves, on the station she built, as the Titanoboa note already says.

## 5b. How Wexley-Yorozu manages its sections

Today nothing does. This is the least that makes the rest true, and all of it is still worked out from the seed and the clock.

- **A home yard in each galaxy** makes sections. A new or replacement section sets out from there.
- **A Titan is a list of actual sections** that carries over from one job to the next. Most of them travel on with her; one that the next job doesn't need goes back to the home yard or on to a Titan that does.
- **Work waits for what it needs.** A stage that needs a section can't begin until it has arrived, so a section lost on the way puts the job behind, as a lost supply ship does now.
- **Every journey can be met:** a stack leaving, crossing a system and arriving, each at a set time.

## 5c. What she leaves behind

Mark, 18 November 2026: "An interesting thought here is that the Titan could potentially be used to create permanent structures."

- **A structure is the sections left coupled when she goes.** The Titanoboa note already says a section can stay on the station she built. This makes it the rule, not the exception: a station, a prison, a refinery, a fuel depot, a relay, an orbital farm are all sections left behind.
- **It costs nothing to remember.** Every build is worked out from the clock, so the game can work out every build there has ever been. A station finished in October is still there in March, on every player's chart, with no record kept anywhere.
- **So the galaxy accumulates.** Five Titans a galaxy finish a job about every fifteen days each. Over months the chart fills in, and a commander who comes back after a year finds worlds that have changed.
- **A second visit adds; it doesn't repeat.** When a Titan returns to a world that has a structure, she extends it with the sections that world now needs. A structure's shape is its history.
- **A designer's section becomes a place.** "CMDR X's greenhouse has been at Zaonce since 3 December" is permanent credit, and the best reason to design one.
- **It changes the world it's at:** more traffic and contracts, goods the world couldn't make before, a higher tech level, as [company stations](companies-and-contracts.md#company-stations-mark-31-october-2026) already propose.
- **And it can end.** Mark, 31 October: "As soon as they become not profitable anymore they can be abandoned." A structure that stops paying goes dark and becomes salvage, which keeps the number bounded and gives ruins to find.
- **Decided already, and kept:** commanders don't dock at company stations (Mark, 2 November 2026).

## 6. Titans for a mission

Ideas only, for the contracts design once the rest exists:

- **Haul or escort a section** between systems; the tug can't fight.
- **Supply and guard the prison Titan;** carry prisoners up, with an escape attempt now and then.
- **A relief Titan** sent to a famine, fitted with holds and a greenhouse.
- **A yard brought in for a company** when it wins a world ([company empires](company-empires.md)).
- **Salvage** a section left behind.

## 7. Designing a section: fun to make, easy to share

- **Three ways in,** all ending in the same file and the same checks:
  - **Draw it.** Sketch the section's profile and it becomes a Neo section between its couplings, with every panel flat. The drawing-into-a-hull code (`src/content/outline.ts`) is the start of this; it makes ships today and needs a version for sections.
  - **Shape it by hand** in the site's editor.
  - **Describe it to your own AI** through the connector, which now shows a section as the game draws it.
- **See her fitted at once.** The picture is the section coupled into a Titan, glowing, not a part on a bench.
- **A link before any review.** A draft has a page of its own to send to a friend, marked as a draft and kept out of search.
- **A page when it's accepted,** with the designer, the story, and the Titans carrying it today.
- **What enters the game comes through a brief and a maintainer's review.** The declaration at hand-in says it's the designer's own work.

## 8. What it costs to run

Nothing new. Line-ups, the wanted counts and section journeys are all worked out from the seed, the clock and the files in the repo. An accepted section is a file, as now.

## 9. Steps

Each is complete on its own.

| Step | What | Who |
|---|---|---|
| 1 | **What a section suits,** in the module file and the checks *(built, 18 November 2026)* | Game dev |
| 2 | **The prison Titan:** her system, her spine, her six briefs, and a section appearing when it's accepted | Game dev; the words with Marketing; the briefs' pages with Website |
| 3 | **A section from a drawing,** in the connector and the editor, and the draft link | Game dev for the shared code; Website for the editor |
| 4 | **Titans fitted for where they are,** with whatever sections exist by then | Game dev |
| 5 | **Wanted by the galaxy:** the counts, on the site and in the connector | Game dev and Website |
| 6 | **Sections on the move,** and how Wexley-Yorozu manages them | Game dev |
| 7 | **What she leaves behind:** structures that stay on the chart and grow | Game dev; the chart and pages with Website |
| 8 | **Missions** | With the contracts design |

Step 2 comes before step 4 on purpose: one Titan the community can see growing is the invitation; a galaxy of varied Titans needs sections that don't exist yet.

## Open questions for Mark

1. **How different may Titans be?** A fixed spine of four with two to four that vary (proposed), or anything goes?
2. **Does each Titan have a name?** On 30 October: "Maybe Titanoboa was her name but we all call her Titan." Unique Titans may want their own (the prison Titan certainly does). A snake's name that isn't one of the 1984 ships.
3. **Where is the prison Titan?** A system near Lave, so new commanders can reach her (proposed), or somewhere that suits a prison: far out, and lawless.
4. **Who runs the prison?** Wexley-Yorozu builds it. Who holds the keys is a story decision.
5. **Can a commander fly a Bullsnake** and move a section themselves, or only haul and escort?
6. **Who chooses between two good designs for the same section?** Mark picks (proposed, as Marketing advised); a vote when there's a crowd.
