# SwipeClean — Premium & Stickiness Plan

**Status:** Direction validated 2026-04-26. Not yet implemented.
**Scope:** 16 decisions across competitive gaps, premium-feel polish, iOS-native stickiness surfaces, and premium-tier gating.
**Anchored to:** Validated onboarding direction (`memory/project_swipeclean_onboarding.md`), `DESIGN.md`, CLAUDE.md guidelines.

This document is the single source of truth for what we're building, in what order, and why. It exists so any contributor (or future Claude session) can pick up implementation without re-running the strategy review.

---

## TL;DR

Photo cleanup category is wide open on iOS-native premium surfaces. Our wedge:

1. **A safety story nobody else tells** — visible triple-net (Pending Bin + iCloud-only guard + 7-day archive) extended to a 30-day Restore Vault for Premium.
2. **Two bundle categories no competitor ships** — "People you don't see anymore" (on-device face grouping) and "Receipts & shopping screenshots" (Vision OCR).
3. **Native surfaces competitors haven't touched** — Lock Screen widgets, Live Activities (scan progress + post-commit Undo countdown), Action Button / AppIntents, Sunday rich recap notification.
4. **The strongest renewal anchor in the category** — Year-in-Cleaning (Spotify-Wrapped equivalent) plus Auto-Clean Rules running in the background as the headline Premium feature.

Premium positioning: **calm utility** (Headspace-grade), not gamified. Per onboarding direction, no Duolingo-style guilt streaks. The mascot remains a moments-character used ≤5 times per lifecycle.

---

## The 16 decisions

Each item lists the decided shape, acceptance criteria, and the relevant code location.

### Section 1 — Competitive gaps

#### 1. Bundle breadth + two wedge bundles
**Decision.** Ship 8 table-stakes bundles + two differentiating wedges:
- **Faces — "People you don't see anymore":** on-device face grouping; surface clusters where the most recent photo is older than 12 months.
- **Receipts & shopping screenshots:** Apple Vision OCR; classify screenshots that contain receipt-shaped or shopping-shaped text density.

