# Meridian Daily — Spec (v3.1)

One mystery country per day, the same for everyone. Four quick rounds, a spoiler-free share card, and a streak that brings players back tomorrow. The existing modes stay available under a "Practice" section.

Phase 1 work: fully client-side, no backend, no accounts.

---

## Decisions (settled)

- **Plain framing:** "Meridian Daily", no themes, no passport/stamps in v1 (but save history so they can be added later).
- **4 rounds, fixed order:** Mystery Country → Flag Grid → Pick Its Neighbors → Closest Population.
- **Only round 1 identifies the country.** Later rounds are about the now-known country and never given away by earlier ones.
- **No give-up button.** Every round ends on its own (bounded guesses). Leaving mid-run is fine: progress is saved and the run resumes.
- **Untimed.** No timer and no time shown anywhere. Start and finish timestamps are saved so time can be used later (e.g. a leaderboard tiebreaker).
- **Fixed difficulty (Normal)** so everyone's score is comparable.

## Non-goals (v1)

- Leaderboards, accounts, server-side scoring
- Card collection, passport/stamps, world-map collection view
- Themes, archive of past dailies, practice runs of the daily format

---

## Architecture

`useGameLogic` assumes **one game type across many countries**. The daily needs **one country across several game types**, so it is a **separate sibling flow**.

- Do not modify `useGameLogic.ts` or `Results.tsx`. Change existing game components only as needed to accept a fixed target and seeded options, keeping their practice-mode behavior unchanged.
- The orchestrator renders one round component at a time with `key={roundIndex}` (same remount pattern as `App.tsx`), wiring each component's callback into the daily's result handler through small adapters.
- Hoist lazy-loaded game imports into a shared module so `App.tsx` and the daily share one chunk. (Not for chunk-dedup — Vite/Rollup already dedupes dynamic `import()` by module path regardless of call site — but to avoid `App.tsx` and the daily orchestrator each creating their own `lazy()` component identity for the same underlying component, which would mean separate Suspense loading states for what should feel like one shared component.)
- `App.tsx` holds separate state for whether the daily is open; it does not go through `gameState`.

Suggested files (adapt as needed):

