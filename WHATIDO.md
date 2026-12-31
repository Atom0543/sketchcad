# WHATIDO - Project Status
> Status source of truth. Update whenever status/features change. Last updated: 2026-12-31
> Written after the fact from the code. "Present in code" means found in the source, not re-tested.

## Overview
- Name: SketchCAD (working name)
- Purpose: 2D CAD as easy as SketchUp, for laser-cut and robot parts, exact in mm
- Users: makers and robotics builders; Thai first, English switchable
- Type / platform: Windows 10/11 desktop app (Tauri 2 + TypeScript); also runs in a browser for development
- Version: 0.6.0

## Done
Verified 2026-12-31 for 0.6.0 (unit tests, the page in a browser, and the generated job played through the sender code against a simulated machine; NOT on the real machine):
- Picture engraving: logo / line art, photo in dots, photo by power; brightness, contrast, invert, mirror, size, line spacing; shown as it will burn
- Picture and cutting in one job, picture first; the trace goes round both; a picture on a cutting layer is never burnt
- Warning with a fitting speed when the cable cannot keep up; too detailed pictures are refused
- A click anywhere on a picture selects it

Verified 2026-12-31 (unit tests, build, the page in a browser with a simulated machine, and the built 0.5.1 app opened with the laser job window; NOT on the real machine):
- Thai interface text rewritten in plain words with one term per idea (layer, kerf, scale, trace, Home); English unchanged
- Thai is drawn with the bundled Noto Sans Thai, small text is larger, tool letters no longer sit on the icons
- Laser job window: time, warnings and send buttons stay in view while the settings scroll
- Clear order of importance: material and layers first; kerf, machine settings and the test grid are folded with their current value in the header; move / turn controls sit under the picture; panel headers are quiet, components start closed
- Dates and the auto-save time follow the interface language; page setup no longer scrolls sideways

Verified 2026-12-30 (unit tests, and the built page in Chrome with a simulated machine; NOT on the real machine or in the installed app):
- Saving while a component is being edited keeps the whole drawing, with the edit
- A machine restart or silence between jobs clears Home and trace; the STOP window cannot be closed while the machine works
- The app reads the machine's model (`$I`) and settings (`$$`, read only) on connecting, warns when they do not fit and refuses to fire with laser mode off
- Trace as a rectangle or along the real shape; Rust checks that it goes round the whole job and stays on the bed
- Kerf uses the cutting layer by default, handles parts inside holes, and joins outlines drawn as separate lines
- Holes are cut before the outline round them; large engravings no longer overflow; overlapping fills burn once
- DXF export opens in a strict reader (ezdxf) and, checked 2026-12-31, imports into SketchUp 2024 at the right size in mm with Thai layer names (SketchUp skips DXF text); DXF arcs in POLYLINE, compact SVG arcs
- SVG and project files are cleaned on opening; CSP is on
- DXF and SVG shapes with broken numbers or no radius are skipped on opening, so they cannot reach the laser (2026-12-31)
- New / Open ask about unsaved changes; undo covers components and layers

Verified 2026-12-22:
- Laser job window opens and shows the machine's real values (Thai UI checked)
- G-code export for the AlgoLaser Alpha MK2: 6 generated files passed the machine's check mode; 3 also ran live with the beam off
- G-code is plain ASCII, so Thai layer names cannot send realtime commands
- Send by cable: home, trace, pause, resume, stop and a whole job, run on the real machine with every S word at 0
- Changing a job after tracing blocks firing until it is traced again
- Speed cap with matching power; time estimate 6-10% below the real machine

Present in code, not re-tested:
- Draw: line, rectangle, circle, arc, polygon, pen, pencil, text, leader, dimensions, paint bucket, outline text (HarfBuzz)
- Edit: move, rotate, scale, flip, reflect, offset, fillet, point editing, groups, components, tags
- Files: DXF / SVG / PNG import, `.sketchcad` projects, DXF / SVG / PNG / PDF export
- Laser: layer colours, kerf, path check, material sheet, material table, material test grid, bed layout
- Auto-save with recovery

