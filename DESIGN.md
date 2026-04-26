---
version: alpha
name: SwipeClean
description: Calm-utility, dark-mode-only photo cleanup for iOS. Swipe to triage, commit to delete.
colors:
  bg: "#0B0B10"
  card: "#11131A"
  surface: "#141724"
  surfaceElevated: "#1A1C2A"
  textPrimary: "#EDEFF5"
  textSecondary: "#B9C0CF"
  line: "#232534"
  primary: "#FF7A1A"
  primaryMuted: "#FFB27A"
  success: "#2ECC71"
  danger: "#FF4D4F"
  white: "#FFFFFF"
  black: "#000000"
typography:
  display:
    fontFamily: System
    fontSize: 28px
    lineHeight: 34px
    fontWeight: 600
  title:
    fontFamily: System
    fontSize: 22px
    lineHeight: 28px
    fontWeight: 600
  body:
    fontFamily: System
    fontSize: 16px
    lineHeight: 22px
    fontWeight: 400
  caption:
    fontFamily: System
    fontSize: 13px
    lineHeight: 18px
    fontWeight: 400
  label-caps:
    fontFamily: System
    fontSize: 12px
    lineHeight: 16px
    fontWeight: 600
    letterSpacing: 1px
rounded:
  none: 0
  sm: 12px
  md: 16px
  chips: 16px
  lg: 20px
  cards: 24px
  xl: 24px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  3xl: 32px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.bg}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  button-primary-pressed:
    backgroundColor: "{colors.primaryMuted}"
    textColor: "{colors.bg}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  button-primary-disabled:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.textSecondary}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.textPrimary}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.textPrimary}"
    typography: "{typography.body}"
    rounded: "{rounded.cards}"
    padding: "{spacing.xl}"
  surface:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.textPrimary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "{spacing.lg}"
  surface-elevated:
    backgroundColor: "{colors.surfaceElevated}"
    textColor: "{colors.textPrimary}"
    typography: "{typography.body}"
    rounded: "{rounded.cards}"
    padding: "{spacing.xl}"
  divider:
    backgroundColor: "{colors.line}"
    height: 1px
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.textSecondary}"
    typography: "{typography.caption}"
    rounded: "{rounded.chips}"
    padding: "{spacing.md}"
  chip-selected:
    backgroundColor: "{colors.primaryMuted}"
    textColor: "{colors.bg}"
    typography: "{typography.caption}"
    rounded: "{rounded.chips}"
    padding: "{spacing.md}"
  toast-success:
    backgroundColor: "{colors.success}"
    textColor: "{colors.bg}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  toast-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.white}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  scrim:
    backgroundColor: "{colors.black}"
---

## Overview

SwipeClean is calm utility, not playful entertainment. Reference points are Headspace and Things 3 — premium tools for adults who feel overwhelmed by their camera roll and want a quiet, trustworthy place to triage it. The user's photos are the content; everything else is a frame that should disappear.

The product has one mascot — an orange ghost with a broom — and strict rules about where it appears. The ghost is a *moment* character, not an ambient one. It shows up at exactly five lifecycle points: the welcome screen (idle wave), the first successful practice swipe (happy reaction), the first real Commit (celebration), milestones at 100/500/1000 deletes, and the empty Pending Bin ("all clear"). It never appears on the deck during normal swiping, never narrates errors, never speaks in baby-talk. The ghost gives users an ally for an emotionally fraught task (deleting memories) without making the app feel childish. If we cannot keep it constrained to these moments, we drop the mascot entirely — a half-present mascot reads as a stock illustration.

The mascot is implemented as a hand-coded Reanimated SVG component (`src/components/MascotAnimation.tsx`). It is not a Lottie file and must not be replaced with one — keeping it code-owned means it inherits design tokens automatically and stays theme-coherent.

## Colors

The palette is dark-mode only. There is no light-mode variant and there will not be one — adding light mode would force a second design pass for every screen and dilute the premium feel. Photos look best on dark; chrome should fade away.

