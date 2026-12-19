import type { EnrichedCountry } from '../types/country';

// countriesEnriched.json (~373KB) is only needed for Trivia questions and the Daily's "Did you
// know?" fact, so it's loaded on demand instead of bundled into the main chunk. Cached after the
// first call — shared across both call sites so a session that uses both only fetches it once.
let enrichedByCca2Promise: Promise<Map<string, EnrichedCountry>> | null = null;

export function loadEnrichedByCca2(): Promise<Map<string, EnrichedCountry>> {
  if (!enrichedByCca2Promise) {
    enrichedByCca2Promise = import('../data/countriesEnriched.json').then(
      mod => new Map((mod.default as unknown as EnrichedCountry[]).map(c => [c.cca2, c]))
    );
  }
  return enrichedByCca2Promise;
}
