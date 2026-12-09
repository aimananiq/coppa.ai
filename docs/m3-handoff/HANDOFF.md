# coursefile.ai Material 3 redesign: developer handoff

Source of truth for the visuals: the Design canvas "coursefile.ai Material 3 Mockup" (files in `mockups/`). Source of truth for the product scope: the doc "coursefile.ai UI Redesign Proposal".

Important limits of this handoff:
- The mockups were written as static HTML with inline styles. They are a visual reference, not code to copy into the app.
- Routes below are proposed from the page list in the proposal. They were not checked against the real code in `emanbukh/coppa.ai`. Match them to the real router.
- All names, scores, emails and numbers in the mockups are sample data. Plan prices are `[YOUR PRICE]`.
- The seed colour `#415F91` is a placeholder, not the IUC brand colour. Replace it and regenerate the palette (see Colour).

## 1. Approach

Keep React, Tailwind and shadcn/ui. Replace the design layer with Material 3 tokens, then restyle the shadcn components to match the specs in section 5. Do not add a Material component library.

1. Generate the colour scheme from one seed with `@material/material-color-utilities` (light and dark). Write the result as CSS variables.
2. Map those variables into `tailwind.config` (colors, borderRadius, fontSize, boxShadow).
3. Replace Lucide with Material Symbols (Rounded or Outlined, weight 400, 24px; 18px inside chips and buttons).
4. Load Roboto (400, 500, 700). Use `font-variant-numeric: tabular-nums` globally so scores line up.
5. Build the shared components in section 5 once, then compose pages from them.

## 2. Colour roles

Light (seed `#415F91`):

| Role | Hex |
|---|---|
| primary / onPrimary | `#415F91` / `#FFFFFF` |
| primaryContainer / onPrimaryContainer | `#D6E3FF` / `#001B3E` |
| secondaryContainer / onSecondaryContainer | `#DAE2F9` / `#131C2B` |
| tertiary | `#705575` |
| tertiaryContainer / onTertiaryContainer | `#FAD8FD` / `#28132E` |
| error / errorContainer / onErrorContainer | `#BA1A1A` / `#FFDAD6` / `#410002` |
| surface | `#F9F9FF` |
| surfaceContainerLowest | `#FFFFFF` |
| surfaceContainerLow | `#F3F3FA` |
| surfaceContainer | `#EDEDF4` |
| surfaceContainerHigh | `#E7E8EE` |
| surfaceContainerHighest | `#E2E2E9` |
| onSurface / onSurfaceVariant | `#191C20` / `#44474E` |
| outline / outlineVariant | `#74777F` / `#C4C6D0` |

Dark:

| Role | Hex |
|---|---|
| primary / onPrimary | `#A9C7FF` / `#0A305F` |
| primaryContainer / onPrimaryContainer | `#284777` / `#D6E3FF` |
| secondaryContainer / onSecondaryContainer | `#3E4759` / `#DAE2F9` |
| tertiary / onTertiary | `#DEBCDF` / `#3F2844` |
| tertiaryContainer / onTertiaryContainer | `#573E5C` / `#FAD8FD` |
| error / errorContainer / onErrorContainer | `#FFB4AB` / `#93000A` / `#FFDAD6` |
| surface | `#111318` |
| surfaceContainerLowest | `#0C0E13` |
| surfaceContainerLow | `#191C20` |
| surfaceContainer | `#1D2024` |
| surfaceContainerHigh | `#282A2F` |
| surfaceContainerHighest | `#33353A` |
| onSurface / onSurfaceVariant | `#E2E2E9` / `#C4C6D0` |
| outline / outlineVariant | `#8E9099` / `#44474E` |

Score colours are custom roles (not in the M3 spec). Bands: 90 and above, 70 to 89, below 70. Always pair the colour with an icon and a text label so meaning never depends on colour alone.

