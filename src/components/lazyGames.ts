import { lazy } from 'react';

// Leaflet is a sizeable dependency — only load it for the game modes that need it. Hoisted here
// (rather than each caller defining its own lazy()) so App.tsx's practice mode and
// DailyChallenge.tsx share one lazy component identity/Suspense cache instead of each mounting
// its own, which would otherwise show independent loading states for what's really one component.
export const MapGame = lazy(() => import('./MapGame'));
export const SilhouetteGame = lazy(() => import('./SilhouetteGame'));
