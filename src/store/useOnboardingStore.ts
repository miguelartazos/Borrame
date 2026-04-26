import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type PersonalizationPick = 'screenshots' | 'duplicates' | 'selfies' | 'memes' | 'unsure';

export const PERSONALIZATION_OPTIONS: ReadonlyArray<PersonalizationPick> = [
  'screenshots',
  'duplicates',
  'selfies',
  'memes',
  'unsure',
];

interface OnboardingStore {
  completed: boolean;
  personalizationPicks: PersonalizationPick[];
  practiceCompleted: boolean;
  setCompleted: () => void;
  togglePersonalizationPick: (pick: PersonalizationPick) => void;
  setPracticeCompleted: () => void;
  reset: () => void;
}

const INITIAL_STATE = {
  completed: false,
  personalizationPicks: [] as PersonalizationPick[],
  practiceCompleted: false,
} as const;

export const useOnboardingStore = create<OnboardingStore>()(
  persist(
    (set, get) => ({
      ...INITIAL_STATE,

      // We accept the small persist race here (a force-quit within ~ms could
      // miss the AsyncStorage write and restart the user on welcome) rather
      // than blocking navigation on the write.
      setCompleted: () => {
        if (!get().completed) set({ completed: true });
      },

      togglePersonalizationPick: (pick) => {
        const current = get().personalizationPicks;
        const next = current.includes(pick)
          ? current.filter((p) => p !== pick)
          : [...current, pick];
        set({ personalizationPicks: next });
      },

      setPracticeCompleted: () => set({ practiceCompleted: true }),

      reset: () => set({ ...INITIAL_STATE }),
    }),
    {
      name: 'onboarding_v1',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);

// Selectors — components MUST read via selectors to avoid full-store rerenders.
export const useOnboardingCompleted = () => useOnboardingStore((s) => s.completed);
export const usePersonalizationPicks = () => useOnboardingStore((s) => s.personalizationPicks);
export const usePracticeCompleted = () => useOnboardingStore((s) => s.practiceCompleted);
