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

function isoA2(feature) {
  const iso = feature.properties?.ISO_A2;
  return !iso || iso === '-99' ? (feature.properties?.ISO_A2_EH ?? '') : iso;
}

const geojsonCca2 = new Set(geojson.features.map(isoA2).filter(Boolean));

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
for (const f of geojson.features) {
  const cca2 = isoA2(f);
  if (!cca2) continue;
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
