// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDailyChallenge } from './useDailyChallenge';
import { getPuzzleForDate, loadDailyRun, loadStreak } from '../helpers/dailyChallenge';

const DATE = '2026-02-10';
const { puzzleNo } = getPuzzleForDate(DATE);

describe('useDailyChallenge', () => {
  beforeEach(() => localStorage.clear());

  it('starts at intro for a fresh day with no saved run', () => {
    const { result } = renderHook(() => useDailyChallenge({ dateOverride: DATE }));
    expect(result.current.phase).toBe('intro');
    expect(result.current.roundIndex).toBe(0);
  });

  it('resumes mid-run at the right round after a refresh', () => {
    const { result, unmount } = renderHook(() => useDailyChallenge({ dateOverride: DATE }));
    act(() => result.current.start());
    act(() => result.current.submitRound({ round: 1, result: 3, detail: {} }));
    act(() => result.current.submitRound({ round: 2, result: 'perfect', detail: {} }));
    unmount();

    const { result: resumed } = renderHook(() => useDailyChallenge({ dateOverride: DATE }));
    expect(resumed.current.phase).toBe('playing');
    expect(resumed.current.roundIndex).toBe(2);
  });

  it('reaches results after all 4 rounds and updates the streak', () => {
    const { result } = renderHook(() => useDailyChallenge({ dateOverride: DATE }));
    act(() => result.current.start());
    act(() => result.current.submitRound({ round: 1, result: 2, detail: {} }));
    act(() => result.current.submitRound({ round: 2, result: 'perfect', detail: {} }));
    act(() => result.current.submitRound({ round: 3, result: 'partial', detail: {} }));
    act(() => result.current.submitRound({ round: 4, result: 'miss', detail: {} }));

    expect(result.current.phase).toBe('results');
    expect(result.current.run?.rounds).toHaveLength(4);
    expect(result.current.run?.completedAt).toBeDefined();
    expect(result.current.streak).toEqual({ current: 1, best: 1, lastCompletedPuzzle: puzzleNo });

    expect(loadDailyRun(puzzleNo)?.completedAt).toBeDefined();
    expect(loadStreak()).toEqual({ current: 1, best: 1, lastCompletedPuzzle: puzzleNo });
  });

  it('"I don\'t know" in round 1 records a miss (X) and advances to round 2', () => {
    const { result } = renderHook(() => useDailyChallenge({ dateOverride: DATE }));
    act(() => result.current.start());
    act(() => result.current.submitRound({ round: 1, result: 'X', detail: { gaveUp: true } }));

    expect(result.current.phase).toBe('playing');
    expect(result.current.roundIndex).toBe(1);
    expect(result.current.run?.rounds[0]).toEqual({ round: 1, result: 'X', detail: { gaveUp: true } });
  });

  it('resetDaily clears persisted data and returns to intro', () => {
    const { result } = renderHook(() => useDailyChallenge({ dateOverride: DATE }));
    act(() => result.current.start());
    act(() => result.current.submitRound({ round: 1, result: 4, detail: {} }));
    expect(result.current.phase).toBe('playing');

    act(() => result.current.resetDaily());

    expect(result.current.phase).toBe('intro');
    expect(loadDailyRun(puzzleNo)).toBeNull();
  });
});