| Band | Light: stroke / container / on | Dark: stroke / container / on | Icon |
|---|---|---|---|
| Excellent (90+) | `#1B6B35` / `#C2F0C9` / `#00210C` | `#8ED99E` / `#12512A` / `#C2F0C9` | check_circle |
| Good, can improve (70 to 89) | `#8A6500` / `#FFDFA0` / `#261A00` | `#EBC155` / `#5B4300` / `#FFDFA0` | info |
| Needs attention (below 70) | `#BA1A1A` / `#FFDAD6` / `#410002` | `#FFB4AB` / `#93000A` / `#FFDAD6` | warning |

If you change the seed, re-derive these so each pair keeps at least 4.5:1 contrast.

## 3. Type, shape, elevation, motion

Type (Roboto), size / line height / weight:
- Headline large 32/40/400 (page title). Headline medium 28/36/400. Title large 22/28/400 (section title).
- Title medium 16/24/500, letter-spacing 0.15px. Title small 14/20/500, 0.1px (buttons, nav).
- Body large 16/24/400, 0.5px. Body medium 14/20/400, 0.25px. Body small 12/16/400, 0.4px. Label medium 12/16/500, 0.5px.

Shape: text field 4px. Chip 8px. Card 12px. FAB, large card 16px. Hero card, side sheet, search bar 28px. Buttons are pills (height 40, radius 20). Nav items are pills (height 56, radius 28).

Elevation: cards are flat and use tonal surface colours. Only FABs and floating panels get shadows:
- FAB: `0 1px 3px 1px rgba(0,0,0,.15), 0 1px 2px rgba(0,0,0,.3)`
- Floating panel: `0 4px 8px 3px rgba(0,0,0,.15), 0 1px 3px rgba(0,0,0,.3)`
- Modal scrim: `rgba(0,0,0,.32)`

State layers: hover overlays 8% of the content colour, pressed 14%. Keyboard focus is a 3px primary outline with 2px offset (`:focus-visible` only).

Motion:
- Score rings animate from 0 over 700ms with `cubic-bezier(.2, 0, 0, 1)`.
- Colour and shadow transitions 150ms.
- Panels and sheets slide with a spring (200ms).
- All of it is replaced by instant changes under `prefers-reduced-motion`.

## 4. Layout rules

- Page: nav (drawer or rail) plus a content column. Content padding 24px. Gap 24px between sections, 16px between cards, 12px inside cards.
- Window sizes: compact (under 600px) uses a bottom navigation bar and a FAB. Medium (600 to 1199px) should use a navigation rail (80px). Expanded (1200px and above) uses the drawer (280px). The mockups show the drawer and the compact bar only. The rail is not mocked up.
- Cards that sit in rows use flex-wrap with a basis of 300 to 400px, not fixed columns.
- Touch targets are 48px. Buttons are drawn 40px high and need extra hit area (padding or `::after`) to reach 48px.

## 5. Components to build

