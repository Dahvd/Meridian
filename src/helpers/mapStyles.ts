// Leaflet GeoJSON feature-matching and highlight styles, shared by MapGame (practice mode's
// click-to-guess map) and PickNeighborsGame (the daily's round 3 reveal map). A plain export from
// a component file isn't viable here — react-refresh's lint rule blocks exporting non-components
// from a component file — so this lives as its own helper, same as countryCompare.ts.

import L, { type PathOptions } from 'leaflet';

export type GeoFeature = GeoJSON.Feature<GeoJSON.Geometry, { ISO_A2: string; ISO_A2_EH: string; NAME: string }>;

// A real ISO 3166-1 alpha-2 code is always exactly 2 letters. Natural Earth sets ISO_A2 to '-99'
// for most disputed/unrecognized territories, falling back to ISO_A2_EH ("either") for the
// conventional code — but Taiwan is the one exception that isn't '-99': its ISO_A2 is the literal
// string 'CN-TW', which still needs the same ISO_A2_EH fallback ('TW') to match the app's country
// data, so the check is "looks like a valid code" rather than an exact '-99' match.
export function getISO(feature: GeoFeature): string {
  const iso = feature.properties?.ISO_A2;
  return !iso || iso.length !== 2 ? (feature.properties?.ISO_A2_EH ?? '') : iso;
}

function ringArea(ring: GeoJSON.Position[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum / 2);
}

// Picks the ring with the largest area as a proxy for "the mainland". An earlier version used
// vertex count instead (cheaper, and usually agrees with area since bigger landmasses tend to have
// more coastline detail) — but for small multi-island nations spread over a wide area (Pitcairn,
// Fiji, Solomon Islands, Marshall Islands...) point count and area can pick different islands
// entirely. Pitcairn was the clearest case: its most-detailed ring (11 points) was actually its
// smallest island by a factor of ~270x, and rendered as an unrecognizable sliver — area always
// picks the island a player would actually recognize as "the" island.
function largestPolygonPart(geometry: GeoJSON.Geometry): GeoJSON.Polygon['coordinates'] | null {
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates
    : [];
  if (parts.length === 0) return null;
  return parts.reduce((best, part) => (ringArea(part[0]) > ringArea(best[0]) ? part : best));
}

// A small number of ISO codes are shared by more than one geojson feature — a country and one of
// its own small territories that Natural Earth represents as a fully separate feature rather than
// an extra part of the country's own MultiPolygon (e.g. France's mainland feature and its separate
// "Clipperton I." feature both carry ISO_A2 'FR'; same for Kazakhstan/Baikonur, Brazil/Brazilian
// I., Australia/its three Indian & Coral Sea territories). Naively taking the first or last match
// out of `features` makes the result depend on array order rather than which one is actually
// "the country" — harmless today only because Natural Earth happens to list the real country
// first, but silently wrong the moment that ordering ever changes. Picking by largest area, same
// principle as largestPolygonPart above, is correct regardless of order.
export function findFeatureByISO(features: GeoFeature[], cca2: string): GeoFeature | undefined {
  let best: GeoFeature | undefined;
  let bestArea = -1;
  for (const f of features) {
    if (getISO(f) !== cca2) continue;
    const part = largestPolygonPart(f.geometry);
    const area = part ? ringArea(part[0]) : 0;
    if (area > bestArea) { best = f; bestArea = area; }
  }
  return best;
}

// A handful of countries (Norway+Svalbard+Bouvet Island, Chile+Easter Island, USA+Alaska/Hawaii,
// Russia, France's former overseas departments before they were trimmed out, ...) bundle a
// geographically remote part into the same geojson feature as their mainland. Framing a map on the
// *whole* feature's bounds blows the view out to fit that remote part too, shrinking the actual
// recognizable landmass to a speck — most dramatically Norway, whose feature also includes Bouvet
// Island near Antarctica, ~13,300km from the mainland. Framing on the largest part only keeps the
// initial view centered on the part a player would actually recognize; the full geometry still
// renders (and is still reachable by panning out), this only affects what's immediately in frame.
export function boundsFromLargestPart(feature: GeoJSON.Feature): L.LatLngBounds | null {
  const mainPart = largestPolygonPart(feature.geometry);
  if (!mainPart) return null;
  const bounds = L.geoJSON({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: mainPart },
  } as GeoJSON.Feature).getBounds();

  // Antarctica's main ring circles the entire globe at the pole (lon -180 to 180), which isn't a
  // real "shape to frame a map on" — Web Mercator can't sensibly render anything that close to a
  // pole anyway. Treat it like "no usable shape" rather than fitting a view that either renders a
  // blank sliver or, depending on container aspect ratio, nothing visible at all.
  const west = bounds.getWest();
  const east = bounds.getEast();
  if (east - west > 300) return null;

  return bounds;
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
