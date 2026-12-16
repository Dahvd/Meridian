// Leaflet GeoJSON feature-matching and highlight styles, shared by MapGame (practice mode's
// click-to-guess map) and PickNeighborsGame (the daily's round 3 reveal map). A plain export from
// a component file isn't viable here — react-refresh's lint rule blocks exporting non-components
// from a component file — so this lives as its own helper, same as countryCompare.ts.

import type { PathOptions } from 'leaflet';

export type GeoFeature = GeoJSON.Feature<GeoJSON.Geometry, { ISO_A2: string; ISO_A2_EH: string; NAME: string }>;

export function getISO(feature: GeoFeature): string {
  const iso = feature.properties?.ISO_A2;
  return !iso || iso === '-99' ? (feature.properties?.ISO_A2_EH ?? '') : iso;
}

export const STYLE_DEFAULT: PathOptions = { fillColor: '#c9b48a', fillOpacity: 0.55, color: '#9e8060', weight: 1 };
export const STYLE_HOVER: PathOptions = { fillColor: '#b89a6a', fillOpacity: 0.75, color: '#7a5c3a', weight: 1.5 };
export const STYLE_CORRECT: PathOptions = { fillColor: '#166534', fillOpacity: 0.6, color: '#14532d', weight: 2 };
export const STYLE_INCORRECT: PathOptions = { fillColor: '#991b1b', fillOpacity: 0.55, color: '#7f1d1d', weight: 2 };
export const STYLE_DIMMED: PathOptions = { fillColor: '#d4c5a9', fillOpacity: 0.2, color: '#9e8060', weight: 0.5 };
// A neighbor the player should have picked but didn't — blue rather than the amber it used to be,
// since amber and the wrong-pick red (STYLE_INCORRECT) read as near-identical at map scale.
export const STYLE_MISSED: PathOptions = { fillColor: '#2563eb', fillOpacity: 0.6, color: '#1e3a8a', weight: 2 };
// Round 3's reveal map: the day's actual answer country needs to read as "the" answer even when a
// correctly-picked neighbor is also green nearby — same hue, but a heavier, darker outline sets it
// apart. A correctly-picked neighbor gets its own lighter green so it never gets mistaken for the
// target itself.
export const STYLE_TARGET: PathOptions = { fillColor: '#166534', fillOpacity: 0.65, color: '#052e16', weight: 3 };
export const STYLE_CORRECT_PICK: PathOptions = { fillColor: '#4ade80', fillOpacity: 0.55, color: '#16a34a', weight: 2 };
