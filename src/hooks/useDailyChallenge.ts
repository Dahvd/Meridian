import { useMemo, useState } from 'react';
import {
  getPuzzleForDate,
  todaysLocalDateString,
  parseDevDateOverride,
  loadDailyRun,
  startDailyRun,
  recordDailyRound,
  loadStreak,
  recordDailyCompletion,
  resetAllDailyData,
  TOTAL_ROUNDS,
  type DailyRunState,
  type DailyRoundEntry,
  type StreakState,
} from '../helpers/dailyChallenge';

export type DailyPhase = 'intro' | 'playing' | 'results';

export type UseDailyChallengeOptions = {
  // Overrides "today" for testing; in the app this normally comes from the dev-only
  // ?date=YYYY-MM-DD URL param instead (see parseDevDateOverride).
  dateOverride?: string;
};

function resolvePhase(run: DailyRunState | null): DailyPhase {
  if (!run) return 'intro';
  return run.rounds.length >= TOTAL_ROUNDS ? 'results' : 'playing';
}

export function useDailyChallenge(options: UseDailyChallengeOptions = {}) {
  const dateStr = useMemo(
    () => options.dateOverride ?? parseDevDateOverride(window.location.search) ?? todaysLocalDateString(),
    [options.dateOverride],
  );
  const { puzzleNo, cca2 } = useMemo(() => getPuzzleForDate(dateStr), [dateStr]);

  const [run, setRun] = useState<DailyRunState | null>(() => loadDailyRun(puzzleNo));
  const [streak, setStreak] = useState<StreakState>(() => loadStreak());

  const phase = resolvePhase(run);
  const roundIndex = run?.rounds.length ?? 0;

  function start(): void {
    setRun(startDailyRun(puzzleNo, cca2));
  }

  function submitRound(entry: DailyRoundEntry): void {
    setRun((current) => {
      const base = current ?? startDailyRun(puzzleNo, cca2);
      const updated = recordDailyRound(base, entry);
      if (updated.rounds.length >= TOTAL_ROUNDS) {
        setStreak(recordDailyCompletion(puzzleNo));
      }
      return updated;
    });
  }

  // Dev-only: clears all saved daily/streak data and resets this hook to a fresh intro state for
  // today's puzzle. No-op (via resetAllDailyData) in production builds.
  function resetDaily(): void {
    resetAllDailyData();
    setRun(null);
    setStreak(loadStreak());
  }

  return {
    phase,
    dateStr,
    puzzleNo,
    cca2,
    run,
    streak,
    roundIndex,
    totalRounds: TOTAL_ROUNDS,
    start,
    submitRound,
    resetDaily,
  };
}

// Lifted to App.tsx (single source of truth, shared by the Home card and the game itself) and
// passed down as props — DailyChallenge.tsx no longer calls the hook directly.
export type DailyChallengeState = ReturnType<typeof useDailyChallenge>;
