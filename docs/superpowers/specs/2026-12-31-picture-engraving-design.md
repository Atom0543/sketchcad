# Picture engraving (0.6.0) - design and plan
Approved by the user 2026-12-31.

**Why:** put an ordinary picture or logo straight onto material, as laser programs do. Until now a picture was only an underlay to draw over.

**Behaviour:** select a picture -> "Engrave this picture". Kinds: logo / line art (threshold), photo in dots (Floyd-Steinberg dither, default), photo by power (grayscale, 32 steps). Brightness, contrast, invert, mirror, line spacing. The canvas and the laser job window show what will be burnt. Power, speed and passes come from the picture's layer; engraving layers run before cutting layers in the same job.

**Approaches:** power per dot in G-code (chosen); tracing to outlines (no use for photos); the machine's own picture import (cannot be combined with cutting, nor checked by the app).

**Rules**
- `src/raster.ts`: numbers only. `burnMap(rgba, w, h, eng)`, `raster(out | null, pic, op, ...)`. `src/picture.ts`: canvas and caches.
- Lines run both ways with M4; run-in / run-out of v^2 / 2a, kept on the bed; empty rows are skipped; transparent never burns, not even inverted.
- The Rust checks are not changed: home, trace round the whole job, confirm.
- A picture on a cutting layer is not engraved (cutting power on a filled area is a fire risk); the window says so.
- Pictures do not turn on the bed, so a part holding one does not turn either.
- Cable: 115200 baud carries about 11.5 kB/s. A picture that needs over 80 % of that gets a warning with a speed that fits. Over 3 million moves is refused.

**Tests:** `tests/raster.test.ts`, sender test with a picture job, page with a simulated machine. Not possible here: the real beam.
