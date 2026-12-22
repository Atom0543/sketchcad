; Focus finder for AlgoLaser Alpha MK2 20W. THIS FILE FIRES THE LASER (20 percent). Wear goggles for 450 nm.
; One 200 mm line at Y200 from X50 to X250 on a sloping board. See MACHINE.md, "Finding the focus height".
; Home first. The head must clear the highest edge of the board everywhere it travels.
G21
G90
G54
M5
G0 X50 Y200
M4 S0
G1 X250 F1500 S200
M5
G0 X0 Y0
