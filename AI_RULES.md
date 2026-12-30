# AI_RULES - Project-specific Rules
> Mandatory for any AI agent working here. Update when project rules change. Last updated: 2026-12-30

## Communication
- Reply to the user in Thai; keep technical names in English. Project docs are written in English.
- Ask when anything is unclear; never guess requirements.

## Laser safety
- Never turn the beam on without the user's clear request for that run. Test with check mode (`$C`) or with every S word forced to 0.
- Do not write machine settings (`$n=`) unless asked. Ask before testing if a job may be waiting to resume: tests clear that record (`$623`).
- Never weaken the checks in `src-tauri/src/engine.rs` (home, trace round the same job, confirm, reset on trouble, nothing trusted after a restart or silence).
- Home before moving. Ask for status about 4 times a second, not more.
- Do not present an unmeasured focus height, power or kerf as fact.

## Technical requirements
- TypeScript, Vite, Tauri 2; Windows 10/11 with WebView2. Building the app needs Rust 1.92+ and MSVC build tools.

## Coding standards
- Follow the existing style: 2 spaces, no semicolons, single quotes, short comments that say why.
- Keep `geom.ts` free of DOM code.
- Every UI string needs both English and Thai.
- Mark deliberate shortcuts with a `ponytail:` comment.

## Do NOT change (without explicit approval)
- The maker's numbers in `src/materials.ts`
- `MACHINE` in `src/gcode.ts`, unless a new machine reading supports it; update MACHINE.md with it

## Compatibility to preserve
- Project files `v: 1` must keep opening. App identifier `com.sketchcad.app` (auto-saved data depends on it).

## Product rules (from PRODUCT.md)
- Laser extras stay opt-in. Dimensions are exact, in mm. The canvas is the product; keep the UI quiet.

## Testing
- `npm test` and `npm run build`, then `npm run dev` and look for failed assertions in the console (none expected)
- Changes to laser output or file formats need a test in `tests/`
- G-code changes: run a generated file in the machine's check mode when it is connected; otherwise say it was not tested
- Sender: `cargo test` in `src-tauri`; with the machine and a clear bed `LASER_PORT=COM14 cargo test live -- --ignored --nocapture` (moves the head, beam off)
- App build: `npx tauri build`

## Change management
- Only implement approved scope. Small, reviewable changes. Commit or push only when asked.
- Record notable changes in WHATIDO.md.
