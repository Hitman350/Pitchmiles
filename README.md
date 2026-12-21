# PitchMiles

**IPL team travel: CO2, distance and fairness, and how a legal reschedule of the league stage cuts its CO2 by 32 to 48% without adding any short-rest matches.**

Ten IPL teams play 70 league matches across about 12 cities, each moving a party of roughly 45 people. Almost every leg is a charter flight, even where a train or coach takes under six hours (Delhi to Jaipur, Chennai to Bengaluru), and schedules zig-zag teams across the country. PitchMiles measures that travel for every season of the 10-team era (2022 to 2026), shows how unevenly it falls on franchises, and quantifies two fixes:

1. **Mode switch**: take the train or the team coach where one qualifies.
2. **Fixture reorder**: keep every pairing, venue and date slot, but change which fixture is played when, with a simulated-annealing optimiser that respects each season's real rules.

Built as a take-home for the Frigga Cloud Labs Software Developer Intern role (MERN, Code0).

**Demo video (2 minutes)**: one continuous recording of the running app (React client, Express API, MongoDB Atlas). It walks through every page: switching seasons on the Overview, opening a team's route, changing the mode-switch assumptions (including a rejected input), running the optimiser live, and the Findings. Below at 1.6× speed; the full-quality video is [docs/demo.mp4](docs/demo.mp4).

![PitchMiles demo: Overview, Team, Optimise and Findings](docs/demo.gif)

It was recorded by `npm run demo:record` (Playwright driving Chrome) and converted to MP4 and GIF.

Screenshots of each page:

| Overview | Team route |
| --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Team route](docs/screenshots/team.png) |
| **Optimise** | **Findings** |
| ![Optimise](docs/screenshots/optimise.png) | ![Findings](docs/screenshots/findings.png) |

## Results: rescheduling the whole league stage cuts CO2 by 32 to 48%

The headline numbers come from the best legal reschedule of each season, found offline by `npm run data:optimise`: the same optimiser as the app, run for 6 seeds × 16 million iterations with fairness weight 0 and rest priority Balanced: no season may have more team-matches on 1 rest day than it really had. Of the seeds, the lowest-CO2 schedule that meets that limit is kept. The schedules are saved in `data/optimised-schedules.json` and shown on the Overview.

| Season | Today | Trains and coaches only | **Full reschedule** | From trains and coaches | From reordering | **Total saving** | Charter flights | Team km |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2023 | 1,566 t | 1,426 t | **817 t** | 8.9% | 39.0% | **47.9%** | 127 → 67 | 147,108 → 98,093 |
| 2024 | 1,300 t | 1,215 t | **832 t** | 6.5% | 29.5% | **36.0%** | 103 → 67 | 123,280 → 102,075 |
| 2025 | 1,454 t | 1,322 t | **827 t** | 9.1% | 34.0% | **43.1%** | 116 → 69 | 138,157 → 106,164 |
| 2026 | 1,320 t | 1,228 t | **899 t** | 7.0% | 24.9% | **31.9%** | 106 → 69 | 125,836 → 106,436 |

**What "within the rules" means.** A reschedule keeps every pairing, every venue and the season's real match days and time slots, and only changes which fixture is played when. Every saved schedule passes the strict feasibility checker, and a test re-checks all four on every run:
- teams play at most once a day, with at least the season's real minimum rest;
- venues keep their real minimum gap and are used only within their real first and last dates;
- no matches on election-blackout dates;
- every fixture stays in its phase (for example, before or after the 2025 suspension);
- the opening match is not moved;
- no more team-matches on 1 rest day than the real season (checked by a test on every run).

These are good schedules, not proven optimal ones. In-app runs on the Optimise page are short (seconds) and save less; the same optimiser given more time finds the larger savings above. Each in-app run costs about 0.004 g CO2 of compute.

**What it changes for teams.** CO2 is not the whole story, so the Optimise page shows a before-vs-after scorecard, and these are the saved reschedules:

| Season | Hours travelling | Matches on ≤ 1 rest day (all teams) | Travel gap, most vs least travelled | Unevenness (CV of km) |
| --- | --- | --- | --- | --- |
| 2023 | 402 → 524 h | 14 → 14 | 5,704 → 5,391 km | 0.126 → 0.187 |
| 2024 | 355 → 576 h | 10 → 10 | 6,227 → 4,640 km | 0.135 → 0.140 |
| 2025 | 403 → 634 h | 11 → 11 | 9,500 → 3,501 km | 0.242 → 0.112 |
| 2026 | 377 → 554 h | 8 → 8 | 7,289 → 8,111 km | 0.141 → 0.224 |

