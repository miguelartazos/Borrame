# Migrations plan — post-SDK-55 cleanup

Written 2026-04-23 against branch `chore/sdk-55-upgrade` (tag `sdk-55-released`).

Context: SDK 55 upgrade is shipped. React Compiler is on. Same-major deps are at latest within SDK 55 matrix. What remains are **6 major-version bumps** that each carry their own migration work. None of them are strictly forced by SDK 55 — the app builds and runs today — so this is quality/modernization, not emergency.

---

## TL;DR sequencing (low-risk → high-risk)

1. **TypeScript 5.9 → 6.0** — 1 afternoon
2. **ESLint 8 → 10** — 1 afternoon
3. **i18next 25→26 + react-i18next 15→17** — 1 afternoon
4. **@react-native-async-storage/async-storage 2 → 3** — half a day
5. **lucide-react-native 0.539 → 1.x** — half a day
6. **NativeWind v4 → v5 + Tailwind v3 → v4** — 2–3 days (high risk)

Total: ~1 week of focused work. Recommend one migration per commit on its own sub-branch, rebased onto `main` as they land.

---

## 1. TypeScript 5.9 → 6.0  — Blast radius: LOW

**Surface**: 15 `as any`, 1 `@ts-ignore`, 0 `@ts-expect-error`. `strict: true` is already on.

**Steps**:
1. `npm install --save-dev typescript@^6 --legacy-peer-deps`
2. `npm run typecheck` — expect ≤20 new errors around stricter `unknown`/`never` handling and the implicit `verbatimModuleSyntax` default shift.
3. Fix errors in situ. Prefer narrowing over `as any`.
4. Enable `verbatimModuleSyntax: true` in `tsconfig.json` — it catches type-only imports that should use `import type` (CLAUDE.md rule C-6). Fix any imports it flags.
5. Commit: `chore: upgrade typescript to 6.0`.

**Files to touch**: `tsconfig.json`, the 15 `as any` sites (grep for them), the single `@ts-ignore`.

**Risk**: Low. `strict` is already on so the shift is small. Rollback is trivial.

---

## 2. ESLint 8 → 10  — Blast radius: MEDIUM

**Surface**: Legacy `.eslintrc.js` with 5 custom rules, depends on `@react-native/eslint-config@0.80.2` (RN 0.83-era, legacy format).

**The wrinkle**: ESLint 9 dropped legacy `.eslintrc.*` config. ESLint 10 inherits that. We need to migrate to **flat config** (`eslint.config.js`). `@react-native/eslint-config@0.85+` should ship flat-config support; pin there even though it's from a newer RN, since ESLint configs don't touch runtime.

**Steps**:
1. `npm install --save-dev --legacy-peer-deps eslint@^10 @react-native/eslint-config@latest`
2. Use `npx @eslint/migrate-config .eslintrc.js` to auto-convert. Review the output.
3. Port the 5 custom rules into flat config (they should survive as-is):
   - `@typescript-eslint/no-explicit-any: error`
   - `react-native/no-inline-styles: off`
   - `no-console: warn`
   - `react/react-in-jsx-scope: off`
   - `@typescript-eslint/no-var-requires` (verify the require-statement errors currently flagged in test+config files)
4. Delete `.eslintrc.js`. Add `eslint.config.js`.
5. `npm run lint` — expect the 116 pre-existing errors from the pre-upgrade baseline. Decide whether to fix now or ship the config migration first and do cleanup separately.
6. Commit: `chore: migrate to ESLint 10 flat config`.

**Risk**: Medium — `@react-native/eslint-config` latest may have plugin-resolution issues under flat config. Keep the migration tool output diffable.

---

## 3. i18next 25 → 26  +  react-i18next 15 → 17  — Blast radius: MEDIUM

**Surface**: 46 files import from `react-i18next`, 49 `useTranslation()` call sites, 2 locale files with ~815 keys combined, config in `src/i18n/i18n.ts`.

