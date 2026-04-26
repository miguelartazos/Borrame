import {
  PERSONALIZATION_OPTIONS,
  useOnboardingStore,
  type PersonalizationPick,
} from './useOnboardingStore';

const INITIAL = {
  completed: false,
  picks: [] as PersonalizationPick[],
  practiceCompleted: false,
};

describe('useOnboardingStore', () => {
  beforeEach(() => {
    useOnboardingStore.getState().reset();
  });

  describe('initial state', () => {
    it('starts with completed=false, no picks, practiceCompleted=false', () => {
      const state = useOnboardingStore.getState();
      expect(state.completed).toBe(INITIAL.completed);
      expect(state.personalizationPicks).toEqual(INITIAL.picks);
      expect(state.practiceCompleted).toBe(INITIAL.practiceCompleted);
    });

    it('exposes all five personalization options', () => {
      expect(PERSONALIZATION_OPTIONS).toEqual([
        'screenshots',
        'duplicates',
        'selfies',
        'memes',
        'unsure',
      ]);
    });
  });

  describe('setCompleted', () => {
    it('flips completed to true', () => {
      expect(useOnboardingStore.getState().completed).toBe(false);
      useOnboardingStore.getState().setCompleted();
      expect(useOnboardingStore.getState().completed).toBe(true);
    });

    it('is idempotent across multiple calls', () => {
      useOnboardingStore.getState().setCompleted();
      useOnboardingStore.getState().setCompleted();
      expect(useOnboardingStore.getState().completed).toBe(true);
    });
  });

  describe('togglePersonalizationPick', () => {
    it('adds an unselected pick', () => {
      useOnboardingStore.getState().togglePersonalizationPick('screenshots');
      expect(useOnboardingStore.getState().personalizationPicks).toEqual(['screenshots']);
    });

    it('removes a previously selected pick', () => {
      useOnboardingStore.getState().togglePersonalizationPick('screenshots');
      useOnboardingStore.getState().togglePersonalizationPick('screenshots');
      expect(useOnboardingStore.getState().personalizationPicks).toEqual([]);
    });

    it('preserves order of insertion across multiple toggles', () => {
      useOnboardingStore.getState().togglePersonalizationPick('memes');
      useOnboardingStore.getState().togglePersonalizationPick('duplicates');
      useOnboardingStore.getState().togglePersonalizationPick('screenshots');
      expect(useOnboardingStore.getState().personalizationPicks).toEqual([
        'memes',
        'duplicates',
        'screenshots',
      ]);
    });

    it('only removes the specific toggled pick, leaving others intact', () => {
      useOnboardingStore.getState().togglePersonalizationPick('memes');
      useOnboardingStore.getState().togglePersonalizationPick('duplicates');
      useOnboardingStore.getState().togglePersonalizationPick('memes');
      expect(useOnboardingStore.getState().personalizationPicks).toEqual(['duplicates']);
    });
  });

  describe('setPracticeCompleted', () => {
    it('flips practiceCompleted to true', () => {
      useOnboardingStore.getState().setPracticeCompleted();
      expect(useOnboardingStore.getState().practiceCompleted).toBe(true);
    });
  });

  describe('reset', () => {
    it('returns the store to its initial state', () => {
      const store = useOnboardingStore.getState();
      store.setCompleted();
      store.togglePersonalizationPick('screenshots');
      store.setPracticeCompleted();

      useOnboardingStore.getState().reset();

      const state = useOnboardingStore.getState();
      expect(state.completed).toBe(INITIAL.completed);
      expect(state.personalizationPicks).toEqual(INITIAL.picks);
      expect(state.practiceCompleted).toBe(INITIAL.practiceCompleted);
    });
  });

  describe('invariants', () => {
    it.each(PERSONALIZATION_OPTIONS)(
      'toggle is its own inverse for %s (idempotent over two calls)',
      (pick) => {
        const before = useOnboardingStore.getState().personalizationPicks;
        useOnboardingStore.getState().togglePersonalizationPick(pick);
        useOnboardingStore.getState().togglePersonalizationPick(pick);
        expect(useOnboardingStore.getState().personalizationPicks).toEqual(before);
      }
    );
  });
});
