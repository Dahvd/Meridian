// Run with: node scripts/fetch-geojson.js
// Downloads Natural Earth's ne_10m_admin_0_countries dataset (the 10m resolution — the highest
// Natural Earth ships), strips every feature's properties down to only what the app reads, trims
// a couple of countries' bundled overseas territories (see geoOverseas.js), simplifies, and saves
// it as public/countries.geojson. Re-run to refresh map data (Natural Earth releases rarely change).
//
// Simplified at 60% (visvalingam, keep-shapes so no part of any country disappears): rendered at
// actual in-game display size — both full-width shapes (Croatia, Greece) and small countries
// zoomed in tight (Bahrain, Qatar), matching how SilhouetteGame/MysteryCountryGame actually frame
// them — 100%/80%/60% all came out pixel-identical; only 40%+ started visibly rounding off real
// coastline detail. 60% cuts gzip size from 4.45MB to ~2.8MB with no visible cost. (An earlier
// version of this script shipped with no simplification at all, after a lighter pass looked
// flattened when zoomed in for print-quality comparison — but that test wasn't at the resolution
// players actually see it at.)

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

console.log('Stripping unused properties and simplifying...');
const cleaned = await runMapshaper(
  `-i input.geojson -simplify visvalingam 60% keep-shapes -filter-fields ${KEPT_FIELDS} -clean -o output.geojson format=geojson`,
  { type: 'FeatureCollection', features: trimmed },
);

const output = JSON.stringify(cleaned);
writeFileSync('public/countries.geojson', output);
console.log(`Saved ${cleaned.features.length} features to public/countries.geojson (${output.length} bytes)`);
