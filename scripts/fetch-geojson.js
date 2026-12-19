// Run with: node scripts/fetch-geojson.js
// Downloads Natural Earth's ne_10m_admin_0_countries dataset (the 10m resolution, not the
// coarser 50m one — the extra source detail is what keeps coastlines from looking "rounded off"
// after simplification), strips every feature's properties down to only what the app reads, trims
// a couple of countries' bundled overseas territories (see geoOverseas.js), simplifies the
// geometry to keep the file size reasonable, and saves it as public/countries.geojson. Re-run to
// refresh map data (Natural Earth releases rarely change).
//
// Simplification is split by feature complexity rather than applied as one flat percentage:
// a single global percentage (mapshaper's visvalingam ranks points by effective area across the
// WHOLE dataset, not per-shape) disproportionately guts small islands — e.g. at a flat 20%,
// Malta/Seychelles/Tonga/etc. were reduced to 4-5 points each (visible as crude triangles), while
// contributing a negligible share of total file size either way. So features below VERTEX_SPLIT
// are left essentially untouched, and only the vertex-heavy complex shapes (mainland countries
// with long, redundant coastlines) are aggressively simplified, which is where the real savings
// are. Re-run the comparison in this file's history if source data changes significantly enough
// to shift that balance.

import { writeFileSync } from 'fs';
import mapshaper from 'mapshaper';
import { trimOverseasTerritories } from './geoOverseas.js';

const SOURCE_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson';

// Only properties actually read by the app: ISO_A2/ISO_A2_EH/NAME by MapGame, SilhouetteGame,
// and CountryMiniMap; ADM0_A3/ISO_A3/SUBREGION by the daily challenge's border/region resolution.
const KEPT_FIELDS = 'ISO_A2,ISO_A2_EH,NAME,ADM0_A3,ISO_A3,SUBREGION';
const VERTEX_SPLIT = 150;
// 15% keeps a visibly sharper coastline than the old 50m-source/40% pipeline produced (confirmed
// by rendering Italy/Croatia/Denmark/Korea/etc. side by side), without the file size ballooning
// much further — past ~15-20% the visual gain over more aggressive simplification flattens out.
const LARGE_SHAPE_SIMPLIFY_PCT = 15;

function countVertices(geom) {
  if (!geom) return 0;
  if (geom.type === 'Polygon') return geom.coordinates.reduce((sum, ring) => sum + ring.length, 0);
  if (geom.type === 'MultiPolygon') {
    return geom.coordinates.reduce((sum, poly) => sum + poly.reduce((s, ring) => s + ring.length, 0), 0);
  }
  return 0;
}

function runMapshaper(commands, input) {
  return new Promise((resolve, reject) => {
    mapshaper.applyCommands(commands, { 'input.geojson': JSON.stringify(input) }, (err, output) =>
      err ? reject(err) : resolve(JSON.parse(output['output.geojson'])),
    );
  });
}

console.log('Fetching Natural Earth 10m country boundaries...');
const res = await fetch(SOURCE_URL);
if (!res.ok) throw new Error(`Fetch error: ${res.status}`);
const raw = JSON.parse(await res.text());

console.log('Trimming bundled overseas territories (see geoOverseas.js)...');
const trimmed = trimOverseasTerritories(raw.features);

const small = { type: 'FeatureCollection', features: trimmed.filter((f) => countVertices(f.geometry) < VERTEX_SPLIT) };
const large = { type: 'FeatureCollection', features: trimmed.filter((f) => countVertices(f.geometry) >= VERTEX_SPLIT) };
console.log(`Splitting ${raw.features.length} features: ${small.features.length} simple, ${large.features.length} complex`);

console.log('Stripping properties and simplifying the complex-shape half...');
const smallOut = await runMapshaper(`-i input.geojson -filter-fields ${KEPT_FIELDS} -clean -o output.geojson format=geojson`, small);
const largeOut = await runMapshaper(
  `-i input.geojson -filter-fields ${KEPT_FIELDS} -simplify visvalingam ${LARGE_SHAPE_SIMPLIFY_PCT}% keep-shapes -clean -o output.geojson format=geojson`,
  large,
);

const merged = { type: 'FeatureCollection', features: [...smallOut.features, ...largeOut.features] };
const output = JSON.stringify(merged);
writeFileSync('public/countries.geojson', output);
console.log(`Saved ${merged.features.length} features to public/countries.geojson (${output.length} bytes)`);
