// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  dailyPool,
  dayIndexForDate,
  getPuzzleForDate,
  hashSeed,
  mulberry32,
  seededShuffle,
  seedFor,
  loadDailyRun,
  startDailyRun,
  recordDailyRound,
  loadStreak,
  recordDailyCompletion,
  buildShareText,
  formatDailyDate,
  parseDevDateOverride,
  resetAllDailyData,
  pickSeededCount,
  haversineDistance,
  scoreNeighborPicks,
  scorePopulationPick,
  LAUNCH_DATE,
  type DailyRunState,
  type StreakState,
} from './dailyChallenge';
import countries from '../data/countries.json';

describe('scheduling', () => {
  it('same date always resolves to the same country, and that country is in the pool', () => {
    const a = getPuzzleForDate('2026-11-03');
    const b = getPuzzleForDate('2026-11-03');
    expect(a).toEqual(b);
    expect(dailyPool).toContain(a.cca2);
  });

  function dateForDayIndex(dayIndex: number): string {
    const [ly, lm, ld] = LAUNCH_DATE.split('-').map(Number);
    const d = new Date(Date.UTC(ly, lm - 1, ld + dayIndex));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }

  it('each pool country appears exactly once per cycle', () => {
    const n = dailyPool.length;
    const seen = new Map<string, number>();
    for (let dayIndex = 0; dayIndex < n; dayIndex++) {
      const { cca2 } = getPuzzleForDate(dateForDayIndex(dayIndex));
      seen.set(cca2, (seen.get(cca2) ?? 0) + 1);
    }
    expect(seen.size).toBe(n);
    for (const count of seen.values()) expect(count).toBe(1);
  });

  it('never repeats the country across a cycle boundary', () => {
    const n = dailyPool.length;
    const lastOfCycle0 = getPuzzleForDate(dateForDayIndex(n - 1));
    const firstOfCycle1 = getPuzzleForDate(dateForDayIndex(n));
    expect(firstOfCycle1.cca2).not.toBe(lastOfCycle0.cca2);
  });

  it('dayIndex is correct across a US DST transition (2026-03-08)', () => {
    // 2026-03-08 is when US clocks spring forward; a naive ms-based diff could be off by ~1 hour,
    // which would round to the wrong whole day in some timezones.
    const before = dayIndexForDate('2026-03-07');
    const after = dayIndexForDate('2026-03-09');
    expect(after - before).toBe(2);
  });

  it('puzzleNo is 1 on the launch date', () => {
    expect(getPuzzleForDate(LAUNCH_DATE).puzzleNo).toBe(1);
  });
});

describe('seeded helpers', () => {
  it('mulberry32 is deterministic for a given seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('seededShuffle is deterministic and a permutation of its input', () => {
    const input = ['a', 'b', 'c', 'd', 'e'];
    const shuffled1 = seededShuffle(input, hashSeed('x'));
    const shuffled2 = seededShuffle(input, hashSeed('x'));
    expect(shuffled1).toEqual(shuffled2);
    expect([...shuffled1].sort()).toEqual([...input].sort());
  });

  it('seedFor produces different seeds for different salts on the same puzzle', () => {
    expect(seedFor(1, 'round2')).not.toBe(seedFor(1, 'round3'));
  });
});

describe('pool eligibility', () => {
  it('every pool country passes the eligibility rules', () => {
    const byCca2 = new Map(countries.map((c) => [c.cca2, c]));
    for (const cca2 of dailyPool) {
      const c = byCca2.get(cca2);
      expect(c, `${cca2} missing from countries.json`).toBeDefined();
      expect(c!.population).toBeGreaterThan(100_000);
      expect(c!.area).not.toBeNull();
      expect(c!.capital.length).toBeGreaterThan(0);
      expect(c!.latlng).not.toBeNull();
      expect(c!.region).not.toBe('Antarctic');
    }
  });

  it('has no duplicate entries', () => {
    expect(new Set(dailyPool).size).toBe(dailyPool.length);
  });
});

