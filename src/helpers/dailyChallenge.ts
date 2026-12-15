// Core logic for Meridian Daily: which country is today's puzzle, seeded randomness derived from
// it, localStorage persistence of in-progress/completed runs, streak tracking, and share text.
// No Math.random anywhere in this module — every device must compute identical results for the
// same puzzle. UI components (useDailyChallenge.ts and the round components) are the only layer
// allowed to be stateful/React-aware; everything here is plain, testable functions.

import pool from '../data/dailyPool.json';

export type RoundResult = 'perfect' | 'partial' | 'miss';

// Round 1 is scored by guess count (1-ROUND1_MAX_GUESSES) or 'X' if unsolved/skipped, not
// perfect/partial/miss.
export type DailyRoundEntry =
  | { round: 1; result: number | 'X'; detail: unknown }
  | { round: 2 | 3 | 4; result: RoundResult; detail: unknown };

export type DailyRunState = {
  puzzleNo: number;
  cca2: string;
  rounds: DailyRoundEntry[];
  startedAt: string;
  completedAt?: string;
};

export type StreakState = {
  current: number;
  best: number;
  lastCompletedPuzzle: number;
};

// Fixed at the day this feature is built; update to the real ship date before the daily goes live.
export const LAUNCH_DATE = '2026-10-14';
export const TOTAL_ROUNDS = 4;
export const ROUND1_MAX_GUESSES = 5;
export const SHARE_URL = 'https://dahvd.github.io/Meridian/';

export const dailyPool: string[] = pool;

// --- Seeded randomness (mulberry32 PRNG + an FNV-1a string hash to derive its seed) ---
// Deterministic across every device: same puzzleNo + salt always produces the same sequence.

export function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const rng = mulberry32(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Per-round randomness (distractor sets, option order, etc.) derives from puzzleNo + a salt
// naming that round/purpose, e.g. seedFor(42, 'round2-distractors').
export function seedFor(puzzleNo: number, salt: string): number {
  return hashSeed(`${puzzleNo}:${salt}`);
}

// --- Scheduling ---
// dayIndex is computed from calendar dates (via UTC-midnight timestamps of Y/M/D, never from
// elapsed milliseconds in local time) so a DST transition never shifts it by a day.

function daysBetween(fromDateStr: string, toDateStr: string): number {
  const [fy, fm, fd] = fromDateStr.split('-').map(Number);
  const [ty, tm, td] = toDateStr.split('-').map(Number);
  const from = Date.UTC(fy, fm - 1, fd);
  const to = Date.UTC(ty, tm - 1, td);
  return Math.round((to - from) / 86_400_000);
}

export function dayIndexForDate(dateStr: string): number {
  return daysBetween(LAUNCH_DATE, dateStr);
}

export function todaysLocalDateString(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function cycleOrder(cycle: number): string[] {
  const order = seededShuffle(dailyPool, hashSeed(`cycle:${cycle}`));
  if (cycle > 0) {
    const prevOrder = seededShuffle(dailyPool, hashSeed(`cycle:${cycle - 1}`));
    const prevLast = prevOrder[prevOrder.length - 1];
    if (order[0] === prevLast) {
      [order[0], order[1]] = [order[1], order[0]];
    }
  }
  return order;
}

export function getPuzzleForDate(dateStr: string): { puzzleNo: number; cca2: string } {
  const dayIndex = dayIndexForDate(dateStr);
  const n = dailyPool.length;
  const cycle = Math.floor(dayIndex / n);
  const order = cycleOrder(cycle);
  const indexInCycle = ((dayIndex % n) + n) % n;
  return { puzzleNo: dayIndex + 1, cca2: order[indexInCycle] };
}

export function getTodaysPuzzle(now: Date = new Date()): { puzzleNo: number; cca2: string } {
  return getPuzzleForDate(todaysLocalDateString(now));
}

// --- Dev-only testing helpers (never active in production builds) ---
// `import.meta.env.DEV` is false in `vite build`, so Vite dead-code-eliminates these checks —
// neither the override nor the data-reset path exists in the shipped bundle.

const DEV_DATE_PARAM_RE = /(?:^|[?&])date=(\d{4}-\d{2}-\d{2})(?:&|$)/;

// A `?date=YYYY-MM-DD` query param makes the daily act as if it were that local date, so a
// developer can preview any puzzle/cycle without waiting for the calendar.
export function parseDevDateOverride(search: string): string | null {
  if (!import.meta.env.DEV) return null;
  return DEV_DATE_PARAM_RE.exec(search)?.[1] ?? null;
}

// Clears every daily run and the streak, so a developer can replay today's puzzle from scratch.
export function resetAllDailyData(): void {
  if (!import.meta.env.DEV) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key === STREAK_STORAGE_KEY || key?.startsWith('meridian-daily-')) keysToRemove.push(key);
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage unavailable — nothing to reset.
  }
}

