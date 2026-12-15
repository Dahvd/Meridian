import { lazy, Suspense, useMemo } from 'react';
import type { Country } from '../types/country';
import countriesData from '../data/countries.json';
import dailyPoolMeta from '../data/dailyPoolMeta.json';
import { useDailyChallenge } from '../hooks/useDailyChallenge';
import { seedFor, seededShuffle, type DailyRoundEntry } from '../helpers/dailyChallenge';
import { shuffle } from '../helpers/countryHelpers';
import FlagGridGame from './FlagGridGame';
import DailyChallengeResults from './DailyChallengeResults';
import type { MysteryCountryResult } from './MysteryCountryGame';

// Leaflet is a sizeable dependency — only load it once round 1 is actually reached.
const MysteryCountryGame = lazy(() => import('./MysteryCountryGame'));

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

// TODO(build order steps 5-6): replace with PickNeighborsGame and ClosestPopulationGame. This
// stand-in exists only so the orchestrator's sequencing, persistence, and results handoff can be
// exercised end to end before those rounds are built.
function PlaceholderRound({ roundNumber, label, onResult }: { roundNumber: 3 | 4; label: string; onResult: (entry: DailyRoundEntry) => void }) {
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
      ) : (
        <PlaceholderRound
          key={roundIndex}
          roundNumber={(roundIndex + 1) as 3 | 4}
          label={['Mystery Country', 'Flag Grid', 'Pick Its Neighbors', 'Closest Population'][roundIndex]}
          onResult={submitRound}
        />
      )}
      {import.meta.env.DEV && (
        <button className="back-btn" style={{ marginTop: 16 }} onClick={resetDaily}>Reset daily data (dev)</button>
      )}
    </div>
  );
}
