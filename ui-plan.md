# Plan: Frontend redesign (attractive, interactive, smooth)

**Goal:** Make Hushscribe look and feel like a premium creative tool (in the class of Linear, Raycast or Descript) without losing what makes it work: it runs offline, it's private, the bundle stays small, and it's fast on cheap laptops.

---

## 1. Where we are today

What works:
- The structure holds up: sidebar, start screen, and a workspace with player, transcript and timeline.
- Light and dark themes come from CSS variables, and focus rings are in place.
- Every feature is there: captions, speakers, rules, find and replace, burn to MP4, and six export formats.

What holds it back:
| Area | Problem |
| --- | --- |
| Visual identity | System font, flat grey panels, one blue accent and no depth. It looks like a settings page, not a product. |
| Hierarchy | The left column is a long stack: player, then meta, status, 7 export buttons, the edit bar and 3 collapsible panels. The main actions (Export, Burn MP4) carry the same weight as Undo. |
| Start screen | Three plain `<select>`s and a dashed box. The privacy and speed story is buried in small grey text. |
| Feedback | Progress is a bare `<progress>` bar. New lines appear with no motion, nothing confirms an export, and finishing a job has no payoff. |
| Controls | Buttons are text only (no icons), the native video controls don't match the app, and there are no tooltips with keyboard shortcuts. |
| Timeline | Works, but it looks basic: no time ruler, a thin red playhead, and segments don't show speaker colours strongly. |
| Code | All styles live in one 286-line `index.css` with no spacing, shadow or motion tokens, and there are no shared UI primitives. |

---

## 2. Design direction (recommended: "Midnight Studio")

- **Dark first, with an equally polished light theme.** Deep ink background (`#0b0b10`), raised panels a few steps lighter, and soft 1px borders with an inner highlight that give a glass edge.
- **Signature accent:** an indigo → violet gradient (`#6d7cff → #a46bff`), used sparingly on the primary button, the active line, the progress bar, the playhead and the dropzone glow. A green "private" chip carries the trust message.
- **Type:** Inter Variable for the UI (already bundled for captions, so it costs nothing), tabular numbers for timestamps, and a 12/13/15/18/24/34 scale with tighter tracking on headings.
- **Depth:** 3 elevation levels (flat, raised, overlay), shadows tuned separately for dark and light, and an `backdrop-filter` blur on floating bars.
- **Motion:** quick and purposeful. 120ms for hover, 200ms for state changes, 320ms for layout. Easing is `cubic-bezier(.2,.8,.2,1)`. Everything respects `prefers-reduced-motion`.
- **Icons:** a consistent 1.5px stroke set (Lucide-style) next to every action label.

Alternatives, if you'd rather: **"Paper"** (warm, editorial, light first, serif headings) or **"Polish only"** (keep today's look, just tidy spacing, icons and hierarchy).

---

## 3. Constraints (do not break)

1. **Offline and private:** no CDN fonts, scripts or images. Everything is bundled and precached.
2. **Bundle budget:** the UI may add at most ~40 KB gzipped. No Tailwind rewrite, no component framework, no framer-motion. Plain CSS (with `@layer`), the View Transitions API, and WAAPI cover it.
3. **Speed:** animate only `transform` and `opacity`. The transcript can have thousands of lines, so no per-line JS animation after first paint.
4. **Tests:** keep the class hooks the e2e test uses (`.dropzone`, `.seg [contenteditable]`, `.status.ok`, `.status.error`, `button.new`). Unit tests and `npm run test:e2e` must stay green.
5. **Accessibility:** WCAG AA contrast in both themes, 40px touch targets on mobile, a full keyboard path, and visible focus.
6. **Captions:** caption rendering on the canvas and in the burned MP4 must not change. This redesign covers the UI around it.

---

## 4. Phases

Each phase ships on its own, gets a before/after screenshot and is committed separately.

