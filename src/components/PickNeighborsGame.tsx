import { useEffect, useMemo, useState } from 'react';
import { MapContainer, GeoJSON } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Country } from '../types/country';
import countriesData from '../data/countries.json';
import {
  getISO,
  STYLE_TARGET,
  STYLE_CORRECT_PICK,
  STYLE_INCORRECT,
  STYLE_DIMMED,
  STYLE_MISSED,
  type GeoFeature,
} from '../helpers/mapStyles';
import { scoreNeighborPicks, type RoundResult } from '../helpers/dailyChallenge';

const ALL_COUNTRIES = countriesData as unknown as Country[];
const BY_CCA2 = new Map(ALL_COUNTRIES.map((c) => [c.cca2, c]));

export interface NeighborRoundData {
  options: string[]; // 6 cca2 codes
  correctOptions: string[]; // subset of options that should be picked
  isIslandFallback: boolean;
}

export interface PickNeighborsResult {
  picks: string[];
  result: RoundResult;
}

interface Props extends NeighborRoundData {
  country: Country;
  currentRound: number;
  totalRounds: number;
  onResult: (result: PickNeighborsResult) => void;
}

// Picks the ring with the most points as a cheap proxy for "the mainland" — exact area would be
// more precise, but point count is enough to separate a country's main landmass from a sliver of
// an overseas territory, which is all this is used for (see revealBounds below).
function largestPolygonPart(geometry: GeoJSON.Geometry): GeoJSON.Polygon['coordinates'] | null {
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates
    : [];
  if (parts.length === 0) return null;
  return parts.reduce((best, part) => (part[0].length > best[0].length ? part : best));
}

function revealStyle(iso: string, targetCca2: string, correctSet: Set<string>, pickSet: Set<string>): L.PathOptions {
  if (iso === targetCca2) return STYLE_TARGET;
  const isOption = correctSet.has(iso) || pickSet.has(iso);
  if (!isOption) return STYLE_DIMMED;
  const wasPicked = pickSet.has(iso);
  const isCorrect = correctSet.has(iso);
  if (isCorrect && wasPicked) return STYLE_CORRECT_PICK;
  if (isCorrect && !wasPicked) return STYLE_MISSED;
  return STYLE_INCORRECT; // picked, not actually correct
}

