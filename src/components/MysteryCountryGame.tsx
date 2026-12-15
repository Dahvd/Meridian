import { useEffect, useRef, useState } from 'react';
import { MapContainer, GeoJSON } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Country } from '../types/country';
import { getFlagUrl } from '../helpers/countryHelpers';
import { buildRow, cluesFor, formatArea, formatPop, getHemisphere, tileColor, type Dir, type GuessRow } from '../helpers/countryCompare';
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

interface Tile { bg: string; text: string; dir?: Dir }

// Shared by both a guess row (comparison-colored tiles) and the final answer row (all green) —
// keeps the two visually identical instead of two near-duplicate blocks of JSX.
// flag is 'mystery' for the target's own row (whether that's a correct final guess or the
// appended answer row) — round 2 asks the player to pick this country's flag out of a grid, so
// its real flag must never appear here, in either outcome. Wrong guesses still show their own
// (non-target) flag normally, since that's not a spoiler.
// official (only ever set on the target's own row) folds the official name into that same line
// instead of repeating the country name a second time in a separate block below the table.
function StatRow({ flag, name, official, tiles }: { flag: string | 'mystery'; name: string; official?: string; tiles: Tile[] }) {
  return (
    <div className="prog-row">
      <span className="prog-country-name">
        {flag === 'mystery'
          ? <span className="prog-flag-mystery" aria-hidden="true">?</span>
          : <img src={getFlagUrl(flag)} alt="" className="prog-flag" />}
        {official ? (
          <span className="prog-country-text">
            <span>{name}</span>
            <span className="prog-country-official">{official}</span>
          </span>
        ) : (
          <span>{name}</span>
        )}
      </span>
      {tiles.map((t, i) => (
        <div key={i} className="prog-tile" style={{ background: t.bg }}>
          {t.dir && <Arrow dir={t.dir} />}
          {t.text && <span className="prog-tile-text">{t.text}</span>}
        </div>
      ))}
    </div>
  );
}

function officialNameIfDifferent(country: Country): string | undefined {
  return country.name.official !== country.name.common ? country.name.official : undefined;
}

function tilesForRow(row: GuessRow): Tile[] {
  return [
    { bg: tileColor('exact', row.regionMatch), text: row.country.region },
    { bg: tileColor('exact', row.hemisphereMatch), text: row.hemisphere === 'N' ? 'Northern' : row.hemisphere === 'S' ? 'Southern' : '?' },
    { bg: tileColor(row.popClose, row.popDir === 'match'), text: formatPop(row.country.population), dir: row.popDir },
    { bg: tileColor(row.areaClose, row.areaDir === 'match'), text: row.country.area ? formatArea(row.country.area) : '', dir: row.areaDir },
    { bg: tileColor(row.bordersClose, row.bordersDir === 'match'), text: `${row.country.borders.length}`, dir: row.bordersDir },
  ];
}

// The reveal's own row, shown however the round ends — always correct, so every tile is green.
function tilesForAnswer(country: Country): Tile[] {
  const hemi = getHemisphere(country);
  return [
    { bg: 'var(--correct)', text: country.region },
    { bg: 'var(--correct)', text: hemi === 'N' ? 'Northern' : hemi === 'S' ? 'Southern' : '?' },
    { bg: 'var(--correct)', text: formatPop(country.population) },
    { bg: 'var(--correct)', text: country.area ? formatArea(country.area) : '?' },
    { bg: 'var(--correct)', text: `${country.borders.length}` },
  ];
}

const STYLE_SILHOUETTE: L.PathOptions = { fillColor: '#1c1917', fillOpacity: 1, color: '#1c1917', weight: 1 };
// A single clue — the capital's first letter — unlocks after guess 3, out of ROUND1_MAX_GUESSES
// total. No cascading ladder like practice mode's Countryle: with this few guesses, one well-timed
// hint is enough, and a "Region" clue would be redundant with the grid's own region tile anyway.
const CLUE_AFTER_GUESS = 3;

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
  const capitalClue = cluesFor(country).find((clue) => clue.label === 'Capital starts with');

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

  const done = finalResult !== null;
  const clueUnlocked = rows.length >= CLUE_AFTER_GUESS;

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
      {!done && <p className="map-question">Try to guess in {ROUND1_MAX_GUESSES} or less!</p>}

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
            const isTarget = row.country.cca2 === country.cca2;
            return (
              <StatRow
                key={i}
                flag={isTarget ? 'mystery' : row.country.cca2}
                name={row.country.name.common}
                official={isTarget ? officialNameIfDifferent(row.country) : undefined}
                tiles={tilesForRow(row)}
              />
            );
          })}
          {finalResult === 'X' && (
            <>
              <div className="prog-divider" />
              <p className="prog-answer-label">Not solved — here's the answer</p>
              <StatRow flag="mystery" name={country.name.common} official={officialNameIfDifferent(country)} tiles={tilesForAnswer(country)} />
            </>
          )}
        </div>
      </div>

      {done ? (
        <button
          className="start-btn"
          style={{ marginTop: 16 }}
          onClick={() => onResult({ guessCount: finalResult!, guesses: rows.map((r) => r.country.cca2) })}
        >
          Continue
        </button>
      ) : (
        <>
          {clueUnlocked && capitalClue && (
            <div className="clues-unlocked">
              <div className="clue-row">
                <span className="clue-label">{capitalClue.label}</span>
                <span className="clue-value">{capitalClue.value}</span>
              </div>
            </div>
          )}
          <SearchInput key={rows.length} correctCountry={country} onGuess={handleSearch} showReveal={false} delay={0} exclude={guessedCodes} />
          <p className="prog-guesses-left">
            {!clueUnlocked
              ? `Clue in ${CLUE_AFTER_GUESS - rows.length} guess${CLUE_AFTER_GUESS - rows.length !== 1 ? 'es' : ''}`
              : `${rows.length} of ${ROUND1_MAX_GUESSES} guesses used`}
          </p>
        </>
      )}
    </div>
  );
}
