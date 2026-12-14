![Valgis](brand/github-hero.png)

# Valgis

Browser-based spectral imaging. PCA decorrelation stretch for rock art and archaeology, linear-data stretching for astrophotography. Nothing is reconstructed: every tool is measured signal, amplified.

Free for researchers, archaeologists, and students. Open source under AGPL-3.0. Commercial use requires keeping the source open.

---

## Two tools, one workflow

### Studio

A desktop editor with two modes.

**Rock art.** Load TIFF, HEIC, RAW, or JPEG. Apply a spectral filter, then refine with shadow and highlight recovery, dehaze, clarity, noise reduction, and sharpening. Come back from the site with a folder of DSLR shots, work through the filter set, pull out what the camera didn't show you.

**Astro.** Load a FITS frame (.fits .fit .fts .fz, mono or a 3-plane RGB cube), a 16-bit TIFF or a RAW at full precision, or drop separate L, R, V/G and B frames to combine them. Auto-STF, asinh, and log stretches on linear data, linked or per channel. Hot pixels, bad columns, row noise, background extraction, background neutralization, 2×2 and 4×4 binning, SCNR. Then the same tone and detail tools as Rock art, for a single underexposed frame as much as a stack.

**Profiles and links.** The address bar always holds the current Astro settings, so a link reopens the same look: `?stretch=asinh&strength=120&target=12&tools=bin2,hot,background&sat=20#astro`. The Profiles panel keeps up to 12 profiles of your own: save, apply, update after a change, rename, delete. Your own profiles live in this browser's localStorage only and never leave it. **Reset all** in the header (once a file is open) puts every setting back to its default and keeps your profiles; **Delete all my profiles** in the panel removes them, so you can start from nothing.

![Valgis desktop UI](brand/github-desktop-ui.png)

### Field Camera

<img src="brand/github-mobile-camera.png" alt="Valgis field camera" width="260" />

A real-time camera view for on-site scanning. Open on your phone, point at a panel, and the decorrelated image updates live as you move. Tap through the filter strip at the bottom. When you see pigment come up, tap to capture. Saves a full-resolution PNG to your camera roll, processed fresh at the camera's native resolution.

Use it to scan quickly across a panel before you commit the DSLR. It tells you where to shoot and which filter to follow up with at home.

---

## Filters

| Filter | Space | Stretch | Best for |
|---|---|---|---|
| YRE | YCbCr | ×2.5 | Haematite, ochre, iron oxide. First filter to try |
| YRD | YCbCr | ×2.0 | Red pigments, balanced |
| YDT | YCbCr | ×1.5 | Subtle darks, minimal clipping |
| YBK | YCbCr | ×1.8 | Charcoal, dark manganese |
| YYE | YCbCr | ×3.5 | Weathered ochre, limonite |
| YWE | YCbCr | ×4.0 | Kaolin, pale calcite wash |
| LRE | LAB | ×2.5 | Red, perceptually balanced, noise-resistant |
| LBK | LAB | ×1.8 | Dark features on cool surfaces |
| LAB | LAB | ×2.2 | Weathered surfaces, good all-round |
| CRGB | RGB | ×3.0 | Fast vivid scan |
| Adaptive | n/a | n/a | Auto-suppresses lichen and shadow |

**Adaptive** is not a PCA filter. It is a per-pixel heuristic: pixels with a green cast get their green channel cut, dark pixels get a warm lift, everything else a mild red bias. It is a quick lichen and shadow suppressor, not a locally sampled stretch.

---

## No install. No account. No upload.

Everything runs in the browser. Nothing leaves your device. No AI, no deconvolution, no guessing: if it is in the output, it was in the sensor data.

[**→ Open Valgis**](https://thevangelist.github.io/valgis/)

---

## Development

```bash
npm install
npm run dev
```

```bash
npm test        # vitest
npm run typecheck
```

PCA and the tonal chain run in a Web Worker, with temporal EMA smoothing for live camera stability. Built with React, Vite, Tailwind, and [ml-matrix](https://github.com/mljs/matrix).

## License

AGPL-3.0. Fork it, learn from it, build on it, ship it: that is the whole point.

If you lift the code wholesale, strip the attribution and sell it as your own, the license says you owe your users
the source. I say I will come for your house. Not metaphorically. I know PCA, I will find the principal component
of your front door.
