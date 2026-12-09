# Material 3 UI Redesign — Design Spec

**Goal:** Replace the current shadcn/Tailwind design layer with a Material 3 design system using IUC brand colours, covering all 27 pages of coursefile.ai with professional academic SaaS appearance, dark mode, and three responsive navigation modes.

**Architecture:** Big-bang approach on an isolated feature branch (`feature/m3-redesign`). Build design tokens → shared components → navigation shell → all pages. Merge only when the full redesign is complete. No mixed UI.

**Tech Stack:** React 19, Next.js 16 App Router, Tailwind 4 (restyled with M3 tokens), `@material/material-color-utilities` (palette generation), Material Symbols (icon font via wrapper), Roboto (via next/font), Motion.js, Tiptap 3.

---

## 1. Design Tokens

### 1.1 Colour Generation

Use `@material/material-color-utilities` to generate the full M3 palette programmatically from seed `#014181` (IUC navy). The library produces all tonal palettes (primary, secondary, tertiary, error, neutral, neutral-variant) with tonal steps 0–100 for both light and dark schemes.

**Brand colour inputs:**
- Primary seed: `#014181` (IUC navy)
- Secondary seed: `#19B5E8` (IUC sky blue accent) — injected as custom colour
- Tertiary seed: `#157A50` (IUC verified emerald) — injected as custom colour
- Error: M3 default (`#BA1A1A`)

**Output:** CSS custom properties following Google's naming convention:
```css
--md-sys-color-primary
--md-sys-color-on-primary
--md-sys-color-primary-container
--md-sys-color-on-primary-container
--md-sys-color-secondary
--md-sys-color-secondary-container
/* ... all 29 M3 colour roles ... */
```

**Custom colour roles (not in M3 spec):**

| Band | Light stroke / container / on | Dark stroke / container / on | Icon |
|---|---|---|---|
| Excellent (90+) | `#157A50` / `#C2F0D8` / `#0A3D28` | derived from tertiary | check_circle |
| Good (70–89) | `#8A6500` / `#FFDFA0` / `#261A00` | derived | info |
| Needs attention (<70) | `#BA1A1A` / `#FFDAD6` / `#410002` | from error role | warning |

Pill text for accent: `#00507A` on `#D4F0FB` (7:1+ contrast).

**Dark mode:** Generated from same seeds by the library. Applied via `.dark` class on `<html>`, matching the current theme system (localStorage + system preference sync).

### 1.2 Typography

Load Roboto (400, 500, 700) via `next/font/google`. Apply `font-variant-numeric: tabular-nums` globally.

| Role | Size/Line/Weight | Letter spacing |
|---|---|---|
| Headline large | 32/40/400 | — |
| Headline medium | 28/36/400 | — |
| Title large | 22/28/400 | — |
| Title medium | 16/24/500 | 0.15px |
| Title small | 14/20/500 | 0.1px |
| Body large | 16/24/400 | 0.5px |
| Body medium | 14/20/400 | 0.25px |
| Body small | 12/16/400 | 0.4px |
| Label medium | 12/16/500 | 0.5px |

### 1.3 Shape

| Element | Radius |
|---|---|
| TextField | 4px |
| Chip | 8px |
| Card | 12px |
| FAB, large card | 16px |
| Hero card, side sheet, search bar | 28px |
| Button | 20px (pill) |
| Nav item | 28px (pill) |

### 1.4 Elevation

Cards are flat — use tonal surface colours, no shadows. Only FABs and floating panels get shadows:
- FAB: `0 1px 3px 1px rgba(0,0,0,.15), 0 1px 2px rgba(0,0,0,.3)`
- Floating panel: `0 4px 8px 3px rgba(0,0,0,.15), 0 1px 3px rgba(0,0,0,.3)`
- Modal scrim: `rgba(0,0,0,.32)`

### 1.5 State Layers & Motion

- Hover: 8% overlay of content colour
- Pressed: 14% overlay
- Focus: 3px primary outline, 2px offset (`:focus-visible` only)