### Phase 0: Foundation (tokens and primitives)
- Split `index.css` into `styles/tokens.css`, `base.css`, `components.css`, and a CSS file per feature, ordered with `@layer`.
- Tokens: colour ramps (bg/surface/border/text in 4 steps, plus accent, ok, warn, err), spacing (4px grid), radius (6/10/14/20), shadows, motion durations and easings, z-index.
- Theme switch: System / Light / Dark, stored in localStorage, set through `data-theme` on `<html>`.
- Small React primitives in `src/ui/`: `Button` (primary / secondary / ghost / danger, sm/md, icon slot, loading state), `IconButton`, `Segmented`, `Select`, `Switch`, `Tooltip` (with a shortcut `Kbd`), `Menu`/`Popover`, `Tabs`, `Badge`, `Toast` (with a `useToast()` hook), `Card`.
- Icons: `lucide-react` with tree-shaken named imports (~0.5 KB per icon), or a hand-made SVG sprite if we want zero dependencies.

### Phase 1: App shell and sidebar
- Logo mark (a waveform glyph in the accent gradient) and the wordmark, plus a "Private · Offline" chip.
- A real primary button for "New transcript" with a ⌘N hint.
- Project search field, shown once there are more than 6 projects.
- Project rows: a video or audio icon, the name, duration, relative time ("2 h ago") and a small progress ring for unfinished runs. Delete moves to a hover ⋯ menu with an undo toast instead of deleting at once.
- The sidebar collapses to an icon rail (⌘\\). The theme switch and an "About / shortcuts" link sit in the footer.

### Phase 2: Start screen (first impression)
- Hero: a large headline and a soft animated aurora/waveform backdrop (CSS only, paused for reduced motion).
- Trust row with 3 badges: *Never leaves your device* · *Works offline* · *No limits, no watermark*.
- **Dropzone redesign:** a large glass card with an animated gradient border while dragging, file-type chips, a "Choose file" button, a paste and keyboard hint, and a short scale/glow pulse when a file drops.
- **Model picker as 3 selectable cards** (Fast / Balanced / Best) showing download size, a speed vs accuracy meter, a "Recommended for your device" badge and a "cached ✓" mark once downloaded.
- Language: a searchable combobox. Output: a segmented control (Transcript | English).
- A device status chip ("⚡ GPU accelerated" or "CPU mode: slower") with a tooltip explaining why.
- Custom words stay as a tidy expandable section, shown as removable chips.

### Phase 3: Processing experience
- A **stepper**: Reading audio → Downloading model → Finding speech → Transcribing. Each step gets an icon, a check when done and an animated gradient progress bar.
- Live stats: MB downloaded, the ×realtime speed, ETA, and audio processed against the total.
- The transcript fills in with skeleton lines, and each new line fades and slides up (CSS keyframes on newly added rows only).
- **Finish moment:** a summary card ("Transcribed 4:39 in 31 s · 9× realtime on GPU"), a short accent shimmer, a toast, and a nudge toward Export or Burn.

### Phase 4: Workspace redesign
- **Top bar** across the workspace:
  - The project title, editable in place.
  - Meta chips: language, model, duration.
  - Icon buttons for Undo / Redo / Find with shortcut tooltips.
  - An **Export ▾** menu listing each format with its description (replaces 7 loose buttons).
  - A primary **Burn MP4** button with a progress state.
- **Left column:**
  - The player sits in a card with **custom controls**: play/pause, a scrubber that marks segments and the active caption, playback speed (0.75–2×), volume and fullscreen.
  - Below it, a **tabbed inspector** (Captions | Speakers | Rules) replaces the three stacked `<details>`. Each tab shows a count badge (for example "Rules · 3 issues").
  - Caption presets become visual thumbnails showing the actual style.
