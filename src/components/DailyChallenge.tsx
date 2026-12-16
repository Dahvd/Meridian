import { lazy, Suspense, useMemo } from 'react';
import type { Country } from '../types/country';
import countriesData from '../data/countries.json';
import dailyPoolMeta from '../data/dailyPoolMeta.json';
import { useDailyChallenge } from '../hooks/useDailyChallenge';
import {
  seedFor,
  seededShuffle,
  pickSeededCount,
  haversineDistance,
  type DailyRoundEntry,
} from '../helpers/dailyChallenge';
import { shuffle } from '../helpers/countryHelpers';
import FlagGridGame from './FlagGridGame';
import DailyChallengeResults from './DailyChallengeResults';
import type { MysteryCountryResult } from './MysteryCountryGame';
import type { NeighborRoundData, PickNeighborsResult } from './PickNeighborsGame';

// Leaflet is a sizeable dependency — only load it once round 1 (or round 3) is actually reached.
const MysteryCountryGame = lazy(() => import('./MysteryCountryGame'));
const PickNeighborsGame = lazy(() => import('./PickNeighborsGame'));

function GameLoading() {
  return (
    <div className="status-screen">
      <div className="spinner" />
    </div>
  );
}

const ALL_COUNTRIES = countriesData as unknown as Country[];
const BY_CCA2 = new Map(ALL_COUNTRIES.map((c) => [c.cca2, c]));
const META = dailyPoolMeta as { subregionByCca2: Record<string, string>; neighborsByCca2: Record<string, string[]> };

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

// Countries whose outline is on the map (same geojson-resolvable set generateDailyPool.js used to
// build subregionByCca2/neighborsByCca2) — round 3's options are drawn only from these, so the
// reveal map can always show every one of them.
const MAP_RESOLVABLE_CODES = Object.keys(dailyPoolMeta.subregionByCca2 as Record<string, string>);

function closestBy(country: Country, candidates: string[], limit: number): string[] {
  return candidates
    .map((c) => {
      const other = BY_CCA2.get(c);
      const d = country.latlng && other?.latlng ? haversineDistance(country.latlng, other.latlng) : Infinity;
      return { c, d };
    })
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((x) => x.c);
}

// Round 3: 6 options total. Non-island countries show 1-min(4,neighbors) real land neighbors
// (seeded count) plus tricky same-subregion non-bordering distractors, preferring the closest.
// Islands (no usable land neighbors) fall back to a same-region question instead, with nearby
// other-region countries as distractors. Every option is drawn from MAP_RESOLVABLE_CODES so the
// reveal map can always render it.
function buildNeighborRound(cca2: string, puzzleNo: number): NeighborRoundData {
  const country = BY_CCA2.get(cca2)!;
  const neighbors = META.neighborsByCca2[cca2] ?? [];
  const neighborSet = new Set(neighbors);

  if (neighbors.length > 0) {
    const maxCorrect = Math.min(4, neighbors.length);
    const correctCount = pickSeededCount(puzzleNo, 'round3-count', 1, maxCorrect);
    const correctOptions = seededShuffle(neighbors, seedFor(puzzleNo, 'round3-pick')).slice(0, correctCount);

    const subregion = META.subregionByCca2[cca2];
    const sameSubregion = MAP_RESOLVABLE_CODES.filter(
      (c) => c !== cca2 && !neighborSet.has(c) && META.subregionByCca2[c] === subregion,
    );
    const distractorCount = 6 - correctCount;
    let distractors = closestBy(country, sameSubregion, distractorCount);
    if (distractors.length < distractorCount) {
      const sameRegion = MAP_RESOLVABLE_CODES.filter(
        (c) => c !== cca2 && !neighborSet.has(c) && !distractors.includes(c) && BY_CCA2.get(c)?.region === country.region,
      );
      distractors = [...distractors, ...closestBy(country, sameRegion, distractorCount - distractors.length)];
    }
    if (distractors.length < distractorCount) {
      const anywhere = MAP_RESOLVABLE_CODES.filter((c) => c !== cca2 && !neighborSet.has(c) && !distractors.includes(c));
      distractors = [...distractors, ...closestBy(country, anywhere, distractorCount - distractors.length)];
    }

    const options = shuffle([...correctOptions, ...distractors]);
    return { options, correctOptions, isIslandFallback: false };
  }

  // Island fallback: correct = nearby same-region countries; distractors = nearby other-region
  // countries. "Nearby" matters for the correct set too, not just distractors — a broad region
  // like Asia spans Bahrain to Korea, so picking uniformly from the whole region produces
  // disconnected-feeling correct answers and (since the reveal map fits bounds around every
  // option) a reveal map zoomed out to uselessness.
  const sameRegion = MAP_RESOLVABLE_CODES.filter((c) => c !== cca2 && BY_CCA2.get(c)?.region === country.region);
  const maxCorrect = Math.min(4, Math.max(1, sameRegion.length));
  const correctCount = Math.min(maxCorrect, pickSeededCount(puzzleNo, 'round3-island-count', 1, maxCorrect));
  const nearbySameRegion = closestBy(country, sameRegion, Math.min(15, sameRegion.length));
  const correctOptions = seededShuffle(nearbySameRegion, seedFor(puzzleNo, 'round3-island-pick')).slice(0, correctCount);

  const otherRegion = MAP_RESOLVABLE_CODES.filter((c) => c !== cca2 && BY_CCA2.get(c)?.region !== country.region);
  const distractorCount = 6 - correctOptions.length;
  const distractors = closestBy(country, otherRegion, distractorCount);

  const options = shuffle([...correctOptions, ...distractors]);
  return { options, correctOptions, isIslandFallback: true };
}

