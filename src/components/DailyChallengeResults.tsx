import { useEffect, useState } from 'react';
import type { Country, EnrichedCountry, FactbookFacts } from '../types/country';
import { getFlagUrl } from '../helpers/countryHelpers';
import { buildShareText, seedFor, ROUND1_MAX_GUESSES, type DailyRunState, type StreakState, type RoundResult } from '../helpers/dailyChallenge';

const ROUND_LABELS = ['Mystery Country', 'Flag Grid', 'Pick Its Neighbors', 'Closest Population'];
const RESULT_EMOJI: Record<RoundResult, string> = { perfect: '🟩', partial: '🟨', miss: '🟥' };

const FACT_LABELS: Record<keyof FactbookFacts, string> = {
  highestPoint: 'Highest point',
  lowestPoint: 'Lowest point',
  climate: 'Climate',
  coastline: 'Coastline',
  nationalSymbols: 'National symbol',
  independenceDate: 'Independence',
  terrain: 'Terrain',
};

// countriesEnriched.json is only needed here for the "Did you know?" fact — load it on demand
// rather than bundling it into every screen, same pattern as questionGenerators.ts.
let enrichedByCca2Promise: Promise<Map<string, EnrichedCountry>> | null = null;
function loadEnrichedByCca2(): Promise<Map<string, EnrichedCountry>> {
  if (!enrichedByCca2Promise) {
    enrichedByCca2Promise = import('../data/countriesEnriched.json').then(
      (mod) => new Map((mod.default as unknown as EnrichedCountry[]).map((c) => [c.cca2, c])),
    );
  }
  return enrichedByCca2Promise;
}

function timeUntilNextLocalMidnight(): string {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const ms = nextMidnight.getTime() - now.getTime();
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  return `${hours}h ${minutes}m`;
}

function pickFact(country: EnrichedCountry, puzzleNo: number): { label: string; value: string } | null {
  const entries = Object.entries(country.facts ?? {}).filter(([, v]) => !!v) as [keyof FactbookFacts, string][];
  if (entries.length === 0) return null;
  const [key, value] = entries[seedFor(puzzleNo, 'fact') % entries.length];
  return { label: FACT_LABELS[key], value };
}

interface Props {
  run: DailyRunState;
  streak: StreakState;
  country: Country;
  onClose: () => void;
  resetDaily: () => void;
}

export default function DailyChallengeResults({ run, streak, country, onClose, resetDaily }: Props) {
  const [fact, setFact] = useState<{ label: string; value: string } | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'fallback'>('idle');

  useEffect(() => {
    let cancelled = false;
    loadEnrichedByCca2().then((byCca2) => {
      const enriched = byCca2.get(country.cca2);
      if (!cancelled && enriched) setFact(pickFact(enriched, run.puzzleNo));
    });
    return () => {
      cancelled = true;
    };
  }, [country.cca2, run.puzzleNo]);

  const shareText = buildShareText(run, streak);

  async function handleShare() {
    if (navigator.share) {
      try {
        await navigator.share({ text: shareText });
        return;
      } catch {
        // User cancelled the native share sheet, or it's unsupported here — fall through to copy.
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      setCopyState('fallback');
    }
  }

  return (
    <div className="card">
      <button className="back-home-btn" onClick={onClose}>⌂</button>
      <h1 className="home-title">Meridian Daily #{run.puzzleNo}</h1>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '16px 0' }}>
        <img src={getFlagUrl(country.cca2)} alt="" style={{ width: 48, height: 'auto' }} />
        <div>
          <p style={{ fontWeight: 600, fontSize: '1.1em' }}>{country.name.common}</p>
          {fact && <p className="config-game-desc">{fact.label}: {fact.value}</p>}
        </div>
      </div>

      <p style={{ fontSize: '1.4em', letterSpacing: '0.1em' }}>
        {run.rounds.map((r, i) =>
          r.round === 1 ? (
            <span key={i} title={ROUND_LABELS[0]}>🧭 {r.result}/{ROUND1_MAX_GUESSES}{' '}</span>
          ) : (
            <span key={i} title={ROUND_LABELS[r.round - 1]}>{RESULT_EMOJI[r.result]}</span>
          ),
        )}
      </p>

      <ul style={{ listStyle: 'none', padding: 0 }}>
        {run.rounds.map((r, i) => (
          <li key={i} className="round-label-sm" style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
            <span>{ROUND_LABELS[r.round - 1]}</span>
            <span>{r.round === 1 ? `${r.result}/${ROUND1_MAX_GUESSES}` : RESULT_EMOJI[r.result]}</span>
          </li>
        ))}
      </ul>

      <p className="round-label-sm">🔥 Streak: {streak.current} (best {streak.best})</p>
      <p className="config-game-desc">Come back tomorrow — next puzzle in {timeUntilNextLocalMidnight()}.</p>

      <button className="start-btn" onClick={handleShare}>
        {copyState === 'copied' ? 'Copied!' : 'Copy Result'}
      </button>
      {copyState === 'fallback' && (
        <textarea readOnly value={shareText} onFocus={(e) => e.currentTarget.select()} style={{ width: '100%', marginTop: 8 }} rows={5} />
      )}

      <button className="back-btn" style={{ marginTop: 16 }} onClick={onClose}>Main Menu</button>
      {import.meta.env.DEV && (
        <button className="back-btn" style={{ marginTop: 16 }} onClick={resetDaily}>Reset daily data (dev)</button>
      )}
    </div>
  );
}
