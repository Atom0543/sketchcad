# ARCHITECT - System Architecture
> Update whenever structure, data flow, interfaces or dependencies change. Last updated: 2026-12-22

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
public/             icons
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
| src/gcode.ts | `MACHINE` values, G-code, material test, time estimate |
| src/materials.ts | Maker's MK2 20W material table |
| src/autosave.ts | Key-value store on IndexedDB |
| src/tray.ts | Right-hand panels |
| src/send.ts | Window for sending by cable or saving to a card |
| src-tauri/src/engine.rs | GRBL sender without I/O: order of steps, safety rules, unit tests |
| src-tauri/src/machine.rs | Port thread, removable drives, `m_*` commands |

## 4. Component relationships
`geom.ts` is the base and imports nothing from the app. `laser.ts` imports `gcode.ts` for `MACHINE`. `main.ts` ties all modules together.

## 5. Data flow (laser job)
drawing -> bed layout offsets -> `kerfApply` -> `hatchFills` -> `toGcode` (engrave layers first, cut last) -> ASCII filter -> saved `.nc`

## 6. Communication
USB serial, 115200 baud, DTR on. Up to 1024 unanswered bytes in flight, status asked every 250 ms. Error, alarm, restart or 5 s silence leads to a soft reset.

## 7. APIs & interfaces
G-code used: G21 G90 G54 G0 G1, M3 (cut), M4 (engrave), M5, S 0-1000, optional air on / off commands. Origin is the homed corner.

## 8. Database & data structures
- Project file: JSON `{ app: 'sketchcad', v: 1, unit, shapes, images, defs, tags, laser }`
- IndexedDB `sketchcad` v1; keys include `autosave`, `saved`, `userFonts`, `userMaterials`

## 9. Dependencies
| Name | Version | Purpose |
|------|---------|---------|
| tauri / @tauri-apps/api | 2.12.4 | desktop shell |
| harfbuzzjs | 1.6.3 | text shaping |
| jspdf | 4.2.1 | PDF |
| serialport (Rust) | 4.10.1 | USB port |
| windows-sys (Rust) | 0.61 | list removable drives |
| typescript / vite | 6.0.3 / 8.3.4 | build |

## 10. Configuration
`src-tauri/tauri.conf.json` (version, window, per-user NSIS installer). Keep its version equal to `src-tauri/Cargo.toml`. No secrets.

## 11. Error handling
User errors show as toasts. Export is blocked when parts lie outside the bed. Unsaved work is recovered from auto-save.

## 12. Security
Local only, no accounts. CSP is off (`csp: null`). The app is not code-signed, so SmartScreen may warn.

## 13. Technical decisions
| Date | Decision | Reason |
|------|----------|--------|
| 2026-12-22 | Values read from the user's MK2 replace the maker's web figures | The machine limits itself to its own settings |
| 2026-12-22 | Lower S by the same share when speed is capped | Keeps energy per mm as asked |
| 2026-12-22 | Strip non-ASCII and `? ! ~` from G-code | GRBL can act on them even in comments |
| 2026-12-22 | Trace and job are separate, on the card as two files | Not known whether the machine's screen can resume from M0 |
| 2026-12-22 | M3 is sent as M4 over USB | M4 should turn the beam off when the head stands still, e.g. after a pulled cable (GRBL behaviour, not tested with the beam on) |

## 14. System limitations
- One machine profile. No rotary, camera, or Wi-Fi sending. A card job is started from the machine's screen.
- Estimate ignores slowing at corners under 30 degrees. Fill lines run one way only.
