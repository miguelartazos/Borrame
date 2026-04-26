# Mosaic — Photo Atlas Visualization Plan

A GPU-rendered visualization that packs the user's gallery into a meaningful silhouette (app icon, year number, heart) and uses cell state to convey kept vs pending vs deleted. Reuses one rendering pipeline across three product moments: onboarding hook, post-commit "disintegrate" payoff, and year-end share card.

Reference implementations to study (do **not** copy code — license forbids redistribution):
- `enzomanuelmangano/demos` → `art-gallery` (10k photos, WebGPU+Nitro), `grid-visualizer` (path-mask via Skia Atlas), `atlas-button/animated-squares` (radial reveal), `atlas-sphere` (touch distortion), `particles-button/blast-effect` (disintegration).

---

## 0. Success criteria

- **Phase 0 (validation)**: testers say *"oh that's my gallery"* on first sight. No perf claim yet.
- **Phase 1 (in-product)**: post-commit screen renders ≥2k tiles at 60fps (CLAUDE.md C-1) with disintegrate animation; onboarding renders a 400-tile assemble in <800ms.
- **Phase 2 (scale)**: 4k tiles at 60fps on iPhone 13+; thumbnail load throughput ≥800/sec.
- **Phase 3 (share)**: 1080×1920 6s video exports in <8s on iPhone 13+; user shares to ≥1 social channel ≥10% of the time the screen is shown.

---

## 1. Architecture

```
PhotoKit (iOS)
  └─ Phase 0: expo-media-library getAssetsAsync → expo-image cached URIs
  └─ Phase 2: native module PHCachingImageManager.startCachingImages → JPEG bytes
        ↓
Skia.Image.MakeImageFromEncoded
        ↓
Atlas texture (one 2048×2048 atlas = 1024 tiles @ 64px)
        ↓
<Atlas image sprites transforms colors />
        ↑
useRSXformBuffer (worklet) ← SharedValue<progress, mode, deletedSet>
        ↑
Mask = Skia.Path (icon SVG outline, year text, heart) → cell.contains(x,y)
```

Single primitive, three drivers: assemble (onboarding), disintegrate (post-commit), zoomable (year wrap).

**Cell state encoding** (the actual product value, not just decoration):
- `kept` → full color thumbnail
- `pending` → yellow tint × 0.3 alpha overlay
- `deleted` → desaturated 0.15 alpha OR absent (negative space = freed bytes)

**Cell ordering**: by `creationDate ASC` (oldest top, newest bottom). Holes cluster temporally; user sees "2018 is finally clean" at a glance. Free differentiation vs CleanUp / Gemini.

---

## 2. File layout

New feature module per CLAUDE.md §6 — only create `shared` if used in ≥2 features.

```
src/features/mosaic/
  MosaicCanvas.tsx              # the <Atlas> renderer (reused across moments)
  useMosaicTiles.ts             # hook: gallery → tile descriptors (id, uri, ts, state)
  useMaskPath.ts                # hook: shape name → SkPath
  shapes/
    appIcon.ts                  # traced SVG path of borrame icon
    heart.ts
    yearNumber.ts               # builds path from a number string + SkFont
  layout/
    grid.ts                     # row-major grid layout
    pathPacker.ts               # cells filtered by path.contains; pre-computed table
  textures/
    atlasBuilder.ts             # composes N thumbnails → 2048² SkImage
    thumbnailLoader.ts          # Phase 0: expo-image; Phase 2: native module
  animations/
    assemble.ts                 # worklet: tiles fly in to grid positions
    disintegrate.ts             # worklet: deleted-set tiles blast outward
  share/
    shareCardExporter.ts        # Phase 3: frame loop → mp4
  selectors.ts                  # derived state from store
  __tests__/
    grid.spec.ts
    pathPacker.spec.ts
    atlasBuilder.spec.ts
    assemble.worklet.spec.ts
```

**Hooks into existing code (read-only on the consumer side):**
- `src/store/usePendingStore.ts` → read pending IDs
- `src/store/useHistory.ts` → read deleted IDs (for the diff)
- `src/db/commitLog.ts` → query historical deletes for year-wrap
- `src/features/pending/commitFlow.ts` → emit `onCommitComplete(deletedIds[])` event the mosaic listens for
- `src/features/permissions/*` → gate full mosaic behind full library access (CLAUDE.md P-1); fall back to test-drive sample (S-3) on Limited

No DB writes from mosaic — strictly read-only consumer (CLAUDE.md D-2).

---

## 3. Phase 0 — Static SVG-clipped grid (1 day)