// --- Persistence (all through try/catch: the game must work if storage is unavailable) ---

function dailyStorageKey(puzzleNo: number): string {
  return `meridian-daily-${puzzleNo}`;
}

const STREAK_STORAGE_KEY = 'meridian-streak';

function safeRead<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable (private browsing, quota, etc.) — the run just isn't persisted.
  }
}

export function loadDailyRun(puzzleNo: number): DailyRunState | null {
  return safeRead<DailyRunState>(dailyStorageKey(puzzleNo));
}

export function startDailyRun(puzzleNo: number, cca2: string, startedAt: string = new Date().toISOString()): DailyRunState {
  const run: DailyRunState = { puzzleNo, cca2, rounds: [], startedAt };
  safeWrite(dailyStorageKey(puzzleNo), run);
  return run;
}

export function recordDailyRound(run: DailyRunState, entry: DailyRoundEntry, completedAt: string = new Date().toISOString()): DailyRunState {
  const rounds = [...run.rounds, entry];
  const updated: DailyRunState = rounds.length >= TOTAL_ROUNDS ? { ...run, rounds, completedAt } : { ...run, rounds };
  safeWrite(dailyStorageKey(updated.puzzleNo), updated);
  return updated;
}

export function loadStreak(): StreakState {
  return safeRead<StreakState>(STREAK_STORAGE_KEY) ?? { current: 0, best: 0, lastCompletedPuzzle: 0 };
}

export function recordDailyCompletion(puzzleNo: number): StreakState {
  const streak = loadStreak();
  let next: StreakState;
  if (streak.lastCompletedPuzzle === puzzleNo) {
    next = streak; // Same-day revisit: already counted, don't double-count.
  } else if (streak.lastCompletedPuzzle === puzzleNo - 1) {
    const current = streak.current + 1;
    next = { current, best: Math.max(streak.best, current), lastCompletedPuzzle: puzzleNo };
  } else {
    next = { current: 1, best: Math.max(streak.best, 1), lastCompletedPuzzle: puzzleNo };
  }
  safeWrite(STREAK_STORAGE_KEY, next);
  return next;
}

// --- Share text ---
// Never contains the country name or any other answer — only guess counts/emoji and the streak.

const RESULT_EMOJI: Record<RoundResult, string> = { perfect: '🟩', partial: '🟨', miss: '🟥' };

export function buildShareText(run: DailyRunState, streak: StreakState, shareUrl: string = SHARE_URL): string {
  const round1 = run.rounds.find((r) => r.round === 1);
  const guessLine = round1 && round1.round === 1 ? `🧭 ${round1.result}/${ROUND1_MAX_GUESSES}` : `🧭 X/${ROUND1_MAX_GUESSES}`;
  const emojiRow = run.rounds
    .filter((r): r is Extract<DailyRoundEntry, { round: 2 | 3 | 4 }> => r.round !== 1)
    .map((r) => RESULT_EMOJI[r.result])
    .join('');
  return `Meridian Daily #${run.puzzleNo} 🌍\n${guessLine}\n${emojiRow}\n🔥 ${streak.current}\n${shareUrl}`;
}