Motion:
- Score rings: 0 → score over 700ms, `cubic-bezier(.2, 0, 0, 1)`
- Colour/shadow transitions: 150ms
- Panels/sheets: spring slide 200ms
- All instant under `prefers-reduced-motion`

---

## 2. Icon System

### 2.1 Material Symbols Font

Load Material Symbols Rounded via Google Fonts CDN (weight 400, optical size 24px). Use 18px inside chips and buttons.

### 2.2 Icon Wrapper Component

```typescript
// <Icon name="settings" size={24} weight={400} fill={false} />
```

Single component wrapping `<span className="material-symbols-rounded">`. Props control CSS `font-variation-settings` for weight, grade, optical size, and fill.

### 2.3 Migration

Replace all 32 Lucide imports with `<Icon name="..." />` calls. Mapping table from Lucide names to Material Symbol names (e.g., `Settings` → `settings`, `Upload` → `upload`, `FileText` → `description`, `BookOpen` → `menu_book`).

---

## 3. Navigation Shell

One `<AppShell>` layout component renders the correct navigation based on viewport width.

### 3.1 NavDrawer (1200px+)

- 280px fixed width, `surface-container-low` background
- Logo "coursefile.ai" in primary colour (Title large)
- Extended FAB "New Coursefile": `primary-container` background, shadow, 16px radius, plus icon
- Nav items: 56px height, 28px pill radius
  - Active: `secondary-container` background, `on-secondary-container` text, `aria-current="page"`
  - Inactive: `on-surface-variant` text
- Items: Home, Programmes & Courses, Coursefiles, Documents, JARVIS
- "Recent coursefiles" section: mini ScoreRings (28px) + code + score
- Divider + Settings link at bottom

### 3.2 NavRail (600–1199px)

- 80px fixed width, `surface-container-low` background
- FAB icon-only (56px circle, primary-container) at top
- Nav items: icon centred, label below (12px Label medium)
- Active: 56px pill indicator behind icon
- Same 5 items + Settings

### 3.3 NavBar (<600px)

- Fixed bottom, 80px height, `surface-container` background
- 5 items max: Home, Coursefiles, Documents, JARVIS, Settings
- 64x32 pill indicator over active icon
- FAB floats bottom-right: 56px, 16px above bar edge

### 3.4 Responsive Switching

CSS container queries or `matchMedia`:
- `>= 1200px`: drawer
- `600–1199px`: rail
- `< 600px`: bottom bar + FAB

---

## 4. Shared Components (24)

### 4.1 Data Display

| Component | Spec |
|---|---|
| `ScoreRing` | SVG circle, `pathLength=100`, `stroke-dasharray: {score} 100`, rotated -90deg. Sizes: 28, 40, 48, 72, 128. Number centred. `role="img"`, `aria-label="Quality score: {n} out of 100"`. Animated 700ms. |
| `ScoreBand` | Chip with score colour + icon. Excellent (90+): tertiary + check_circle. Good (70–89): custom amber + info. Needs attention (<70): error + warning. |
| `StatusChip` | 28px height, 8px radius, Label medium, 16px leading icon. Variants: Completed, Processing, Needs review, Failed, Connected, Needs attention, Not configured. |
| `CoursefileCard` | Code (700 weight), name, ScoreBand chip, ScoreRing 72px, documents-at-90+ progress bar, updated text, action buttons. 1px error border when score <70. |
| `DocumentCard` | 4px left accent in score colour, type icon in 40px primary-container circle, title, page count, ScoreBand, progress bar, Open/DOCX/PDF/regenerate actions. |
| `ListRow` | Min 72px height, leading 40px circle icon, two text lines, trailing chip, score progress bar, overflow menu. Selected: secondary-container. |

### 4.2 Input