describe('persistence', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips a daily run through start/record/load', () => {
    startDailyRun(7, 'FR', '2026-01-07T00:00:00.000Z');
    let run = loadDailyRun(7)!;
    run = recordDailyRound(run, { round: 1, result: 3, detail: {} });
    expect(loadDailyRun(7)!.rounds).toHaveLength(1);
    expect(loadDailyRun(7)!.completedAt).toBeUndefined();

    run = recordDailyRound(run, { round: 2, result: 'perfect', detail: {} });
    run = recordDailyRound(run, { round: 3, result: 'partial', detail: {} });
    run = recordDailyRound(run, { round: 4, result: 'miss', detail: {} }, '2026-01-07T00:05:00.000Z');
    expect(run.completedAt).toBe('2026-01-07T00:05:00.000Z');
    expect(loadDailyRun(7)!.completedAt).toBe('2026-01-07T00:05:00.000Z');
  });

  it('returns null for a puzzle with no saved run', () => {
    expect(loadDailyRun(999)).toBeNull();
  });

  it('treats corrupt JSON as missing', () => {
    localStorage.setItem('meridian-daily-5', '{not valid json');
    expect(loadDailyRun(5)).toBeNull();
  });

  it('loadStreak falls back to zeroed state when the key is missing', () => {
    expect(loadStreak()).toEqual({ current: 0, best: 0, lastCompletedPuzzle: 0 });
  });

  it('loadStreak falls back to zeroed state on corrupt JSON', () => {
    localStorage.setItem('meridian-streak', 'not json');
    expect(loadStreak()).toEqual({ current: 0, best: 0, lastCompletedPuzzle: 0 });
  });
});

describe('streak', () => {
  beforeEach(() => localStorage.clear());

  it('starts a streak at 1 for the first-ever completion', () => {
    const streak = recordDailyCompletion(1);
    expect(streak).toEqual({ current: 1, best: 1, lastCompletedPuzzle: 1 });
  });

  it('increments on a consecutive-day completion', () => {
    recordDailyCompletion(1);
    const streak = recordDailyCompletion(2);
    expect(streak).toEqual({ current: 2, best: 2, lastCompletedPuzzle: 2 });
  });

  it('resets to 1 after a missed day, but keeps best', () => {
    recordDailyCompletion(1);
    recordDailyCompletion(2);
    const streak = recordDailyCompletion(4); // skipped puzzle 3
    expect(streak).toEqual({ current: 1, best: 2, lastCompletedPuzzle: 4 });
  });

  it('does not double-count a same-day revisit', () => {
    recordDailyCompletion(1);
    recordDailyCompletion(2);
    const streak = recordDailyCompletion(2);
    expect(streak).toEqual({ current: 2, best: 2, lastCompletedPuzzle: 2 });
  });
});

describe('dev date override (import.meta.env.DEV is true under vitest)', () => {
  it('parses a ?date= query param', () => {
    expect(parseDevDateOverride('?date=2026-05-01')).toBe('2026-05-01');
  });

  it('parses the date param alongside other params, in either position', () => {
    expect(parseDevDateOverride('?foo=bar&date=2026-05-01')).toBe('2026-05-01');
    expect(parseDevDateOverride('?date=2026-05-01&foo=bar')).toBe('2026-05-01');
  });

  it('returns null when there is no date param', () => {
    expect(parseDevDateOverride('')).toBeNull();
    expect(parseDevDateOverride('?foo=bar')).toBeNull();
  });
});

describe('resetAllDailyData', () => {
  beforeEach(() => localStorage.clear());

  it('clears every meridian-daily-* key and the streak key, leaving other keys alone', () => {
    startDailyRun(1, 'FR');
    startDailyRun(2, 'DE');
    recordDailyCompletion(1);
    localStorage.setItem('unrelated-key', 'keep-me');

    resetAllDailyData();

    expect(loadDailyRun(1)).toBeNull();
    expect(loadDailyRun(2)).toBeNull();
    expect(loadStreak()).toEqual({ current: 0, best: 0, lastCompletedPuzzle: 0 });
    expect(localStorage.getItem('unrelated-key')).toBe('keep-me');
  });
});

