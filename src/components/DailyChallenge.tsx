import { useMemo } from 'react';
import type { Country } from '../types/country';
import countriesData from '../data/countries.json';
import dailyPoolMeta from '../data/dailyPoolMeta.json';
import { useDailyChallenge } from '../hooks/useDailyChallenge';
import { seedFor, seededShuffle, type DailyRoundEntry, type RoundResult } from '../helpers/dailyChallenge';
import FlagGridGame from './FlagGridGame';
import DailyChallengeResults from './DailyChallengeResults';

const ALL_COUNTRIES = countriesData as unknown as Country[];
const BY_CCA2 = new Map(ALL_COUNTRIES.map((c) => [c.cca2, c]));
const META = dailyPoolMeta as { subregionByCca2: Record<string, string>; neighborsByCca2: Record<string, string[]> };

// Round 2 distractors, hardest first: land neighbors, then same subregion, then same region,
// then everyone else — seeded so every player sees the same grid.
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
  return seededShuffle([cca2, ...ordered.slice(0, 8)], seedFor(puzzleNo, 'round2-order'));
}

function scoreTwoPick(picks: Country[], cca2: string): RoundResult {
  if (picks[0]?.cca2 === cca2) return 'perfect';
  if (picks[1]?.cca2 === cca2) return 'partial';
  return 'miss';
}

// TODO(build order steps 4-6): replace with MysteryCountryGame, PickNeighborsGame, and
// ClosestPopulationGame. This stand-in exists only so the orchestrator's sequencing, persistence,
// and results handoff can be exercised end to end before those rounds are built.
function PlaceholderRound({ roundNumber, label, onResult }: { roundNumber: 1 | 2 | 3 | 4; label: string; onResult: (entry: DailyRoundEntry) => void }) {
  function simulate(outcome: 'best' | 'worst') {
    if (roundNumber === 1) {
      onResult({ round: 1, result: outcome === 'best' ? 1 : 'X', detail: {} });
    } else {
      onResult({ round: roundNumber, result: outcome === 'best' ? 'perfect' : 'miss', detail: {} });
    }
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
    return <DailyChallengeResults run={run} streak={streak} country={country} onClose={onClose} />;
  }

  return (
    <div className="game-container">
      <button className="back-home-btn" onClick={onClose}>⌂</button>
      {roundIndex === 1 ? (
        <FlagGridGame
          key={roundIndex}
          country={country}
          pool={ALL_COUNTRIES}
          currentRound={roundIndex}
          totalRounds={totalRounds}
          targetGrid={flagGrid}
          maxPicks={2}
          onGuess={() => {}}
          onDailyResult={({ picks }) => submitRound({ round: 2, result: scoreTwoPick(picks, cca2), detail: { picks: picks.map((p) => p.cca2) } })}
        />
      ) : (
        <PlaceholderRound
          key={roundIndex}
          roundNumber={(roundIndex + 1) as 1 | 2 | 3 | 4}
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