**Goal**: validate the emotional hook with the cheapest possible implementation. Ship a static grid of the latest 400 photos, clipped to the Borrame icon silhouette via SVG `<ClipPath>`. **No Skia. No Atlas. No native module.**

**Stack**: `expo-media-library` + `expo-image` + `react-native-svg` clip path.

**Tasks**:
1. Trace `assets/icon.png` to an SVG path → `src/features/mosaic/shapes/appIcon.ts` (export `iconPath: string`, viewBox 1024×1024).
2. `useMosaicTiles({ limit: 400 })` — `MediaLibrary.getAssetsAsync({ first: 400, sortBy: 'creationTime', mediaType: 'photo' })`.
3. `MosaicGrid.tsx` — 20×20 grid of `<Image>` (uri = asset.uri, w/h 24px, `cachePolicy="memory-disk"`), wrapped in `<Svg>` with `<ClipPath><Path d={iconPath} /></ClipPath>` and `<Foreignobject>` — or simpler: a `MaskedView` from `@react-native-masked-view/masked-view` with the SVG icon as mask.
   - Fallback if `MaskedView` not desired: just clip-path on the View via `react-native-svg`'s `<ClipPath>` + `<G clipPath="url(#icon)">`.
4. Wire onto a debug screen at `app/debug.tsx` (already exists) → `/debug` route, behind `__DEV__` flag.
5. Show on 3 testers; record reactions.

