import { useState, useMemo } from 'react';
import type { Country } from '../types/country';
import { shuffle, getFlagUrl } from '../helpers/countryHelpers';
import { useNextStep } from '../hooks/useNextStep';
import countriesData from '../data/countries.json';
import NextControls from './NextControls';

const FALLBACK = countriesData as unknown as Country[];

interface Props {
  country: Country;
  pool: Country[];
  currentRound: number;
  totalRounds: number;
  onGuess: (selected: Country) => void;
  onGiveUp?: () => void;
  // Daily-mode-only props (unused by practice mode, which keeps its unseeded single-pick behavior):
  targetGrid?: string[]; // precomputed cca2 codes for the 9 grid cells, seeded by the caller
  maxPicks?: number; // default 1 (practice); daily allows a 2nd pick after a wrong first guess
  onDailyResult?: (result: { picks: Country[] }) => void; // fires instead of onGuess when maxPicks > 1
}

export default function FlagGridGame({ country, pool, currentRound, totalRounds, onGuess, onGiveUp, targetGrid, maxPicks = 1, onDailyResult }: Props) {
  const [picks, setPicks] = useState<Country[]>([]);
  const { autoNext, toggle, nextAction, schedule } = useNextStep();
  const progress = ((currentRound + 1) / totalRounds) * 100;

  const byCca2 = useMemo(() => new Map([...FALLBACK, ...pool].map(c => [c.cca2, c])), [pool]);

  const grid = useMemo(() => {
    if (targetGrid) return targetGrid.map(cca2 => byCca2.get(cca2)).filter((c): c is Country => !!c);
    const source = pool.length >= 9 ? pool : FALLBACK;
    const distractors = shuffle(source.filter(c => c.cca2 !== country.cca2)).slice(0, 8);
    return shuffle([country, ...distractors]);
  }, [country, pool, targetGrid, byCca2]);

  const tried = new Set(picks.map(p => p.cca2));
  const done = picks.length > 0 && (picks[picks.length - 1].cca2 === country.cca2 || picks.length >= maxPicks);

  function handleClick(opt: Country) {
    if (done || tried.has(opt.cca2)) return;
    const nextPicks = [...picks, opt];
    setPicks(nextPicks);
    const isDone = opt.cca2 === country.cca2 || nextPicks.length >= maxPicks;
    if (isDone) {
      schedule(1000, () => {
        if (onDailyResult) onDailyResult({ picks: nextPicks });
        else onGuess(nextPicks[nextPicks.length - 1]);
      });
    }
  }

  function cellClass(opt: Country) {
    const wasWrongPick = tried.has(opt.cca2) && opt.cca2 !== country.cca2;
    if (done) {
      if (opt.cca2 === country.cca2) return 'grid-flag-cell reveal-correct';
      if (wasWrongPick) return 'grid-flag-cell reveal-incorrect';
      return 'grid-flag-cell dimmed';
    }
    return wasWrongPick ? 'grid-flag-cell reveal-incorrect' : 'grid-flag-cell';
  }

  // Positional label, not the country name — naming it would give the answer away.
  function cellLabel(opt: Country, i: number): string {
    const base = `Option ${i + 1}`;
    const wasWrongPick = tried.has(opt.cca2) && opt.cca2 !== country.cca2;
    if (done && opt.cca2 === country.cca2) return `${base}, correct answer`;
    if (wasWrongPick) return `${base}, your incorrect guess`;
    return base;
  }

  return (
    <div className="card flag-grid-card">
      <div className="progress-header">
        <span className="round-label">Round {currentRound + 1} of {totalRounds}</span>
        {onGiveUp && <button className="give-up-btn" onClick={onGiveUp}>Give up</button>}
      </div>
      <div className="progress-bar-track">
        <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
      </div>
      <p className="map-question">
        Find the flag of <strong>{country.name.common}</strong>
      </p>
      <div className="flag-grid-9">
        {grid.map((opt, i) => (
          <button
            key={opt.cca2}
            className={cellClass(opt)}
            onClick={() => handleClick(opt)}
            disabled={done || tried.has(opt.cca2)}
            aria-label={cellLabel(opt, i)}
          >
            <img src={getFlagUrl(opt.cca2)} alt="" className="grid-flag-img" />
          </button>
        ))}
      </div>
      <NextControls nextAction={nextAction} autoNext={autoNext} toggle={toggle} />
    </div>
  );
}
