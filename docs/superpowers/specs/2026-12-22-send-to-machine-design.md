# Send a job to the laser: USB cable and card (approved 2026-12-22)

**Why:** the user wants to run jobs from the app, and to see where the laser will land before every job.

**Approach picked:** Rust worker owns the serial port; frame and job are separate. Rejected: Web Serial (picker each time, tied to the page),
one card file that pauses at M0 (not known whether the machine's screen can resume), copying to the card over USB (firmware rejects `$F`).

**USB:** choose port -> Home -> frame -> confirm -> fire, with pause / resume / stop.
**Card / flash drive:** choose a removable drive -> `<name>-1-frame.nc` (beam off) and `<name>-2-laser.nc`. Existing files are never overwritten.
**Frame:** two laps round the rectangle of everything that will burn, worked out from the final G-code, beam off.

**Rules enforced in Rust, not only in the UI**
- A frame may not contain M3, M4 or S above 0.
- Fire only when homed, idle, and the last finished frame was for exactly the same job text.
- Any error, alarm, unexpected restart or 5 s silence sends a soft reset. Stop does the same. All of these need Home and a new frame.
- Over USB, M3 becomes M4: when lines stop arriving the head stands still, and M4 turns the beam off then.
- Closing the app is refused while a job runs; if it exits anyway a soft reset is sent.

**Found while testing on the machine:** resume is sent once, and only at `Hold:0`; a slow write is retried, not taken for a pulled cable.

**Not included:** job time left, sending over Wi-Fi, starting a card job from the app.

**Files:** `src-tauri/src/engine.rs` (protocol, no I/O, unit tests), `src-tauri/src/machine.rs` (port thread, drives, Tauri commands),
`src/gcode.ts` (`frameBox`, `frameGcode`), `src/send.ts` (window), `src/main.ts` (buttons).