**Definition of done**:
- 60fps scroll on iPhone 13.
- Renders correctly on Limited Library access (shows what's accessible only).
- ≥1 of 3 testers says "wait, that's my photos."
- Code shipped behind feature flag (`useSettings → mosaicEnabled = false` by default).

**Out of scope**: animation, tile state colors, deletion diff. This phase is pure UX validation.

---

## 4. Phase 1 — Skia Atlas mosaic (3–4 days)

**Goal**: in-product, animated, state-aware mosaic. The post-commit disintegrate is the headline payoff.

**Tasks**:

**Day 1 — atlas builder & static render**
1. `atlasBuilder.ts`:
   - Input: `Array<{ uri: string; index: number }>` length ≤1024.
   - For each: `expo-image-manipulator.manipulateAsync(uri, [{ resize: { width: 64, height: 64 } }], { base64: true })` → bytes → `Skia.Data.fromBase64` → `Skia.Image.MakeImageFromEncoded`.
   - Compose to one 2048×2048 `Skia.Surface.MakeOffscreen(2048, 2048)`; draw each tile at `(i%32)*64, (i/32|0)*64`.
   - Return `SkImage` + `Map<assetId, rectInAtlas>`.
   - Cache result in `expo-file-system` (key = hash of `assetIds.sort().join(',')`).
2. `MosaicCanvas.tsx`:
   - Props: `tiles: TileDescriptor[]; mask: SkPath; width; height; mode: 'assemble' | 'disintegrate' | 'static'`.
   - `useTexture` from `atlasBuilder` output.
   - `useRectBuffer(N)` → sprite rects from `atlasMap`.
   - `useRSXformBuffer(N)` → grid position × `mask.contains(cellCenter)` filter.
   - Cells outside mask: `val.set(0,0,0,0)` (hide).
3. Unit test: `pathPacker.spec.ts` — given a known path and 32×32 grid, count of inside cells matches a precomputed snapshot (CLAUDE.md T-1, no hard-coded oracle).

**Day 2 — state colors & onboarding moment**
4. Add `colors: Float32Array[]` to `<Atlas>`:
   - kept → `[1,1,1,1]` (no tint)
   - pending → `[1, 0.85, 0.2, 1]` blend mode `srcOver` at 0.3
   - deleted → `[0.5, 0.5, 0.5, 0.15]`
5. `assemble.ts` worklet: tiles start at random off-screen positions, spring into grid positions over 800ms with staggered delay = `random[i] * 200ms` (the `grid-visualizer` random-delay trick).
6. Wire onto onboarding step: new screen `app/(onboarding)/mosaic-hello.tsx`.
   - "You have 8,432 photos" header, mosaic assembles below.
   - Skip button always visible.

**Day 3 — disintegrate & post-commit hook**
7. `disintegrate.ts` worklet:
   - Input: `Set<assetId>` of just-deleted, `progress: SharedValue<number>`.
   - For each cell in set: at `progress=0` stay in place; at `progress=1` translate `(rand×400, rand×400+gravity)` and scale `→ 0`.
   - Non-deleted cells: spring inward to fill holes (or stay — choose visually).
8. Hook into `pending/commitFlow.ts`:
   - After successful commit, push event to a new `useMosaicEventBus` (zustand store with `lastDeletedIds: string[]; trigger: number`).
   - Mosaic component subscribes; on `trigger` change, runs disintegrate animation, then refetches state.
9. Add to post-commit screen (likely `app/(main)/pending.tsx` confirm flow).

**Day 4 — perf, edge cases, polish**
10. Memory check: `MosaicCanvas` `useEffect` cleanup must `image.dispose()`.
11. Device-class detection (use existing telemetry or `expo-device`): if `totalMemory < 3GB`, cap tiles at 400 and use `<Image>` fallback (Phase 0 grid).
12. Limited library handling: if permission status is `limited` or `denied`, render placeholder text + CTA (CLAUDE.md P-1, S-3).
13. i18n strings for all copy (CLAUDE.md C-9): "You have {{count}} photos", "{{count}} photos cleaned", etc.
14. Tests:
   - `atlasBuilder.spec.ts` — given mock URIs, returns expected atlas dimensions and rect map.
   - `commitFlow.test.ts` extension — verify `mosaicEventBus.trigger` increments on success.
   - `assemble.worklet.spec.ts` — pure math test (no Skia mocks): given t=0, cells at start positions; t=1, cells at grid positions (CLAUDE.md T-3 prefer integration over heavy mocks).
15. Performance test (`mosaic.perf.test.ts`) — assemble worklet completes 1024-cell update in <8ms (60fps budget = 16.6ms).

**Definition of done**:
- 2k tiles assemble at 60fps on iPhone 13.
- Post-commit disintegrate runs after every confirmed delete batch.
- Pending Bin yellow tint matches design.
- Behind `mosaicEnabled` flag in settings; default off; QA toggle on.
- TypeScript strict, ESLint clean, Jest passes (CLAUDE.md G-1, G-2, G-3).

---

## 5. Phase 2 — Native thumbnail module + scale to 4k tiles (4–5 days)

**Goal**: remove the `expo-media-library` thumbnail bottleneck (~50/sec) and unlock 4k-tile mosaic at 60fps for the year-wrap moment.

**Tasks**:
1. Create local Expo Module: `modules/photo-thumbnails/` (Expo Modules API, Swift).
   - API: `requestThumbnails(assetIds: string[], size: number): Promise<{ id: string; bytes: Uint8Array }[]>`.
   - Implementation: `PHCachingImageManager.startCachingImages(for: assets, targetSize: CGSize(64,64), contentMode: .aspectFill, options: opts)`; then per-asset `requestImage(...)` returning JPEG via `UIImageJPEGRepresentation(0.7)`.
   - Async, batched (concurrent 8), backpressure-aware.
2. `thumbnailLoader.ts` Phase 2 implementation that wraps the module; falls back to Phase 0 path if module unavailable (CLAUDE.md §9 item 10).
3. Multi-atlas support: when N > 1024, build floor(N/1024) atlases; render multiple `<Atlas>` components in same `<Canvas>`.
4. `useMaskPath.ts` adds `'year'` shape: takes a 4-digit string, builds `Skia.Path.MakeFromText('2026', x, y, font)` with a bold sans-serif font (CLAUDE.md need to bundle font asset).
5. Pinch + pan gestures (gesture-handler) for the year-wrap fullscreen mode; double-tap snaps to grid (per `art-gallery` UX).
6. Tests:
   - Native module mocked at boundary; logic tests independent.
   - `multiAtlas.spec.ts` — 3000 tiles → exactly 3 atlases with correct id-to-atlas mapping.

**Risks**:
- App size: native module + multi-atlas adds ~150KB. Acceptable.
- Memory: 4 atlases × 16MB = 64MB GPU. Cap to 3 atlases on iPhone 12 / lower.
- Build pipeline: requires `expo prebuild` + EAS build (not Expo Go). Confirm `ios/` already committed in repo (it is — `swipeclean/ios` exists, so already prebuild-aware).

**Definition of done**:
- 4k tiles render at 60fps on iPhone 13+.
- Native module loads <500ms cold, ≥800 thumbnails/sec sustained.
- Pinch-to-zoom on year-wrap reveals individual photos at 1:1.
- EAS preview build green (CLAUDE.md G-5).

---

## 6. Phase 3 — Share card video export (3–4 days)

**Goal**: the Spotify Wrapped moment. User taps "Share my year" → 6-second mp4 → social.

**Tasks**:
1. `shareCardExporter.ts`:
   - Render mosaic frame-by-frame at 30fps × 6s = 180 frames, 1080×1920.
   - Per-frame: drive `progress: SharedValue` to target value, then `canvasRef.current.makeImageSnapshot()` → PNG bytes.
   - Encode frames → mp4 via `react-native-ffmpeg-kit` (NEW DEP — add in this phase only) or use `react-native-skia-video` if it ships an encoder.
2. Privacy: explicit confirm modal before saving, default destination = `expo-file-system` cache (NOT camera roll). User can then share via `Share.share` (CLAUDE.md P-4).
3. Overlay text: "Borrame · Cleaned 2.3 GB · 1,247 photos · 2026" (i18n).
4. Watermark logo bottom-right.
5. Test on real device: encoding time <8s on iPhone 13.

**Definition of done**:
- Video exports correctly to Files / Photos / Share sheet.
- Watermarked.
- All on-device (no network).
- Apple's "App Privacy" labels need no change (still no data leaves device).

---

## 7. Cross-phase concerns

### Permissions (CLAUDE.md P-1, P-3)
- **Full**: full mosaic.
- **Limited**: render only the assets user picked; banner suggesting upgrade (already exists at `LimitedAccessBanner.tsx`, reuse).
- **Denied**: hide mosaic entry points; show test-drive demo (S-3).

### Memory
- One `SkImage` atlas = 16MB GPU. Cap at 3 atlases (48MB) until Phase 2 device-tier check is in place.
- Always `dispose()` on unmount.
- Never run mosaic and deck simultaneously (gate via route — mosaic is on dedicated screens, not overlaid).

### Battery / thermal
- GPU-heavy. Runs only when explicitly viewed (onboarding screen, post-commit screen, year-wrap screen). Not on home / deck.
- No idle animation; pause when screen not focused (`useIsFocused` from expo-router).

### Telemetry (PostHog already wired)
- `mosaic_shown { mode, tile_count, device_tier }`
- `mosaic_assemble_complete { duration_ms }`
- `mosaic_disintegrate_complete { deleted_count }`
- `mosaic_share_started`, `mosaic_share_completed`
- Opt-in respect (CLAUDE.md P-4).

### i18n (CLAUDE.md C-9)
- All visible strings via `i18next`. New keys under `mosaic.*` namespace.

### Feature flag
- `useSettings.mosaicEnabled` — default `false` Phase 0; `true` Phase 1 after QA.

---

## 8. Risks & mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Limited library users (many on iOS 17+) get a degraded experience | High | Med | Phase 0 already handles; never block onboarding flow on mosaic |
| GPU thermal throttle on long sessions | Med | Med | Mosaic-bearing screens have a 10s auto-pause if backgrounded; never overlap with deck |
| `expo-image-manipulator` slow at 1k+ thumbnails | High | High at scale | This is exactly why Phase 2 exists; Phase 0/1 capped at 400/2k tiles |
| Enzo's license (NOT MIT) | Cert | Med | Internalize patterns only; never copy files; cite Enzo in `mosaic/README.md` |
| App rejected for "excessive battery use" | Low | High | Foreground-only rendering; pause when out of focus; opt-in feature flag for production rollout |
| Memory pressure on iPhone SE / older | Med | Med | Device-tier detect; Phase 0 fallback path |
| `react-native-ffmpeg-kit` adds ~30MB to bundle | High | Med | Only ship in Phase 3; investigate `react-native-skia-video` first |

---

## 9. Open questions for Miguel

1. **Icon path source** — do you have a vector source for `assets/icon.png` (Figma / SVG)? If yes, manual trace; if no, I'll auto-trace via `imagetracer` and hand-clean.
2. **Onboarding placement** — does the mosaic-hello step replace or augment the existing onboarding sequence under `app/(onboarding)/`?
3. **Year-wrap trigger** — calendar (Dec 26 every year) or anniversary of first install? Both are 1 line; just need preference.
4. **Share card watermark style** — Borrame logo only, or include `borrame.app` URL / handle?
5. **Phase 4 (WebGPU + Nitro art-gallery clone)** — do we want it on the roadmap or explicitly drop? My recommendation: drop. It's a tech demo, not a Borrame value prop.

---

## 10. Schedule (working days, single dev)

| Phase | Days | Cumulative |
|---|---|---|
| 0 | 1 | 1 |
| 1 | 4 | 5 |
| 2 | 5 | 10 |
| 3 | 4 | 14 |

Total ~3 weeks for full feature. **Recommendation**: ship Phase 0 this week, decide Phase 1+ based on tester reactions.
