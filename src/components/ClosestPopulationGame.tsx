import { useState } from 'react';
import type { Country } from '../types/country';
import countriesData from '../data/countries.json';
import { getFlagUrl } from '../helpers/countryHelpers';
import { formatPop } from '../helpers/countryCompare';
import { scorePopulationPick, type RoundResult } from '../helpers/dailyChallenge';

const ALL_COUNTRIES = countriesData as unknown as Country[];
const BY_CCA2 = new Map(ALL_COUNTRIES.map((c) => [c.cca2, c]));

export interface PopulationRoundData {
  options: string[]; // 5 cca2 codes
  closestCca2: string;
  secondClosestCca2: string;
}

export interface PopulationResult {
  pick: string;
  result: RoundResult;
}

interface Props extends PopulationRoundData {
  country: Country;
  currentRound: number;
  totalRounds: number;
  onResult: (result: PopulationResult) => void;
}

export default function ClosestPopulationGame({ country, options, closestCca2, secondClosestCca2, currentRound, totalRounds, onResult }: Props) {
  const [pick, setPick] = useState<string | null>(null);
  const progress = ((currentRound + 1) / totalRounds) * 100;
  const done = pick !== null;
  const result = done ? scorePopulationPick(pick, closestCca2, secondClosestCca2) : null;

  function handlePick(code: string) {
    if (done) return;
    setPick(code);
  }

  const optionCountries = options.map((code) => BY_CCA2.get(code)!);
  const revealRows = done
    ? [...optionCountries, country].sort((a, b) => a.population - b.population)
    : [];

  const resultText = result === 'perfect'
    ? `Perfect! ${BY_CCA2.get(closestCca2)?.name.common} was the closest.`
    : result === 'partial'
      ? `Partial — ${BY_CCA2.get(secondClosestCca2)?.name.common} was second closest; ${BY_CCA2.get(closestCca2)?.name.common} was closest.`
      : `Miss — ${BY_CCA2.get(closestCca2)?.name.common} was closest.`;

  return (
    <div className="card">
      <div className="progress-header">
        <span className="round-label">Round {currentRound + 1} of {totalRounds} — Closest Population</span>
      </div>
      <div className="progress-bar-track">
        <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
      </div>
      <p className="map-question">
        Which of these has a population closest to <strong>{country.name.common}</strong>'s ({formatPop(country.population)})?
      </p>

      {!done && (
        <div className="pop-pick-list">
          {optionCountries.map((opt) => (
            <button key={opt.cca2} className="pop-pick-btn" onClick={() => handlePick(opt.cca2)}>
              <img src={getFlagUrl(opt.cca2)} alt="" className="pop-pick-flag" />
              <span className="pop-pick-name">{opt.name.common}</span>
            </button>
          ))}
        </div>
      )}

      {done && (
        <>
          <p className="neighbor-result-summary">{resultText}</p>
          <div className="pop-reveal-list">
            {revealRows.map((c) => {
              const isTarget = c.cca2 === country.cca2;
              const isClosest = c.cca2 === closestCca2;
              const isPick = c.cca2 === pick;
              const rowClass = isTarget
                ? 'pop-row-target'
                : isClosest
                  ? 'pop-row-correct'
                  : isPick
                    ? 'pop-row-wrong-pick'
                    : '';
              return (
                <div key={c.cca2} className={`pop-reveal-row${rowClass ? ` ${rowClass}` : ''}`}>
                  <img src={getFlagUrl(c.cca2)} alt="" className="pop-pick-flag" />
                  <span className="pop-reveal-name">
                    {c.name.common}
                    {isTarget && <span className="pop-reveal-tag">Today</span>}
                    {isClosest && !isTarget && <span className="pop-reveal-tag">Closest</span>}
                    {isPick && <span className="pop-reveal-tag">Your pick</span>}
                  </span>
                  <span className="pop-reveal-pop">{formatPop(c.population)}</span>
                </div>
              );
            })}
          </div>
          <button
            className="start-btn"
            onClick={() => onResult({ pick: pick!, result: result! })}
          >
            Continue
          </button>
        </>
      )}
    </div>
  );
}
