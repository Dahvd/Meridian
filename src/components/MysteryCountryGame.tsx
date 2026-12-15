import { useEffect, useRef, useState } from 'react';
import { MapContainer, GeoJSON } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Country } from '../types/country';
import { getFlagUrl } from '../helpers/countryHelpers';
import { buildRow, cluesFor, formatArea, formatPop, tileColor, type Dir, type GuessRow } from '../helpers/countryCompare';
import { ROUND1_MAX_GUESSES } from '../helpers/dailyChallenge';
import SearchInput from './SearchInput';

type GeoFeature = GeoJSON.Feature<GeoJSON.Geometry, { ISO_A2: string; ISO_A2_EH: string }>;

function getISO(f: GeoFeature) {
  const iso = f.properties?.ISO_A2;
  return !iso || iso === '-99' ? (f.properties?.ISO_A2_EH ?? '') : iso;
}

function Arrow({ dir }: { dir: Dir }) {
  if (dir === 'match') return null;
  return <span className="prog-arrow">{dir === 'higher' ? '↑' : '↓'}</span>;
}

const STYLE_SILHOUETTE: L.PathOptions = { fillColor: '#1c1917', fillOpacity: 1, color: '#1c1917', weight: 1 };
// A clue unlocks after every guess (not every 3rd, like practice mode's Countryle) — only
// ROUND1_MAX_GUESSES guesses total here. "Region" is dropped: the comparison grid already shows
// it directly (in green) the moment a guess's region matches, so a separate clue would be redundant.
const DAILY_CLUES_EVERY = 1;

export interface MysteryCountryResult {
  guessCount: number | 'X';
  guesses: string[]; // cca2, in order
}

interface Props {
  country: Country; // today's target
  currentRound: number;
  totalRounds: number;
  onResult: (result: MysteryCountryResult) => void;
}

