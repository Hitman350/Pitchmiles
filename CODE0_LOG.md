# Code0 development log

How the **Code0 VS Code extension** was used on PitchMiles: four development activities, each with how Code0 helped,
what was verified independently, and the outcome.

**How Code0 was directed.** Code0 got written task briefs.
Each brief gives the context, the exact files to touch, what must not change, and how to check the work. Code0 first
read the project notes and the briefs, then worked on Task 1: a data-correctness bug in how season travel is totalled.
It stopped responding partway through, and then hit its usage limit. The other planned tasks (the before-vs-after
scorecard, the mode-choice tests and the Team-page improvements) were built afterwards from the same
briefs, and are **not** credited to Code0 here.

---

## 1. Understanding the application: tracing where season totals come from

- **Area:** application understanding
- **Task:** before changing anything, find every place where per-season travel totals and "most travelled team"
  rankings are calculated, and check which matches go into them.
- **How Code0 helped:** it read the project notes and the brief, followed the data from the seed script to the API, and
  found the two places that analyse *all* matches, playoffs included: `server/src/data/seed.ts` (the stored season
  totals) and `server/src/modules/scenarios/service.ts` (the mode-switch API). It also found the helper that the
  optimiser already uses for league matches, `leagueMatches(season)` in `server/src/data/problems.ts`, and reused it
  instead of writing a new filter.
- **What I verified:** I searched the code for every `analyseSeason(` call. The two Code0 found were the only ones
  using all matches. The optimiser result builder and the Wisden check were already league-only.
- **Outcome:** correct and complete. This mapped out the fix before any code changed.

## 2. Debugging the database seed: playoff travel inflated the rankings

- **Area:** debugging, database integration
- **Problem:** the seed script stores each team's season totals and rank in MongoDB (`teamSeasons`,
  `seasonSummaries`). It counted playoff trips. Only the 4 playoff teams make those trips, so the "most travelled
  team" partly measured who went furthest in the tournament, not the fixture list. RCB topped 2025 because they
  reached the final.
- **How Code0 helped:** it changed `seed.ts` to analyse `leagueMatches(season)`, with a comment explaining why. It
  still stores every match (playoffs included), because the Findings page needs the results.
- **What I verified:**
  - recomputed every season by hand, with and without playoffs;
  - re-seeded an in-memory database and checked the API output matched;
  - confirmed the Findings page still counts all results.

  | Season | Most travelled (league only) | Before the fix |
  |---|---|---|
  | 2022 | RCB | RCB |
  | 2023 | KKR | CSK |
  | 2024 | PBKS | RR |
  | 2025 | CSK | RCB |
  | 2026 | CSK | RCB |

- **Outcome:** accepted. Biome then flagged the import order and formatting in `seed.ts`; I fixed that with
  `biome check --write`. The README numbers that relied on the old totals were corrected.

## 3. API fix: the mode-switch scenario used the same all-matches data

- **Area:** API
- **Problem:** `POST /api/scenarios/mode-switch` (the "what if teams took the train" calculator) loaded every match of
  the season from MongoDB, so its totals also included playoff travel. That disagreed with the stored season totals
  once those were fixed.
- **How Code0 helped:** it switched the service to `leagueMatches(season)`, so the calculator, the season pages and
  the optimiser all use the same league-stage definition.
- **What I verified:**
  - the existing scenario tests still pass: the saving is positive, turning rail off lowers it, and validation
    and rate limits are unchanged;
  - with default settings, the scenario's baseline CO2 for 2025 equals the season page's.
- **Outcome:** accepted as written.

## 4. Testing: updating and adding API tests for the fix

- **Area:** testing
- **How Code0 helped:** it updated the existing 2025 expectations in `server/test/api/api.test.ts` from RCB to CSK
  (they encoded the old, playoff-inclusive answer), and added a test named "2025 most-travelled is CSK on league
  matches only".
- **What I verified:** the suite passed (90 of 90). But Code0's new test only repeated the CSK check from the test
  above it, plus `kmGap > 0`. It didn't prove the totals were league-only, which the brief asked for.
- **Outcome:** edited. I replaced it with a test that recomputes 2025 from `leagueMatches(2025)` and checks that the
  API's total km and most-travelled team match exactly. At that point the suite had 95 tests, all passing.

---

## What I took from using Code0

- **Clear briefs worked.** With exact files, the existing pattern to copy and a list of things not to touch, Code0
  made small, correct changes in the right places. It didn't wander into the engine maths.
- **Check the tests it writes.** Its test passed but didn't test the claim. Passing tests are not the same as a
  meaningful test.
- **Run the formatter and linter yourself.** It didn't run Biome before stopping.
- **Plan for limits.** The session stopped mid-task and then hit a usage limit. Keeping each task small and
  self-contained, with a written progress note, meant the work could be picked up without redoing anything.
