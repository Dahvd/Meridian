import { lazy, Suspense, useState } from 'react';
import { useFetchRandomizedCountries } from './hooks/useFetchRandomizedCountries';
import { useGameLogic } from './hooks/useGameLogic';
import { useDailyChallenge } from './hooks/useDailyChallenge';
import HomeScreen from './components/HomeScreen';
import FlagCard from './components/FlagCard';
import TriviaCard from './components/TriviaCard';
import FlagGridGame from './components/FlagGridGame';
import HigherOrLowerGame from './components/HigherOrLowerGame';
import OddOneOutGame from './components/OddOneOutGame';
import ProgressiveGame from './components/ProgressiveGame';
import Results from './components/Results';
import FeedbackWidget from './components/FeedbackWidget';
import { MapGame, SilhouetteGame } from './components/lazyGames';
import BackHomeButton from './components/BackHomeButton';
import GlobeSpinner from './components/GlobeSpinner';

// Pulls in dailyPoolMeta's pairwise border-distance table (~110KB gzipped, pool-only — see
// generateDailyPool.js) along with the rest of the Daily's own code, so only players who actually
// open it pay for that data instead of every visitor's initial load.
const DailyChallenge = lazy(() => import('./components/DailyChallenge'));

function GameLoading() {
  return (
    <div className="status-screen">
      <GlobeSpinner />
    </div>
  );
}

export default function App() {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // Separate from gameState: the daily is a sibling flow with its own sequencing (useDailyChallenge),
  // not another useGameLogic game type. Same pattern as feedbackOpen above.
  const [dailyOpen, setDailyOpen] = useState(false);
  // Lifted here (not called inside DailyChallenge) so the Home card's played/in-progress/streak
  // state and the actual game share one source of truth instead of two independent localStorage reads.
  const daily = useDailyChallenge();
  const { countries } = useFetchRandomizedCountries();
  const {
    gameState,
    gameType,
    difficulty,
    totalRounds,
    currentRound,
    options,
    guesses,
    endless,
    pool,
    currentCountry,
    currentFactQuestion,
    startError,
    startGame,
    handleGuess,
    handleTriviaGuess,
    playAgain,
    goHome,
    giveUp,
  } = useGameLogic(countries);

  return (
    <div className="app">
      {dailyOpen && (
        <Suspense fallback={<GameLoading />}>
          <DailyChallenge {...daily} onClose={() => setDailyOpen(false)} />
        </Suspense>
      )}

      {!dailyOpen && gameState === 'home' && (
        <HomeScreen
          onStart={startGame}
          onOpenDaily={() => setDailyOpen(true)}
          startError={startError}
          dailyPhase={daily.phase}
          dailyDateStr={daily.dateStr}
          dailyRun={daily.run}
          dailyStreak={daily.streak}
        />
      )}

      {!dailyOpen && gameState === 'playing' && currentCountry && (
        <div className="game-container">
          <BackHomeButton onClick={goHome} />
          {gameType === 'flag' && options.length > 0 && (
            <FlagCard
              key={currentRound}
              country={currentCountry}
              options={options}
              currentRound={currentRound}
              totalRounds={totalRounds}
              difficulty={difficulty}
              endless={endless}
              onGuess={handleGuess}
              onGiveUp={giveUp}
            />
          )}
          {gameType === 'trivia' && currentFactQuestion && (
            <TriviaCard
              key={currentRound}
              question={currentFactQuestion}
              currentRound={currentRound}
              totalRounds={totalRounds}
              difficulty={difficulty}
              endless={endless}
              onGuess={handleTriviaGuess}
              onGiveUp={giveUp}
            />
          )}
          {gameType === 'map' && (
            <Suspense fallback={<GameLoading />}>
              <MapGame
                country={currentCountry}
                currentRound={currentRound}
                totalRounds={totalRounds}
                difficulty={difficulty}
                onGuess={handleGuess}
                onGiveUp={giveUp}
              />
            </Suspense>
          )}
          {gameType === 'flag-grid' && (
            <FlagGridGame
              key={currentRound}
              country={currentCountry}
              pool={pool}
              currentRound={currentRound}
              totalRounds={totalRounds}
              onGuess={handleGuess}
              onGiveUp={giveUp}
            />
          )}
          {gameType === 'higher-or-lower' && (
            <HigherOrLowerGame
              key={currentRound}
              country={currentCountry}
              pool={pool}
              currentRound={currentRound}
              totalRounds={totalRounds}
              onGuess={handleGuess}
              onGiveUp={giveUp}
            />
          )}
          {gameType === 'silhouette' && (
            <Suspense fallback={<GameLoading />}>
              <SilhouetteGame
                key={currentRound}
                country={currentCountry}
                options={options}
                currentRound={currentRound}
                totalRounds={totalRounds}
                difficulty={difficulty}
                onGuess={handleGuess}
                onGiveUp={giveUp}
              />
            </Suspense>
          )}
          {gameType === 'odd-one-out' && (
            <OddOneOutGame
              key={currentRound}
              country={currentCountry}
              pool={pool}
              currentRound={currentRound}
              totalRounds={totalRounds}
              onGuess={handleGuess}
              onGiveUp={giveUp}
            />
          )}
          {gameType === 'progressive' && options.length > 0 && (
            <ProgressiveGame
              key={currentRound}
              country={currentCountry}
              options={options}
              pool={pool}
              currentRound={currentRound}
              totalRounds={totalRounds}
              onGuess={handleGuess}
              onGiveUp={giveUp}
            />
          )}
        </div>
      )}

      {!dailyOpen && gameState === 'results' && (
        <Results
          guesses={guesses}
          totalRounds={totalRounds}
          gameType={gameType}
          endless={endless}
          onPlayAgain={playAgain}
          onGoHome={goHome}
        />
      )}
      <FeedbackWidget open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </div>
  );
}