| Component | Spec |
|---|---|
| `ScoreRing` | SVG circle, `pathLength=100`, stroke `stroke-dasharray: {score} 100`, rotated -90deg. Sizes 28, 40, 48, 72, 128. Number centred. `role="img"` and `aria-label="Quality score: 86 out of 100"`. |
| `StatusChip` | Height 28, radius 8, label medium, 16px leading icon. Variants: Completed, Processing, Needs review, Failed, Connected, Needs attention, Not configured. |
| `ScoreBand` chip | Uses the score colours in section 2 with icon and label. |
| `Button` | Variants filled, tonal, outlined, text, danger. Height 40, optional 18px leading icon. |
| `IconButton` | 40px circle, `aria-label` required. |
| `FilterChip` | Height 32, radius 8. Selected: secondaryContainer with leading check. Unselected: outlined. |
| `SearchBar` | Height 56 (48 in lists), pill, surfaceContainerHigh. |
| `TextField` | Outlined, 56px, 4px radius, floating label notched into the border. |
| `Switch` | 52x32. On: primary track, check in the thumb. |
| `Card` | Filled (surfaceContainer, 12px) or outlined (outlineVariant border, surfaceContainerLowest). |
| `CoursefileCard` | Code (700), name, band chip, `ScoreRing` 72, documents-at-90+ progress bar, updated text, actions. A score below 70 adds a 1px error border. |
| `DocumentCard` | 4px left accent in the score colour, type icon in a 40px primaryContainer circle, progress bar, Open, DOCX, PDF, regenerate. |
| `ListRow` | Min height 72, leading 40px circle icon, two text lines, trailing chip, score bar and menu. Selected rows use secondaryContainer. |
| `Stepper` | Three steps. Done: filled primary with check. Current: filled with number. Upcoming: outlined. |
| `NavDrawer`, `NavBar`, `NavRail` | Active item: secondaryContainer pill with `aria-current="page"`. Compact bar: 64x32 indicator pill over the icon. |
| `Fab` | Extended 56px, radius 16. Primary action uses primaryContainer. JEBAT uses tertiaryContainer. One FAB per screen. |
| `SideSheet` | 400px, 28px left radius, surfaceContainerLow, scrim behind. Used for New document and the JEBAT panel on desktop. |
| `Tabs` | Primary tabs, 48px, 3px indicator. |
| `EmptyState` | Large muted icon, title, one line, one action. |
| `Breadcrumb` | Body medium, primary links, chevrons, last item plain with `aria-current`. |

## 6. Page map

The artboard file is in `mockups/`. Routes are proposals.

| Artboard | Proposed route | Key components |
|---|---|---|
| `Main`, `Dark`, `Mobile`, `MobileDark` | `/` | NavDrawer or NavBar, SearchBar, CoursefileCard, ListRow, ScoreRing, usage meter, activity list, JEBAT quick panel, Fab |
| `Coursefiles` | `/coursefiles` | FilterChip row, sort button, CoursefileCard (including the Generating state) |
| `CoursefileDetail` | `/coursefiles/:id` | Header card, ScoreRing 128, DocumentCard grid |
| `Documents` | `/documents` | SearchBar, filter chips, ListRow with selection, contextual action bar |
| `DocumentsNew` | `/documents` (sheet open) | SideSheet with TextField form |
| `Editor` | `/documents/:id` | Sticky toolbar, split editor and AI draft, version timeline, findings drawer |
| `Programmes` | `/programmes` | Expandable programme rows with course rows |
| `UploadStep1`, `UploadStep2`, `UploadStep3` | `/coursefiles/new` (steps) | Stepper, drop zone, validation card, queue, progress list |
| `Chat`, `ChatHistory` | `/chat` | Chat bubbles, document card, Tabs, history list |
| `ChatPanel` | global floating panel | Panel, agent chips, context chip |
| `SettingsOverview`, `SettingsMembers`, `SettingsSubscription`, `SettingsRulesets`, `SettingsTemplates`, `SettingsKnowledge`, `SettingsAI`, `SettingsWhatsApp`, `SettingsDrive`, `SettingsAudit`, `SettingsSecurity` | `/settings/*` | Grouped settings nav (224px), cards, switches, tables and lists |

## 7. Accessibility checklist

- Text 4.5:1, large text and icons 3:1. Check every pair after changing the seed.
- Use real `button`, `a` and `input` elements. Icon-only buttons need `aria-label`. Decorative SVGs need `aria-hidden="true"`.
- Status and score are never colour only: each has an icon and a text label.
- Floating panel and side sheet trap focus while open and return focus on close.
- Respect `prefers-reduced-motion`.
- Bottom navigation items are at least 48px tall.

## 8. Known gaps

- No navigation rail mockup for medium windows.
- Dark mode and mobile exist only for Home.
- Pages were not checked in a browser at several widths. Verify wrapping and overflow in the real build.
- Components shown with static data. Loading skeletons and error states are not drawn except the Failed document status and the empty billing history.
