# ARCHITECT - System Architecture
> Update whenever structure, data flow, interfaces or dependencies change. Last updated: 2026-12-30

## 1. Architecture overview
Drawing runs in the web page. The Rust side opens the window, talks to the laser and writes to removable drives.
```
mouse / keyboard -> main.ts (tools, UI, state) -> render.ts (canvas)
                        |-> io.ts (DXF / SVG / project)   |-> pdf.ts
                        |-> laser.ts (kerf, fill, checks) -> gcode.ts -> .nc file
                        |-> autosave.ts (IndexedDB)
                        |-> send.ts -> Tauri commands -> machine.rs (port thread) -> engine.rs -> laser
```

## 2. File & folder structure
```
index.html          page shell
src/                app source (table below), style.css, fonts/
public/             icons, licenses/ (SketchCAD, fonts, HarfBuzz; shipped with the app)
tests/              vitest tests for laser output and files
.github/workflows/  ci.yml: tests, Windows build with installer artifact; release.yml: run by hand or by a tag `v*` -> published release (text from RELEASE_NOTES.md)
src-tauri/          Tauri shell, icons, installer settings
tools/              focus-ramp.nc: focus test, FIRES THE LASER
MACHINE.md          settings and test results read from the real laser
PRODUCT.md          product principles and scope
dist/, src-tauri/target/   build output, not in git
```

## 3. Modules & responsibilities
| Path | Responsibility |
|------|----------------|
| src/main.ts | UI, tools, undo, menus, dialogs, laser job window, Thai / English strings |
| src/geom.ts | Shapes and pure geometry; no DOM. Holds shared `tags`, `defs`, `images` |
| src/infer.ts | Snapping / inference, regions for the paint bucket |
| src/render.ts | Canvas drawing shared by the main view, PNG and print preview |
| src/io.ts | DXF / SVG in and out, project file |
| src/pdf.ts | Page setup and PDF |
| src/text.ts, src/fonts.ts | Outline text through HarfBuzz, bundled fonts |
| src/laser.ts | Kerf, engraving fill, path check, sheet use |
| src/raster.ts | Picture engraving, numbers only: pixels -> burn map -> lines there and back, cable load. Needs no DOM |
| src/picture.ts | Loaded pictures and their burn maps (canvas, caches); used by `render.ts` and `main.ts` |
| src/gcode.ts | `MACHINE` values, G-code, material test, time estimate |
| src/materials.ts | Maker's MK2 20W material table |
| src/autosave.ts | Key-value store on IndexedDB |
| src/tray.ts | Right-hand panels |
| src/send.ts | Window for sending by cable or saving to a card |
| src-tauri/src/engine.rs | GRBL sender without I/O: order of steps, safety rules, unit tests |
| src-tauri/src/machine.rs | Port thread, removable drives, `m_*` commands |

## 4. Component relationships
`geom.ts` is the base and imports nothing from the app. `laser.ts` imports `gcode.ts` for `MACHINE`. `gcode.ts` and `raster.ts` import each other (functions only). `main.ts` ties all modules together.

## 5. Data flow (laser job)
drawing -> bed layout offsets -> `joinLoops` -> `kerfApply` -> `hatchFills` -> `toGcode` (engrave layers first, cut last; inner outlines before outer) -> ASCII filter -> saved `.nc`
engraved picture (`Img.eng`) -> `burnOf` (canvas pixels at the line spacing -> `burnMap`) -> `Pic` -> `raster` inside `toGcode`, before the vector lines of its layer. Picture lines give Y once and then X only.

## 6. Communication
USB serial, 115200 baud, DTR on. Up to 1024 unanswered bytes in flight, status asked every 250 ms. Error, alarm, restart or 5 s silence during a task leads to a soft reset; between tasks they clear Home and the trace.
On connecting, `$I` and `$$` are read once (Task::Check). Known limits then hold in Rust: work area, and laser mode must be on to fire.

## 7. APIs & interfaces
G-code used: G21 G90 G54 G0 G1 (Rust refuses every other G word except G4), M3 (cut), M4 (engrave), M5, S 0-1000, optional air on / off commands. Origin is the homed corner.

## 8. Database & data structures
- Project file: JSON `{ app: 'sketchcad', v: 1, unit, shapes, images, defs, tags, laser }`
- IndexedDB `sketchcad` v1; keys include `autosave`, `saved`, `userFonts`, `userMaterials`

## 9. Dependencies
| Name | Version | Purpose |
|------|---------|---------|
| tauri / @tauri-apps/api | 2.13 (needs Rust 1.92) | desktop shell |
| harfbuzzjs | 1.6.4 | text shaping |
| jspdf | 4.2.1 | PDF |
| serialport (Rust) | 4.10.1 | USB port |
| windows-sys (Rust) | 0.61 | list removable drives |
| typescript / vite / vitest | 7.1 / 8.4 / 5.1 | build, tests |

## 10. Configuration
`src-tauri/tauri.conf.json` (version, window, per-user NSIS installer). Keep its version equal to `src-tauri/Cargo.toml`. No secrets.

## 11. Error handling
User errors show as toasts. Export is blocked when parts lie outside the bed. Unsaved work is recovered from auto-save.

## 12. Security
Local only, no accounts. CSP is on: own scripts only. Imported SVG goes through `cleanSvg`, projects through `parseProject`; text put into HTML must go through `esc`. The app is not code-signed, so SmartScreen may warn.

## 13. Technical decisions
| Date | Decision | Reason |
|------|----------|--------|
| 2026-12-22 | Values read from the user's MK2 replace the maker's web figures | The machine limits itself to its own settings |
| 2026-12-30 | A machine of unknown model only warns, it does not block | The exact `$I` text has not been recorded |
| 2026-12-30 | DXF is written as AC1015 with handles and class markers, non-ASCII as `\U+XXXX` | Strict readers refused the short form |
| 2026-12-22 | Lower S by the same share when speed is capped | Keeps energy per mm as asked |
| 2026-12-22 | Strip non-ASCII and `? ! ~` from G-code | GRBL can act on them even in comments |
| 2026-12-22 | Trace and job are separate, on the card as two files | Not known whether the machine's screen can resume from M0 |
| 2026-12-22 | M3 is sent as M4 over USB | M4 should turn the beam off when the head stands still, e.g. after a pulled cable (GRBL behaviour, not tested with the beam on) |

## 14. System limitations
- One machine profile. No rotary, camera, or Wi-Fi sending. A card job is started from the machine's screen.
- Estimate ignores slowing at corners under 30 degrees. Fill lines run one way only.