| Component | Spec |
|---|---|
| `Button` | Pill (radius 20), 40px height, 48px touch target. Variants: filled (primary), tonal (secondary-container), outlined (outline border), text, danger (error). Optional 18px leading icon. |
| `IconButton` | 40px circle, 48px touch target. `aria-label` required. |
| `FilterChip` | 32px height, 8px radius. Selected: secondary-container + leading check. Unselected: outlined. |
| `SearchBar` | 56px height (48 in lists), pill shape, surface-container-high. Leading search icon, placeholder text. |
| `TextField` | Outlined variant, 56px height, 4px radius, floating label notched into border. Focus: primary outline. |
| `Switch` | 52x32px. On: primary track, check icon in thumb. Off: outline track, empty thumb. |
| `Icon` | Wrapper for Material Symbols Rounded. Props: name (string), size (18/24), weight (400), fill (boolean). |

### 4.3 Layout

| Component | Spec |
|---|---|
| `Card` | Filled: surface-container, 12px radius. Outlined: outline-variant border, surface-container-lowest, 12px radius. |
| `Tabs` | Primary tabs, 48px height, 3px primary indicator on active. |
| `Stepper` | Three-step horizontal. Done: filled primary circle + check. Current: filled primary + number. Upcoming: outlined circle + number. |
| `Breadcrumb` | Body medium, primary-coloured links, chevron separators, last item plain with `aria-current`. |
| `EmptyState` | Large muted icon (48px), title (Title large), one body line, one action Button. |
| `Fab` | Extended: 56px height, 16px radius, leading icon + label. Primary: primary-container. JARVIS: tertiary-container. One per screen. |
| `SideSheet` | 400px width, 28px left radius, surface-container-low, scrim behind. Focus trapped while open. Return focus on close. Escape closes. |
| `NavDrawer` | See Section 3.1 |
| `NavRail` | See Section 3.2 |
| `NavBar` | See Section 3.3 |

---

## 5. Pages

### 5.1 Home (`/workspace`)

- Top bar: SearchBar (flex, max 720px) + notification IconButton + avatar circle (40px, primary-container)
- Greeting: Headline large "Good morning, [name]" + institution name (Body large, on-surface-variant)
- Two-column flex layout (basis 560px left, 320px right):
  - **Left:** "Active coursefiles" (Title large) + CoursefileCard grid (flex-wrap)
  - **Right:** Usage meter card, recent activity ListRows, JARVIS quick panel
- Mobile (<600): single column, right stacks below
- FAB "New Coursefile" on mobile

### 5.2 Coursefiles (`/workspace/coursefiles`)

- FilterChip row: All, Completed, Processing, Needs review + sort button
- CoursefileCard grid (flex-wrap, basis 400px)
- "Generating" card variant: animated progress, pulsing ScoreRing, cancel button
- EmptyState when empty

### 5.3 CoursefileDetail (`/workspace/coursefiles/:id`)

- Breadcrumb: Home > Coursefiles > [code]
- Hero card (surface-container, 28px radius): ScoreRing 128px + code (Headline medium) + name + StatusChip + ScoreBand + metadata row (date, tokens, cost, duration icons with labels) + action buttons (Download All filled, View in Drive tonal, Re-generate All outlined)
- "Documents" heading + "X of 7 at 90+" count
- DocumentCard grid (flex-wrap, basis 400px)

### 5.4 Documents (`/workspace/documents`)

- SearchBar 48px + FilterChip row (by doc type)
- ListRow layout with multi-select (checkbox, secondary-container on selected, contextual action bar)
- Sort options: score, date, type, course

### 5.5 DocumentsNew (SideSheet)

- SideSheet slides from right (400px, scrim)
- Form: TextField title, dropdown type, dropdown course, textarea notes
- Footer: Cancel text + Create filled
- Focus trapped, Escape closes

### 5.6 Editor (`/workspace/documents/:id`)

- Three-panel layout:
  - **Editor (flex 1):** Tiptap with M3 sticky toolbar (IconButtons grouped with dividers), surface-container-lowest content area
  - **Drag divider:** resizable split handle
  - **AI panel (400px, collapsible):** Tabs (Draft | Findings | History)
    - Draft: JARVIS-generated content, Apply + Regenerate buttons
    - Findings: MQA compliance callout cards (severity colours)
    - History: vertical version timeline with dots, timestamps, score changes, Restore buttons