export default function PickNeighborsGame({ country, options, correctOptions, isIslandFallback, currentRound, totalRounds, onResult }: Props) {
  const [picks, setPicks] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<RoundResult | null>(null);
  const [geoData, setGeoData] = useState<GeoJSON.FeatureCollection | null>(null);
  const progress = ((currentRound + 1) / totalRounds) * 100;
  const done = result !== null;
  const correctSet = new Set(correctOptions);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}countries.geojson`).then((r) => r.json()).then(setGeoData);
  }, []);

  // Computed from the real shapes so the map mounts already framed on the target + its options —
  // passed as MapContainer's `bounds` (its initial view), not fitBounds-after-mount, so there's no
  // zoomed-out-world-then-jump-in flash.
  //
  // Framed on each feature's largest part only: a handful of countries (France, Netherlands, UK,
  // Russia, USA, Denmark...) bundle a far-flung overseas territory into the same geojson feature
  // as their mainland (e.g. France's single "FR" shape includes French Guiana, in South America,
  // and Guadeloupe/Martinique/Réunion/Mayotte). Framing on the *whole* geometry would blow the
  // bounds out to span from Europe to South America whenever one of those is an option, leaving
  // every actually-relevant country squeezed into a corner. The full shape still renders (and is
  // still correctly colored/labeled if a player pans out to it) — only the initial framing ignores
  // the parts smaller than the mainland.
  const revealBounds = useMemo(() => {
    if (!geoData) return null;
    const relevant = new Set([country.cca2, ...options]);
    const features = geoData.features.filter((f) => relevant.has(getISO(f as GeoFeature)));
    if (features.length === 0) return null;
    let bounds: L.LatLngBounds | null = null;
    for (const feature of features) {
      const mainPart = largestPolygonPart(feature.geometry);
      if (!mainPart) continue;
      const partBounds = L.geoJSON({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: mainPart },
      } as GeoJSON.Feature).getBounds();
      bounds = bounds ? bounds.extend(partBounds) : partBounds;
    }
    return bounds?.pad(0.4) ?? null;
  }, [geoData, country.cca2, options]);

  function togglePick(code: string) {
    if (done) return;
    setPicks((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  function handleDone() {
    if (done) return;
    const pickList = [...picks];
    setResult(scoreNeighborPicks(pickList, correctOptions));
  }

  // Every country gets a hover label, not just the target + 6 options — binding ~240 lightweight
  // tooltips costs nothing, and it satisfies the curious without cluttering the map with permanent text.
  function labelRevealFeature(feature: GeoFeature, layer: L.Layer) {
    const iso = getISO(feature);
    const name = BY_CCA2.get(iso)?.name.common ?? feature.properties?.NAME;
    if (!name) return;
    (layer as L.Path).bindTooltip(name, { className: 'map-tooltip', sticky: true });
  }

  const correctPickCount = [...picks].filter((p) => correctSet.has(p)).length;
  const wrongPickCount = picks.size - correctPickCount;
  const missedCount = correctOptions.filter((c) => !picks.has(c)).length;

  const questionText = isIslandFallback
    ? `${country.name.common} has no land borders. Which of these are in the same region (${country.region})? Select all that apply.`
    : `Which of these border ${country.name.common}? Select all that apply.`;

  return (
    <div className="card">
      <div className="progress-header">
        <span className="round-label">Round {currentRound + 1} of {totalRounds} — Pick Its Neighbors</span>
      </div>
      <div className="progress-bar-track">
        <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
      </div>
      <p className="map-question">{questionText}</p>

      {!done && (
        <>
          <div className="neighbor-grid">
            {options.map((code) => {
              const c = BY_CCA2.get(code);
              return (
                <button
                  key={code}
                  className={`neighbor-option-btn${picks.has(code) ? ' active' : ''}`}
                  onClick={() => togglePick(code)}
                >
                  {c?.name.common ?? code}
                </button>
              );
            })}
          </div>
          <button className="start-btn" onClick={handleDone}>Done</button>
        </>
      )}

      {done && (
        <>
          <p className="neighbor-result-summary">
            You picked {picks.size} of 6 — <span className="result-correct">{correctPickCount} correct</span>
            {wrongPickCount > 0 && <>, <span className="result-wrong">{wrongPickCount} wrong</span></>}
            {missedCount > 0 && <>, <span className="result-missed">{missedCount} missed</span></>}
          </p>
          <div className="neighbor-grid">
            {options.map((code) => {
              const c = BY_CCA2.get(code);
              const isPicked = picks.has(code);
              const isCorrect = correctSet.has(code);
              const resultClass = isCorrect && isPicked
                ? 'result-pick-correct'
                : isCorrect && !isPicked
                  ? 'result-pick-missed'
                  : !isCorrect && isPicked
                    ? 'result-pick-wrong'
                    : '';
              return (
                <div key={code} className={`neighbor-option-btn${resultClass ? ` ${resultClass}` : ''}`}>
                  {c?.name.common ?? code}
                </div>
              );
            })}
          </div>
          <div className="map-wrap" style={{ marginBottom: 12 }}>
            {geoData && revealBounds && (
              <MapContainer
                bounds={revealBounds}
                zoomControl={true}
                scrollWheelZoom={true}
                dragging={true}
                doubleClickZoom={true}
                style={{ height: '100%', width: '100%', background: '#b8d4e8' }}
              >
                <GeoJSON
                  key={country.cca2}
                  data={geoData}
                  style={(feature) => revealStyle(getISO(feature as GeoFeature), country.cca2, correctSet, picks)}
                  onEachFeature={(feature, layer) => labelRevealFeature(feature as GeoFeature, layer)}
                />
              </MapContainer>
            )}
          </div>
          <div className="neighbor-legend">
            <span className="legend-item"><span className="legend-dot legend-dot-target" /> {country.name.common} (target)</span>
            <span className="legend-item"><span className="legend-dot" style={{ background: '#4ade80' }} /> Correct pick</span>
            <span className="legend-item"><span className="legend-dot" style={{ background: '#2563eb' }} /> Missed</span>
            <span className="legend-item"><span className="legend-dot" style={{ background: '#991b1b' }} /> Wrong pick</span>
          </div>
          <button
            className="start-btn"
            onClick={() => onResult({ picks: [...picks], result: result! })}
          >
            Continue
          </button>
        </>
      )}
    </div>
  );
}
