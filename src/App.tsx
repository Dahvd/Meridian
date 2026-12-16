import { Suspense, useState } from 'react';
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
import DailyChallenge from './components/DailyChallenge';
import { MapGame, SilhouetteGame } from './components/lazyGames';

function GameLoading() {
  return (
    <div className="status-screen">
      <div className="spinner" />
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

  if (dailyOpen) {
    return (
      <div className="app">
        <DailyChallenge {...daily} onClose={() => setDailyOpen(false)} />
      </div>
    );
  }

  return (
    <div className="app">
      {gameState === 'home' && (
        <HomeScreen
          onStart={startGame}
          onFeedback={() => setFeedbackOpen(true)}
          onOpenDaily={() => setDailyOpen(true)}
          startError={startError}
          dailyPhase={daily.phase}
          dailyPuzzleNo={daily.puzzleNo}
          dailyRun={daily.run}
          dailyStreak={daily.streak}
        />
      )}

      {gameState === 'playing' && currentCountry && (
        <div className="game-container">
          <button className="back-home-btn" onClick={goHome}>⌂</button>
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

      {gameState === 'results' && (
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
