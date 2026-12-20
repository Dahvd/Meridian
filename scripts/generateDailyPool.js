// Run with: node scripts/generateDailyPool.js
// Computes the Meridian Daily country pool: every country that passes the daily challenge's
// eligibility rules (population, area, capital, latlng, a flag image, and a matching outline
// in public/countries.geojson). Writes the result as a sorted, committed list of cca2 codes to
// src/data/dailyPool.json.
//
// Also precomputes, for every country with a geojson outline (a superset of the pool — round
// 2/3 option/distractor countries just need to be renderable on the map, not necessarily
// pool-eligible themselves): resolved land neighbors (borders are cca3 in countries.json; this
// resolves them to cca2 via the geojson's ADM0_A3/ISO_A3 fields) and Natural Earth's SUBREGION,
// written to src/data/dailyPoolMeta.json.
//
// Re-run only when countries.json or countries.geojson change, and only at the start of a new
// puzzle cycle (see DAILY_CHALLENGE.md) — changing the pool mid-cycle shifts every player's
// schedule.

import { existsSync, readFileSync, writeFileSync } from 'fs';

const countries = JSON.parse(readFileSync('src/data/countries.json', 'utf8'));
const geojson = JSON.parse(readFileSync('public/countries.geojson', 'utf8'));

// A real ISO 3166-1 alpha-2 code is always exactly 2 letters — Natural Earth uses '-99' for most
// disputed territories (falling back to ISO_A2_EH) but Taiwan is 'CN-TW', which needs the same
// fallback despite not being '-99' (see src/helpers/mapStyles.ts's getISO for the fuller story).
// A dozen-plus disputed/unclaimed features (Somaliland, Dhekelia, N. Cyprus, Spratly Is., ...) have
// BOTH ISO_A2 and ISO_A2_EH set to the literal placeholder '-99' — without this length check on the
// fallback too, they'd all resolve to the same bogus '-99' "country", merging totally unrelated
// shapes together. Harmless as long as nothing actually used '-99' as a real distance/lookup key,
// but the pairwise border-distance table below does exactly that, so it needs to stay empty here.
function isoA2(feature) {
  const iso = feature.properties?.ISO_A2;
  if (iso && iso.length === 2) return iso;
  const fallback = feature.properties?.ISO_A2_EH;
  return fallback && fallback.length === 2 ? fallback : '';
}

function ringArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum / 2);
}

function largestPartArea(geometry) {
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates
    : [];
  return parts.reduce((max, part) => Math.max(max, ringArea(part[0])), 0);
}

const geojsonCca2 = new Set(geojson.features.map(isoA2).filter(Boolean));

// A handful of ISO codes are shared by more than one feature — a country and one of its own small
// territories that Natural Earth represents as a fully separate feature rather than an extra part
// of the country's own MultiPolygon (France + a separate "Clipperton I." feature, Kazakhstan +
// Baikonur, Brazil + Brazilian I., Australia + three Indian/Coral Sea territories — all sharing
// their country's ISO code). Below, every per-country lookup built from `geojson.features` must
// use this map instead of iterating features directly: a plain last-write-wins loop previously set
// France's SUBREGION to Clipperton Island's ("Central America" instead of "Western Europe", since
// Clipperton sorts after France in the source file) and its boundary-distance samples to
// Ashmore and Cartier Islands' instead of Australia's mainland coastline — both silently wrong,
// not just theoretically fragile.
const primaryFeatureByCca2 = new Map();
for (const f of geojson.features) {
  const cca2 = isoA2(f);
  if (!cca2) continue;
  const area = largestPartArea(f.geometry);
  const current = primaryFeatureByCca2.get(cca2);
  if (!current || area > current.area) primaryFeatureByCca2.set(cca2, { feature: f, area });
}

const pool = countries
  .filter((c) => c.population > 100_000)
  .filter((c) => c.area != null)
  .filter((c) => c.capital?.length > 0)
  .filter((c) => c.latlng != null)
  .filter((c) => !!c.region)
  .filter((c) => geojsonCca2.has(c.cca2))
  .filter((c) => existsSync(`public/flags/${c.cca2}.svg`))
  .map((c) => c.cca2)
  .sort();

const antarcticInPool = countries.filter((c) => pool.includes(c.cca2) && c.region === 'Antarctic');
if (antarcticInPool.length > 0) {
  throw new Error(`Antarctic-region country leaked into the pool: ${antarcticInPool.map((c) => c.cca2).join(', ')}`);
}

writeFileSync('src/data/dailyPool.json', JSON.stringify(pool));
console.log(`Saved ${pool.length} countries to src/data/dailyPool.json`);

// --- cca3 -> cca2 and subregion maps (from geojson) ---

const cca3ToCca2 = new Map();
const subregionByCca2 = new Map();
for (const [cca2, { feature: f }] of primaryFeatureByCca2) {
  for (const key of ['ADM0_A3', 'ISO_A3']) {
    const cca3 = f.properties?.[key];
    if (cca3 && cca3 !== '-99') cca3ToCca2.set(cca3, cca2);
  }
  if (f.properties?.SUBREGION) subregionByCca2.set(cca2, f.properties.SUBREGION);
}