The trade-off is real. Trains are slower than flights, so hours travelling rise. Short rest stays exactly at today's level: without that limit the optimiser saved 41 to 51% but gave teams 2.3 to 3.6 times as many matches on 1 rest day, so we chose player rest over the last few percent of CO2. Travel gets evener in 2024 and 2025 but less even in 2023 and 2026; a fairness weight above 0 trades some CO2 for evener travel.

Other findings:
- **League stage only.** All travel totals count league matches only. Playoff trips depend on results, so including them would partly rank teams by how far they went in the tournament, not by their fixture list. (A test checks this.)
- **2025 was the most uneven season** (CV 0.24; CSK travelled 9,500 km more than SRH). The most-travelled team changes from season to season: RCB (2022), KKR (2023), PBKS (2024) and CSK (2025 and 2026).
- **Home advantage**: home teams won 27 of 69 completed league matches in 2023 (39%, matching ESPNcricinfo's figure) and 39 of 67 in 2024 (58%). The 95% Wilson intervals overlap across seasons, so no season differs clearly.
- **Validation against Wisden's 2025 figures**: the same top two and the same bottom team. Wisden has RCB just ahead of CSK; we have CSK 65 km ahead of RCB (18,720 vs 18,655 km), and SRH least in both. Our league-stage km run from 1% lower to 29% higher; see [Validation](#validation-against-wisden-2025).

## Features

- **Overview**: the headline saving from a full reschedule (split into trains and coaches vs reordering, with flights and km avoided); season picker; CO2, km and flight totals; CO2 trend across seasons; team ranking; each franchise's distance rank per season (repeat burden).
- **Team**: Leaflet map of a team's season route coloured by mode; a leg table (from, to, date, rest days, current mode, recommended mode, km, CO2), with rail legs flagged "Needs BCCI and Railways coordination".
- **Team** also flags every match played on 1 rest day or less, and downloads the leg table as a CSV.
- **Optimise**:
  - Mode-switch scenario with editable assumptions (party size, max train hours, max coach km, emission factors, rail and overnight toggles, radiative forcing), validated by the same Zod schema as the API.
  - Optimiser settings include a Rest priority: Off (CO2 only), Balanced (charges for short rest beyond the real season's) or Protect rest (charges for every short-rest match).
  - Optimiser runs as a background job with live progress, then shows original, mode-switched and optimised totals, a before-vs-after scorecard (CO2, km, flights, hours travelling, short-rest matches, rest-day imbalance, travel gap, each marked better, worse or same), per-team savings, the lower-bound gap, the spread across seeds and the compute footprint, with CSV and JSON export. A run's URL (`?run=<id>`) can be shared.
- **Findings**: whether travel decides matches (it doesn't, measurably), fairness metrics across seasons, home-win rate with 95% intervals, team win-rate spread, the Wisden comparison, venue clusters on a map with a dendrogram and silhouette scores.

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19, Vite 8, TypeScript, React Router 8 (declarative), TanStack Query 5, Recharts 3, React-Leaflet 5 with Esri terrain tiles (no political borders) and India's official boundary (Survey of India; DataMeet, CC0) drawn on top; plain CSS with custom properties |
| API | Node 26 (TypeScript run directly by Node's type stripping, no build step), Express 5, Zod 4 (schemas shared with the client via the `shared/` workspace), pino logs |
| Database | MongoDB Atlas (free M0 cluster) with Mongoose 9; an in-memory MongoDB for tests and the no-setup dev mode |
| Jobs | A MongoDB `jobs` collection with atomic claim, heartbeat and reclaim; optimiser seeds run in `worker_threads` |
| Analytics | Pure TypeScript engine: haversine distances, mode rules, CO2, fairness metrics, `ml-hclust` average-linkage clustering, exact PAM, simulated annealing, Held-Karp lower bound |
| Tests | Vitest 5 (v8 coverage), Supertest, fast-check property tests, mongodb-memory-server |
| DevOps | Multi-stage Docker (node:26-alpine, non-root), docker-compose, GitHub Actions (Biome, tsc, tests, build, audit, Docker build, Trivy), Dependabot, `render.yaml`, `vercel.json` |

## Architecture

```mermaid
flowchart LR
  U([Browser]) --> C["React client<br/>Overview, Team, Optimise, Findings"]
  C -- "HTTPS /api, JSON" --> R
  subgraph API["Express API on Node"]
    direction TB
    R[Routes] --> V[Zod validation] --> S[Services] --> E["Engine<br/>pure TypeScript"]
  end
  S <-->|Mongoose| DB[("MongoDB Atlas<br/>pitchmiles database")]
  J[Job runner] -- "claim, heartbeat,<br/>progress, result" --> DB
  J --> W["worker_threads<br/>one per seed"]
  F[/"data/*.json<br/>source data in the repo"/] -- "npm run seed" --> DB
```

The client only talks to the API. The API validates every request with the same Zod schemas the client uses, calls a service, and the service either reads MongoDB or calls the engine (pure functions: distances, travel modes, CO2, fairness, clustering, the optimiser). Heavy work never runs on a request: an optimiser run becomes a job in MongoDB, and the job runner does it in worker threads.

**How an optimiser run flows:**

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Express API
  participant DB as MongoDB Atlas
  participant R as Job runner
  participant W as Worker threads
  B->>A: POST /api/optimisations (season, seeds, rest priority...)
  A->>A: validate with Zod
  A->>DB: same settings run before?
  alt already run
    A-->>B: 200, the cached result id
  else new settings
    A->>DB: insert job (queued)
    A-->>B: 202, job id
  end
  R->>DB: claim the job (atomic findOneAndUpdate)
  R->>W: one simulated-annealing run per seed
  W-->>R: progress
  R->>DB: progress and heartbeat
  loop every 1.5 s while running
    B->>A: GET /api/optimisations/:id
    A-->>B: status and progress bar
  end
  R->>DB: save the result in optimisationRuns, job done
  B->>A: GET /api/optimisations/:id
  A-->>B: best schedule, scorecard, per-team savings
```

**Where the data comes from:**

```mermaid
flowchart TD
  CS["Cricsheet IPL match files"] -- "npm run data:build" --> MJ["data/matches.json"]
  REF["data/: venues, train routes, home venues,<br/>emission factors, election blackouts"]
  MJ --> OPT["npm run data:optimise<br/>6 seeds x 16 million iterations"]
  REF --> OPT
  OPT --> OS["data/optimised-schedules.json"]
  MJ --> SEED["npm run seed"]
  REF --> SEED
  OS --> SEED
  SEED --> DB[("MongoDB Atlas")]
```

CI (GitHub Actions) runs Biome, tsc, the tests with coverage, the client build, `npm audit`, a Docker build and a Trivy scan on every push.

### What is stored in MongoDB

Everything the app produces lives in the `pitchmiles` database on Atlas. Nothing is written to local disk while the app runs, and the browser stores nothing.

| Collection | Records | What each record holds |
| --- | --- | --- |
| `venues` | 18 | a stadium: name, city, state, coordinates, nearest airport and station, alternative names |
| `matches` | 371 | one fixture (2022 to 2026): teams, venue, real date and slot, league or playoff, home team, winner, result. League matches of 2023 to 2026 also store `rescheduled: { date, slot }`, their place in the saved full reschedule |
| `teamSeasons` | 140 | one team in one season under one plan (current practice, mode switch, full reschedule): km, hours, CO2, flights, short-rest matches, rank, and every leg (from, to, date, rest days, mode, km, CO2) |
| `seasonSummaries` | 14 | one season under one plan: totals, fairness (spread of km), most and least travelled team |
| `jobs` | one per run | an optimiser request: season, settings, status (queued, running, done, failed), live progress, lock and heartbeat |
| `optimisationRuns` | one per finished run | the result: best schedule, before-vs-after comparison, per-team savings, per-seed results, compute footprint. A repeat of the same settings is answered from here |

```mermaid
erDiagram
  VENUES ||--o{ MATCHES : hosts
  MATCHES }o--|| TEAM_SEASONS : "legs come from"
  TEAM_SEASONS }o--|| SEASON_SUMMARIES : "rolled up into"
  JOBS ||--o| OPTIMISATION_RUNS : produces
  VENUES {
    string _id
    string name
    string city
    number lat
    number lon
  }
  MATCHES {
    string _id
    number season
    string date
    string venue
    string stage
    object rescheduled
  }
  TEAM_SEASONS {
    number season
    string team
    string policy
    number km
    number co2Kg
    array legs
  }
  SEASON_SUMMARIES {
    number season
    string policy
    object totals
    object fairness
  }
  JOBS {
    number season
    string status
    object settings
    object progress
  }
  OPTIMISATION_RUNS {
    string settingsHash
    object best
    object comparison
  }
```

The links are by value (season, team, venue id), not database references: each collection is written by the seed or the job runner and read directly by one service.

The `data/*.json` files are the project's source data, like a recipe for the database: they stay in the repo so anyone can rebuild the same database with `npm run seed`, and the engine reads the fixed inputs (train routes, emission factors, blackout dates) from them. They are never written to by the app.

### Jobs

The API never runs heavy work on its request thread. `POST /api/optimisations` validates the request, returns a cached run if the same settings have been run before, and otherwise writes a job and returns `202`. The runner claims jobs with an atomic `findOneAndUpdate` and runs each seed in a worker thread. A heartbeat refreshes the job's lock with every progress write, at most once a second. A job with no heartbeat for 30 s is taken over by another runner, and after 2 attempts it is marked failed. On `SIGTERM` the runner requeues its job. A unique partial index on `{season, settingsHash}` for queued and running jobs means a duplicate request gets `409` without a race.

### Project structure

```
pitchmiles/
  shared/src/         Zod schemas and types used by both client and server
  server/src/
    engine/           pure functions (no Express or Mongoose): distance, co2, modes, legs, fairness,
                      analysis, clustering, stats, optimiser/ (problem, feasibility, evaluator, moves,
                      anneal, lowerBound, rng)
    modules/          seasons, teams, scenarios, clusters, optimisations, findings, health
    jobs/             queue (claim, heartbeat, reclaim), runner, seedWorker, result, settingsHash
    db/               connect, models, matches   middleware/  security, error
    data/             reference data loader, seed   config/env.ts   app.ts  server.ts  worker.ts
  server/test/        engine (unit + property) and api (Supertest + in-memory MongoDB)
  client/src/         api/, pages/, components/, main.tsx
  data/               venues, routes, emission factors, home venues, missing fixtures, blackouts,
                      matches.json (built by scripts/build-matches.ts)
```

## Setup and running

Requirements: Node 22.18 or later (Node 26 in Docker and CI). Clone the repo and run `npm ci`.

**Option A: MongoDB Atlas (what this project uses)**

1. Create a free M0 cluster on [MongoDB Atlas](https://www.mongodb.com/cloud/atlas), a database user, and allow your IP under Network Access.
2. Copy the connection string and add the database name before the `?`: `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/pitchmiles?retryWrites=true&w=majority`.
3. Then:

```bash
cp .env.example .env         # put the connection string in MONGODB_URI (.env is git-ignored)
npm run seed                 # fills Atlas: venues, matches, every season's analysis (safe to re-run)
npm run dev:api              # API + job runner on :4000
npm run dev:client           # Vite on http://localhost:5173 (proxies /api to :4000)
```

**Option B: no database to install**

```bash
npm run dev:memory   # a temporary in-memory MongoDB, seeded, API + job runner on :4000 (data is lost on stop)
npm run dev:client   # Vite on http://localhost:5173
```

**Option C: the full stack in Docker**

```bash
docker compose up --build    # MongoDB, seed, API, a separate 4-thread job runner, client
open http://localhost:8080
```

**Recording the demo video** (optional): with the API and client running, `npx playwright-core install ffmpeg` once, then `npm run demo:record`. It drives your installed Chrome (`CHROME_PATH` to override) through every page and saves `docs/demo.webm`.

**Rebuilding the match data** (optional; `data/matches.json` is committed): download `https://cricsheet.org/downloads/ipl_male_json.zip` to `.cache/cricsheet/`, then run `npm run data:build`. Any venue or team name not in the alias maps stops the build with an error.

**Rebuilding the saved reschedules** (optional; `data/optimised-schedules.json` is committed): `npm run data:optimise`. It runs 6 seeds × 16 million iterations per season in worker threads (about 20 minutes on 12 cores), keeps the lowest-CO2 schedule with no more short rest than the real season, and refuses to save any schedule that fails the strict feasibility checker. Then re-run the seed.

### Tests

```bash
npm test             # Vitest with coverage: 107 tests (engine, property tests, API, job queue, saved schedules)
npm run lint         # Biome
npm run typecheck    # tsc for server and client
```

The API tests start an in-memory MongoDB (version 8.3.16, pinned in `server/package.json`). Its binary downloads on the first run; set `MONGOMS_DOWNLOAD_DIR` to choose where it is stored.

Manual UI checklist: pick each season on Overview; open a team from the table and check that the map and legs load; on Optimise, set party size to 5 (it should show an error) and switch trains off (the saving should drop); run the optimiser and watch progress; download the CSV; open Findings; reload a deep link such as `/team/MI?season=2024`.

### Deployment (optional)

The submission runs locally against MongoDB Atlas. To host it:

1. **MongoDB Atlas**: create a free M0 cluster in Singapore, a user with `readWrite` on the `pitchmiles` database only, and network access `0.0.0.0/0` (see Limitations). Run `MONGODB_URI=... npm run seed` once.
2. **Render**: create the service from `render.yaml` (free plan, Singapore, Docker, health check `/healthz`, deploys only after CI passes), and set `MONGODB_URI` and `CORS_ORIGIN` (the Vercel URL).
3. **Vercel**: import the repo with root directory `client`, and set `VITE_API_URL` to the Render URL. `client/vercel.json` adds the SPA rewrite and security headers.

## API

All errors use one shape: `{ "error": { "code", "message", "details" } }`. Every response carries `X-Request-Id`.

| Method | Path | Purpose | Errors |
| --- | --- | --- | --- |
| GET | `/healthz` | Liveness (no database call) | |
| GET | `/readyz` | Readiness: pings MongoDB | 503 until connected |
| GET | `/api/seasons` | Every season's totals (current practice and mode switch), fairness, and ranks per season | |
| GET | `/api/seasons/:season` | One season: team ranking and fairness | 400 bad season |
| GET | `/api/teams/:id/seasons/:season` | A team's legs with both modes, plus venue coordinates | 400 bad team or season |
| POST | `/api/scenarios/mode-switch` | Body `{ season, assumptions? }`: current practice against mode switch, per team and league | 400 with field-level details; 429 over 30 per minute |
| GET | `/api/clusters` | Venue clusters, silhouette per k, PAM check, dendrogram | |
| POST | `/api/optimisations` | Body `{ season (2023–2026), seeds (1–8), maxIterations (≤ 400,000), fairnessWeight (0, 0.25, 0.5, 1), modeSwitch, restPriority (off, balanced, protect) }`; returns `202 { id }`, or `200` with the cached run | 400; 409 same run already active; 429 over 5 per 15 min, or 3 jobs already queued (with `Retry-After`) |
| GET | `/api/optimisations/:id` | Status, progress and result | 404 unknown or malformed id |
| GET | `/api/optimisations/:id/export?format=csv\|json` | The optimised fixture list | 400 bad format; 404 |
| GET | `/api/findings` | Fairness across seasons, home-win rate with intervals, win-rate spread, Wisden comparison | |

## How it works

### Data
- **Matches**: Cricsheet `ipl_male_json.zip`, `info` block only, seasons 2022 to 2026. A match is league when `event.match_number` is present and playoff otherwise (`event.stage`). The 4 matches abandoned without a ball bowled (3 in 2024, 1 in 2025) are missing from Cricsheet; they are added back from `data/missing-fixtures.json`, because the teams still travelled. Super Over winners come from `outcome.eliminator`.
- **Home team**: Cricsheet has no home field, so `data/home-venues.json` lists each franchise's home grounds per season, including second homes (Guwahati, Dharamsala, Visakhapatnam, Raipur). A match at neither team's ground is neutral (five 2025 matches after the suspension). 2022 was a bio-bubble season with no home grounds; every team is based in Mumbai.
- **Slots**: on a date with two matches, the lower match number is the 15:30 slot; a single match is 19:30.
- Every team plays 14 league matches, except PBKS and DC in 2025: the Dharamsala match on 8 May was abandoned (no result) as the season was suspended, and replayed in Jaipur on 24 May; both are kept, because the teams travelled to each.

### Travel model
- Each team travels base → match → match → … → base. A gap of more than 7 days sends the team home and back (the 2025 suspension from 9 to 16 May). Rest days = days between matches − 1. Travel is assumed to happen the day after a match.
- **Modes** (the lowest-CO2 qualifying mode wins):
  - team coach if road distance ≤ 350 km
  - day train on a listed route ≤ 7 h with at least 1 rest day
  - overnight train on a listed route with at least 2 rest days
  - charter otherwise
- **Current practice** (the baseline): coach up to 350 km, charter otherwise.
- **Distance**: air distance is haversine between stadium coordinates. Road distance is the listed value in `data/routes.json`, otherwise haversine × 1.3; rail uses road km.

### Emission factors and assumptions

| Item | Value | Source / basis |
| --- | --- | --- |
| Charter flight | 10.7 kg CO2 per aircraft-km; one aircraft per team | A320-class, about 2.5 to 3 t fuel per hour at about 800 km/h, 3.16 kg CO2 per kg fuel (approximate) |
| Radiative forcing | ×1.9, off by default | Non-CO2 effects of aviation |
| Team coach | 0.9 kg CO2 per coach-km, 2 coaches per team | About 30 L diesel per 100 km × 2.68 kg CO2 per L |
| Rail | 0.0078 kg CO2 per passenger-km × party size | [India GHG Program](https://indiaghgp.org/sites/default/files/Rail%20Transport%20Emission.pdf), non-suburban, 2014-15 |
| Party size | 45 (editable, 10 to 100) | No official figure |
| Speeds | charter 750 km/h + 1.5 h overhead; coach 55 km/h | Assumed |
| Rail times | `data/routes.json` (16 hub pairs) | Curated from timetables; all marked for verification (no reliable free Indian Railways API) |
| Compute footprint | CPU-s / 3600 × 3.5 W / 1000 × PUE 1.135 × 497 g/kWh | [Cloud Carbon Footprint](https://www.cloudcarbonfootprint.org/docs/methodology/); Singapore grid ([Our World in Data](https://ourworldindata.org/grapher/carbon-intensity-electricity)). `process.cpuUsage()` is process-wide, so this is an upper bound |

### Fairness
Coefficient of variation of team km, max-to-min km ratio, the mean absolute rest-day difference between opponents, short-rest matches per team (1 rest day or fewer), and each franchise's rank per season.

### Clustering
- **Distance matrix**: venue-to-venue hours by the *fastest* qualifying mode (3+ rest days). A natural first choice is "cheapest"; with the lowest-CO2 mode, a 14-hour sleeper made Kolkata and Guwahati look further apart than Kolkata and Chennai by air, which gave meaningless clusters.
- **Method**: average-linkage agglomerative clustering (`ml-hclust`, precomputed matrix; not Ward, which needs Euclidean distances), cut at k = 2 to 6, with k chosen by silhouette.
- **Result**: k = 3 (North: Delhi, Jaipur, Lucknow, Mohali, Mullanpur, Dharamsala; East: Kolkata, Guwahati; South and West: the rest). Exact PAM with the same k gives the same grouping (Rand index 1.0).

### Optimiser
A time-relaxed variant of the incomplete Traveling Tournament Problem, which is NP-hard. For each season (2023 to 2026; 2022 has almost no travel to save):

- **What is fixed**: every league pairing, home team and venue. Fixtures are permuted across the season's real (date, slot) list, so each date keeps its match count. Playoffs are untouched.
- **Hard rules**, checked by a standalone checker (`feasibility.ts`) and all taken from the real schedule, so the real schedule is always feasible:
  - a team plays at most once a day, with at least the season's smallest real gap between matches (2 days)
  - one match per venue per day, with at least that venue's smallest real gap
  - a venue is used only between its first and last real date
  - no match on a blackout date (2024 Lok Sabha polling day ±1 at the venue's state; Ram Navami 2024 in Kolkata)
  - match 1 stays pinned
  - fixtures stay in their phase (2024: before and after 7 April, the first published part; 2025: before and after the suspension)
- **Soft rules** (500 kg-equivalent penalty each): an afternoon match straight after a night match, and an away run longer than the season's real longest.
- **Objective**: total CO2 (including base legs) + fairness weight × CV of km × CO2 + soft penalties + a rest charge (20,000 kg-equivalent per team-match on 1 rest day; Balanced charges only those beyond the real season's count, Protect rest charges all). A hard cap on short rest was tried and trapped the search; gentler charges overshot the real count.
- **Search**:
  - Moves: swap two fixtures (55%), swap two whole days with the same match count (20%), reverse a block of slots (15%), and a road-trip move that pulls a team's two away games in the same cluster together (10%). A "move to a free slot" doesn't apply, because every real slot is used.
  - Delta evaluation recomputes only the teams and venues a move touches.
  - Temperature: set so that about half of 1,000 sampled worsening moves are accepted, with geometric cooling.
  - Hard rules: an adaptive penalty (×1.2 while infeasible, ÷1.2 while feasible).
  - When the search stalls, it restarts from the best feasible schedule and reheats to 30%. Without this, most random moves break a hard rule and the search drifted through infeasible schedules and never came back; with it, every season and seed improved.
  - Only strictly feasible schedules are saved as best, so the result is never worse than the real schedule.

How one annealing run works, in plain terms: start from the real schedule, try a small change, keep it if it helps (or, early on, sometimes even if it doesn't, to escape dead ends), and slowly become pickier.

```mermaid
flowchart TD
  S["Start from the real schedule<br/>(always legal)"] --> P["Pick a move: swap two fixtures, swap two days,<br/>reverse a block, or a road-trip move"]
  P --> E["Re-score only the teams and venues it touches:<br/>CO2 + soft penalties + rest charge + rule-break penalty"]
  E --> Q{"Better, or worse but accepted<br/>at the current temperature?"}
  Q -- yes --> K[Keep the move]
  Q -- no --> U[Undo it]
  K --> B{"Breaks no rule and lowest<br/>CO2 found so far?"}
  B -- yes --> SB[Save as best]
  B -- no --> T
  SB --> T
  U --> T["Cool down a little; raise the rule-break<br/>penalty if illegal, lower it if legal"]
  T --> D{Iterations left?}
  D -- yes --> P
  D -- no --> R["Return the best schedule,<br/>re-checked by the strict rule checker"]
```

- **Lower bound**: per team, an exact shortest tour (Held-Karp) from base through every venue it must visit, on the cheapest-leg cost made metric with Floyd-Warshall. It is valid but loose, because it ignores dates.
- **Reproducibility**: a seeded mulberry32 generator, so a seed always gives the same schedule. Results are cached by a SHA-256 settings hash over canonically sorted keys, the seed list and the engine version.

### Validation against Wisden (2025)
Same top two (RCB and CSK, which we have 65 km apart, CSK first) and the same bottom team (SRH). Our league-stage km run from 1% lower to 29% higher than Wisden's: RR is within 0.1%, MI −0.6% and GT +0.8%, while KKR is +29% and DC +28%. The differences come from the following:
- Wisden counted the schedule as published before the season. We include the trip home and back during the 9 to 16 May suspension, and the Dharamsala match and its Jaipur replay.
- We count each team's legs to and from its base.
- We measure straight-line distances between stadiums.

## Does travel decide matches?

A separate statistical study (Python) tested whether travel and rest affect results, using the 1,132 IPL matches of 2008–2026 and the app's own league-stage legs for 2022–2026. Not measurably, in all 32 tests (Benjamini–Hochberg corrected):
- **Match result**: 1,000 km more travel than the opponent gives an odds ratio of 1.07 (95% CI 0.92–1.25); an extra rest day, 1.04 (0.95–1.14).
- **Players**: the same bowler in the same season concedes −0.01 runs per over per 1,000 km (−0.09 to +0.08).
- **Seasons and injuries**: neither season win rate nor injury counts rise with a team's total travel.

So a greener schedule shouldn't help or hurt any team on the field; the case for it rests on cost, carbon and player welfare. The study also caught the playoff-travel issue described above: with playoffs included, travel seemed to *raise* win rate, only because winners travel to the playoffs.

## Security

- **Input**: every body, parameter and query goes through a strict Zod object, which rejects unknown keys and operator injection, and bodies are capped at 10 kB. Mongoose runs with `sanitizeFilter` and `strictQuery: 'throw'`; operator objects the code writes itself are wrapped in `mongoose.trusted()`.
- **Abuse limits**: `express-rate-limit` allows 5 optimisation runs per 15 minutes and 30 scenarios per minute per IP, with `trust proxy` set to 1 (not `true`). At most 3 jobs may be queued. The fairness weight takes fixed steps only, so the cache can't be flooded.
- **Headers and CORS**: helmet is on and `x-powered-by` is off. CORS allows only the configured origins, with no credentials.
- **Errors and logs**: production errors carry no stack traces. Logs omit IP addresses.
- **CSV export**: cells starting with `= + - @`, tab or CR get a leading `'`, so spreadsheets don't run them as formulas.
- **Environment**: variables are checked at boot, and the process exits with a clear message if one is missing.
- **Supply chain**: lockfile with `npm ci`, Dependabot with a 7-day cooldown, `npm audit` in CI, Trivy on the image, and actions pinned to commit SHAs.

## Limitations

- **Not a real schedule**: this is not an official or adoptable IPL schedule. Broadcast slots, pitch rotation, police availability beyond the listed blackouts, weather and overseas player availability are not modelled. Team movements are inferred from fixtures, and real itineraries aren't public.
- **Rail and factors**: rail is a proposal, not a guaranteed swap. The only precedent is the special Vande Bharat that carried DC and PBKS players in May 2025. Rail times and the emission factors are approximate.
- **Unverified rules**: 2026 assembly-election blackouts (Assam, Kerala, Tamil Nadu, West Bengal, Puducherry) were not verified, so 2026 runs as one phase with no blackouts. The 2024 polling dates should be re-checked against the ECI schedule.
- **Travel results**: home advantage is reported descriptively. The travel-vs-results analysis (see below) finds no measurable effect, but "no effect found" is not proof of zero: small effects can't be ruled out.
- **Rest in optimised schedules**: the saved reschedules keep short rest at the real season's count, but short in-app runs with Balanced can still end above it, because the limit is a charge, not a hard rule. Hours travelling still rise, because trains are slower.
- **Bound and footprint**: the lower bound is loose, so the gap overstates how far the result is from optimal. The compute footprint is an upper bound.
- **Hosting**: Atlas network access is open to all IPs, because Render's free tier has no fixed outbound IPs (Render's paid static IPs are the fix). The free API sleeps after 15 idle minutes and takes about a minute to wake.

## AI development experience with Code0

[Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0), Frigga's VS Code extension, was the AI assistant for one of the project's most important fixes: a data-correctness bug that changed the app's headline results. I gave it written task briefs (the context, the files to touch, what must not change, and how to check the work). Code0 traced the bug through the codebase, fixed it in the database seed and the API, and updated the tests. Its fix is why every total in the app counts the league stage only, and why the most-travelled team of 2025 is CSK, not RCB. The full log is in [CODE0_LOG.md](CODE0_LOG.md).

| | Activity | How Code0 helped | What I verified | Outcome |
| --- | --- | --- | --- | --- |
| 1 | **Understanding the application** | Followed the data from the seed script to the API, found the two places that wrongly counted playoff matches, and found an existing helper (`leagueMatches`) to reuse instead of writing a new filter | Searched every `analyseSeason(` call myself: those two were the only ones using all matches | Correct and complete: the fix was mapped before any code changed |
| 2 | **Debugging the database seed** | Changed the seed so the totals and rankings stored in MongoDB count league matches only, with a comment explaining why, while still storing every match for the results analysis | Recomputed every season by hand, re-seeded a database and compared the API output | Accepted, after I fixed the import order and formatting with Biome. The most-travelled team changed for 2023 to 2026 (2025: RCB to CSK) |
| 3 | **API fix** | Switched the mode-switch scenario API to the same league-only data, so the calculator, the season pages and the optimiser agree | The existing tests still pass, and the scenario's 2025 baseline equals the season page's | Accepted as written |
| 4 | **Testing** | Updated the outdated test expectations (RCB to CSK) and added a new test for the fix | Its new test passed but only repeated an existing check, so it didn't prove the totals were league-only | Edited: I replaced it with a test that recomputes the totals from the league matches |

**What worked well**: with a precise brief, Code0 made small, correct changes in the right places and reused existing code instead of duplicating it. **What I learned to check**: that the tests it writes actually prove the claim, and to run the linter after its changes. Code0 reached its usage limit during this first task, so the remaining briefed tasks (the scorecard, the mode-choice tests and the Team-page changes) aren't credited to it.

## Sources

[Cricsheet](https://cricsheet.org/downloads/) · [Wisden: IPL 2025 travel](https://www.wisden.com/series/ipl-2025/cricket-news/ipl-2025-17000-vs-8500-km-which-team-is-travelling-the-most-and-which-the-least) · [ESPNcricinfo: IPL 2023 home-win rate](https://africa.espn.com/cricket/story/_/id/37765118/ipl-2023-takeaways-runs-get-quicker-bigger-impact-players-their-say) · [BCCI: remainder of IPL 2025 at six venues](https://www.bcci.tv/articles/2025/news/55556215/remainder-of-ipl-2025-to-be-held-at-six-venues) · [India GHG Program rail factors](https://indiaghgp.org/sites/default/files/Rail%20Transport%20Emission.pdf) · [Devriesere, Van Bulck and Goossens: incomplete TTP](https://arxiv.org/abs/2603.19754) · [Cloud Carbon Footprint](https://www.cloudcarbonfootprint.org/docs/methodology/) · [Render free tier](https://render.com/docs/free) · [Atlas free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/).