- `src/helpers/dailyChallenge.ts` (+ tests): pool, scheduling, seeded helpers, persistence, streak, share text
- `src/hooks/useDailyChallenge.ts` (+ tests): sequencing state machine
- `src/components/DailyChallenge.tsx`: orchestrator
- `src/components/DailyChallengeResults.tsx`: results screen
- `src/components/MysteryCountryGame.tsx`: round 1 (merges outline rendering from `SilhouetteGame.tsx` with the clue-table logic from `ProgressiveGame.tsx`)
- `src/components/PickNeighborsGame.tsx`: round 3 (new; select-all list plus a map reveal reusing `MapGame`'s rendering)
- `src/components/ClosestPopulationGame.tsx`: round 4 (new; may reuse UI pieces from `HigherOrLowerGame.tsx`)

---

## The rounds

Round 1 is scored by **guess count** (1–5, or X if not solved). Round 2 yields `perfect` or `miss` (single pick). Rounds 3–4 each yield `perfect`, `partial`, or `miss`.

### Round 1 — Mystery Country (identify it)

- Show today's outline plus a Countryle-style clue grid. Each guess adds a row comparing the guess to the answer on: **region, hemisphere, population, area, borders** (reuse `ProgressiveGame`'s comparison logic and indicators — `buildRow`/`compareNum`/`getHemisphere`/`cluesFor`/etc. live in a shared `src/helpers/countryCompare.ts`, extracted from `ProgressiveGame.tsx` so both it and `MysteryCountryGame.tsx` can import them — a plain export from a component file isn't viable, since the `react-refresh` lint rule blocks exporting non-components from a component file).
- "Try to guess in 5 or less!" (reads `ROUND1_MAX_GUESSES`, not hardcoded) is shown above the outline while the round is live.
- Type-to-search input. **Max 5 guesses.** One clue — the capital's first letter — unlocks after guess 3. No cascading ladder like practice mode's Countryle, and no **Region** clue: the comparison grid already reveals region directly (in green) the instant a guess matches, so a dedicated clue for it would be redundant. With only one hint slot, population/language/full-capital clues aren't used here.
- An **"I don't know"** button ends the round early as a miss.
- Scoring: the number of guesses used (1–5), or X if not solved or skipped. No perfect/partial bucketing.
- Afterward, the grid shows the target's own stats (region/hemisphere/population/area/borders, all green) — win or lose, so the reveal is always informative, not just a bare name. If the player ran out of guesses or hit "I don't know," this is an extra row appended to the grid, preceded by an explicit "Not solved — here's the answer" label so it reads unambiguously as the reveal rather than just another guess; if they solved it, their own correct final guess already is that row (no extra label needed — they got it themselves). That single row carries the country's full name and (when different) its official name stacked underneath, so there's one "Mali / Republic of Mali" line, not a second separate block repeating it below the table. Either way, **the target's real flag never appears** — that row always uses a small grey placeholder (same size as a real flag) with a black "?" instead of the actual flag image. Round 2 immediately asks the player to pick this country's flag out of a grid, so nothing before that point — win or lose — may show it for real.

### Round 2 — Flag Grid (pick its flag)

- 9 flags (reuse `FlagGridGame.tsx` with a fixed target); one is today's country.
- Distractors should be hard: bordering countries first, then same-subregion, then same-region, then everyone else. The *set* of 8 distractors is seeded so every player gets the same 9 flags that day — but which grid cell each one lands in is ordinary (unseeded) randomness, re-rolled per visit. Cell position isn't part of what needs to be shared/comparable between players, only the flags themselves are.
- Single pick, matching `FlagGridGame`'s existing single-pick behavior. perfect = correct flag, miss = wrong.
- `FlagGridGame` currently has no `target` prop — it independently computes both the answer and its own distractors from `pool`/`FALLBACK` via an unseeded `Math.random` shuffle. The daily adds one new, additive, optional prop (a precomputed `targetGrid`) and reuses the existing single-pick `onGuess` callback as-is; practice mode's behavior is unchanged.

### Round 3 — Pick Its Neighbors (select all that apply)

- "Which of these border **Peru**? Select all that apply." Show **6 country names** as tappable options, plus a **Done** button. Picking is a toggle (multi-select), not single-pick like round 2.
- Between **1 and min(4, total neighbors)** of the options are real land neighbors, with the count chosen by seed (not always all of them, since round 1 shows the border count). The rest are distractors.
- Distractors are tricky: nearby same-subregion countries that do **not** share a border, ranked by actual great-circle distance to today's country (`haversineDistance` in `dailyChallenge.ts`, using each country's `latlng`) and falling back to same-region, then worldwide, if a subregion doesn't have enough non-bordering candidates.
- Like round 2, the *set* of 6 options is seeded (same for every player), but their on-screen order is ordinary unseeded randomness — consistent with round 2's grid-cell precedent, since option order isn't something players compare.
- This round is a list, not a map puzzle: on a map, the neighbors would just be the shapes touching the now-known country.
- Scoring (`scoreNeighborPicks` in `dailyChallenge.ts`): perfect = all real neighbors picked and no wrong picks; partial = at least one correct pick and at most one mistake total (a wrong pick or a missed neighbor, counted together); miss = anything else, including picking nothing.
- **Reveal on the map:** after Done, show a map with today's country highlighted and its real neighbors lit up, marking which ones the player got right, missed, or wrongly picked — plus a legend and hover tooltips on every country (not just the 6 options), and pan/zoom enabled (there's still no click interaction; the guessing phase is the list, not the map). `MapGame`'s styles/ISO-matching were extracted into `src/helpers/mapStyles.ts` (exporting from a component file isn't viable — same `react-refresh` constraint as `countryCompare.ts` — so this is a shared helper, not a prop added to `MapGame` itself), with `STYLE_TARGET`/`STYLE_CORRECT_PICK` distinguishing the actual target from a correctly-picked neighbor, alongside `STYLE_MISSED`/`STYLE_INCORRECT`/`STYLE_DIMMED`. `PickNeighborsGame.tsx` computes bounds from the target + all 6 options up front (from the already-fetched geojson) and passes them as `MapContainer`'s initial `bounds` prop, so the map mounts already framed on the relevant area — no flash of a world view that then animates into place.
- Island countries with no land borders: same format, but the question becomes "Which of these are in **[region]**?", with 1–4 same-region countries and nearby other-region distractors. "Nearby" matters for the *correct* set here too, not just the distractors: a broad region (e.g. "Asia") can span Bahrain to Korea, and picking correct answers with no distance weighting produces both a disconnected-feeling question and (since the reveal map fits bounds around every option) a reveal map zoomed out to uselessness. The correct same-region options are the literal nearest candidates — not a shuffled pick from a nearby pool, since a player who knows the map will notice a closer option that got skipped over — ranked by real nearest-coastline distance, not centroid-to-centroid distance: a small island can sit right next to a geographically huge country whose centroid is nowhere near its actual coast (Bahrain's nearest-coastline distance to Saudi Arabia is ~27km via the King Fahd Causeway, vs. ~570km centroid-to-centroid, which wrongly ranked it behind more distant countries). `generateDailyPool.js` precomputes this ranking for all 40 no-usable-land-neighbor countries against their same-region candidates (sampled boundary points from the real geojson shapes — a ranking signal, not a precise measurement) and writes it to `dailyPoolMeta.json` as `islandNearestByCca2`; the other-region distractors still use plain centroid distance (`haversineDistance`), since they're not asserting "this is the closest" the way the correct answer is.
- All option countries must be in the pool's map data so the reveal map can show them — `DailyChallenge.tsx` draws every option (correct or distractor) from the same geojson-resolvable code set `generateDailyPool.js` used to build `subregionByCca2`/`neighborsByCca2`.

### Round 4 — Closest Population (new)

- "Which of these has the population closest to Peru's?" Show **5 countries** from today's country's region (seeded), excluding today's country.
- Today's population is visible on screen as the anchor (it was also a clue in round 1, which is fine; the challenge is knowing the other countries).
- Measure closeness on a log scale, since populations span orders of magnitude: `d(c) = |log10(pop_c) − log10(pop_today)|`.
- **The answer must be clearly right:** the closest country's `d` must be at least `log10(1.2)` (≈ 20%) smaller than the runner-up's. If a seeded draw fails this, redraw with the next salt until it passes.
- If the region has fewer than 5 eligible countries, fill the bag worldwide instead (there's no region-adjacency data in this codebase to define "neighboring regions" with, and every real region has well over 5 eligible countries anyway — confirmed by simulating the full pool: Oceania, the smallest, still has 13).
- One pick. perfect = closest, partial = second closest, miss = anything else.
- After the pick, reveal each option's population in place (same 5 rows, same order as the picking list) rather than re-sorting them into one merged list with today's country spliced in — that read as more to parse than it was worth. The closest option gets a green border/background, a wrong pick gets red — no text tags, since the color alone already reads as "this one" vs. "your pick, and it was wrong."
- Implementation (`buildPopulationRound` in `DailyChallenge.tsx`): draws a seeded 5-country bag (`seededShuffle` + `seedFor(puzzleNo, 'round4-bag-' + attempt)`), checks the closest-vs-runner-up gap, and retries with the next attempt's salt (up to 25 tries) if it's too close to call. Simulated against every pool country: the gap check never needs more than 4 attempts, so the 25-attempt cap is just a safety net, never actually exhausted.
- `ClosestPopulationGame.tsx` doesn't reuse `HigherOrLowerGame.tsx`'s two-card VS layout — 5 options plus a sorted post-pick reveal list (with "Today" / "Closest" / "Your pick" tags) doesn't fit that shape. It reuses `formatPop` (from `countryCompare.ts`) and the flag/name row pattern instead.

### After the run: results screen

- Revealed country: name, flag, and one **"Did you know?"** fact from the Factbook data (not scored).
- Emoji row (doubles as share preview), per-round breakdown, current streak.
- **Copy Result** (`navigator.clipboard.writeText`; Web Share API on mobile; read-only textarea fallback).
- Main Menu button. No replay of the daily.
- Revisiting the same day shows this screen with "Come back tomorrow" and a countdown.

---

## Notes from the codebase

> Verified twice: once against `c789ad7` (Natural Earth 110m map data), and again after the map data upgrade to Natural Earth 50m (see "Country pool and scheduling" below). The counts and lists in this section reflect the 50m data.

- **Pool size:** see the "Country pool and scheduling" section below for the current count — it's generated by script, not hand-counted, and nothing in code hardcodes a specific number.
- **Borders are cca3 codes, but `Country` has no `cca3` field.** Build a cca3 → cca2 map from `countries.geojson` (`ADM0_A3` / `ISO_A3`, ignoring `-99`). This resolves every neighbor that matters, since round 3 options must be on the map anyway. Unresolvable codes are microstates or territories outside the map data and are simply dropped — see the pool section for the current list, recomputed against the 50m data (it will differ from the 110m-era list since 50m includes more small territories).
- **No-land-neighbor pool countries** take the round 3 fallback — see the pool section for the current list, recomputed against the 50m data.
- **`region` has 6 values** in the country data (Africa, Americas, Asia, Europe, Oceania, **Antarctic**), not 5 — but `Antarctic` never appears for any country that actually passes pool eligibility (no real capital/population), so in practice only 5 values matter for the pool. The pool-generation script asserts no `Antarctic`-region country is ever selected, as a guard against this assumption silently breaking later. For "nearby" choices (round 3 distractors, round 3 island fallback, round 4 bag, flag distractors), use Natural Earth's `SUBREGION` from the geojson (e.g. "South America", "Melanesia"), widening to `region` when a subregion has too few countries. Precompute a cca2 → subregion map in the pool script.
- **Round 1 must hide two things `ProgressiveGame` shows on reveal:** the borders list and the Wikipedia summary (it often names neighbors, which gives away round 3). `MysteryCountryGame.tsx` is its own component (not `ProgressiveGame` plus a mode flag), built by combining `SilhouetteGame`'s outline rendering with the shared comparison helpers from `countryCompare.ts` — it simply never includes the borders-list render or the Wikipedia `useEffect` in the first place, so there's nothing to gate.
- **The clue grid shows the target's border count.** So in round 3, don't always include every neighbor: pick a seeded number of real neighbors between 1 and min(4, total). Otherwise the count tells the player how many to select.
- **`ProgressiveGame` (practice mode) unlocks extra clues every 3 guesses** (`cluesFor`: region, population, capital first letter, language, capital, with `CLUES_EVERY = 3`). `MysteryCountryGame` (the daily's round 1) doesn't use that cascading system at all — it pulls just the "Capital starts with" clue out of `cluesFor`'s output and shows that one clue once guess 3 of 5 is reached. Practice mode's cadence is untouched.
- **`FlagGridGame` picks its own distractors with an unseeded shuffle and allows one pick.** Add an optional `targetGrid` prop for a precomputed grid, used only by the daily; practice behavior (including single-pick) stays unchanged.
- **`SilhouetteGame` is safe as an opener:** it renders no tile layer, draws only the target feature (filtered out of the full geojson by cca2), and fits to its own bounds via Leaflet's `fitBounds` — so it shows no location or scale reference.

---

## Country pool and scheduling

### Pool

A **hardcoded, precomputed list** of `cca2` codes (sorted), generated once by a script and committed. Each country needs:

- an outline in `countries.geojson` (matched the same way `MapGame` does, via `ISO_A2`/`ISO_A2_EH`),
- population > 100,000,
- a non-null area, a region, and a flag image,
- data for every clue-grid column.

**The pool is frozen at launch.** Changing it shifts the schedule; if it must change, apply the change at the start of a new cycle.

**Map data:** `countries.geojson` is generated from Natural Earth's `ne_50m_admin_0_countries` (upgraded from `ne_110m_admin_0_countries`) via `scripts/fetch-geojson.js`, stripped to only the properties the app reads (`ISO_A2`, `ISO_A2_EH`, `NAME`, plus `ADM0_A3`, `ISO_A3`, `SUBREGION` for the daily). Simplification is split by feature complexity rather than one flat percentage: a single global percentage hit small islands hardest (mapshaper's visvalingam ranks points by effective area across the *whole* dataset, and a small island's points always have the smallest effective area, so a flat 20% reduced Malta/Seychelles/Tonga/etc. to 4-5 points each — visibly crude triangles/pentagons). Features under 150 raw vertices are left essentially untouched (they're a negligible share of total file size anyway); only shapes at or above that are aggressively simplified (40% retained), which is where the real size savings are. Final size: ~390KB gzipped, comfortably under the ~500KB budget. See that script for the exact pipeline.

- **Pool size: 194** of 250 countries (generated by `scripts/generateDailyPool.js` into `src/data/dailyPool.json`; up from 170 under the old 110m data — the finer dataset resolves outlines for many small countries that 110m dropped). Nothing in code hardcodes this number; it's always read as `pool.length`.
- **No-usable-land-neighbor pool countries (40):** AG, AU, AW, BB, BH, BS, CU, CV, CW, CY, FJ, FM, GD, GU, IS, JE, JM, JP, KI, KM, LC, LK, MG, MT, MU, MV, NC, NZ, PF, PH, PR, SB, SC, SG, ST, TO, TT, VC, VU, WS. (Up from 17 under 110m — the pool grew to include many more small island/city nations, e.g. Malta, Singapore, Samoa, Comoros, which are also islands or city-states with no land border.) These take the round 3 region-question fallback.
- **Unresolvable border codes (dropped): GIB, GUF, UNK** (down from 10 under 110m — AND, HKG, LIE, MAC, MCO, SMR, VAT now all resolve correctly against the 50m data's `ADM0_A3`/`ISO_A3` fields). GIB (Gibraltar) and GUF (French Guiana) are still outside the map data as distinct outlines; UNK isn't a real ISO code.

### Schedule

`hash(date) % N` repeats countries within a couple of weeks, so use a seeded shuffle per cycle:

```
LAUNCH_DATE = fixed local date (puzzle #1)
dayIndex    = whole calendar days from LAUNCH_DATE to today's local date
N           = pool length
cycle       = floor(dayIndex / N)
order       = seededShuffle(pool, seed = cycle)   // seeded Fisher–Yates (e.g. mulberry32)
today       = order[dayIndex % N]
puzzleNo    = dayIndex + 1
```

- No repeats within a cycle. At a cycle boundary, if the new cycle's first country equals the previous cycle's last, swap it with the next one.
- Local date (rolls over at the player's midnight). Compute `dayIndex` from calendar dates, not milliseconds, to avoid DST off-by-one errors.
- **No `Math.random` in the daily flow** for anything that needs to be the same for every player: which distractors/neighbors/bag members are chosen derives from `puzzleNo` plus a per-round salt. The one deliberate exception is round 2's flag *grid-cell order* — the set of 9 flags is seeded, but which cell each one appears in is ordinary unseeded randomness, since cell position isn't something players compare and doesn't need to be reproducible.
- **Nothing per-day is stored or served.** Every device runs the same code on the same data with the same seed, so everyone computes identical rounds. Consequence: deploying changes to the pool, data, or selection code changes what players see. Deploy such changes only when they take effect from a future puzzle, never mid-day.

---

## Persistence (localStorage)

All access through try/catch helpers; the game must work if storage is unavailable.

- `meridian-daily-<puzzleNo>`: `{ cca2, rounds: [{ result, detail }], startedAt, completedAt? }`. **Save after every round** so a refresh resumes at the next round instead of restarting (prevents replaying for a better score). `detail` holds round-specific info (round 1 guess count and guesses, picks, etc.) for the results breakdown.
- `meridian-streak`: `{ current, best, lastCompletedPuzzle }`. Finishing puzzle `n` when `lastCompletedPuzzle` is `n − 1` → `current + 1`; otherwise `current = 1`. Update `best`.
- Keep completed daily entries indefinitely. A future card collection, passport, and stamps will be backfilled from them.

---

## Screens

### Home

- Featured card **above** the game grid: "Meridian Daily #42", Play (or Continue if in progress), and the streak 🔥. Never hints at the country.
- If finished: "✓ Played", today's emoji row, and a countdown.
- Existing modes sit below under **Practice**.
- `App.tsx` computes played/in-progress state and passes it to `HomeScreen`.

### Intro

"Today's Meridian Daily: 4 quick rounds about one mystery country." Start button.

---

## Share text

Round 1 shows the guess count. Rounds 2–4 show one emoji each:

| Result  | Emoji |
|---------|-------|
| perfect | 🟩 |
| partial | 🟨 |
| miss    | 🟥 |

No combined score. Share is available only once the run is finished.

```
Meridian Daily #42 🌍
🧭 2/5
🟩🟨🟩
🔥 6
https://dahvd.github.io/Meridian/
```

(Round 2's emoji is always 🟩 or 🟥, never 🟨, since it's a single pick with no partial.)

If round 1 wasn't solved: `🧭 X/5`. The share text never contains any country name or other answer.

---

## Tests (vitest, following existing helper/hook conventions)

`dailyChallenge.test.ts`

- Same date → same country; result always in the pool.
- Each pool country appears exactly once per cycle; no back-to-back repeat across a cycle boundary.
- `dayIndex` is correct across a DST change.
- Every pool country passes eligibility checks.
- Seeded selections (flag distractors, neighbor options, population bag) are deterministic.
- Neighbor options: always 6, with 1–4 real neighbors; distractors never border today's country; islands get the region variant.
- Neighbor scoring: perfect, partial, and miss cases.
- Population bag always satisfies the 20% gap rule and has 5 countries.
- Share text: round 1 solved (various counts) and unsolved, rounds 2–4 with perfect/partial/miss; never contains a country name.
- Persistence round-trip; corrupt JSON and missing keys handled.
- Streak: consecutive day, missed day, same-day revisit doesn't double-count.

`useDailyChallenge.test.ts` (renderHook, mocking data as `useGameLogic.test.ts` does)

- Fresh day → intro; in progress → resumes at the right round; finished → results.
- Full run saves the expected entry and updates the streak.
- "I don't know" in round 1 records a miss and advances.

No component tests, consistent with the codebase.

## Verification

- `npm run test`, `npm run lint`, `npm run build`.
- Manual: full run; refresh mid-run and confirm it resumes; home card shows Played afterward; copied share text is correct; change the system date to confirm a new puzzle and streak increment.

---

## Build order

1. `dailyChallenge.ts`: pool script, scheduler, seeded helpers, persistence, streak, share text, with tests.
2. `useDailyChallenge.ts` with tests.
3. Orchestrator and results screen with round 2 (existing component, fixed-target adapter).
4. `MysteryCountryGame` (round 1).
5. `PickNeighborsGame` (round 3).
6. `ClosestPopulationGame` (round 4).
7. Home card and Practice section.

---

## Later

1. Card collection page (cards unlock the first time a country is identified in any mode).
2. Daily stamps on cards and a world-map collection view (the "passport"), backfilled from saved dailies.
3. New rounds: Place it (drag the outline onto the map), Flag zoom.
4. Archive of past dailies (unlocks cards, no stamps or streak credit).
5. Practice runs of the daily format after finishing today's (exclude the next 7 days' countries to avoid spoilers; no streak credit).