describe('share text', () => {
  const streak: StreakState = { current: 6, best: 9, lastCompletedPuzzle: 42 };
  const dateStr = '2026-01-01';

  function run(round1: number | 'X', r2: 'perfect' | 'partial' | 'miss', r3: 'perfect' | 'partial' | 'miss', r4: 'perfect' | 'partial' | 'miss'): DailyRunState {
    return {
      puzzleNo: 42,
      cca2: 'PE',
      startedAt: '2026-01-01T00:00:00.000Z',
      completedAt: '2026-01-01T00:05:00.000Z',
      rounds: [
        { round: 1, result: round1, detail: {} },
        { round: 2, result: r2, detail: {} },
        { round: 3, result: r3, detail: {} },
        { round: 4, result: r4, detail: {} },
      ],
    };
  }

  it('formats a solved round 1 with its guess count', () => {
    const text = buildShareText(run(2, 'perfect', 'partial', 'miss'), streak, dateStr);
    expect(text).toBe('Meridian Daily — Jan 1, 2026 🌍\n🧭 2/5\n🟩🟨🟥\n🔥 6\nhttps://dahvd.github.io/Meridian/');
  });

  it('formats an unsolved round 1 as X', () => {
    const text = buildShareText(run('X', 'perfect', 'perfect', 'perfect'), streak, dateStr);
    expect(text.split('\n')[1]).toBe('🧭 X/5');
  });

  it('covers every round 2-4 result combination without throwing', () => {
    const results: Array<'perfect' | 'partial' | 'miss'> = ['perfect', 'partial', 'miss'];
    for (const r2 of results) for (const r3 of results) for (const r4 of results) {
      expect(() => buildShareText(run(1, r2, r3, r4), streak, dateStr)).not.toThrow();
    }
  });

  it('never contains a country name', () => {
    const text = buildShareText(run(3, 'perfect', 'miss', 'partial'), streak, dateStr);
    const byCca2 = new Map(countries.map((c) => [c.cca2, c]));
    const peru = byCca2.get('PE')!;
    expect(text).not.toContain(peru.name.common);
    expect(text).not.toContain(peru.name.official);
  });
});

describe('formatDailyDate', () => {
  it('formats a calendar date string without shifting days across timezones', () => {
    expect(formatDailyDate('2026-01-01')).toBe('Jan 1, 2026');
    expect(formatDailyDate('2026-12-31')).toBe('Dec 31, 2026');
  });
});

describe('pickSeededCount', () => {
  it('is deterministic for the same puzzleNo and salt', () => {
    expect(pickSeededCount(42, 'round3-count', 1, 4)).toBe(pickSeededCount(42, 'round3-count', 1, 4));
  });

  it('always stays within [min, max], including when min === max', () => {
    for (let puzzleNo = 1; puzzleNo <= 200; puzzleNo++) {
      const n = pickSeededCount(puzzleNo, 'round3-count', 1, 4);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(4);
      expect(pickSeededCount(puzzleNo, 'x', 3, 3)).toBe(3);
    }
  });

  it('varies across puzzle numbers (not always the same count)', () => {
    const counts = new Set(Array.from({ length: 50 }, (_, i) => pickSeededCount(i + 1, 'round3-count', 1, 4)));
    expect(counts.size).toBeGreaterThan(1);
  });
});

describe('haversineDistance', () => {
  it('is zero for the same point', () => {
    expect(haversineDistance([10, 20], [10, 20])).toBe(0);
  });

  it('is symmetric', () => {
    const a: [number, number] = [-12.5, 45];
    const b: [number, number] = [33, -7];
    expect(haversineDistance(a, b)).toBeCloseTo(haversineDistance(b, a), 10);
  });

  it('ranks a nearer point as closer than a farther one', () => {
    const origin: [number, number] = [0, 0];
    const near: [number, number] = [1, 1];
    const far: [number, number] = [40, 40];
    expect(haversineDistance(origin, near)).toBeLessThan(haversineDistance(origin, far));
  });
});

describe('scoreNeighborPicks', () => {
  it('perfect: every correct option picked, nothing extra', () => {
    expect(scoreNeighborPicks(['A', 'B'], ['A', 'B'])).toBe('perfect');
  });

  it('partial: one correct pick, no mistakes', () => {
    expect(scoreNeighborPicks(['A'], ['A'])).toBe('perfect');
    expect(scoreNeighborPicks(['A'], ['A', 'B'])).toBe('partial'); // 1 correct, missed B = 1 mistake
  });

  it('partial: one correct pick plus exactly one wrong pick', () => {
    expect(scoreNeighborPicks(['A', 'X'], ['A'])).toBe('partial');
  });

  it('miss: no correct picks at all', () => {
    expect(scoreNeighborPicks(['X', 'Y'], ['A', 'B'])).toBe('miss');
    expect(scoreNeighborPicks([], ['A', 'B'])).toBe('miss');
  });

  it('miss: a correct pick but more than one total mistake', () => {
    expect(scoreNeighborPicks(['A'], ['A', 'B', 'C'])).toBe('miss'); // 2 missed
    expect(scoreNeighborPicks(['A', 'X', 'Y'], ['A'])).toBe('miss'); // 2 wrong picks
  });
});

describe('scorePopulationPick', () => {
  it('perfect: picked the closest', () => {
    expect(scorePopulationPick('A', 'A', 'B')).toBe('perfect');
  });

  it('partial: picked the second closest', () => {
    expect(scorePopulationPick('B', 'A', 'B')).toBe('partial');
  });

  it('miss: picked neither', () => {
    expect(scorePopulationPick('C', 'A', 'B')).toBe('miss');
  });
});