- **bg (#0B0B10):** Near-black canvas. The default screen background. Slightly warm to avoid the OLED-pure-black look that reads as "screen off."
- **card (#11131A) / surface (#141724) / surfaceElevated (#1A1C2A):** A three-step elevation ladder for layered surfaces. `card` for primary content blocks, `surface` for inputs and chips, `surfaceElevated` for modals and overlays.
- **textPrimary (#EDEFF5):** Headlines and body. Off-white, never pure white — pure white on dark is harsh and dates the design.
- **textSecondary (#B9C0CF):** Metadata, captions, secondary descriptions. ~60% perceptual luminance of textPrimary.
- **line (#232534):** Hairline dividers. 50% opacity variant for subtle separations.
- **primary (#FF7A1A):** The single accent. Used for *exactly one element per screen* — the primary CTA, an active chip, or a focused input. If two things on a screen are orange, one is wrong.
- **primaryMuted (#FFB27A):** Soft orange for hover/pressed states, selected chips, and supporting accents. Not for primary CTAs.
- **success (#2ECC71) / danger (#FF4D4F):** State colors only. Not branding. Reserved for confirmation toasts, error banners, and storage-saved counters. **Do not use `danger` red for delete actions in the deck.** The swipe gesture *is* the affordance; red competes with the photo and reads as alarming for an action the user is about to perform on their own memories. *Note: white-on-`danger` is below WCAG AA (3.27:1) but kept for universal destructive-state convention; danger toasts are short-lived and never primary content. If long-form danger copy is ever needed, switch to dark text on a lighter red surface.*

## Typography

System fonts only. No custom font loading via `expo-font` — system fonts boot instantly, render natively, support every script the user might have, and feel like the OS. The penalty of a custom typeface (load time, fallback flash, locale gaps) is not worth the marginal brand lift in a utility app.

- **display (28/34, 600):** Screen-level titles in onboarding ("Clean your camera roll by swiping"). One per screen, max.
- **title (22/28, 600):** Section headings within a screen and prominent results ("4,217 photos found").
- **body (16/22, 400):** Paragraph copy, button labels, list items. The default.
- **caption (13/18, 400):** Metadata, hints, file sizes, timestamps. Always paired with body or title; never alone as primary content.
- **label-caps (12/16, 600, 1px tracking):** Uppercase labels for chips and small section markers. Use sparingly — uppercase fatigues quickly.

Line heights are intentionally generous (≈1.2–1.4× font size) so screens feel calm, not cramped. Do not tighten.

## Layout

8px base grid. Multiples only — no 7px, no 13px.

- **xs (4):** Exception for icon-to-label gaps and similar micro-adjustments. Avoid otherwise.
- **sm (8):** Tight stack inside a single component (icon row, chip group).
- **md (12):** Default inline gap between related elements (label and value).
- **lg (16):** Default vertical breathing room between distinct elements within a section.
- **xl (20):** Between sections within a screen.
- **2xl (24):** Inside container padding for cards and content frames.
- **3xl (32):** Screen-level vertical rhythm — gap above hero, gap before anchored CTA.

Onboarding screens follow one layout: vertically centered hero (mascot or illustration), title + body below, single primary CTA anchored near the bottom (above the safe area, with `2xl` padding). Never two CTAs of equal weight.

## Elevation & Depth

The DESIGN.md spec has no `shadows` field; this section is prose-only. Implementations live in `src/ui/shadows.ts` and are platform-aware (iOS shadow / Android elevation).

- **card** — `iOS: 0/2 blur 4 black @15%; Android: elevation 2`. Default lift for content cards in the deck and onboarding.
- **floating** — `iOS: 0/4 blur 12 black @25%; Android: elevation 8`. Modals, sheets, the Pending Bin drawer.
- **primaryGlow** — `iOS: 0/4 blur 12 primary @25%; Android: elevation 8`. The single primary CTA per screen. Never apply to two things at once.
- **successGlow / dangerGlow** — `iOS: 0/2 blur 4 [color] @15%`. State feedback only. Do not decorate with these.
- **thumbnail** — `iOS: 0/1 blur 3 black @15%; Android: elevation 3`. Sample photo cards in the practice-swipe screen and grid views.

Shadows are subtle by design. If something needs a hard shadow to be visible, the layout is wrong — fix the layout, not the shadow.

## Shapes

No sharp corners. The brand is soft.

- **cards (24):** Photo cards in the deck, content frames in onboarding.
- **xl (24):** Same value, semantic alias for large containers.
- **lg (20):** Primary buttons. Slightly tighter than cards so CTAs feel intentional, not cushiony.
- **chips (16) / md (16):** Tappable pills (personalization chips, filter chips), inputs.
- **sm (12):** Small interactive elements (icon buttons, badge backgrounds).
- **full (9999):** Avatars, circular icon buttons, the mascot's containing circle.
- **none (0):** Reserved. Currently unused.

## Components

Components are defined by token reference, never by raw values. If you find yourself writing a hex code or pixel number inside a component implementation, stop and reach for a token.

- **button-primary** — The single most important action on a screen. Filled with `primary` orange, **dark `bg` text** (not white — white-on-orange fails WCAG AA at 2.6:1; dark on orange is the existing app convention and clears 7:1). Pressed state shifts to `primaryMuted` with `bg` text. Disabled state collapses to `surface` with `textSecondary` — never gray out the orange itself, that reads as broken.
- **button-secondary** — Subordinate actions ("Maybe later", "Skip"). Filled `surface`, `textPrimary` text. No glow.
- **card** — Content container. `card` background, `cards` radius, `xl` padding, `card` shadow.
- **chip / chip-selected** — Personalization picks ("Screenshots", "Old selfies", "Duplicates"). Default state uses `surface` + `textSecondary`. Selected state uses `primaryMuted` + `bg` (dark text on muted orange) for warmth without stealing the primary CTA's `primary`.

The component set is intentionally small. Onboarding needs ≤6 component types; we will not adopt a UI library (Tamagui, gluestack, react-native-reusables) because the carrying cost outweighs the benefit at this scale and dilutes the calm-utility aesthetic.

## Implementation Stack

Records the runtime stack so design intent and code stay aligned. Verified April 2026.

- **Animations:** `react-native-reanimated` v4 (already at 4.3.0). Worklet-driven; required for the 60fps deck per CLAUDE.md C-1. Use the CSS-style animations API for screen and modal transitions. Do not introduce Lottie or Rive — the mascot is hand-coded SVG and must stay that way.
- **Custom graphics:** `react-native-svg` for the mascot and any icon work. `react-native-skia` is **not** currently used and should not be adopted speculatively. Reach for it only if a future effect (particle system, shader) cannot be expressed in SVG + Reanimated.
- **Styling:** NativeWind v5 + Tailwind v4 are configured. Use utility classes for layout speed. Reach for `StyleSheet.create` when token references demand precision (shadows, animated styles).
- **Components:** Hand-built, lives under `src/components/`. No external UI kit.
- **Fonts:** System only (San Francisco on iOS, Roboto on Android). No `expo-font` calls.
- **Haptics:** `expo-haptics` light impact on first successful practice swipe and on first-delete celebration. Heavy haptics are forbidden — they read as a notification, not a confirmation.
- **Images:** `expo-image` with explicit `contentFit` and caching for sample photos in the practice-swipe screen. Never load full-resolution originals in onboarding; thumbnails only.
- **Routing:** Expo Router v4 with protected-route guards for the onboarding gate. Onboarding lives in an `(onboarding)` group; main app in `(main)`.
- **i18n:** All UI strings via i18next + `expo-localization`. Locales: `en`, `es`. No hard-coded copy. Design system itself is locale-agnostic — there will not be a `DESIGN.es.md`.

## Do's and Don'ts

- **Do** use `primary` for exactly one element per screen.
- **Do** keep ghost appearances to ≤5 lifecycle moments (welcome, first practice swipe, first commit, milestones, empty bin).
- **Do** reference tokens for every color, radius, spacing, and typography value.
- **Do** keep line heights generous (≈1.2–1.4×). Calm cadence is the brand.
- **Don't** introduce a light-mode variant.
- **Don't** hard-code hex values, raw pixel numbers, or font sizes inside component implementations.
- **Don't** use `danger` red for delete actions in the deck. The swipe gesture is the affordance.
- **Don't** animate the ghost on every screen. Moments only.
- **Don't** add Lottie, Rive, Tamagui, gluestack, or any UI library without re-evaluating this file.
- **Don't** load custom fonts. System fonts only.
- **Don't** stack two glowing CTAs on a single screen — only one element gets `primaryGlow`.
