// Shared by fetch-geojson.js (the generation pipeline) and any one-off patch of the committed
// public/countries.geojson: strips specific countries' bundled remote overseas territories out of
// their geometry.
//
// Natural Earth's admin_0 dataset represents some countries as a single MultiPolygon feature that
// includes both their mainland AND a geographically remote overseas territory/department — e.g.
// France's "FR" feature includes French Guiana (South America, ~7000km from mainland France) and
// Guadeloupe/Martinique/Réunion/Mayotte; Netherlands' "NL" feature includes Aruba/Curaçao/Sint
// Maarten (Caribbean, ~7800km from the Dutch mainland). Rendered on a map about a neighboring
// European country, that reads as a confusing, unexplained dot on a different continent.
//
// This is deliberately a short, curated list, not a blanket "drop every geometrically distant
// part" rule: most "far from the main landmass" parts across the full dataset are legitimate
// pieces of a large or archipelagic country (Indonesia's outer islands, Japan's Okinawa, Canada's
// arctic islands, Alaska/Hawaii, Russia's Far East...), and would be wrongly chopped up by a
// distance-only heuristic. Spain's Canary Islands, Portugal's Azores/Madeira, and Norway's
// Svalbard are similarly "far" by distance but are normal, expected parts of those countries'
// shape on any map — left untouched on purpose.
export const OVERSEAS_TERRITORY_CCA2 = new Set(['FR', 'NL']);

// Generous enough to never touch a country's near-shore islands (France's Corsica, ~170km from
// the mainland, is well under this) while safely catching every actual overseas department/
// territory in the two excepted countries (all several thousand km away).
const FAR_THRESHOLD_KM = 1500;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineKm(a, b) {
  const R = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function ringCentroid(ring) {
  let lon = 0;
  let lat = 0;
  for (const [pLon, pLat] of ring) {
    lon += pLon;
    lat += pLat;
  }
  return [lon / ring.length, lat / ring.length];
}

function isoA2(feature) {
  const iso = feature.properties?.ISO_A2;
  return !iso || iso.length !== 2 ? (feature.properties?.ISO_A2_EH ?? '') : iso;
}

// Drops every part of an excepted country's MultiPolygon that sits more than FAR_THRESHOLD_KM
// from its largest (mainland) part. No-op for every other country, and for any feature that isn't
// a MultiPolygon.
export function trimOverseasTerritories(features) {
  return features.map((feature) => {
    if (!OVERSEAS_TERRITORY_CCA2.has(isoA2(feature))) return feature;
    const geom = feature.geometry;
    if (geom.type !== 'MultiPolygon' || geom.coordinates.length < 2) return feature;

    const parts = geom.coordinates;
    let mainIdx = 0;
    for (let i = 1; i < parts.length; i++) {
      if (parts[i][0].length > parts[mainIdx][0].length) mainIdx = i;
    }
    const mainCentroid = ringCentroid(parts[mainIdx][0]);
    const kept = parts.filter((part) => haversineKm(mainCentroid, ringCentroid(part[0])) <= FAR_THRESHOLD_KM);

    return { ...feature, geometry: { ...geom, coordinates: kept } };
  });
}