const byCca2 = new Map(countries.map((c) => [c.cca2, c]));
const neighborsByCca2 = {};
for (const cca2 of geojsonCca2) {
  const country = byCca2.get(cca2);
  if (!country) continue;
  const resolved = country.borders.map((b) => cca3ToCca2.get(b)).filter((v) => v && geojsonCca2.has(v));
  neighborsByCca2[cca2] = [...new Set(resolved)].sort();
}

writeFileSync(
  'src/data/dailyPoolMeta.json',
  JSON.stringify({ subregionByCca2: Object.fromEntries(subregionByCca2), neighborsByCca2 }),
);
console.log(`Saved subregion + neighbor data for ${geojsonCca2.size} countries to src/data/dailyPoolMeta.json`);

// --- Diagnostics (not written to disk; informs DAILY_CHALLENGE.md's "Notes from the codebase") ---

const unresolved = new Set();
const noUsableNeighbors = [];
for (const cca2 of pool) {
  const country = byCca2.get(cca2);
  for (const b of country.borders) {
    if (!cca3ToCca2.has(b)) unresolved.add(b);
  }
  if ((neighborsByCca2[cca2] ?? []).length === 0) noUsableNeighbors.push(cca2);
}

console.log(`\nNo-usable-land-neighbor pool countries (${noUsableNeighbors.length}): ${noUsableNeighbors.join(', ')}`);
console.log(`Unresolvable border codes (${unresolved.size}): ${[...unresolved].sort().join(', ')}`);

// --- Pairwise real border-to-border distance, for every mappable place against every other ---
//
// Round 3 ranks "nearest country" (both the island fallback's correct picks and every round's
// distractor search) by this, not centroid-to-centroid distance — centroid distance gets this
// wrong for a compact country sitting right next to a geographically huge one (Bahrain's centroid
// distance to Saudi Arabia is ~570km, since Saudi Arabia's centroid is deep inland, even though its
// actual coast is ~25km away via the King Fahd Causeway) and for islands, where "nearest" has to
// mean closest by sea, not closest centroid.
//
// Covers every mappable geojson feature (~240), not just the 195 pool countries: Greenland is
// genuinely the closest landmass to Iceland (294km vs. Norway's 975km) despite not being a
// sovereign country our daily pool otherwise treats as a nation — excluding it would make "nearest
// country" dishonest, not safer. It's lazy-loaded with DailyChallenge (see App.tsx), so the ~166KB
// gzipped size only costs players who actually open the Daily, not every visitor.

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineLonLat(a, b) {
  const R = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Evenly-spaced sample of a feature's boundary points (every ring, every part) — capped so the
// pairwise nearest-distance search below stays fast even against huge, detailed coastlines.
const MAX_SAMPLE_POINTS = 120;
function sampleBoundaryPoints(geometry) {
  const rings = geometry.type === 'Polygon' ? geometry.coordinates
    : geometry.type === 'MultiPolygon' ? geometry.coordinates.flat()
    : [];
  const all = rings.flat();
  if (all.length <= MAX_SAMPLE_POINTS) return all;
  const step = all.length / MAX_SAMPLE_POINTS;
  const sampled = [];
  for (let i = 0; i < MAX_SAMPLE_POINTS; i++) sampled.push(all[Math.floor(i * step)]);
  return sampled;
}

const boundaryPointsByCca2 = new Map();
for (const [cca2, { feature: f }] of primaryFeatureByCca2) {
  boundaryPointsByCca2.set(cca2, sampleBoundaryPoints(f.geometry));
}

function nearestBoundaryDistanceKm(cca2A, cca2B) {
  const a = boundaryPointsByCca2.get(cca2A);
  const b = boundaryPointsByCca2.get(cca2B);
  let min = Infinity;
  for (const pa of a) {
    for (const pb of b) {
      const d = haversineLonLat(pa, pb);
      if (d < min) min = d;
    }
  }
  return min;
}

// Keyed alphabetically (not by iteration order, which follows the geojson's own feature order) —
// the client-side lookup in DailyChallenge.tsx assumes the same convention.
const mappableCodes = [...boundaryPointsByCca2.keys()];
const borderDistanceByPair = {};
for (let i = 0; i < mappableCodes.length; i++) {
  for (let j = i + 1; j < mappableCodes.length; j++) {
    const [a, b] = [mappableCodes[i], mappableCodes[j]].sort();
    borderDistanceByPair[`${a}|${b}`] = Math.round(nearestBoundaryDistanceKm(a, b) * 10) / 10;
  }
}

const metaWithBorderDistances = JSON.parse(readFileSync('src/data/dailyPoolMeta.json', 'utf8'));
metaWithBorderDistances.borderDistanceByPair = borderDistanceByPair;
writeFileSync('src/data/dailyPoolMeta.json', JSON.stringify(metaWithBorderDistances));
console.log(`Saved ${Object.keys(borderDistanceByPair).length} pairwise border distances for ${mappableCodes.length} mappable places to src/data/dailyPoolMeta.json`);
