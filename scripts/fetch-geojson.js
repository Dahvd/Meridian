// Run with: node scripts/fetch-geojson.js
// Downloads Natural Earth's ne_10m_admin_0_countries dataset (the 10m resolution — the highest
// Natural Earth ships), strips every feature's properties down to only what the app reads, trims
// a couple of countries' bundled overseas territories (see geoOverseas.js), and saves it as
// public/countries.geojson. Re-run to refresh map data (Natural Earth releases rarely change).
//
// No simplification pass: an earlier version of this script ran mapshaper's visvalingam
// simplification over the larger shapes to cut file size, but even a light pass visibly flattened
// real coastline detail (fjords merging together, islands fusing) once zoomed in on game-sized
// shapes — confirmed by rendering Norway/Croatia/Dominican Republic at several simplification
// levels side by side. The full dataset is ~12MB raw / ~4.4MB gzipped; worth it for every real
// ridge and inlet to survive, since it's a one-time cached fetch.

import { writeFileSync } from 'fs';
import mapshaper from 'mapshaper';
import { trimOverseasTerritories } from './geoOverseas.js';

const SOURCE_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson';

// Only properties actually read by the app: ISO_A2/ISO_A2_EH/NAME by MapGame, SilhouetteGame,
// and CountryMiniMap; ADM0_A3/ISO_A3/SUBREGION by the daily challenge's border/region resolution.
const KEPT_FIELDS = 'ISO_A2,ISO_A2_EH,NAME,ADM0_A3,ISO_A3,SUBREGION';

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

console.log('Stripping unused properties...');
const cleaned = await runMapshaper(
  `-i input.geojson -filter-fields ${KEPT_FIELDS} -clean -o output.geojson format=geojson`,
  { type: 'FeatureCollection', features: trimmed },
);

const output = JSON.stringify(cleaned);
writeFileSync('public/countries.geojson', output);
console.log(`Saved ${cleaned.features.length} features to public/countries.geojson (${output.length} bytes)`);
