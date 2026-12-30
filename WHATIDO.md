# WHATIDO - Project Status
> Status source of truth. Update whenever status/features change. Last updated: 2026-12-26
> Written after the fact from the code. "Present in code" means found in the source, not re-tested.

## Overview
- Name: SketchCAD (working name)
- Purpose: 2D CAD as easy as SketchUp, for laser-cut and robot parts, exact in mm
- Users: makers and robotics builders; Thai first, English switchable
- Type / platform: Windows 10/11 desktop app (Tauri 2 + TypeScript); also runs in a browser for development
- Version: 0.4.0

## Done
Verified 2026-12-22:
- Laser job window opens and shows the machine's real values (Thai UI checked)
- G-code export for the AlgoLaser Alpha MK2: 6 generated files passed the machine's check mode; 3 also ran live with the beam off
- G-code is plain ASCII, so Thai layer names cannot send realtime commands
- Send by cable: home, trace, pause, resume, stop and a whole job, run on the real machine with every S word at 0
- Changing a job after tracing blocks firing until it is traced again
- Speed cap with matching power; time estimate 6-10% below the real machine

Verified 2026-12-26:
- DXF export imports into SketchUp 2024 at the right size in mm (SketchUp skips DXF text; other CAD and laser programs not re-tested)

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
- [ ] First real job by cable with the beam on (user presses it)
- [ ] Save to a real card, and run both files from the machine's screen; see whether it accepts `.nc`
- [ ] Check whether the machine has a USB port for a flash drive
- [ ] Measure the focus height (MACHINE.md) and record it
- [ ] Find out by ear whether M8/M9 or M16/M17 drives the air pump
- [ ] Test power, kerf and materials with the beam on

## Known issues
| ID | Description | Severity | Status |
|----|-------------|----------|--------|
| 1 | Dev-only self-check `checkPaths` in `src/laser.ts` fails on load; it did so before the MK2 changes. The check or the function is wrong, not investigated | Low | Open |
| 2 | Engraving fill lines all run the same way, so half the travel is empty | Low | Open |

## Recent changes
| Date | Change | Files |
|------|--------|-------|
| 2026-12-26 | DXF export written as R12 so SketchUp can import it; Thai layer names escaped; DXF import keeps POLYLINE arcs | src/io.ts |
| 2026-12-22 | Send by USB cable and to a card, with a trace of the area first; version 0.4.0 | src/send.ts, src/gcode.ts, src-tauri/src/engine.rs, src-tauri/src/machine.rs |
| 2026-12-22 | Real MK2 speeds and acceleration, power scaled with the speed cap, ASCII-only G-code | src/gcode.ts, src/main.ts |
| 2026-12-22 | Machine record, focus test file, project docs | MACHINE.md, tools/, *.md |

## Next steps
- The pending tasks above, in that order