- Bottom bar: auto-save indicator, word count, ScoreRing 40px
- Mobile: tabs switch between editor and AI panel (no split)

### 5.7 Upload Step 1 (`/workspace/coursefiles/new`)

- Stepper (step 1 active)
- Drop zone card (outlined, dashed border, 28px radius): upload icon, title, format note, Browse button
- File selected: name + size + remove button, Continue filled button

### 5.8 Upload Step 2 (Review)

- Stepper (step 2 active)
- Editable cards: Course info (TextFields), CLOs table, Assessments table, SLT card
- Validation warnings as callout boxes
- Back outlined + Generate filled

### 5.9 Upload Step 3 (Generate)

- Stepper (step 3 active/done)
- 7 document rows with real-time status (waiting → generating spinner → completed ScoreBand + score)
- Pipeline progress messages
- Completion: ScoreRing 128px + summary + View Coursefile + Download All

### 5.10 Programmes (`/workspace/programmes`)

- Expandable programme rows: name, course count, average ScoreRing 48px
- Expanded: nested course ListRows
- Click course → CoursefileDetail
- EmptyState if none

### 5.11 Chat (`/workspace/agents/jarvis`)

- Two-column: conversation list (280px) + active chat (flex 1)
- Conversation list: SearchBar 48px, conversation rows with title + date + preview
- Chat: user bubbles right (primary-container), JARVIS left (surface-container), markdown rendered, inline DocumentCards
- Input: auto-growing TextField + attach IconButton + send IconButton
- Context chip above input (current course/project)

### 5.12 ChatHistory

- Full-width conversation list (no active chat). Each row: title, date, message count, course chip.

### 5.13 ChatPanel (global)

- JARVIS Fab (tertiary-container, sparkle icon) on every page
- Opens 460x700px floating panel, bottom-right, 28px radius, surface-container-low, scrim
- Compact chat: messages + input, no conversation list
- "Open full chat" link at top
- Collapses to Fab on close

### 5.14 Settings (11 pages, shared layout)

Left nav (224px, grouped links) + content area (flex 1, cards with forms).

| Page | Route | Key content |
|---|---|---|
| Overview | `/settings` | Institution name, logo, tier badge, usage stats |
| Members | `/settings/members` | Member table (ListRows), invite form, role dropdowns |
| Subscription | `/settings/subscription` | Plan cards (Free/Basic/Pro), usage meter, billing history |
| AI | `/settings/ai` | Provider selector, API key TextField, model dropdown, test button |
| WhatsApp | `/settings/whatsapp` | Session StatusChip, pairing code, phone, disconnect |
| Drive | `/settings/drive` | Connection StatusChip, folder selector, auto-upload Switch |
| Rulesets | `/settings/rulesets` | Ruleset table, version, status, verify/retire actions |
| Templates | `/settings/templates` | Template list, preview, upload, version history |
| Knowledge | `/settings/knowledge` | Upload drop zone, document list, processing status |
| Audit | `/settings/audit` | Filterable log table, export button |
| Security | `/settings/security` | 2FA Switch, session list, password change, account deletion |

---

## 6. Accessibility

- Text contrast 4.5:1, large text and icons 3:1. Verified after palette generation.
- Real `<button>`, `<a>`, `<input>` elements. Icon-only buttons need `aria-label`.
- Decorative SVGs/icons: `aria-hidden="true"`.
- Score and status never colour-only: each has icon + text label.
- SideSheet and floating panel: focus trap while open, return focus on close.
- `prefers-reduced-motion`: all animations instant.
- Touch targets: 48px minimum (buttons drawn 40px with padding to reach 48px).
- Bottom nav items: 48px+ height.

---

## 7. File Structure

### New files