**Breaking changes that matter here**:
- react-i18next 16 dropped `Trans` v12 back-compat (we don't use `Trans` AFAIK — grep to confirm).
- react-i18next 17 tightened `useTranslation` generics; `useTranslation()` now infers keys stricter when TS resources are declared. If we're not declaring resource types (usually aren't), nothing changes.
- i18next 26 dropped deprecated `wait` prop and legacy ns callback signatures.

**Steps**:
1. `grep -rn "Trans\b" src app | grep -v TransitionConfig` — if zero matches, the risky migration is nil.
2. `npm install --legacy-peer-deps i18next@^26 react-i18next@^17`
3. Run `npm run typecheck` — fix the ~5–10 type errors that'll surface (usually around plural/context types).
4. Smoke test: app start, language switch EN↔ES, pluralized strings, interpolated values.
5. Commit: `chore: upgrade i18next to 26 + react-i18next to 17`.

**Files to touch**: `src/i18n/i18n.ts`, possibly 1–2 call sites where stricter generics surface a real bug.

**Risk**: Medium. 49 call sites give 49 chances for a subtle regression, but the breaking changes are small and well-documented.

---

## 4. @react-native-async-storage/async-storage 2 → 3  — Blast radius: LOW

**Surface**: 2 direct imports + 6 Zustand stores using `persist` middleware with `createJSONStorage(() => AsyncStorage)`.

**Breaking changes that matter here**:
- v3 drops iOS < 14 / Android API < 23. SDK 55 already requires iOS 15.1+, so no impact.
- No storage format changes in v3 (key/value stays the same). Existing persisted data survives.
- API surface unchanged.

**Steps**:
1. `npm install --legacy-peer-deps @react-native-async-storage/async-storage@^3`
2. `cd ios && pod install` (native module unchanged but pod version pin moves).
3. `npm run typecheck` — expect zero errors.
4. Smoke test: open app, verify all 6 persisted stores retain state across cold starts (pending bin, goals, history, settings, permissions cache, home, referral).
5. Commit: `chore: upgrade async-storage to 3.0`.

**Risk**: Low. If persist hydration fails, app falls back to default state — not catastrophic.

---

## 5. lucide-react-native 0.539 → 1.x  — Blast radius: MEDIUM

**Surface**: 28 files import ~20+ unique icons: Settings, Gift, Sparkles, ArrowRight, Camera, Trash2, FolderOpen, AlertTriangle, X, ChevronRight, Plus, Check, Heart, Share2, FolderPlus, Search, Video, Clock, AlertCircle, Crown, Zap, Shield, Star, Copy, TrendingUp. No aliased imports.

**Breaking changes**:
- 1.0 was a package-structure rewrite. Most icon names survive unchanged, but a handful were renamed (check release notes for each of the 20+ above).
- Default stroke-width changed from 2 → 2 (unchanged) but some icon SVGs were re-drawn — expect subtle visual differences.
- `size`, `color`, `strokeWidth` props are stable.

**Steps**:
1. Pin to latest 1.x: `npm install --legacy-peer-deps lucide-react-native@^1`
2. `npm run typecheck` — this will fail on any renamed icons. Fix imports.
3. **Visual QA pass**: boot the app, navigate every screen that renders an icon. Screenshot-diff if you have Percy/Chromatic; manual eyeball otherwise.
4. If an icon looks regressed, the library exports a `/v0` compat entry (`lucide-react-native/icons/v0`) for the previous asset set.
5. Commit: `chore: upgrade lucide-react-native to 1.x`.

**Risk**: Medium. Almost entirely visual. No runtime crashes expected.

---

## 6. NativeWind v4 → v5 + Tailwind v3 → v4  — Blast radius: HIGH