**Acceptance.**
- Face embeddings computed on-device only; never leave the phone.
- OCR runs on-device via Vision; same constraint.
- Both bundles require explicit App Privacy disclosure in `Info.plist` strings + the App Store listing.
- Wedge bundles are Premium-gated (see #15).

**Code.** `src/features/bundles/bundleQueries.ts`, `selectors.ts`. New native module needed for face grouping + OCR.

#### 2. 5-up Compare with auto-best pick
**Decision.** 5-up grid showing similar/burst photos. Auto-suggested "best" via composite score (sharpness + face score + exposure). One tap to keep best and queue rest for delete; user can override per tile.

**Acceptance.**
- Perceptual hashing + scoring runs in chunked background queue (CLAUDE.md C-3, no JS-thread blocking).
- Free tier gets 2-up A/B Compare; Premium gets the 5-up auto-pick (see #15).
- Hold 60fps on iPhone 12 and up while scrolling/animating tiles.

**Code.** `src/features/compare/CompareGrid.tsx`, `selectAutoKeeper.ts`, `groups.ts`. Existing — needs scoring and 5-up rendering.

#### 3. Trust & safety as a marketed feature (Triple-net)
**Decision.** Make safety visible:
- **Pending Bin** (existing — `src/features/pending`).
- **iCloud-only guard:** if an asset's only copy is in iCloud, require a second confirm with explicit copy.
- **7-day in-app archive:** every committed delete is held for 7 days before actual MediaLibrary release; one-tap restore.
- **Settings → Safety tab:** green-checkmark status surfacing all three protections.
- **Paywall copy line:** "Nothing is ever deleted instantly."

**Acceptance.**
- 7-day archive is a deferred MediaLibrary release, not a copy of the file (no storage explosion).
- Restore is single tap, no confirmation (it's the safety net — frictionless).
- "Last restored" UI exists for confidence.
- Paywall string in `src/i18n` (CLAUDE.md C-9).

**Code.** `src/features/pending/commitFlow.ts` (deferred-release scheduler), `app/settings.tsx` (Safety tab), `src/features/paywall/PaywallSheet.tsx` (copy).

#### 4. Progress data layer (foundation)
**Decision.** Per-commit log: `{committed_at, bytes_freed, count, top_bundle, asset_ids}`. Surface as:
- Library "This week" card.
- Monthly recap modal (last day of month).
- Foundation for #9 widgets, #10 Live Activities, #11 push, #14 Wrapped, #16 Vault + Forecast.

**Acceptance.**
- All writes via the store, never directly from components (CLAUDE.md D-2).
- DB writes batched in transactions (CLAUDE.md D-1).
- Selectors only — components read derived state via selectors (CLAUDE.md §9.9).
- Unit-tested with Jest (`*.spec.ts` colocated).

**Code.** New: `src/features/progress/`, table in `src/db/`.

---

### Section 2 — Premium-feel polish

#### 5. Centralized haptics service (Pulsar-backed)
**Decision.** Wrap [Software Mansion Pulsar](https://github.com/software-mansion/pulsar) for richer Core Haptics patterns. Named-event API:
- `onSwipeBegan` (selection)
- `onThresholdCross` (light tick)
- `onCommitLand` (medium)
- `onCommitFinale` (notificationSuccess + 200ms-delayed soft settle)
- `onUndo` (rigid)
- `onMilestone` (heavier, custom Pulsar pattern)

**Acceptance.**
- Falls back to `expo-haptics` impactLight on devices without Core Haptics.
- Service is a single module; no haptic calls outside it.
- Vocabulary documented in module-level comment (single-line ok per CLAUDE.md, but events deserve naming).

**Code.** New: `src/lib/haptics/`. Add `pulsar` dep alongside existing `expo-haptics`.

#### 6. Commit moment redesign
**Decision.** Replace the post-commit toast with a full-screen takeover (~1.8s):
- Tabular SF Pro number ticker, 0 → freed-bytes with eased acceleration.
- Bottom-up freed-space gauge animation (the device storage bar refilling).
- Haptic finale (#5).
- Sound (#7).
- Ghost mascot wave **only on first commit** (counts toward the ≤5 lifecycle touchpoints from onboarding direction).
- "Show me what I freed" → animated scrubber across deleted thumbnails (sourced from the 7-day archive in #3) → "Done."

**Acceptance.**
- Activation event "first commit ≥5 items" fires `posthog` event AT this moment (matches validated activation metric).
- Rating prompt + paywall fire AFTER the takeover, not before (peak-emotion timing).
- 60fps held throughout takeover (Reanimated 4 worklets, no JS bridge crossings during animation).

**Code.** New: `src/features/commit/CommitMomentTakeover.tsx`. Reuses `MascotAnimation.tsx`.

#### 7. Sound suite (4 sounds, default ON)
**Decision.** Four sounds, all <300ms, calm register:
- `commit-success` (warm chord)
- `milestone` (fuller variant)
- `undo` (soft reverse-tick)
- `empty-bin` (one-note arpeggio)

**Acceptance.**
- Default ON; off-switch in Settings, single line, tested.
- Respects iOS Silent switch (use `AVAudioSession` ambient category).
- Sound assets sourced/commissioned externally — this is the longest pole on Section 2.
- Files bundled (no network fetch).

**Code.** New: `src/lib/sound/`, `assets/sounds/`. Settings switch in `app/settings.tsx`.

#### 8. Deck physics (behind feature flag)
**Decision.** Premium motion pass on the swipe deck:
- Photo inside card moves at ~0.92x of card translation (parallax).
- Shadow blur radius interpolates with tilt angle.
- Next card scales 0.94 → 1.0 with `Easing.out(Easing.cubic)` over 220ms.
- "Throw" uses Reanimated `withDecay` (heavier feel) instead of `withSpring`.
- Above-threshold tint: 6% accent-orange (delete) and 6% white (keep) — not red/green washes.

**Acceptance.**
- Behind a feature flag (validate via `rn-performance` agent on iPhone 12 / 13 / 15 Pro before flag-on).
- Sustained 60fps during continuous swipe; profile with FlashList unmounted.
- Skia used only if needed for shadow; prefer Reanimated for everything else.

**Code.** `src/features/deck/`. Feature flag in `src/config/`.

---

### Section 3 — Stickiness & iOS-native surfaces

> All of Section 3 requires a Widget Extension target + App Group. Build that plumbing once during Phase 0 and reuse across #9, #10, #12, #16-Forecast.

#### 9. Widgets (Home + Lock Screen)
**Decision.** v1 ships:
- **Small Home:** big freed-this-week number, tiny gauge, accent caret.
- **Medium Home:** week stat + today's suggested bundle + iOS 17+ interactive button "Remind me tomorrow" (rate-limits self-nag without opening the app).
- **Lock Screen rectangular:** "2.1 GB freed • 4,217 screenshots waiting".

Skipped for v1: Large, circular, inline, Watch.

**Acceptance.**
- App Group write contract from the RN app is single-source-of-truth (one `WidgetState` struct, one writer).
- Timeline provider refreshes every 60 min minimum, on-commit immediate.
- Interactive button uses AppIntent shared with #12.

**Code.** New iOS native target: `ios/SwipeCleanWidget/`. RN-side writer: `src/lib/widgetBridge/`.

#### 10. Live Activities
**Decision.** Two activities:
- **Scan progress** (long-running, background-tolerant). "Indexed 12,400 / 40,000 photos." Updates ≤1/sec (ActivityKit budget discipline).
- **Undo window** (short, 5s post-commit). "Undo • 4s." Doubles as the most visible expression of the safety story (#3).

**Acceptance.**
- Scan activity update calls debounced to ≤1Hz.
- Undo activity dismisses cleanly at 5s mark; tapping it deep-links to undo.
- Dynamic Island + Lock Screen layouts both designed (compact + expanded).

**Code.** Same Widget Extension target as #9. New `Activity` types in Swift.

#### 11. Weekly recap notification
**Decision.** Sunday 9am-local, rich notification with thumbnail collage (`UNNotificationContentExtension`). Tap → deep-link to Library week card. **Auto-paused if user opened the app in last 3 days.**

**Acceptance.**
- One push/week max. No "you missed a day."
- Single Settings switch to disable.
- Respects iOS Focus modes.
- Auto-pause condition implemented (don't tell users what they already know).

**Code.** New: `src/features/notifications/weeklyRecap.ts`. Notification scheduler uses local triggers.

#### 12. AppIntents + gentle "tended this week" marker
**Decision.** Four AppIntents enable Siri / Shortcuts / Action Button / Spotlight:
- `OpenTodaysBundleIntent` (parameter: bundle type)
- `StartScanIntent`
- `OpenPendingBinIntent`
- `CommitPendingIntent` (with confirmation; never silent — safety doctrine)

Plus a gentle "tended this week" marker:
- Definition: committed ≥1 anything in a 7-day rolling window.
- Visible in Library week card and on the medium widget (small leaf icon).
- **No breakage punishment.** Greys out when missed; quietly resumes. No red, no "0 days," no push.

**Acceptance.**
- Intents in Swift, AppIntent framework (iOS 16+).
- Tended state derived from #4 progress data layer.
- All Siri-spoken strings via `src/i18n` (CLAUDE.md C-9).

**Code.** Same Widget Extension target. New: `src/features/streak/tendedSelector.ts` (selector only, no store).

---

### Section 4 — Sticky premium tier

#### 13. Auto-Clean Rules + BGAppRefreshTask
**Decision.** User defines rules; background task surfaces a "Suggested for cleanup" inbox in the Library. **Results land in Pending Bin (never auto-deleted).**

Initial 5 rule types:
- Screenshots older than X days
- Burst photos (auto-keep best, suggest rest)
- Videos over X MB older than X months
- Screen recordings older than X days
- Live Photos with no motion older than X days

**Tier:**
- Free: rules can be defined; runs only on manual "Refresh" tap (1x/day).
- Premium: BGAppRefreshTask runs automatically; 2 extra rule slots; widget surfaces last-suggested.

**Acceptance.**
- Background task has explicit visible "Last checked: 6h ago • Refresh now" UI in the Suggested inbox (Apple throttles aggressively; manual fallback is mandatory).
- Suggested items go to Pending Bin, NOT a separate auto-delete queue.
- Rule editor is hand-built per CLAUDE.md (no third-party form library).

**Code.** New: `src/features/autoClean/`. iOS background task registration in native code.

#### 14. Year-in-Cleaning + monthly Wrapped
**Decision.**
- **Monthly recap** (last day of month, in-app modal, 8–10 animated cards). Free.
- **Year-in-Cleaning** (Dec 27 takeover, all of monthly + premium-only share-as-image). Premium.
- **Share generator:** 1080×1920 cards via `@shopify/react-native-skia` (already a dep). "Made with SwipeClean" footer.

**Acceptance.**
- Monthly cards content sourced from #4 progress data layer; no new logging needed.
- Share image generator is reusable (DRY) — could power any future shareable card.
- Cards localized via `src/i18n`.

**Code.** New: `src/features/recap/`. Skia rendering in `src/features/recap/share/`.

#### 15. Tier gating + 24-hour first-taste
**Decision.** Premium-only:
- 5-up Compare with auto-pick (#2). Free gets 2-up.
- Faces bundle (#1). Free does not see it.
- Receipts bundle (#1). Free does not see it.
- Custom user-defined bundles. Free does not see this UI.

**24-hour first-taste:** First time a free user opens any gated feature, they get 24 hours of unrestricted access — no card, no friction, no signup. After 24h they hit the paywall.

**Acceptance.**
- First-taste timestamp checked server-side via RevenueCat anonymous ID, **NOT** UserDefaults (tamper-resistant).
- Paywall sheet (`PaywallSheet.tsx` / `PaywallSheetV2.tsx`) shows a "you tried X — keep it" variant when triggered after first-taste expiry.
- Limits store (`src/features/limits/useLimitsStore.ts`) extended with `firstTasteExpiry` field.

**Code.** `src/features/limits/`, `src/features/paywall/`. RevenueCat Entitlement check.

#### 16. 30-day Restore Vault + Storage Forecast
**Decision.** Two premium features, shared theme ("we know things you don't"):

**Vault.** Free 7-day archive (#3) extended to 30 days for Premium. Calendar-based browser ("show me what I deleted on April 12"). One-tap restore.

**Forecast.** Linear regression on bytes-freed-per-day from #4 data. Surfaces:
- Library card: "At your current pace, you'll be back at 95% full on July 12. Cleaning today's bundle pushes that to August 24."
- Widget complication on medium Home widget.

**Acceptance.**
- Vault rotation runs on app open (cheap; no background task needed).
- Forecast model is deliberately simple (linear regression over 30-day window). Don't over-engineer; calibrate by hand.
- Both surfaces graceful when data is thin (<14 days of usage).

**Code.** Vault: `src/features/safety/vault/`. Forecast: `src/features/forecast/`.

---

## Build phases (dependency-ordered)

### Phase 0 — Foundations (nothing user-visible)
Lay all the plumbing once so downstream features are clean:
1. **#4** Progress data layer → unblocks #9 #10 #11 #14 #16
2. **#3** Safety system + 7-day archive (sans visible Settings tab) → unblocks #10 (Undo LA), #16 (Vault)
3. **#9 plumbing** App Group + Widget Extension target → unblocks #10, #12, #16-Forecast
4. **#5** Pulsar-backed haptics service → unblocks #6, #8, #10

### Phase 1 — Perceived-quality lift (the "premium feel" pass)
5. **#6** Commit moment takeover
6. **#7** Sound suite
7. **#8** Deck physics (flagged)
8. **#3 visible** Settings → Safety tab + paywall copy line

### Phase 2 — Real new features
9. **#1** Bundle breadth (8 standard) + wedge bundles (Faces, Receipts)
10. **#2** 5-up Compare with auto-best pick
11. **#15** Premium gating + 24h first-taste

### Phase 3 — Sticky native surfaces
12. **#9 visible** Widgets (Small + Medium Home + LS rectangular)
13. **#10** Live Activities (Scan + Undo)
14. **#12** AppIntents + gentle "tended this week"
15. **#11** Sunday rich recap notification

### Phase 4 — Premium pull
16. **#13** Auto-Clean Rules + BGAppRefreshTask
17. **#16** 30-day Vault + 90-day Forecast
18. **#14** Monthly recap + Year-in-Cleaning + Skia share generator

---

## Critical risks (read before any phase starts)

| # | Risk | Mitigation |
|---|---|---|
| 13 | BGAppRefreshTask reliability — Apple throttles aggressively, can fail silently for days | Visible "Last checked" UI + manual refresh affordance; treat background as bonus, not required |
| 10 | Live Activity content-update budget metered by ActivityKit | Hard-debounce scan progress to ≤1 update/sec; batch progress state |
| 1 | Face grouping & OCR are privacy-sensitive | On-device only, no embeddings ever leave the phone; explicit `Info.plist` strings + App Privacy disclosure |
| 15 | First-taste timestamp can be tampered if stored client-only | Server-side via RevenueCat anonymous ID, not UserDefaults |
| 7 | Sound is the critical path on Section 2 — sourcing is longer than coding | Commission externally early; lock 4 stems before Phase 1 starts |
| 8 | Deck physics must hold 60fps | Validate via `rn-performance` agent on iPhone 12 / 13 / 15 Pro before flipping flag |
| 6 | Activation analytics must fire on first commit ≥5 items, not first swipe | Wire `posthog` event inside `CommitMomentTakeover` lifecycle, not earlier |

---

## Out of scope (decided 2026-04-26 — do not re-litigate without explicit reason)

- Apple Watch companion (no photo display surface)
- App Clips (cleanup is not a scan-to-use case)
- Spotlight indexing of bundles (audience too thin)
- Focus filter integration (privacy/data flow gnarly)
- Family Sharing of cleanup progress (privacy can-of-worms)
- Alt app icons / themes (cliché premium-perk; won't move conversion)
- Cleaning challenges / quarterly events (incompatible with calm-utility positioning)
- Pro vanity badge (incompatible with positioning)
- Pricing structure / paywall copy / A/B test design (separate `monetization-strategy` session)

---

## References

- `DESIGN.md` — visual ground truth (palette, typography, components)
- `memory/project_swipeclean_onboarding.md` — validated 5-screen flow, mascot rules, paywall placement
- `memory/project_swipeclean_premium_direction.md` — AI-side memory of the same direction
- `CLAUDE.md` — project guidelines (especially §1–4, §9–13)
- [Software Mansion Pulsar](https://github.com/software-mansion/pulsar) — haptics library for #5
- Apple ActivityKit docs — required for #10
- Apple AppIntents framework — required for #12
- Apple Vision framework — required for #1 OCR + face grouping
