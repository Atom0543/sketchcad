# Machine record: AlgoLaser Alpha MK2 20W

Read over USB on 2026-12-22. No setting was written. One stored value changed by itself during the test runs: $623, the resume point of the last interrupted job, was `692,38.315975,12.280992` and is now `0`. Also, the beam was never on (every S word was sent as S0).
The app's copy of these values is `MACHINE` in `src/gcode.ts`; if a setting below changes, change it there too.

## Identity (`$I`)
AlgoLaser Alpha MK2, board MK2 V4.0, grblHAL 1.1f (20220325, build 20240724), ESP32-S3, USB 115200 baud (was COM14).

From 0.5.0 the app itself reads `$I` and `$$` when it connects (read only) and compares them with this record. The exact text of the `$I` answer was not written down: **TBD (needs confirmation)**.

## Values the app uses

| Item | Setting | Machine | App before | App now |
|---|---|---|---|---|
| Work area | `$130` / `$131` | 400 x 400 mm | 400 x 400 | same |
| Full power S | `$30` | 1000 | 1000 | same |
| Laser mode | `$32` | 1 | assumed on | confirmed |
| Max feed X / Y | `$110` / `$111` | 20040 / 18040 mm/min | 30000 | 20040 / 18040 |
| Rapid (G0) X / Y | `$180` / `$181` | 20040 / 12628 mm/min | 30000 | 20040 / 12628 |
| Acceleration X / Y | `$120` / `$121` | 2000 mm/s2 | ignored | 2000 |

Speeds above 20040 are capped and S is lowered by the same share, so energy per mm stays as asked.

## G-code accepted (check mode `$C`)
- OK: G0 G1 G2 G3 G4 G5 G17 G18 G20 G21 G28 G30 G53 G54 G55 G61 G80 G90 G91 G93 G94, M0 M2 M3 M4 M5 M8 M9 M16 M17 M30
- Rejected: M7, M106, M107, G64 (error 20), G5.1 as sent (error 23)
- After one error in check mode the machine rejects every following line until reset.
- "OK" means the command is accepted, not that a device reacted.

## Motion tests (beam off)
- Homing works; X0 Y0 is the homed corner. Both axes reach 0 and 400 mm.
- A jog past the edge (tried -1 and 401) stops at 0 or 400.
- Round trips at F6000 and at full rapid, and slow moves to 400, lost no position against the X and Y limit switches.
- Once, after a mixed run with status requests many times a second, X0 read `Pn:X` (switch closed, under 1 mm). Homing cleared it; repeating the frame did not bring it back. Home before each job.
- Asking for status (`?`) about 40 times a second made the same frame take 18.4 s instead of 16.5 s. Senders should ask about 4 times a second.

| App file | App estimate | Machine |
|---|---|---|
| fill + square + circle | 27.7 s | 30.7 s |
| part with fill, air on | 13.6 s | 14.4 s |
| 100 x 10 mm fill | 19.8 s | 21.2 s |


## Sending from the app (2026-12-22, beam off)
Home, trace, pause, resume, stop and a whole S0 job worked over USB. `$F`, `$FM`, `$F+` are rejected (error 2), so files cannot be copied to the card over the cable.
A soft reset stopped the head at once and the machine answered as Idle. Resuming from a pause took about 3 s; sending `~` again during that time made the machine stop answering, and `~` is ignored while the head is still slowing down (`Hold:1`).

## Finding the focus height
The maker's focus block is lost, and no page we could read gives its thickness (searched 2026-12-22). Do not reuse these numbers:
55 mm is from a review of the original Alpha (reference point not stated; a shop listing repeats it for the MK2), 24.5 mm is the 1064 nm IR module,
3-8 mm is the 5 W DIY KIT MK2. The maker's "Machine Adjustment, Alpha MK2 20W" file, linked from
https://algolaser.com/pages/algolaser-alpha-mk2-machine-support, needs a Google sign-in and was not read.

Measured focus gap (bottom of the module to the material): **TBD (needs confirmation)**

1. Lay a flat, light wood board about 300 mm long along X, crossing X50-X250 at Y200. Raise its right end about 60 mm so it slopes (about 40 mm of height over the 200 mm line). Fix it so it cannot slide.
2. Lock the module so it clears the highest edge of the board by about 3 mm. With the beam off, move the head over the whole board and check that nothing touches.
3. Goggles on, stay with the machine, extinguisher at hand. Home, then run `tools/focus-ramp.nc`.
4. Find the thinnest, sharpest point of the line and mark it. If the sharpest point is at an end of the line, change the module height and repeat.
5. Without changing the module height, switch the machine off, move the head by hand over the mark and measure straight down from the bottom of the module to the board. That gap is the focus height.
6. Cut or print a spacer of that thickness and write the number above. 1 mm of height is about 5 mm along the line.

## Not tested
Beam power, focus, kerf, material settings, whether M8 or M16 drives the air pump, Z, rotary, flame / tilt sensors, Wi-Fi.

## Full `$$`
```
$0=5.0
$1=100
$2=0
$3=0
$4=7
$5=3
$7=0
$10=2047
$11=0.050
$12=0.002
$13=0
$14=0
$15=3
$16=0
$17=4
$18=0
$20=1
$21=1
$22=1
$23=7
$24=1000.0
$25=5000.0
$26=100
$27=3.000
$28=0.100
$29=0.0
$30=1000.000
$31=0.000
$32=1
$33=2000.0
$34=0.0
$35=0.0
$36=100.0
$37=0
$39=1
$40=1
$41=1
$42=1
$43=1
$44=3
$45=0
$46=0
$56=1.0
$57=1800.0
$58=395.0
$59=6000.0
$60=0
$61=1
$62=0
$63=3
$64=0
$100=100.000
$101=100.000
$102=100.000
$110=20040.000
$111=18040.000
$112=600.000
$120=2000.000
$121=2000.000
$122=200.000
$130=400.000
$131=400.000
$132=100.000
$160=0.000
$161=0.000
$162=0.000
$180=20040.000
$181=12628.000
$182=600.000
$270=921600
$271=921600
$272=921600
$341=0
$342=30.0
$343=30.0
$344=180.0
$345=200.0
$374=5
$375=50
$384=0
$392=5.0
$393=3.0
$600=0
$601=5
$602=0
$603=5.0
$604=6.0
$605=1
$606=1
$607=0
$608=1
$609=10.000
$610=0
$611=0
$613=4294967295
$614=0
$617=0
$618=0
$622=63
$623=0,7.200000,0.000000
```
