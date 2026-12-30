**The laser functions of this version have not been tried on a real machine yet, only in a simulation. Do the first runs with the trace (beam off) and scrap material, and stay next to the machine.**

New since 0.1.0:

- Laser job window: G-code for the AlgoLaser Alpha MK2, materials, bed layout, engraving and cutting
- Send by USB cable (home, trace with the beam off, then fire) or save to a card
- Trace as a rectangle or along the real shape of the parts
- Reads the machine's model and settings when it connects, and warns when they do not fit
- Kerf also works for parts inside holes and outlines drawn as separate lines; holes are cut first
- Better DXF and SVG import / export; DXF files open in SketchUp at the right size
- Damaged shapes in DXF and SVG files are skipped, so they cannot reach the laser
- Saving while editing a component keeps the whole drawing; New and Open ask about unsaved changes
- Released under the MIT License

Windows 10/11. **SketchCAD-Setup.exe**: installer (per user, no admin rights). **SketchCAD-portable.zip**: unzip anywhere and run.
