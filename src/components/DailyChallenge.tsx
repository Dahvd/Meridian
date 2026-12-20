import { lazy, Suspense, useMemo } from 'react';
import type { Country } from '../types/country';
import countriesData from '../data/countries.json';
import dailyPoolMeta from '../data/dailyPoolMeta.json';
import type { DailyChallengeState } from '../hooks/useDailyChallenge';
import {
  seedFor,
  seededShuffle,
  pickSeededCount,
  formatDailyDate,
} from '../helpers/dailyChallenge';
import { shuffle } from '../helpers/countryHelpers';
import FlagGridGame from './FlagGridGame';
import DailyChallengeResults from './DailyChallengeResults';
import ClosestPopulationGame from './ClosestPopulationGame';
import type { MysteryCountryResult } from './MysteryCountryGame';
import type { NeighborRoundData, PickNeighborsResult } from './PickNeighborsGame';
import type { PopulationRoundData, PopulationResult } from './ClosestPopulationGame';
import BackHomeButton from './BackHomeButton';
import GlobeSpinner from './GlobeSpinner';

// Leaflet is a sizeable dependency — only load it once round 1 (or round 3) is actually reached.
const MysteryCountryGame = lazy(() => import('./MysteryCountryGame'));
const PickNeighborsGame = lazy(() => import('./PickNeighborsGame'));

function GameLoading() {
  return (
    <div className="status-screen">
      <GlobeSpinner />
    </div>
  );
}

const ALL_COUNTRIES = countriesData as unknown as Country[];
const BY_CCA2 = new Map(ALL_COUNTRIES.map((c) => [c.cca2, c]));
const META = dailyPoolMeta as unknown as {
  subregionByCca2: Record<string, string>;
  neighborsByCca2: Record<string, string[]>;
  // Real nearest border-to-border distance (km), not centroid distance — see generateDailyPool.js
  // for why that distinction matters (e.g. Bahrain vs. Saudi Arabia). One entry per unordered pool
  // country pair, keyed "AA|BB" with the two codes alphabetical — see borderDistanceKm below.
  borderDistanceByPair: Record<string, number>;
};

// Round 2 distractors, hardest first: land neighbors, then same subregion, then same region,
// then everyone else — the set of 8 is seeded so every player gets the same 9 flags; which cell
// each one lands in is real randomness (see the shuffle at the end), not part of what's shared.
function buildFlagGrid(cca2: string, puzzleNo: number): string[] {
  const country = BY_CCA2.get(cca2)!;
  const neighbors = new Set(META.neighborsByCca2[cca2] ?? []);
  const subregion = META.subregionByCca2[cca2];

  const bucket = (predicate: (c: Country) => boolean) =>
    ALL_COUNTRIES.filter((c) => c.cca2 !== cca2 && !neighbors.has(c.cca2) && predicate(c)).map((c) => c.cca2);

  const sameSubregion = bucket((c) => META.subregionByCca2[c.cca2] === subregion);
  const sameSubregionSet = new Set(sameSubregion);
  const sameRegion = bucket((c) => c.region === country.region && !sameSubregionSet.has(c.cca2));
  const sameRegionSet = new Set(sameRegion);
  const rest = bucket((c) => !sameSubregionSet.has(c.cca2) && !sameRegionSet.has(c.cca2));

  const ordered = [
    ...seededShuffle([...neighbors], seedFor(puzzleNo, 'round2-neighbors')),
    ...seededShuffle(sameSubregion, seedFor(puzzleNo, 'round2-subregion')),
    ...seededShuffle(sameRegion, seedFor(puzzleNo, 'round2-region')),
    ...seededShuffle(rest, seedFor(puzzleNo, 'round2-rest')),
  ];
  // The set of 9 flags is seeded (same for every player, same day), but which grid cell each one
  // lands in is real per-visit randomness — nobody compares "I got it because it was top-left",
  // so there's nothing to keep fair/shared about cell position specifically.
  return shuffle([cca2, ...ordered.slice(0, 8)]);
}

// Round 3's distractor/correct-pick candidates are drawn from every mappable place (not just the
// 195 daily-pool countries) — a dependent territory like Greenland is genuinely the nearest
// landmass to Iceland (294km vs. Norway's 975km), and excluding it just because it's not a
// sovereign country our pool otherwise treats as a nation would make "nearest country" dishonest.
// Every code here still has a countries.json entry (for its display name) and a geojson shape (so
// the reveal map can render it) — see generateDailyPool.js.
const ROUND3_CANDIDATE_CODES = Object.keys(dailyPoolMeta.subregionByCca2 as Record<string, string>);

