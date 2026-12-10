# Example: Manna app-icon spec checklist

A worked checklist Sable fills in before handing icon files to `mobile-pwa-expert` (manifest/maskable wiring) and `frontend-engineer`. Rules cite docs/04-app-icons.md (HIG App icons, retrieved 2026-12-10). Lines marked **[Manna]** are project decisions, not Apple text. This is a design spec, not code; nothing to run. Pixel checks are listed for whoever produces the files.

## 1. Concept
- [ ] One core idea, a minimal number of shapes, simple solid or gradient background (HIG "Embrace simplicity").
- [ ] **[Manna]** Concept: an original leaf-and-label mark built from 2–3 filled, overlapping shapes with some transparency for depth (HIG "filled, overlapping shapes"). No barcode stripes (thin lines lose detail at small sizes).
- [ ] No text or words. If a mnemonic is ever needed, a single "M" only (HIG: text only when essential; no "Scan"/"New").
- [ ] No photos, no UI screenshots, no copies of system UI, **no Apple hardware replicas**, no SF Symbols artwork (HIG + agent rule).
- [ ] Avoid extremely thin lines and sharp corners.

## 2. Artwork and layers
- [ ] Master canvas **1024x1024 px**, square, **unmasked** (system/OS applies the rounded mask; pre-masked art breaks highlights and looks jagged).
- [ ] Primary content centred, kept inside the template grid's safe area so masking never truncates it.
- [ ] Foreground shapes have **crisp edges** (no feathering); background layer **full-bleed and opaque**.
- [ ] Layers delivered as vector (SVG/PDF), text outlined if any; PNG only for raster or mesh gradients.
- [ ] **No baked-in** specular highlights, drop shadows, bevels, glows or blur (the system adds dynamic ones).
- [ ] Colour space: sRGB (Display P3 allowed for wide-gamut variants; Gray Gamma 2.2 for mono).

## 3. Appearances
- [ ] Default (light), dark, clear light/dark and tinted light/dark considered; the system generates any not supplied, so at minimum check the auto-generated ones look right.
- [ ] Core features identical across appearances (no swapping elements per variant).
- [ ] Dark variant derived from light; colour background (not black) for contrast; nothing excessively bright.
- [ ] **[Manna]** Brand green `#24613f` background in default; in dark, a deeper green with the mark lightened — never pure black.

## 4. Web/PWA deliverables **[Manna]** (owner of wiring: mobile-pwa-expert)
- [ ] `apple-touch-icon` exported from the same master: full-bleed, square, no transparency (the HIG layered Icon Composer format does not apply to Safari "Add to Home Screen" icons; see docs/04 note).
- [ ] Android **maskable** icon from the same master with content inside the maskable safe zone (spec in the PWA expert's notes, not in HIG).
- [ ] Favicon / small sizes checked at 16, 32 and 48 px: mark still recognisable; simplify if not.
- [ ] Glyph-to-background contrast at least **3:1** (WCAG 1.4.11 "graphical objects", docs/05) in light and dark variants — run `examples/glass-card/contrast.mjs`-style check on the two dominant colours.

## 5. Review gate
- [ ] Previewed at Home-Screen size on an iPhone and an Android phone, light and dark wallpaper.
- [ ] Viewed in greyscale and a deuteranopia/protanopia simulation: still distinct from neighbouring icons.
- [ ] Legal: original artwork, no third-party marks; signed off by orchestrator.

## Filled example (what "done" looks like)
| Item | Value |
|---|---|
| Master | `manna-icon-master.svg`, 1024x1024, 3 layers (bg, leaf, label) |
| Background | `#24613f` solid; dark variant `#123521` |
| Foreground | Leaf `#d6ecdf` at 100 %, label shape `#ffffff` at 85 % |
| Mark/background contrast | leaf `#d6ecdf` on `#24613f` = 5.92:1; white on `#24613f` = 7.35:1; leaf on dark `#123521` = 10.87:1 (all ≥ 3:1). Computed 2026-12-10 with the WCAG luminance formula via a one-line `node -e` in the scratchpad (opaque colours; the 85 % label would need compositing first) |
| Effects baked in | none |
| Outputs | apple-touch-icon 180, manifest 192/512 any, 512 maskable, favicon 32/16 (sizes per mobile-pwa-expert) |
