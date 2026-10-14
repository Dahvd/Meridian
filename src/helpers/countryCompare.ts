// Countryle-style comparison logic, shared by ProgressiveGame (practice) and MysteryCountryGame
// (the daily's round 1): for a guessed country, how does it compare to the target on region,
// hemisphere, population, area, and border count.

import type { Country } from '../types/country';

export const CLUES_EVERY = 3;

export type Dir = 'higher' | 'lower' | 'match';
export type Closeness = 'exact' | 'close' | 'far';

export interface GuessRow {
  country: Country;
  regionMatch: boolean;
  hemisphere: 'N' | 'S' | null;
  hemisphereMatch: boolean;
  popDir: Dir;
  popClose: Closeness;
  areaDir: Dir;
  areaClose: Closeness;
  bordersDir: Dir;
  bordersClose: Closeness;
}

export interface Clue { label: string; value: string }

export function formatPop(pop: number): string {
  if (pop >= 1_000_000_000) return `${(pop / 1_000_000_000).toFixed(1)}B`;
  if (pop >= 1_000_000) return `${(pop / 1_000_000).toFixed(1)}M`;
  if (pop >= 1_000) return `${(pop / 1_000).toFixed(0)}K`;
  return `${pop}`;
}

export function formatArea(area: number): string {
  if (area >= 1_000_000) return `${(area / 1_000_000).toFixed(1)}M km²`;
  if (area >= 1_000) return `${Math.round(area / 1_000)}K km²`;
  return `${Math.round(area)} km²`;
}

export function cluesFor(country: Country): Clue[] {
  const list: Clue[] = [];
  if (country.region) list.push({ label: 'Region', value: country.region });
  list.push({ label: 'Population', value: formatPop(country.population) });
  const capital = country.capital?.[0];
  if (capital) list.push({ label: 'Capital starts with', value: capital[0] + '…' });
  const lang = Object.values(country.languages ?? {})[0];
  if (lang) list.push({ label: 'Official language', value: lang });
  if (capital) list.push({ label: 'Capital city', value: capital });
  return list;
}

export function compareNum(guessed: number, target: number): { dir: Dir; close: Closeness } {
  if (guessed === target) return { dir: 'match', close: 'exact' };
  const ratio = Math.max(guessed, target) / Math.min(guessed, target);
  return { dir: target > guessed ? 'higher' : 'lower', close: ratio < 2 ? 'close' : 'far' };
}

export function getHemisphere(country: Country): 'N' | 'S' | null {
  if (!country.latlng) return null;
  return country.latlng[0] >= 0 ? 'N' : 'S';
}

export function buildRow(guessed: Country, target: Country): GuessRow {
  const pop = compareNum(guessed.population, target.population);
  const area = guessed.area && target.area
    ? compareNum(guessed.area, target.area)
    : { dir: 'match' as Dir, close: 'far' as Closeness };
  const hemisphere = getHemisphere(guessed);
  const borders = compareNum(guessed.borders.length, target.borders.length);
  return {
    country: guessed,
    regionMatch: guessed.region === target.region,
    hemisphere,
    hemisphereMatch: hemisphere !== null && hemisphere === getHemisphere(target),
    popDir: pop.dir,
    popClose: pop.close,
    areaDir: area.dir,
    areaClose: area.close,
    bordersDir: borders.dir,
    bordersClose: borders.close,
  };
}

export function tileColor(close: Closeness, isMatch: boolean): string {
  if (isMatch) return 'var(--correct)';
  if (close === 'close') return '#b45309';
  return '#991b1b';
}