// Real border-to-border distance (km) between two pool countries, from the precomputed table —
// see generateDailyPool.js. Symmetric, keyed by the two codes alphabetical.
function borderDistanceKm(a: string, b: string): number {
  if (a === b) return 0;
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  return META.borderDistanceByPair[key] ?? Infinity;
}

function closestBy(country: Country, candidates: string[], limit: number): string[] {
  return candidates
    .map((c) => ({ c, d: borderDistanceKm(country.cca2, c) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((x) => x.c);
}

// Round 3: 6 options total. Non-island countries show 1-min(4,neighbors) real land neighbors
// (seeded count) plus tricky same-subregion non-bordering distractors, preferring the closest by
// real border distance. Islands (no usable land neighbors) fall back to a "which are nearest"
// question instead — correct = its actual globally nearest places by real border distance (not
// restricted to its own region: a dependent territory in a "different" region, like Greenland for
// Iceland, can genuinely be the closest thing there is) — with other-region places as distractors,
// same metric. Every option is drawn from ROUND3_CANDIDATE_CODES so the reveal map can always
// render it.
function buildNeighborRound(cca2: string, puzzleNo: number): NeighborRoundData {
  const country = BY_CCA2.get(cca2)!;
  const neighbors = META.neighborsByCca2[cca2] ?? [];
  const neighborSet = new Set(neighbors);

  if (neighbors.length > 0) {
    const maxCorrect = Math.min(4, neighbors.length);
    const correctCount = pickSeededCount(puzzleNo, 'round3-count', 1, maxCorrect);
    const correctOptions = seededShuffle(neighbors, seedFor(puzzleNo, 'round3-pick')).slice(0, correctCount);

    const subregion = META.subregionByCca2[cca2];
    const sameSubregion = ROUND3_CANDIDATE_CODES.filter(
      (c) => c !== cca2 && !neighborSet.has(c) && META.subregionByCca2[c] === subregion,
    );
    const distractorCount = 6 - correctCount;
    let distractors = closestBy(country, sameSubregion, distractorCount);
    if (distractors.length < distractorCount) {
      const sameRegion = ROUND3_CANDIDATE_CODES.filter(
        (c) => c !== cca2 && !neighborSet.has(c) && !distractors.includes(c) && BY_CCA2.get(c)?.region === country.region,
      );
      distractors = [...distractors, ...closestBy(country, sameRegion, distractorCount - distractors.length)];
    }
    if (distractors.length < distractorCount) {
      const anywhere = ROUND3_CANDIDATE_CODES.filter((c) => c !== cca2 && !neighborSet.has(c) && !distractors.includes(c));
      distractors = [...distractors, ...closestBy(country, anywhere, distractorCount - distractors.length)];
    }

    const options = shuffle([...correctOptions, ...distractors]);
    return { options, correctOptions, isIslandFallback: false };
  }

  const candidates = ROUND3_CANDIDATE_CODES.filter((c) => c !== cca2);
  const maxCorrect = Math.min(4, candidates.length);
  const correctCount = Math.min(maxCorrect, pickSeededCount(puzzleNo, 'round3-island-count', 1, maxCorrect));
  const correctOptions = closestBy(country, candidates, correctCount);

  // Distractors still prefer a different region than the target — not because correctness is
  // region-bound anymore, but because "clearly elsewhere" makes for a more obviously-wrong decoy
  // than "the 5th-nearest place, arguably almost as close as the real answers".
  const correctSet = new Set(correctOptions);
  const otherRegion = candidates.filter((c) => !correctSet.has(c) && BY_CCA2.get(c)?.region !== country.region);
  const distractorCount = 6 - correctOptions.length;
  const distractors = closestBy(country, otherRegion, distractorCount);

  const options = shuffle([...correctOptions, ...distractors]);
  return { options, correctOptions, isIslandFallback: true };
}

// Round 4: 5 options from today's country's region (seeded), log-scale population distance.
// The closest option must be clearly closer than the runner-up (at least log10(1.2) ~ 20%
// smaller distance) or the draw is ambiguous — redraw with the next salt until it passes.
const LOG_CLOSE_GAP = Math.log10(1.2);
const POP_BAG_MAX_ATTEMPTS = 25;

function buildPopulationRound(cca2: string, puzzleNo: number): PopulationRoundData {
  const country = BY_CCA2.get(cca2)!;
  const logToday = Math.log10(country.population);

  const regionPool = ALL_COUNTRIES.filter((c) => c.cca2 !== cca2 && c.population > 0 && c.region === country.region);
  const pool = regionPool.length >= 5 ? regionPool : ALL_COUNTRIES.filter((c) => c.cca2 !== cca2 && c.population > 0);

  const distanceOf = (c: Country) => Math.abs(Math.log10(c.population) - logToday);
  let codes: string[] = [];
  let ranked: Country[] = [];

  for (let attempt = 0; attempt < POP_BAG_MAX_ATTEMPTS; attempt++) {
    codes = seededShuffle(pool.map((c) => c.cca2), seedFor(puzzleNo, `round4-bag-${attempt}`)).slice(0, 5);
    const picked = codes.map((code) => BY_CCA2.get(code)!);
    ranked = [...picked].sort((a, b) => distanceOf(a) - distanceOf(b));
    if (distanceOf(ranked[1]) - distanceOf(ranked[0]) >= LOG_CLOSE_GAP) break;
  }

  return { options: codes, closestCca2: ranked[0].cca2, secondClosestCca2: ranked[1].cca2 };
}

interface Props extends DailyChallengeState {
  onClose: () => void;
}

export default function DailyChallenge({
  onClose,
  phase,
  dateStr,
  puzzleNo,
  cca2,
  run,
  streak,
  roundIndex,
  totalRounds,
  start,
  submitRound,
  resetDaily,
}: Props) {
  const country = BY_CCA2.get(cca2);
  const flagGrid = useMemo(() => buildFlagGrid(cca2, puzzleNo), [cca2, puzzleNo]);
  const neighborRound = useMemo(() => buildNeighborRound(cca2, puzzleNo), [cca2, puzzleNo]);
  const populationRound = useMemo(() => buildPopulationRound(cca2, puzzleNo), [cca2, puzzleNo]);

  if (!country) return null;

  if (phase === 'intro') {
    return (
      <div className="card">
        <BackHomeButton onClick={onClose} />
        <h1 className="home-title">Meridian Daily — {formatDailyDate(dateStr)}</h1>
        <p className="home-subtitle">4 quick rounds about one mystery country.</p>
        <button className="start-btn" onClick={start}>Start</button>
        {import.meta.env.DEV && (
          <button className="back-btn" style={{ marginTop: 16 }} onClick={resetDaily}>Reset daily data (dev)</button>
        )}
      </div>
    );
  }

  if (phase === 'results' && run) {
    return <DailyChallengeResults run={run} streak={streak} country={country} dateStr={dateStr} onClose={onClose} resetDaily={resetDaily} />;
  }

  function handleRound1Result({ guessCount, guesses }: MysteryCountryResult) {
    submitRound({ round: 1, result: guessCount, detail: { guesses } });
  }

  return (
    <div className="game-container">
      <BackHomeButton onClick={onClose} />
      {roundIndex === 0 ? (
        <Suspense fallback={<GameLoading />}>
          <MysteryCountryGame
            key={roundIndex}
            country={country}
            currentRound={roundIndex}
            totalRounds={totalRounds}
            onResult={handleRound1Result}
          />
        </Suspense>
      ) : roundIndex === 1 ? (
        <FlagGridGame
          key={roundIndex}
          country={country}
          pool={ALL_COUNTRIES}
          currentRound={roundIndex}
          totalRounds={totalRounds}
          targetGrid={flagGrid}
          onGuess={(selected) => submitRound({ round: 2, result: selected.cca2 === cca2 ? 'perfect' : 'miss', detail: { pick: selected.cca2 } })}
        />
      ) : roundIndex === 2 ? (
        <Suspense fallback={<GameLoading />}>
          <PickNeighborsGame
            key={roundIndex}
            country={country}
            options={neighborRound.options}
            correctOptions={neighborRound.correctOptions}
            isIslandFallback={neighborRound.isIslandFallback}
            currentRound={roundIndex}
            totalRounds={totalRounds}
            onResult={({ picks, result }: PickNeighborsResult) =>
              submitRound({ round: 3, result, detail: { options: neighborRound.options, correctOptions: neighborRound.correctOptions, picks } })
            }
          />
        </Suspense>
      ) : (
        <ClosestPopulationGame
          key={roundIndex}
          country={country}
          options={populationRound.options}
          closestCca2={populationRound.closestCca2}
          secondClosestCca2={populationRound.secondClosestCca2}
          currentRound={roundIndex}
          totalRounds={totalRounds}
          onResult={({ pick, result }: PopulationResult) =>
            submitRound({ round: 4, result, detail: { options: populationRound.options, pick } })
          }
        />
      )}
      {import.meta.env.DEV && (
        <button className="back-btn" style={{ marginTop: 16 }} onClick={resetDaily}>Reset daily data (dev)</button>
      )}
    </div>
  );
}
