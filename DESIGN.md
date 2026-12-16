# DESIGN.md — Cultivation Tracker Design System & 12-Theme Token Contract

**Approved Visual Baseline:** [prototypes/p26-floating-scroll-atlas.html](file:///d:/Ahmed/Projects/cultivation/prototypes/p26-floating-scroll-atlas.html)  
**UX Specification:** [docs/03-ux-flows.md](file:///d:/Ahmed/Projects/cultivation/docs/03-ux-flows.md)  
**Default Theme:** `starlight-paper` (`سماء النجوم والورق`)

---

## 1. Visual Architecture & Craft Floor

- **Direction:** `<html lang="ar" dir="rtl">` throughout. All spacing, borders, and positioning use CSS logical properties (`margin-inline`, `padding-inline`, `border-inline`, `inset-inline`).
- **Dual-Tone Comfort (`p26`):** Dark astronomical sky hero (`--sky-bg`) housing utility controls, circular Qi meridian ring, monumental realm title, breakthrough CTA, and 5-bracket stamina mini-ladder, bridged via an SVG mountain silhouette (`--mtn-1`, `--mtn-2`, `--mtn-3`) into the calm lower paper/ink canvas (`--canvas`), paired with the 3-state hideable Right Realm Atlas (`--spine-*`).
- **Typography:**
  - Display / Ceremonial Titles: **`Amiri`** (`700`) — strictly `letter-spacing: 0`, zero italics.
  - UI & Body Copy: **`IBM Plex Sans Arabic`** (`400`, `500`, `600`, `700`) — strictly `letter-spacing: 0`.
  - Numerals & Signed Deltas: Consistent Western digits via `'ar-EG-u-nu-latn'`, `font-variant-numeric: tabular-nums`, and `<bdi dir="ltr">` around signed deltas (`+305 Qi`, `-12`), dates, and Latin terms.
- **Anti-Slop & Accessibility Floor:**
  - Zero eyebrows/kickers above headings, zero nested cards, zero gradient text, zero emoji/Unicode icons (consistent-stroke SVGs only).
  - Minimum **`44px × 44px`** tap target on every interactive control across Desktop and Mobile.
  - Strict **zero horizontal overflow at `360px` width** (`box-sizing: border-box`, card-stacked tables `<= 720px`, `env(safe-area-inset-bottom)` on pinned bottom nav/dialogs).
  - Custom themed `::selection`, `caret-color`, `scrollbar-color`, `:focus-visible`, and full `@media (prefers-reduced-motion: reduce)` compliance.
  - WCAG 2.1 AA contrast enforced automatically by `node scripts/verify-theme-contrast.mjs`: `>= 4.5:1` for all body/muted text and button text pairs, `>= 3:1` for large display accents and non-text UI indicators.

---

## 2. Semantic Token Schema

Every one of the 12 themes defines the exact same CSS custom properties:

- **Sky Band:** `--sky-bg`, `--sky-surface`, `--sky-border`, `--sky-ink`, `--sky-muted`, `--sky-accent`, `--sky-gold`
- **Horizon Bridge:** `--mtn-1`, `--mtn-2`, `--mtn-3`
- **Right Realm Atlas:** `--spine-bg`, `--spine-surface`, `--spine-border`, `--spine-ink`, `--spine-muted`, `--spine-accent`, `--spine-gold`
- **Earth Canvas:** `--canvas`, `--surface`, `--surface-lift`, `--hairline`, `--hairline-strong`, `--ink`, `--ink-soft`, `--ink-muted`
- **Semantic Accents:** `--jade`, `--jade-contrast`, `--jade-wash`, `--jade-border`, `--gold`, `--gold-wash`, `--gold-border`, `--crimson`, `--crimson-hover`, `--crimson-text`, `--crimson-wash`, `--crimson-border`
- **Elevation:** `--backdrop`, `--shadow`

---

## 3. Curated 12-Theme Catalogue

| Group | Theme ID | Arabic Label | Sky BG | Canvas | Primary Ink | Jade Accent | Crimson CTA |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| Dual-Tone (5) | `starlight-paper` *(Default)* | سماء النجوم والورق | `#070E1A` | `#FAF9F6` | `#0F1621` | `#0E6E7D` | `#B42028` |
| Dual-Tone | `jade-horizon` | أفق اليشم والحبر | `#0A1311` | `#FAF9F6` | `#0E0E0E` | `#0F766E` | `#B41E22` |
| Dual-Tone | `crimson-ink` | ختم الحبر القرمزي | `#120B0C` | `#FBF8F4` | `#120E0E` | `#156B5B` | `#B41E24` |
| Dual-Tone | `amber-dusk` | غسق الكهرمان والورق | `#15100B` | `#F7F2E8` | `#1C1610` | `#1B6B56` | `#A82C24` |
| Dual-Tone | `celadon-mist` | ضباب السيلادون | `#0F1D19` | `#EEF3EF` | `#12211C` | `#16684F` | `#A83E2B` |
| Full Dark (4) | `obsidian-jade` | اليشم الأسود الليلي | `#070B0A` | `#0B100E` | `#EDF4F0` | `#32BD8A` | `#B8282E` |
| Full Dark | `midnight-astrum` | المرصد الليلي | `#050911` | `#090F1A` | `#ECF3FC` | `#47B7CE` | `#B82A32` |
| Full Dark | `crimson-forge` | فرن الطيف الدموي | `#0A0708` | `#0E0A0B` | `#F5EFEF` | `#3CB589` | `#BA262D` |
| Full Dark | `pine-monastery` | صومعة الصنوبر | `#08100C` | `#0D1612` | `#EEF4EE` | `#52B886` | `#B0352D` |
| Full Light (3) | `monochrome-scroll` | لفافة الحبر الصافي | `#F3F2EC` | `#FAF9F6` | `#111110` | `#0F766E` | `#B41E22` |
| Full Light | `warm-parchment` | مخطوطة الداو الدافئة | `#EDE4D3` | `#F5EFE4` | `#1F1811` | `#1C6B55` | `#A63429` |
| Full Light | `frost-lotus` | اللوتس الجليدي | `#E5EEF1` | `#F4F8F9` | `#0F1D24` | `#0E7490` | `#B42934` |

*(Note: Dark-theme `--crimson` CTA fills were darkened slightly from `#C93238`/`#C7473E` to `#B8282E`/`#B0352D` so pure white button labels pass `>= 4.5:1` WCAG AA contrast on every dark theme as well as every light theme.)*