- **Transcript editor:**
  - Roomier rows and timestamp pills.
  - Speaker chips with coloured avatars.
  - The active line gets a gradient accent bar and a smooth background transition.
  - The karaoke word highlight is kept.
  - A floating hover toolbar (split, merge, delete) on a blurred surface.
  - Issue badges carry tooltips.
  - "Follow playback" becomes a pill that appears when you scroll away ("↓ Back to playhead").
- **Timeline:**
  - A time ruler with ticks.
  - A gradient waveform.
  - Rounded clips tinted by speaker colour.
  - An accent playhead with a draggable head and a time bubble.
  - A zoom slider, ⌘-scroll zoom and snapping feedback while dragging edges.

### Phase 5: Motion and micro-interactions
- View Transitions API for start ↔ workspace and for switching projects, falling back to an instant switch.
- Buttons: a press scale of 0.98, a gradient sheen on the primary button on hover, and a spinner in the loading state.
- Toasts for export saved, burn complete, project deleted (with Undo) and new version ready (replaces the update banner).
- A **⌘K command palette**: open a project, export as…, toggle theme, find, burn, show shortcuts.
- A shortcuts sheet (`?`).

### Phase 6: Responsive and accessibility
- Below 860px: a sticky player on top and a bottom tab bar (Transcript · Timeline · Style · Export). The sidebar becomes a drawer.
- 40px touch targets, contrast check on both themes, `aria-live` for progress and toasts, and focus trapping in menus and the palette.

### Phase 7: Polish and QA
- Empty states with small line illustrations: no projects, no speech found, no speakers yet.
- Restyle the crash screen and error states, with friendly copy and a "copy details" button.
- Before/after screenshots of every screen in both themes and at mobile width.
- Check that `npm test`, `npm run test:e2e` and `npm run lint` pass, compare bundle size with today's, and run Lighthouse (performance and accessibility ≥ 95).
- Optional: move the marketing site (`public/site.css`) onto the same tokens so the site and app feel like one product.

---

## 5. Suggested order and size

| Phase | Effort | Visible impact |
| --- | --- | --- |
| 0 Foundation | M | Low (it enables everything else) |
| 1 Shell + sidebar | S | Medium |
| 2 Start screen | M | **High** (first impression) |
| 3 Processing | S–M | **High** (the "wow" moment) |
| 4 Workspace | L | **High** (where users spend their time) |
| 5 Motion + ⌘K | M | Medium–High |
| 6 Responsive/a11y | M | Medium |
| 7 Polish/QA | S | Medium |

**Recommended path:** 0 → 2 → 3 → 4 → 1 → 5 → 6 → 7. The foundation comes first, then the screens people judge the app by.

## 6. Decisions needed before starting
1. Visual direction: **Midnight Studio** (recommended), Paper, or Polish only.
2. Icons: `lucide-react` (recommended, tree-shaken) or a hand-made SVG sprite.
3. Whether the ⌘K command palette is in scope now or later.

---

## 7. Status (2026-12-01)

**Done** (commits 6a4cf31, 57789ea): Midnight Studio chosen, with lucide-react icons.
- Phase 0: tokens, the System/Light/Dark switch, primitives (Tabs, Menu, toasts, Range, tooltips) and the stylesheet split into `src/styles/`.
- Phases 1–4: the sidebar, start screen, processing view and workspace.
- Phase 5, partly: view transitions, toasts and micro-interactions.
- Phase 6, partly: phone layout.
- Checks: unit tests, lint and the offline e2e test pass. The bundle grew by about 11 KB of gzipped JS and 7 KB of gzipped CSS.

**Not done yet:**
- Sidebar collapsing to an icon rail.
- Renaming a project in place.
- Undo toast for deleting a project (it still asks to confirm).
- Lighthouse pass.

**Also done:** the ⌘K command palette (actions, edits, exports, panels, theme, projects, recent commands), the `?` shortcuts sheet and Space for play/pause. The marketing site (`site/*.ts`, `public/site.css`) now uses the same tokens, with a hero mockup of the app, icon cards, and a new favicon, app icons and OG image.
