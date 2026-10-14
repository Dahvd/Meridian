// Run with: node scripts/fetch-geojson.js
// Downloads Natural Earth's ne_50m_admin_0_countries dataset, strips every feature's
// properties down to only what the app reads, simplifies the geometry to keep the file
// small (while preserving small countries/islands), and saves it as public/countries.geojson.
// Re-run to refresh map data (Natural Earth releases rarely change).

import { writeFileSync } from 'fs';
import mapshaper from 'mapshaper';

const SOURCE_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson';

// Only properties actually read by the app: ISO_A2/ISO_A2_EH/NAME by MapGame, SilhouetteGame,
// and CountryMiniMap; ADM0_A3/ISO_A3/SUBREGION by the daily challenge's border/region resolution.
const KEPT_FIELDS = 'ISO_A2,ISO_A2_EH,NAME,ADM0_A3,ISO_A3,SUBREGION';

console.log('Fetching Natural Earth 50m country boundaries...');
const res = await fetch(SOURCE_URL);
if (!res.ok) throw new Error(`Fetch error: ${res.status}`);
const raw = await res.text();

console.log('Stripping properties and simplifying geometry...');
const { 'output.geojson': simplified } = await new Promise((resolve, reject) => {
  mapshaper.applyCommands(
    `-i input.geojson ` +
      `-filter-fields ${KEPT_FIELDS} ` +
      `-simplify visvalingam 20% keep-shapes ` +
      `-clean ` +
      `-o output.geojson format=geojson`,
    { 'input.geojson': raw },
    (err, output) => (err ? reject(err) : resolve(output)),
  );
});

writeFileSync('public/countries.geojson', simplified);
const featureCount = JSON.parse(simplified).features.length;
console.log(`Saved ${featureCount} features to public/countries.geojson (${simplified.length} bytes)`);