## In progress
- None

## Planned (not started)
- DWG support via `acadrust` (from PRODUCT.md)

## Pending tasks / TODO
- [x] Publish 0.5.0 (done 2026-12-31, GitHub release v0.5.0)
- [x] Publish 0.5.1 (done 2026-12-31, GitHub release v0.5.1)
- [x] Publish 0.6.0 (done 2026-12-31, GitHub release v0.6.0)
- [ ] Engrave a small picture on the real machine: first with the beam off, then on scrap; compare line spacing, both directions and the time estimate
- [ ] Run 0.6.0 on the real machine with the beam off (`live` tests, AI_RULES.md): connect, model shown, home, both traces, stop
- [ ] Note the exact `$I` answer in MACHINE.md; the app looks for "Alpha MK2" in it
- [ ] Open a DXF export in AutoCAD
- [ ] First real job by cable with the beam on (user presses it)
- [ ] Save to a real card, and run both files from the machine's screen; see whether it accepts `.nc`
- [ ] Check whether the machine has a USB port for a flash drive
- [ ] Measure the focus height (MACHINE.md) and record it
- [ ] Find out by ear whether M8/M9 or M16/M17 drives the air pump
- [ ] Test power, kerf and materials with the beam on

## Known issues
| ID | Description | Severity | Status |
|----|-------------|----------|--------|
| 1 | Dev-only self-check `checkPaths` failed on load: the check expected the wrong number | Low | Fixed 0.5.0 |
| 2 | Engraving fill lines all run the same way, so half the travel is empty | Low | Open |
| 4 | Pictures cannot be turned on the bed or in the drawing; turn the file first | Low | Open |
| 5 | Where two engraved pictures overlap, both burn although the upper one hides the lower on screen | Low | Open |
| 3 | Dev-only self-check for kerf failed on load since 0.5.0: it used a layer that does not exist; kerf itself was right (tests/laser.test.ts) | Low | Fixed 0.5.1 |

## Recent changes
| Date | Change | Files |
|------|--------|-------|
| 2026-12-31 | Picture engraving, version 0.6.0 | src/raster.ts, src/picture.ts, src/gcode.ts, src/main.ts, src/io.ts, src/geom.ts, src/render.ts, tests/raster.test.ts, src-tauri/src/engine.rs (test only) |
| 2026-12-31 | Thai interface text rewritten, Thai font and text sizes, laser job window bar, page setup width, date language, kerf self-check | src/main.ts, src/send.ts, src/style.css, src/laser.ts |
| 2026-12-31 | DXF work of `fix/dxf-sketchup` merged: the 0.5.0 writer gives the same result in SketchUp 2024, so it stays; broken shapes in DXF / SVG are skipped | src/io.ts, tests/io.test.ts |
| 2026-12-30 | Release workflow: GitHub builds and publishes the version in package.json | .github/workflows/release.yml, RELEASE_NOTES.md |
| 2026-12-30 | MIT license; merged into `main` | LICENSE, package.json, src-tauri/Cargo.toml, README.md |
| 2026-12-30 | Full review fixes, machine identification, real-shape trace, tests and CI, newest libraries; version 0.5.0 | src/*, src-tauri/*, tests/, .github/ |
| 2026-12-22 | Send by USB cable and to a card, with a trace of the area first; version 0.4.0 | src/send.ts, src/gcode.ts, src-tauri/src/engine.rs, src-tauri/src/machine.rs |
| 2026-12-22 | Real MK2 speeds and acceleration, power scaled with the speed cap, ASCII-only G-code | src/gcode.ts, src/main.ts |
| 2026-12-22 | Machine record, focus test file, project docs | MACHINE.md, tools/, *.md |

## Next steps
- The pending tasks above, in that order
