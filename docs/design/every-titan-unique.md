---
title: Every Titan unique
status: proposed
pillar: build
summary: A Titan is fitted for the world she's at and the job she's doing, from a catalogue of sections anyone can design. Bullsnake tugs move sections within a system and between stars, so a Titan changes as her work does. The galaxy itself says which sections are wanted, and the prison Titan is the first one the community builds.
card: titanoboa
stages:
  - Each section says what it suits - a kind of world, a job, a condition | proposed
  - A Titan fitted for where she is - a common spine, and sections chosen by the system and the job | proposed
  - Wanted by the galaxy - the sections Titans are waiting for, counted, as briefs on the site and in the AI connector | proposed
  - The prison Titan - the first Titan the community builds, section by section, at a named system | proposed
  - Sections on the move - Bullsnake stacks between stars and refits in place, on a timetable you can see | proposed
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
- "The idea is a marketing idea and I want to engage the community."
- On the tools: "It needs to be fun to use and then share their designs."

This builds on [the Titanoboa](ship-the-titanoboa.md), where most of the parts are already written down: the coupling standard, the commission, [every job its own line-up](ship-the-titanoboa.md#every-section-its-own-page-every-job-its-own-line-up-mark-27-october-2026), [what the Bullsnakes do](ship-the-titanoboa.md#what-the-bullsnakes-do-mark-1-november-2026) and Mark's prison Titan of 1 November. It also builds on [the world](the-world.md) (the seed and the clock), [companies and contracts](companies-and-contracts.md#4b-building-worlds) (the yards), [the AI connector](mcp-server.md) and [submissions](submissions.md).

## Where the game is today

- **Every Titan is the same.** A yard's Titan is the Standard line-up of eight sections; about one in three also carries a science module (`lineUpOf` in `src/game/yards.ts`).
- **A community section can already take its share.** A module in service can replace a core section, or be added, on a share of builds, worked out from the seed. Nobody outside has designed one yet.
- **The prison module was asked for and never drawn.** It has been one line on the help-wanted list since 1 November.
- **Bullsnakes carry ore.** Moving sections is written down and not built.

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

## 2. A Titan fitted for where she is

- **The spine is fixed:** maw, hold, reactor and drive. She can always eat, store, power herself and move.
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

Mark, 1 November: a Titan that is a prison, with accommodation, a gym complex, and science stations where inmates may be used for experiments, and Bullsnakes ferrying prisoners between it and the surface.

- **One named Titan, at one named system,** that everyone can fly out to.
- **She starts as a spine and a sign.** The first picture is the gap: a reactor, a drive, and places waiting.
- **Each brief is one section:**

| Section | What it's for |
|---|---|
| Cells | Where the Marshals' captures are held |
| Accommodation | Where the staff live, and try not to think about the rest |
| The gym | Exercise, by the hour, under guard |
| The science station | Where inmates may volunteer. The form is very clear. |
| The prisoner dock | Where the Bullsnakes bring them up from the surface |
| The warden's block | Where someone decides. This is her pilot section (section 5). |

- **She grows as sections are accepted.** A new section is coupled on where players can see it, with the yard's news: "Wexley-Yorozu fits CMDR X's cells at …".
- **The designer is paid and named,** as the commission already works: 5,000 Cr on the day it's first fitted, and *Designed by CMDR X* in the catalogue.
- **When she's whole,** the next Titan is chosen, and the briefs come from section 3.

## 5. Sections on the move

Mark set this out on 1 November ([what the Bullsnakes do](ship-the-titanoboa.md#what-the-bullsnakes-do-mark-1-november-2026)); this is how it shows in the game.

- **Within a system,** Bullsnakes move sections in place: a Titan refitted for a new job, a failed reactor towed clear and a new one fitted.
- **Between stars,** a section travels as a stack: the Drive, a fuel module and a Bullsnake docked in the ring as its bridge.
- **A journey is a timetable,** like a convoy in [the world](the-world.md#32-a-convoy-is-a-timetable-not-a-ship): it leaves one Titan at a set time and reaches another, the same for everyone. You can meet a section crossing a system, hail the tug, escort it or go after it.
- **So a Titan changes while you watch.** A plague is announced; a hospital section sets out from the nearest yard; it arrives days later and is coupled on. The gap in the line-up, and then the new outline, are the news.
- **Who flies her: a tug, or a pilot section** *(Mark, 18 November 2026)*. "Or we design a specialist 'pilot' module. My original idea was to allow the Bullsnake tug to dock and become the 'bridge' module." Proposed: both, under one rule. **Anything that moves needs one bridge: a Bullsnake docked in its ring, or a pilot section.**
  - **A Bullsnake is the bridge of anything in transit:** a section crossing between stars, a refit, a Titan being moved. This is Mark's original idea and stays the rule. It's why the tug matters, and it's the part a commander could one day fly.
  - **A pilot section is the bridge of a Titan that stays.** A prison or a yard that works one system for months has her own, so her tugs are free to work. It's also a section for the community to design, and the one with the most story in it: who commands here?
  - **The two meet when something goes wrong.** A pilot section has a ring like any other, so if it fails, a tug docks and takes her. That's a mission.
- **A section has a history.** Where it was built, where it has served, who designed it: "CMDR X's greenhouse left Zaonce for Lave this morning."
- **And it can stay** when the Titan leaves, on the station she built, as the Titanoboa note already says.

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
| 1 | **What a section suits,** in the module file and the checks | Game dev |
| 2 | **The prison Titan:** her system, her spine, her six briefs, and a section appearing when it's accepted | Game dev; the words with Marketing; the briefs' pages with Website |
| 3 | **A section from a drawing,** in the connector and the editor, and the draft link | Game dev for the shared code; Website for the editor |
| 4 | **Titans fitted for where they are,** with whatever sections exist by then | Game dev |
| 5 | **Wanted by the galaxy:** the counts, on the site and in the connector | Game dev and Website |
| 6 | **Sections on the move** | Game dev |
| 7 | **Missions** | With the contracts design |

Step 2 comes before step 4 on purpose: one Titan the community can see growing is the invitation; a galaxy of varied Titans needs sections that don't exist yet.

## Open questions for Mark

1. **How different may Titans be?** A fixed spine of four with two to four that vary (proposed), or anything goes?
2. **Does each Titan have a name?** On 30 October: "Maybe Titanoboa was her name but we all call her Titan." Unique Titans may want their own (the prison Titan certainly does).
3. **Where is the prison Titan?** A system near Lave, so new commanders can reach her (proposed), or somewhere that suits a prison: far out, and lawless.
4. **Who runs the prison?** Wexley-Yorozu builds it. Who holds the keys is a story decision.
5. **A tug as the bridge, a pilot section, or both?** Both, under one rule (proposed, in section 5).
6. **Can a commander fly a Bullsnake** and move a section themselves, or only haul and escort?
7. **Who chooses between two good designs for the same section?** Mark picks (proposed, as Marketing advised); a vote when there's a crowd.