```
src/
  styles/
    tokens.css                  # Generated M3 CSS variables (light + dark)
    typography.css              # Roboto type scale classes
  components/
    m3/
      icon.tsx                  # Material Symbols wrapper
      button.tsx                # M3 Button (filled/tonal/outlined/text/danger)
      icon-button.tsx           # M3 IconButton
      card.tsx                  # M3 Card (filled/outlined)
      text-field.tsx            # M3 TextField with floating label
      search-bar.tsx            # M3 SearchBar
      switch.tsx                # M3 Switch
      filter-chip.tsx           # M3 FilterChip
      tabs.tsx                  # M3 Tabs
      side-sheet.tsx            # M3 SideSheet with focus trap
      fab.tsx                   # M3 FAB (extended + icon-only)
      empty-state.tsx           # EmptyState
      breadcrumb.tsx            # Breadcrumb
      stepper.tsx               # 3-step Stepper
      score-ring.tsx            # SVG ScoreRing (animated)
      score-band.tsx            # Score band chip
      status-chip.tsx           # Status chip
      coursefile-card.tsx       # CoursefileCard
      document-card.tsx         # DocumentCard
      list-row.tsx              # ListRow
    layout/
      app-shell.tsx             # Responsive shell (drawer/rail/bar)
      nav-drawer.tsx            # Desktop drawer
      nav-rail.tsx              # Tablet rail
      nav-bar.tsx               # Mobile bottom bar
  scripts/
    generate-tokens.ts          # Runs @material/material-color-utilities → tokens.css
```

### Modified files

```
src/app/globals.css             # Replace OKLch palette with M3 token imports
src/app/layout.tsx              # Roboto font, Material Symbols link
src/app/workspace/layout.tsx    # Replace Sidebar with AppShell
src/app/workspace/page.tsx      # Home redesign
src/app/workspace/coursefiles/   # Coursefiles + detail redesign
src/app/workspace/documents/    # Documents + editor redesign
src/app/workspace/settings/     # All 11 settings pages
src/app/workspace/programmes/   # Programmes redesign
src/app/workspace/agents/       # JARVIS chat redesign
src/app/page.tsx                # Landing page restyle
components.json                 # Update shadcn config if needed
```

### Removed

```
src/components/ui/              # Old shadcn primitives (replaced by m3/)
src/components/app/sidebar.tsx  # Replaced by layout/nav-drawer + nav-rail + nav-bar
```

---

## 8. Implementation Phases

All work on `feature/m3-redesign` branch. Merge only when complete.

| Phase | Scope | Depends on |
|---|---|---|
| 1 | Token generation script + tokens.css + typography + globals.css rewrite | — |
| 2 | Icon wrapper + all 24 M3 components | Phase 1 |
| 3 | AppShell + NavDrawer + NavRail + NavBar + workspace layout | Phase 2 |
| 4 | Home + Coursefiles + CoursefileDetail | Phase 3 |
| 5 | Documents + DocumentsNew + Editor (rebuilt) | Phase 3 |
| 6 | Upload flow (3 steps) + Programmes | Phase 3 |
| 7 | JARVIS Chat + ChatHistory + ChatPanel | Phase 3 |
| 8 | Settings (11 pages) | Phase 3 |
| 9 | Landing page restyle + dark mode polish + responsive testing | Phase 1–8 |
| 10 | Lucide → Icon migration (remove all Lucide imports) | Phase 2 |

---

## 9. Constraints & Non-Goals

**Constraints:**
- No new component libraries (no MUI, no Vuetify). Build M3 components with Tailwind + base-ui-react.
- Keep server-first architecture (RSC). Client components only where interactivity required.
- Keep Tiptap for the editor — restyle, don't replace.
- Keep existing backend/API unchanged — this is a frontend-only redesign.
- Keep existing route structure — rename `/workspace/agents/[agentId]` display to "JARVIS" but URL stays.

**Non-goals:**
- Mobile app / PWA (responsive web only)
- Animation library swap (keep Motion.js)
- Backend changes
- New features (this is a reskin of existing functionality)