// TODO(build order step 6): replace with ClosestPopulationGame. This stand-in exists only so the
// orchestrator's sequencing, persistence, and results handoff can be exercised end to end before
// that round is built.
function PlaceholderRound({ roundNumber, label, onResult }: { roundNumber: 4; label: string; onResult: (entry: DailyRoundEntry) => void }) {
  function simulate(outcome: 'best' | 'worst') {
    onResult({ round: roundNumber, result: outcome === 'best' ? 'perfect' : 'miss', detail: {} });
  }
  return (
    <div className="card">
      <p className="round-label">Round {roundNumber} of 4 — {label}</p>
      <p className="config-game-desc">Not yet implemented — dev stand-in for testing the daily flow.</p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="start-btn" onClick={() => simulate('best')}>Simulate best</button>
        <button className="back-btn" onClick={() => simulate('worst')}>Simulate worst</button>
      </div>
    </div>
  );
}

interface Props {
  onClose: () => void;
}

export default function DailyChallenge({ onClose }: Props) {
  const { phase, puzzleNo, cca2, run, streak, roundIndex, totalRounds, start, submitRound, resetDaily } = useDailyChallenge();
  const country = BY_CCA2.get(cca2);
  const flagGrid = useMemo(() => buildFlagGrid(cca2, puzzleNo), [cca2, puzzleNo]);
  const neighborRound = useMemo(() => buildNeighborRound(cca2, puzzleNo), [cca2, puzzleNo]);

  if (!country) return null;

  if (phase === 'intro') {
    return (
      <div className="card">
        <button className="back-home-btn" onClick={onClose}>⌂</button>
        <h1 className="home-title">Meridian Daily #{puzzleNo}</h1>
        <p className="home-subtitle">4 quick rounds about one mystery country.</p>
        <button className="start-btn" onClick={start}>Start</button>
        {import.meta.env.DEV && (
          <button className="back-btn" style={{ marginTop: 16 }} onClick={resetDaily}>Reset daily data (dev)</button>
        )}
      </div>
    );
  }

  if (phase === 'results' && run) {
    return <DailyChallengeResults run={run} streak={streak} country={country} onClose={onClose} resetDaily={resetDaily} />;
  }

  function handleRound1Result({ guessCount, guesses }: MysteryCountryResult) {
    submitRound({ round: 1, result: guessCount, detail: { guesses } });
  }

  return (
    <div className="game-container">
      <button className="back-home-btn" onClick={onClose}>⌂</button>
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
        <PlaceholderRound
          key={roundIndex}
          roundNumber={4}
          label="Closest Population"
          onResult={submitRound}
        />
      )}
      {import.meta.env.DEV && (
        <button className="back-btn" style={{ marginTop: 16 }} onClick={resetDaily}>Reset daily data (dev)</button>
      )}
    </div>
  );
}