export default function MysteryCountryGame({ country, currentRound, totalRounds, onResult }: Props) {
  const [geoData, setGeoData] = useState<GeoJSON.FeatureCollection | null>(null);
  const [rows, setRows] = useState<GuessRow[]>([]);
  const [guessedCodes, setGuessedCodes] = useState<Set<string>>(new Set());
  const [finalResult, setFinalResult] = useState<number | 'X' | null>(null);
  const guessesRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const progress = ((currentRound + 1) / totalRounds) * 100;
  const allClues = cluesFor(country).filter((clue) => clue.label !== 'Region');

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}countries.geojson`).then((r) => r.json()).then(setGeoData);
  }, []);

  useEffect(() => {
    if (guessesRef.current) guessesRef.current.scrollTop = guessesRef.current.scrollHeight;
  }, [rows]);

  useEffect(() => {
    if (!geoData || !mapRef.current) return;
    const feature = geoData.features.find((f) => getISO(f as GeoFeature) === country.cca2);
    if (!feature) return;
    const layer = L.geoJSON(feature as GeoJSON.GeoJsonObject);
    mapRef.current.fitBounds(layer.getBounds().pad(0.3));
  }, [geoData, country.cca2]);

  const unlockedClues = allClues.slice(0, Math.floor(rows.length / DAILY_CLUES_EVERY));
  const nextClueIn = rows.length === 0 ? DAILY_CLUES_EVERY : DAILY_CLUES_EVERY - (rows.length % DAILY_CLUES_EVERY);
  const moreCluesAvailable = unlockedClues.length < allClues.length;
  const done = finalResult !== null;

  function handleSearch(picked: Country) {
    if (done) return;
    const row = buildRow(picked, country);
    const nextRows = [...rows, row];
    setRows(nextRows);
    setGuessedCodes((prev) => new Set(prev).add(picked.cca2));
    if (picked.cca2 === country.cca2) {
      setFinalResult(nextRows.length);
    } else if (nextRows.length >= ROUND1_MAX_GUESSES) {
      setFinalResult('X');
    }
  }

  function handleDontKnow() {
    if (!done) setFinalResult('X');
  }

  // Only render the target country's own outline — no tiles, no other shapes, no location/scale cue.
  const targetData = geoData
    ? { ...geoData, features: geoData.features.filter((f) => getISO(f as GeoFeature) === country.cca2) }
    : null;

  return (
    <div className="card">
      <div className="progress-header">
        <span className="round-label">Round {currentRound + 1} of {totalRounds} — Mystery Country</span>
        {!done && <button className="give-up-btn" onClick={handleDontKnow}>I don't know</button>}
      </div>
      <div className="progress-bar-track">
        <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
      </div>

      <div className="map-wrap" style={{ marginBottom: 20 }}>
        <MapContainer
          ref={mapRef}
          center={[20, 10]}
          zoom={2}
          zoomControl={false}
          scrollWheelZoom={false}
          dragging={false}
          doubleClickZoom={false}
          style={{ height: '100%', width: '100%', background: '#e8e0d0' }}
        >
          {targetData && <GeoJSON key={country.cca2} data={targetData} style={() => STYLE_SILHOUETTE} />}
        </MapContainer>
      </div>

      <div className="prog-table">
        <div className="prog-header-row">
          <span className="prog-col-name" />
          <span className="prog-col-label">Region</span>
          <span className="prog-col-label">Hemi</span>
          <span className="prog-col-label">Pop</span>
          <span className="prog-col-label">Area</span>
          <span className="prog-col-label">Borders</span>
        </div>

        <div className="prog-guesses" ref={guessesRef}>
          {rows.map((row, i) => {
            const regionBg = tileColor('exact', row.regionMatch);
            const hemiBg = tileColor('exact', row.hemisphereMatch);
            const popBg = tileColor(row.popClose, row.popDir === 'match');
            const areaBg = tileColor(row.areaClose, row.areaDir === 'match');
            const bordersBg = tileColor(row.bordersClose, row.bordersDir === 'match');
            return (
              <div key={i} className="prog-row">
                <span className="prog-country-name">
                  <img src={getFlagUrl(row.country.cca2)} alt="" className="prog-flag" />
                  <span>{row.country.name.common}</span>
                </span>
                <div className="prog-tile" style={{ background: regionBg }}>
                  <span className="prog-tile-text">{row.country.region}</span>
                </div>
                <div className="prog-tile" style={{ background: hemiBg }}>
                  <span className="prog-tile-text">{row.hemisphere === 'N' ? 'Northern' : row.hemisphere === 'S' ? 'Southern' : '?'}</span>
                </div>
                <div className="prog-tile" style={{ background: popBg }}>
                  <Arrow dir={row.popDir} />
                  <span className="prog-tile-text">{formatPop(row.country.population)}</span>
                </div>
                <div className="prog-tile" style={{ background: areaBg }}>
                  <Arrow dir={row.areaDir} />
                  {row.country.area ? <span className="prog-tile-text">{formatArea(row.country.area)}</span> : null}
                </div>
                <div className="prog-tile" style={{ background: bordersBg }}>
                  <Arrow dir={row.bordersDir} />
                  <span className="prog-tile-text">{row.country.borders.length}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {done ? (
        <>
          <div className="prog-about">
            <div className="prog-about-header">
              {/* No flag here on purpose — round 2 asks the player to pick this country's flag
                  out of a grid, and showing it now would make that a memory check instead. */}
              <div className="prog-about-names">
                <p className="prog-about-country">{country.name.common}</p>
                {country.name.official !== country.name.common && (
                  <p className="prog-about-official">{country.name.official}</p>
                )}
              </div>
            </div>
          </div>
          <button
            className="start-btn"
            style={{ marginTop: 16 }}
            onClick={() => onResult({ guessCount: finalResult!, guesses: rows.map((r) => r.country.cca2) })}
          >
            Continue
          </button>
        </>
      ) : (
        <>
          {unlockedClues.length > 0 && (
            <div className="clues-unlocked">
              {unlockedClues.map((clue, i) => (
                <div key={i} className="clue-row">
                  <span className="clue-label">{clue.label}</span>
                  <span className="clue-value">{clue.value}</span>
                </div>
              ))}
            </div>
          )}
          <SearchInput key={rows.length} correctCountry={country} onGuess={handleSearch} showReveal={false} delay={0} exclude={guessedCodes} />
          <p className="prog-guesses-left">
            {moreCluesAvailable
              ? `Next clue in ${nextClueIn} guess${nextClueIn !== 1 ? 'es' : ''}`
              : `${rows.length} of ${ROUND1_MAX_GUESSES} guesses used`}
          </p>
        </>
      )}
    </div>
  );
}
