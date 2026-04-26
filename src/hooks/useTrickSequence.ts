import { useCallback } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { withTiming, cancelAnimation, runOnJS } from 'react-native-reanimated';

type GamePhase = 'playing' | 'collecting' | 'flyingToWinner' | 'dealing';

type Deps = {
  pileX: SharedValue<number>;
  pileY: SharedValue<number>;
  centerX: number;
  centerY: number;
  winnerPileX: number;
  winnerPileY: number;
  setGamePhase: (phase: GamePhase) => void;
  setIsAnimating: (value: boolean) => void;
  startDealing: () => void;
};

const TIMINGS = {
  toCenter: 250,
  toWinner: 600,
} as const;

export function useTrickSequence({
  pileX,
  pileY,
  centerX,
  centerY,
  winnerPileX,
  winnerPileY,
  setGamePhase,
  setIsAnimating,
  startDealing,
}: Deps) {
  const onTrickCollected = useCallback(() => {
    setIsAnimating(false);
    setGamePhase('dealing');
    startDealing();
  }, [setIsAnimating, setGamePhase, startDealing]);

  const flyToWinnerPile = useCallback(() => {
    'worklet';
    let xDone = false;
    let yDone = false;

    const maybeFinish = (finished: boolean, axis: 'x' | 'y') => {
      'worklet';
      if (!finished) return;
      if (axis === 'x') xDone = true;
      else yDone = true;
      if (xDone && yDone) {
        runOnJS(onTrickCollected)();
      }
    };

    cancelAnimation(pileX);
    cancelAnimation(pileY);

    pileX.value = withTiming(winnerPileX, { duration: TIMINGS.toWinner }, (finished) => {
      maybeFinish(finished ?? false, 'x');
    });
    pileY.value = withTiming(winnerPileY, { duration: TIMINGS.toWinner }, (finished) => {
      maybeFinish(finished ?? false, 'y');
    });
  }, [pileX, pileY, winnerPileX, winnerPileY, onTrickCollected]);

  const collectToCenter = useCallback(() => {
    'worklet';
    let xDone = false;
    let yDone = false;

    const maybeNext = (finished: boolean, axis: 'x' | 'y') => {
      'worklet';
      if (!finished) return;
      if (axis === 'x') xDone = true;
      else yDone = true;
      if (xDone && yDone) {
        runOnJS(setGamePhase)('flyingToWinner');
        flyToWinnerPile();
      }
    };

    runOnJS(setIsAnimating)(true);
    runOnJS(setGamePhase)('collecting');

    cancelAnimation(pileX);
    cancelAnimation(pileY);

    pileX.value = withTiming(centerX, { duration: TIMINGS.toCenter }, (finished) => {
      maybeNext(finished ?? false, 'x');
    });
    pileY.value = withTiming(centerY, { duration: TIMINGS.toCenter }, (finished) => {
      maybeNext(finished ?? false, 'y');
    });
  }, [pileX, pileY, centerX, centerY, setIsAnimating, setGamePhase, flyToWinnerPile]);

  return { collectToCenter, flyToWinnerPile };
}