**⚠ Preview release warning**: Per the Expo tailwind-setup skill, NativeWind v5 is currently `5.0.0-preview.2`. This is a beta. Ask yourself: do we need Tailwind v4 features (CSS-first config, `@theme`, `light-dark()` color functions, `platformColor()` in CSS, lightning-fast builds) badly enough to ship on a preview? If no, **stay on NativeWind v4 / Tailwind v3 until v5 GAs**. They work fine on SDK 55.

If yes, the migration is non-trivial:

**Surface**:
- 35 files use `className=`
- `tailwind.config.js` has 9 custom color categories + custom spacing + borderRadius + fontSize + lineHeight + fontWeight extensions — all must move to CSS `@theme` blocks.
- 12 direct `View`/`Text`/`Pressable`/`ScrollView` imports from `'react-native'` need to be replaced with wrappers from a new `src/tw/` directory (v5 requires `useCssElement`).
- 4 files use expo-image `<Image>` with className.

**Breaking changes**:
- `babel.config.js` no longer needs NativeWind preset — delete the file or trim it.
- `metro.config.js` uses `withNativewind` (lowercase w) with new options `inlineVariables: false`, `globalClassNamePolyfill: false`.
- `global.css` switches from `@tailwind` directives to `@import "tailwindcss/..."`.
- No more `tailwind.config.js` — theme lives in CSS `@theme` block.
- PostCSS config needed: `postcss.config.mjs` with `@tailwindcss/postcss` plugin.
- All RN primitives imported as `View`/`Text`/etc. must come from `src/tw/index.tsx` which wraps them with `useCssElement`.

**Steps** (follow the `expo:expo-tailwind-setup` skill verbatim — it has the exact code):

1. **Decide**: adopt preview or wait. If waiting, stop here. If adopting:
2. Install: `npx expo install tailwindcss@^4 nativewind@5.0.0-preview.2 react-native-css@latest @tailwindcss/postcss tailwind-merge clsx`
3. Add `resolutions.lightningcss: "1.30.1"` to `package.json`.
4. Delete `babel.config.js` entirely (NativeWind preset is gone; Reanimated plugin is auto-included by `babel-preset-expo 55` already).
5. Rewrite `metro.config.js` with new `withNativewind` signature.
6. Create `postcss.config.mjs`.
7. Rewrite `global.css` with `@import` statements and a `@theme` block that ports every custom color, spacing, etc. from the old `tailwind.config.js`.
8. Create `src/tw/index.tsx` with the wrapper components (`View`, `Text`, `ScrollView`, `Pressable`, `TextInput`, `TouchableHighlight`, `AnimatedScrollView`, `Link`).
9. Create `src/tw/image.tsx` for expo-image wrapper.
10. Create `src/tw/animated.tsx` for Reanimated.View wrapper.
11. **Global find-and-replace**: swap every `import { View, Text, ... } from 'react-native'` in files that use `className=` with `import { View, Text, ... } from '@/tw'`. 35 files.
12. Delete `tailwind.config.js`.
13. `rm -rf ios && npx expo prebuild --clean -p ios` (Metro transformer changed; safer to rebuild native).
14. **Manual QA**: every screen. Check for missing styles, broken variants (`hover:`, `dark:`), platform-conditional colors, gradient backgrounds.
15. Commit: `feat: migrate to NativeWind v5 + Tailwind v4`.

**Risk**: High. 2–3 day task minimum with QA. Preview-version risk compounds this.

**Recommendation**: DEFER until NativeWind v5 GAs (check `npm view nativewind versions` periodically). In the meantime, do 1–5 and call it done.

---

## What I'd actually do in your shoes

Ship #1–#5 over one week, one per day with QA between. Defer #6 until NativeWind v5 is out of preview. That leaves the app on a fully modernized TypeScript / ESLint / i18n / AsyncStorage / lucide stack while the one truly risky migration waits for its library to stabilize.

Total effort for #1–#5: ~3 days of focused work, all reversible per-commit.
