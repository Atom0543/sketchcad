import './style.css'
import {
  type Pt, type Shape, type Img, type Rect, type Poly, type Box, type Txt, type Guide,
  images, defs, tags, env, dist, mid, deg, segDist, nearestOnSeg, rectEdges, polyVerts, polyEdges, straightEdges,
  shapeDist, pointInside, translate, bounds, tagOf, isVisible, isLocked, flat, expandInst,
  arcAt, arcFrom3, arcFromBulge, inArc, sweepOf, TAU, rotateShape, scaleShape, cornerFillet, filletArc, filletNode, dimSlide, dimAs, type Dim,
  type BNode, type Bz, bzEdges, nearestOnBz, insertNode, toggleSmooth, toBz, fitFree, cubicAt, bzSegs, flipShape, reflectShape, trimErase, erasedPart, splitShape,
} from './geom'
import { drawShape, type View, FONT } from './render'
import { burnOf, setImageLoadHandler, setLineGap } from './picture'
import { MAX_MOVES, defaultEng, type Pic } from './raster'
import { toDxf, toSvg, parseDxf, parseSvg, toProject, parseProject, type Project } from './io'
import { initPage, type Unit } from './pdf'
import { initTray, type Panel } from './tray'
import { kvGet, kvSet } from './autosave'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { layoutText, textShapes } from './text'
import { FONTS } from './fonts'
import { toGcode, defaultOp, isCut, paths, testGcode, testCell, testBox, MACHINE, type Test } from './gcode'
import { MATERIALS, type Mat } from './materials'
import { initSend } from './send'
import { segCross, weldLast, faceAt, offsetPoly, circleSegHits } from './infer'
import { type Laser, type Check, defaultLaser, kerfApply, joinLoops, kerfLayer, kerfLoose, hatchFills, checkPaths, sheetStats, laserColor } from './laser'

type Tool = 'select' | 'eraser' | 'line' | 'rect' | 'circle' | 'poly' | 'offset' | 'fillet' | 'move' | 'tape' | 'protractor' | 'dim' | 'text' | 'leader' | 'place' | 'arc' | 'arc2' | 'arc3' | 'rotate' | 'scale' | 'pen' | 'penline' | 'pencil' | 'node' | 'reflect' | 'bucket' | 'stext' | 'radial' | 'radialR'
type ToolBtn = Exclude<Tool, 'place'>

// ---------- i18n ----------
const T = {
  en: {
    undo: 'Undo', redo: 'Redo', unit: 'Unit', theme: 'Theme', fc: 'From centre',
    mFile: 'File', mEdit: 'Edit', mView: 'View',
    new: 'New', open: 'Open…', importf: 'Import…', save: 'Save', saveAs: 'Save as…', exDxf: 'Export DXF', exSvg: 'Export SVG', svgPick: 'Choose the layers to put in this SVG. For the machine\'s screen, export cut and engrave as separate files: every file uses the same frame, so they line up.', turnL: 'Turn', turnHint: 'Click a part on the bed to move or turn it (R = turn 90°, Shift+R = back).', viaUsb: 'Send by cable…', viaCard: 'Card / flash drive…', exGcode: 'Laser job / G-code…', jobT: 'Laser job', airL: 'Control the air pump from G-code', airOnL: 'Air on command', airOffL: 'Air off command', airCol: 'Air', airNote: 'M8 / M9 comes from the maker\'s LightBurn profile for the original Alpha; the maker does not state it for the MK2. Your machine accepts M8, M9, M16 and M17, but only listening to the pump tells which pair drives it. If the pump does not react, try M16 = on, M16 S500 = 50%, M17 = off (reported on an AlgoLaser DIY 5W, where M9 only dropped the pump to 30%). Run a short test job first: if the machine shows "unsupported command", change the commands or untick this.', machT: 'Machine: AlgoLaser Alpha MK2 20W', machSet: 'Use this machine\'s settings (work area, S value, air commands)', machInfo: '<b>Maker\'s spec</b><br>Work area 400 × 400 mm (as your machine\'s screen reports; the web page says 400 × 410)<br>Machine: firmware AlgoLaser MK2 V4.0, laser module ALM-20 20W, TF card slot<br>20 W diode, 450 ±5 nm (blue)<br>Spot 0.16 × 0.14 mm at full power, 0.06 × 0.05 mm at 3%<br>Image engraving up to 30000 mm/min, movement 40000 mm/min (web page; your machine is set lower, see below)<br>Power 24 V 6 A · size 650 × 730 × 240 mm · 6.5 kg<br>Software: AlgoLaser app, LightBurn, LaserGRBL<br><br><b>G-code used here</b><br>GRBL, origin front-left, home first, S 0–1000<br>Cut M3, engrave M4 (the maker\'s table)<br>Speed is capped at 20040 mm/min; if a material asks for more, power drops by the same share<br><br><b>Read from your machine (22 Dec 2026)</b><br>AlgoLaser Alpha MK2, board MK2 V4.0, grblHAL 1.1f, USB 115200 baud<br>Max speed X 20040, Y 18040 mm/min · travel (G0) X 20040, Y 12628 mm/min · acceleration 2000 mm/s²<br>Work area 400 × 400 mm, reached in full with the beam off<br>$30 = 1000, $32 = 1 (laser mode), homing and soft limits on<br><br><b>Parts</b><br>Smart air pump (AAP 1.0, about 30 L/min per one shop listing): when a job runs from the machine\'s screen or the AlgoLaser app it sets the air itself, 100% for cutting and 30% for engraving. From a G-code file only the commands below reach it (not published for the MK2, test first).<br>Fans: the laser module cools itself; no G-code for it is published. The Safe kit enclosure fan and light are switched from the machine\'s screen.<br>Files: the screen takes SVG and images directly, and G-code from LightBurn / LaserGRBL. Nothing says the screen splits SVG colours into cut and engrave, so Export SVG lets you pick layers.<br>Honeycomb 400 × 400 mm: the dashed box in the preview, its place on the bed is assumed<br>Focus block: lower the module until it just touches the block, then the block should still pull out smoothly (focus height is not published)<br>Basic kit: honeycomb, Rotary Roller RR2, riser kit, air pump<br>Pro kit adds a smart camera, Safe kit a smart enclosure<br>Options: 1064 nm infrared module, Y-axis rotary chuck, smoke purifier<br>This app has no rotary or camera output.', testT: 'Material test grid', testMode: 'Test', testP: 'Power %', testV: 'Speed mm/min', testGrid: 'Columns × rows', testSize: 'Square mm', testPos: 'Position X, Y mm', testGo: 'Export test G-code', testHint: 'Power rises left → right, speed rises bottom → top (the table above is laid out as on the bed). The short line left of the bottom-left square marks the start corner. The test ignores your drawing.', testOut: 'The test grid does not fit on the machine bed', noCorner: 'No corner here: click right on a corner (two lines meeting, or a corner of a rectangle / polygon / path). Shift + click a rectangle rounds all four.', dimAsL: 'Show as', textPct: 'Text size (%)',bedT: 'Machine work area', bedHere: 'Reset positions', bedOut: 'Some parts are outside the machine work area: drag them in before exporting', jobHint: 'Click a part to see its size and position, drag it to place it on the bed (only for the G-code, your drawing stays as it is). Groups and components move on their own; loose lines move together.', noCutMat: 'The maker gives no cutting settings for this material (engrave only)', noEngMat: 'The maker gives no engraving settings for this material', pvcWarn: 'PVC (incl. foam board) gives off chlorine gas when lasered: it rusts the machine and is harmful to breathe. Only with strong ventilation, and clean the machine afterwards.', acrylNote: 'Blue laser: clear and blue acrylic let the beam through and do not cut. Use coloured / opaque acrylic. For clear acrylic the maker says to add laser colour paper.',layersT: 'Layers', modeCut: 'Cut', modeEng: 'Engrave', onL: 'On', jobTime: 'Estimated time', jobSize: 'Size', go: 'Export G-code', cancelL: 'Cancel', noSheet: 'No material sheet: (0,0) is the lower-left corner of the drawing. Add a sheet in Laser options to place parts on the material.', gcodeT: 'G-code settings', sMaxL: 'Full power S value ($30 in GRBL)', powerL: 'Power %', speedL: 'Speed mm/min', passesL: 'Passes', bedBig: 'Some parts are outside the material sheet', matT: 'Material', thickL: 'Thickness (mm)', applyMat: 'Apply to the layers (cut / engrave)', saveMat: 'Save my settings as a material', matName: 'Material name', rmMat: 'Delete this material', matApplied: 'Material settings applied to the layers', exPng: 'Export PNG…', exPdf: 'Page setup / PDF…',
    del: 'Delete', clearGuides: 'Clear guides', zoomExt: 'Zoom to fit',
    select: 'Select', eraser: 'Eraser', line: 'Line', rect: 'Rectangle', circle: 'Circle', poly: 'Polygon',
    offset: 'Offset', fillet: 'Round corners', move: 'Move', tape: 'Tape measure', protractor: 'Protractor',
    dim: 'Dimension', text: 'Text', leader: 'Leader',
    arc: 'Arc (centre, start, end)', arc2: '2 Point Arc', arc3: '3 Point Arc', rotate: 'Rotate', scale: 'Scale',
    pageN: 'Page', addPage: 'Add page', delPage: 'Delete page', unitsT: 'Pieces on this page (tick to bring one here, untick to take it off)', scaleWord: 'Scale', showScale: 'Show scale on the page', scaleCorner: 'Scale label corner',
    cBL: 'Bottom left', cBR: 'Bottom right', cTL: 'Top left', cTR: 'Top right', emptyPage: 'This page is empty. Move a piece here from the list.', looseT: 'Everything else (ungrouped)',
    unitsHint: 'Pieces can only be split across pages when they are grouped or made into components.', copy: 'Copy', paste: 'Paste', dupl: 'Duplicate',
    laserT: 'Laser options', laserOn: 'Enable laser options', laserColors: 'Colour by tag in SVG / PDF / PNG', setCut: 'Cut', setEngrave: 'Engrave', setScore: 'Score',
    engOn: 'Engrave this picture', engOff: 'Use as a drawing underlay', engKind: 'Kind', engDots: 'Photo: dots', engGray: 'Photo: power by shade', engLine: 'Logo / line art', engThr: 'Burn from this darkness', engBright: 'Brightness', engContrast: 'Contrast', engInv: 'Swap dark and light', engMir: 'Mirror (for the back of clear material)',
    engNote: 'Shown as it will burn: black = laser. Set power and speed for its layer in the laser job window, and try on scrap of the same material first. It leaves the app only through that window, not in DXF, SVG, PNG or PDF.', picCut: 'A picture on a cutting layer is not engraved. Move it to an engraving layer.', picBig: 'Too much detail for one job. Increase the line spacing or make the picture smaller.', picWait: 'Loading the picture…', picTurn: 'A part with a picture cannot be turned here. Turn the picture file first, then import it again.', picSlow: 'Too detailed for the USB cable at this speed: the head may stutter and mark unevenly. Set the speed to # mm/min or less, or use a card.',
    foldFine: 'Kerf and line spacing', foldMach: 'Machine settings', foldSpec: 'Machine details', kerfShort: 'kerf', offL: 'off', assignT: 'Use the selection for',
    kerfOn: 'Compensate kerf on export', kerfMm: 'Kerf width (mm)', fillGapL: 'Fill line spacing (mm) - filled areas are engraved as lines this far apart', kerfTagL: 'Applies to tag', checkBtn: 'Check paths', checkOk: 'No open ends or doubled lines.',
    checkRes: 'open ends', checkDup: 'doubled shapes', sheetT: 'Material sheet', sheetW: 'Width (mm)', sheetH: 'Height (mm)', addSheet: 'Add sheet',
    sheetUtil: 'Material used', sheetOut: 'parts outside the sheet', sheetNone: 'Add a sheet, then drag your parts onto it.',
    more: 'More tools', radius: 'Radius', startAng: 'Start angle (°)', endAng: 'End angle (°)',
    h_arc0: 'Click the centre', h_arc1: 'Click the start point (sets the radius)', h_arc2: 'Move round to the end, or type the sweep angle (°) + Enter. Shift = clockwise.',
    h_arc20: 'Click the first end point', h_arc21: 'Click the second end point', h_arc22: 'Pull out the bulge, or type its height + Enter.',
    h_arc30: 'Click the start point', h_arc31: 'Click a point the arc passes through', h_arc32: 'Click the end point.',
    h_rotate0: 'Click the centre of rotation (select shapes first, or click one)', h_rotate1: 'Click a reference direction', h_rotate2: 'Click the new direction, or type the angle (°) + Enter.',
    h_scale0: 'Click the base point (select shapes first, or click one)', h_scale1: 'Click a reference point', h_scale2: 'Click the new point, or type the factor (e.g. 2) + Enter.',
    l_arc: 'Sweep', l_arc2: 'Rise', l_arc3: 'Radius', l_rotate: 'Angle', l_scale: 'Factor',
    splitX: 'Split at crossings', splitNone: 'Nothing crosses the selected shapes.',
    reflect: 'Reflect (mirror line)', l_reflect: 'Angle',
    h_reflect0: 'Select shapes first. The mirror line follows the mouse (Tab = vertical / horizontal). Click to fix where it goes.',
    h_reflect1: 'Turn the line to the angle you want, then click. The arrow shows the side the reflection appears on. Ctrl = move instead of copy.',
    reflectSide: 'Reflection appears here',
    textSkip: 'Ordinary text is not cut or engraved. Use “Outline text (laser)” for letters the laser should make. Texts left out:', kerfLooseT: 'Kerf is not applied to lines that do not form a closed outline. Such lines:', compUsed: 'This component is still used', autosaved: 'Auto-saved', recoverT: 'Recover unsaved work?', recover: 'Recover edited version', discard: 'Discard', recoverLast: 'Open last saved version', closeT: 'Save changes to this drawing?', closeMsg: 'This drawing has changes that are not saved.', dontSave: "Don't save", closeCancel: 'Cancel', editingGroup: 'Editing group (click empty space or Esc to leave)',
    flipH: 'Flip left-right', flipV: 'Flip top-bottom', mirrorH: 'Mirror copy left-right', mirrorV: 'Mirror copy top-bottom', flipHint: 'Hold Ctrl to leave the original and make a mirrored copy.',
    editPts: 'Edit points', penline: 'Pen (straight lines)', pencil: 'Pencil (freehand)',
    h_penline0: 'Click to add corner points. Click the first point to close; Enter, double-click or right-click to finish.', h_penline1: 'Click to add corner points. Click the first point to close; Enter, double-click or right-click to finish.',
    h_pencil0: 'Press and drag to draw freely. Let go and the stroke is smoothed into an editable curve.', l_penline: '', l_pencil: '',
    pen: 'Pen (curves)', node: 'Edit points', bucket: 'Paint bucket', stext: 'Outline text (laser)', h_stext0: 'Type the text in the box at the top left, pick a font, then click to place it. Letters are real paths: cut the outline, or engrave solid.', radial: 'Diameter arrow (Ø)', radialR: 'Radius arrow (R)', h_radial0: 'Click a circle or arc: an arrow will point at it and say its diameter (Ø)', h_radialR0: 'Click a circle or arc: an arrow will point at it and say its radius (R)', h_radial1: 'Move out to where the label goes, then click · change Ø / R later in the properties, move the label with Move', h_radialR1: 'Move out to where the label goes, then click · change Ø / R later in the properties, move the label with Move', l_stext: '', l_radial: '', l_radialR: '', stextPh: 'Type text…', stextSize: 'Size (mm)', stextSolid: 'Solid', stextBold: 'Bold', addFont: '+ Add font (.ttf / .otf)…', rmFont: 'Remove this font', badFont: 'Could not use this font', typeText: 'Type some text first', h_bucket0: 'Pick a colour from the bar at the top left, then click inside a closed shape to fill it · Shift+click clears the fill.', toPath: 'Convert to editable path', fillL: 'Fill', noFill: 'No fill', colorL: 'Colour', colorAuto: 'Automatic', notClosed: 'This outline is not closed: its lines or arcs do not all meet', nodesL: 'Points',
    h_pen0: 'Click = corner point · click and drag = curve point. Click the first point to close; Enter, double-click or right-click to finish; Backspace undoes a point.',
    h_pen1: 'Click = corner point · click and drag = curve point. Click the first point to close; Enter, double-click or right-click to finish; Backspace undoes a point.',
    h_node0: 'Click a shape to edit its points. Click the line to add a point there (it snaps to the middle) · drag the point or its handles (small circles) to turn and bend · double-click a point: corner ↔ smooth · Alt+drag the line bends it · Delete removes a point.',
    h_node1: 'Drag the point or its handles. Alt breaks the handles apart. Delete removes the point. Double-click: corner ↔ smooth.', l_pen: '', l_node: '',
    gridSnap: 'Snap to grid', axisH: 'Horizontal', axisV: 'Vertical',
    mWindow: 'Window', selAll: 'Select all', group: 'Group', ungroup: 'Ungroup', makeComp: 'Make component', explode: 'Explode',
    selectFirst: 'Select something first.', component: 'Component', insert: 'Insert', editComp: 'Edit', done: 'Done',
    tagsT: 'Tags (layers)', compsT: 'Components', entityT: 'Entity info', addTag: 'Add tag', tagL: 'Tag', nSel: 'objects selected',
    posx: 'X', posy: 'Y', close: 'Close', activeTag: 'Draw on this tag', visible: 'Show / hide', locked: 'Lock', editing: 'Editing component',
    noComps: 'No components yet. Select shapes and press “Make component”.', h_place0: 'Click to place the component. Esc stops.',
    length: 'Length', angle: 'Angle (°)', width: 'Width', height: 'Height', diameter: 'Diameter',
    corner: 'Corner radius', size: 'Text size', offsetf: 'Offset', sides: 'Sides', flat: 'Flat-to-flat', content: 'Text',
    opacity: 'Opacity (%)', vertices: 'Points', closedL: 'Closed', openL: 'Open', guideL: 'Guide line (not exported)', imageL: 'Trace image (not exported)',
    empty: 'Click a shape to edit its size, or press L, R, C to draw.', props: 'Properties',
    h_select0: 'Click a shape. Delete removes it.',
    h_eraser0: 'Click or drag over shapes to erase them.',
    h_line0: 'Click the start point (Ctrl = from midpoint)',
    h_line1: 'Click the end, or type a length + Enter. Tab switches to angle. Shift locks the axis. Esc ends.',
    h_rect0: 'Click the first corner (Ctrl = from centre)',
    h_rect1: 'Click the opposite corner, or type width,height + Enter.',
    h_circle0: 'Click the centre', h_circle1: 'Click to set radius, or type it + Enter.',
    h_poly0: 'Click the centre. Type sides + s (e.g. 8s) + Enter to change the number of sides.',
    h_poly1: 'Move to set the size (edge to edge), or type the width + Enter.',
    h_offset0: 'Click a shape to offset its edge',
    h_offset1: 'Pull in or out, or type a distance + Enter. Click to accept.',
    h_fillet0: 'Click a corner to round it (Shift + click a rectangle = all four corners)',
    h_fillet1: 'Move to set the radius, or type it + Enter. Click to accept.',
    h_move0: 'Click a base point (select shapes first, or click one)',
    h_move1: 'Click the destination, or type a distance + Enter. Shift locks the axis. Ctrl = copy.',
    h_tape0: 'Click an edge to pull a parallel guide, or click two points to measure',
    h_tape1: 'Click the second point to read the distance',
    h_tape2: 'Pull the guide to a distance, or type it + Enter. Click to place.',
    h_protractor0: 'Click the angle vertex', h_protractor1: 'Click a point on the first arm', h_protractor2: 'Click the second arm to read the angle',
    h_dim0: 'Click the first point', h_dim1: 'Click the second point', h_dim2: 'Click to place the dimension line.',
    h_text0: 'Click where the text goes', h_leader0: 'Click the point to label', h_leader1: 'Click where the text goes',
    l_line: 'Length', l_rect: 'Dimensions', l_circle: 'Radius', l_poly: 'Flat width', l_offset: 'Distance', l_fillet: 'Radius',
    l_move: 'Distance', l_tape: 'Distance', l_protractor: 'Angle', l_dim: 'Length', l_text: '', l_leader: '', l_select: '', l_eraser: '', l_bucket: '',
    endpoint: 'Endpoint', midpoint: 'Midpoint', center: 'Centre', quadrant: 'Quadrant', onedge: 'On edge', onguide: 'On guide', intersect: 'Intersection', align: 'In line with point', parallel: 'Parallel to edge', perpendicular: 'Perpendicular to edge',
    pageSetup: 'Page setup', paper: 'Paper', orient: 'Orientation', landscape: 'Landscape', portrait: 'Portrait', pscale: 'Scale',
    fit: 'Fit to page', custom: 'Custom 1 : N', margin: 'Margin (mm)', lineW: 'Line weight (mm)', centerPage: 'Centre on page',
    cancel: 'Cancel', print: 'Print…', dlPdf: 'Download PDF', drawing: 'Drawing', tooBig: 'Drawing is larger than the page at this scale.',
    pdfThai: 'Thai text may not appear in the downloaded PDF. Use Print… and choose “Save as PDF” to keep it.',
    resolution: 'Resolution (dpi)', whiteBg: 'White background', exportBtn: 'Export',
    nothing: 'Nothing to export yet.', imported: 'Imported', shapesW: 'objects', skipped: 'Skipped (not supported yet)',
    dwgNote: 'DWG needs the desktop version (coming). Save as DXF from your CAD program for now.',
    badFile: 'Could not read this file', unsupported: 'Unsupported file type', saved: 'Saved',
  },
  th: {
    undo: 'เลิกทำ', redo: 'ทำซ้ำ', unit: 'หน่วย', theme: 'สลับธีม', fc: 'วาดจากกึ่งกลาง',
    mFile: 'ไฟล์', mEdit: 'แก้ไข', mView: 'มุมมอง',
    new: 'ใหม่', open: 'เปิด…', importf: 'นำเข้า…', save: 'บันทึก', saveAs: 'บันทึกเป็น…', exDxf: 'ส่งออก DXF', exSvg: 'ส่งออก SVG', svgPick: 'เลือกเลเยอร์ที่จะใส่ในไฟล์ SVG ถ้าจะเปิดไฟล์ที่จอเครื่องเลเซอร์ ให้ส่งออกงานตัดและงานสลักแยกคนละไฟล์ ตำแหน่งจะยังตรงกัน', turnL: 'หมุน', turnHint: 'คลิกชิ้นงานในภาพเพื่อย้ายหรือหมุน (R หมุนทีละ 90° · Shift+R หมุนกลับ)', viaUsb: 'ส่งผ่านสาย USB…', viaCard: 'บันทึกลงการ์ด / แฟลชไดรฟ์…', exGcode: 'งานเลเซอร์ (G-code)…', jobT: 'งานเลเซอร์', airL: 'ให้ไฟล์งานสั่งเปิด/ปิดปั๊มลม', airOnL: 'คำสั่งเปิดลม', airOffL: 'คำสั่งปิดลม', airCol: 'ลม', airNote: 'ผู้ผลิตไม่ได้บอกว่าปั๊มลมของ MK2 ใช้คำสั่งไหน ค่าเริ่มต้น M8 = เปิด, M9 = ปิด มาจาก Alpha รุ่นแรก ให้ลองงานสั้น ๆ แล้วฟังเสียงปั๊ม<br>ถ้าปั๊มไม่ทำงาน ให้ลอง M16 = เปิด, M16 S500 = เปิด 50%, M17 = ปิด (เคยมีผู้ใช้ AlgoLaser DIY 5W รายงานไว้ ในรุ่นนั้น M9 แค่ลดลมเหลือ 30%)<br>ถ้าเครื่องขึ้นว่า "unsupported command" ให้เปลี่ยนคำสั่ง หรือเอาเครื่องหมายถูกข้อนี้ออก', machT: 'เครื่อง: AlgoLaser Alpha MK2 20W', machSet: 'ใช้ค่ามาตรฐานของเครื่องนี้', machInfo: '<b>สเปกจากผู้ผลิต</b><br>พื้นที่ทำงาน 400 × 400 มม. (ตามที่จอเครื่องของคุณแสดง หน้าเว็บผู้ผลิตเขียน 400 × 410)<br>เครื่อง: เฟิร์มแวร์ AlgoLaser MK2 V4.0, หัวเลเซอร์ ALM-20 20W, มีช่อง TF card<br>ไดโอด 20 W, 450 ±5 nm (สีน้ำเงิน)<br>จุดเลเซอร์ 0.16 × 0.14 มม. ที่กำลังเต็ม, 0.06 × 0.05 มม. ที่ 3%<br>สลักภาพสูงสุด 30000 มม./นาที, เคลื่อนที่ 40000 มม./นาที (ตามหน้าเว็บ เครื่องของคุณตั้งไว้ต่ำกว่า ดูด้านล่าง)<br>ไฟ 24 V 6 A · ขนาด 650 × 730 × 240 มม. · 6.5 กก.<br>โปรแกรม: แอป AlgoLaser, LightBurn, LaserGRBL<br><br><b>G-code ที่แอปนี้ใช้</b><br>GRBL จุดเริ่มซ้ายหน้า ต้อง home ก่อน S 0–1000<br>ตัด M3 สลัก M4 (ตามตารางผู้ผลิต)<br>ความเร็วถูกจำกัดที่ 20040 มม./นาที ถ้าวัสดุตั้งไว้สูงกว่านี้ กำลังจะลดลงตามสัดส่วนเดียวกัน<br><br><b>ค่าที่อ่านจากเครื่องของคุณ (22 ธ.ค. 2026)</b><br>AlgoLaser Alpha MK2, บอร์ด MK2 V4.0, grblHAL 1.1f, USB 115200 baud<br>ความเร็วสูงสุด X 20040, Y 18040 มม./นาที · เดินเปล่า (G0) X 20040, Y 12628 มม./นาที · ความเร่ง 2000 มม./วินาที²<br>พื้นที่ทำงาน 400 × 400 มม. เดินได้เต็มพื้นที่ (ทดสอบโดยปิดเลเซอร์)<br>$30 = 1000, $32 = 1 (โหมดเลเซอร์), เปิด homing และ soft limit<br><br><b>ส่วนประกอบ</b><br>ปั๊มลมอัจฉริยะ (AAP 1.0 ราว 30 ลิตร/นาที ตามร้านค้าหนึ่งร้าน): ถ้าสั่งงานจากจอเครื่องหรือแอป AlgoLaser ปั๊มจะปรับลมเอง ตัด 100% สลัก 30% ถ้าใช้ไฟล์ G-code จะเปิดปิดได้ด้วยคำสั่งด้านล่างเท่านั้น (ผู้ผลิตไม่ได้ระบุคำสั่งสำหรับ MK2 ให้ลองก่อน)<br>พัดลม: หัวเลเซอร์ระบายความร้อนเอง ผู้ผลิตไม่ได้ระบุคำสั่ง G-code สำหรับพัดลม ส่วนพัดลมและไฟของตู้ครอบ (ชุด Safe) เปิดปิดจากจอเครื่อง<br>ไฟล์: จอเครื่องรับ SVG และรูปภาพได้โดยตรง ส่วน G-code ส่งจาก LightBurn / LaserGRBL ไม่มีข้อมูลว่าจอเครื่องแยกสีใน SVG เป็นตัดกับสลักให้ จึงให้เลือกเลเยอร์เองตอนส่งออก SVG<br>รังผึ้ง 400 × 400 มม.: กรอบเส้นประในภาพ ตำแหน่งบนเครื่องเป็นค่าสมมติ<br>บล็อกโฟกัส: ลดหัวเลเซอร์จนแตะบล็อกพอดี และยังดึงบล็อกออกได้ลื่น (ผู้ผลิตไม่บอกระยะโฟกัส)<br>ชุด Basic: รังผึ้ง, Rotary Roller RR2, ขาเสริม, ปั๊มลม<br>ชุด Pro เพิ่มกล้องอัจฉริยะ ชุด Safe เพิ่มตู้ครอบ<br>อุปกรณ์เสริม: โมดูลอินฟราเรด 1064 nm, หัวจับหมุนแกน Y, เครื่องกรองควัน<br>โปรแกรมนี้ยังไม่รองรับหัวหมุน (rotary) และกล้อง', testT: 'แผ่นทดสอบวัสดุ', testMode: 'ทดสอบการ', testP: 'กำลัง (%)', testV: 'ความเร็ว (มม./นาที)', testGrid: 'จำนวนช่อง (กว้าง × สูง)', testSize: 'ขนาดช่อง (มม.)', testPos: 'ตำแหน่ง X, Y (มม.)', testGo: 'บันทึกไฟล์ทดสอบ', testHint: 'ช่องทางขวาใช้กำลังสูงกว่า ช่องด้านบนใช้ความเร็วสูงกว่า ตารางนี้เรียงเหมือนที่จะเห็นบนเครื่อง ขีดสั้นด้านซ้ายบอกมุมเริ่มต้น แผ่นทดสอบจะไม่รวมแบบที่วาดไว้', testOut: 'แผ่นทดสอบใหญ่เกินพื้นที่ทำงานของเครื่อง', noCorner: 'ตรงนี้ไม่มีมุม ให้คลิกตรงจุดที่เส้นสองเส้นชนกัน ถ้าจะทำมุมสี่เหลี่ยมทั้งสี่มุม ให้กด Shift แล้วคลิก', dimAsL: 'แสดงเป็น', textPct: 'ขนาดตัวอักษร (%)',bedT: 'พื้นที่ทำงานของเครื่อง', bedHere: 'คืนตำแหน่งตามแบบที่วาด', bedOut: 'มีชิ้นงานอยู่นอกพื้นที่ทำงานของเครื่อง ลากกลับเข้ามาก่อนส่งงาน', jobHint: 'ลากชิ้นงานเพื่อจัดตำแหน่งบนเครื่อง แบบที่วาดไว้จะไม่ขยับ กลุ่มและคอมโพเนนต์ย้ายแยกกันได้ ส่วนเส้นที่ไม่ได้จัดกลุ่มจะย้ายไปพร้อมกัน', noCutMat: 'ผู้ผลิตไม่ได้ให้ค่าสำหรับตัดวัสดุนี้ มีแต่ค่าสำหรับสลัก', noEngMat: 'ผู้ผลิตไม่ได้ให้ค่าสำหรับสลักวัสดุนี้', pvcWarn: 'อันตราย: PVC และพลาสวูดปล่อยก๊าซคลอรีนเมื่อโดนเลเซอร์ เป็นอันตรายต่อการหายใจและทำให้เครื่องขึ้นสนิม ใช้เฉพาะเมื่อระบายอากาศได้ดีมาก และทำความสะอาดเครื่องหลังใช้', acrylNote: 'เลเซอร์สีน้ำเงินตัดอะคริลิกใสและอะคริลิกสีน้ำเงินไม่ได้ เพราะแสงทะลุผ่าน ให้ใช้อะคริลิกสีทึบ ถ้าเป็นแบบใส ผู้ผลิตแนะนำให้ติดกระดาษสีสำหรับเลเซอร์ก่อน',layersT: 'เลเยอร์', modeCut: 'ตัด', modeEng: 'สลัก', onL: 'ยิง', jobTime: 'ใช้เวลาประมาณ', jobSize: 'ขนาด', go: 'บันทึกไฟล์ G-code', cancelL: 'ยกเลิก', noSheet: 'ยังไม่ได้ใส่แผ่นวัสดุ จุด (0,0) จึงอยู่ที่มุมซ้ายล่างของงาน เพิ่มแผ่นวัสดุได้ที่แผง “ตัวเลือกงานเลเซอร์”', gcodeT: 'ตั้งค่า G-code', sMaxL: 'ค่า S สูงสุด ($30)', powerL: 'กำลัง (%)', speedL: 'ความเร็ว (มม./นาที)', passesL: 'จำนวนรอบ', bedBig: 'มีชิ้นงานล้ำออกนอกแผ่นวัสดุ', matT: 'วัสดุ', thickL: 'ความหนา (มม.)', applyMat: 'ใช้ค่านี้กับทุกเลเยอร์', saveMat: 'บันทึกเป็นวัสดุของฉัน', matName: 'ตั้งชื่อวัสดุ', rmMat: 'ลบวัสดุนี้', matApplied: 'ตั้งค่าตามวัสดุนี้แล้ว', exPng: 'ส่งออก PNG…', exPdf: 'พิมพ์ / ส่งออก PDF…',
    del: 'ลบ', clearGuides: 'ลบเส้นไกด์ทั้งหมด', zoomExt: 'แสดงงานทั้งหมด',
    select: 'เลือก', eraser: 'ยางลบ', line: 'เส้น', rect: 'สี่เหลี่ยม', circle: 'วงกลม', poly: 'รูปหลายเหลี่ยม',
    offset: 'สร้างเส้นขนานขอบ (Offset)', fillet: 'ลบมุมให้โค้ง', move: 'ย้าย', tape: 'วัดระยะ / วางเส้นไกด์', protractor: 'วัดมุม',
    dim: 'บอกขนาด', text: 'ข้อความ', leader: 'ข้อความพร้อมเส้นชี้',
    arc: 'ส่วนโค้ง (จากจุดศูนย์กลาง)', arc2: 'ส่วนโค้ง (ปลายสองข้าง)', arc3: 'ส่วนโค้ง (ผ่าน 3 จุด)', rotate: 'หมุน', scale: 'ย่อ/ขยาย',
    pageN: 'หน้า', addPage: 'เพิ่มหน้า', delPage: 'ลบหน้า', unitsT: 'ชิ้นงานในหน้านี้ (ติ๊กชิ้นที่ต้องการให้อยู่หน้านี้)', scaleWord: 'มาตราส่วน', showScale: 'แสดงมาตราส่วนบนกระดาษ', scaleCorner: 'ตำแหน่งมาตราส่วน',
    cBL: 'ล่างซ้าย', cBR: 'ล่างขวา', cTL: 'บนซ้าย', cTR: 'บนขวา', emptyPage: 'หน้านี้ยังว่าง ติ๊กเลือกชิ้นงานจากรายการด้านซ้าย', looseT: 'เส้นและรูปที่ไม่ได้จัดกลุ่ม',
    unitsHint: 'ถ้าจะแยกชิ้นงานไว้คนละหน้า ให้จัดกลุ่มหรือสร้างคอมโพเนนต์ก่อน', copy: 'คัดลอก', paste: 'วาง', dupl: 'ทำสำเนา',
    laserT: 'ตัวเลือกงานเลเซอร์', laserOn: 'เปิดตัวเลือกงานเลเซอร์', laserColors: 'ใช้สีตามเลเยอร์เมื่อส่งออก SVG / PDF / PNG', setCut: 'ตัด', setEngrave: 'สลัก', setScore: 'ขีดรอย',
    engOn: 'สลักรูปนี้', engOff: 'กลับไปใช้เป็นแบบวาดทับ', engKind: 'ชนิดรูป', engDots: 'รูปถ่าย: ไล่เงาด้วยจุด', engGray: 'รูปถ่าย: ไล่เงาด้วยกำลัง', engLine: 'โลโก้ / ลายเส้น', engThr: 'ยิงเมื่อเข้มตั้งแต่', engBright: 'ความสว่าง', engContrast: 'คอนทราสต์', engInv: 'สลับส่วนมืดกับสว่าง', engMir: 'กลับซ้ายขวา (สำหรับสลักด้านหลังวัสดุใส)',
    engNote: 'ภาพที่เห็นคือผลที่จะสลัก สีดำคือส่วนที่ยิง ตั้งกำลังและความเร็วของเลเยอร์ได้ในหน้างานเลเซอร์ และลองบนเศษวัสดุชนิดเดียวกันก่อน รูปที่สลักส่งออกได้จากหน้างานเลเซอร์เท่านั้น ไม่ติดไปกับ DXF, SVG, PNG หรือ PDF', picCut: 'รูปที่อยู่ในเลเยอร์ตัดจะไม่ถูกสลัก ให้ย้ายไปเลเยอร์สลัก', picBig: 'รูปละเอียดเกินไปสำหรับงานเดียว ให้เพิ่มระยะห่างเส้นหรือย่อรูป', picWait: 'กำลังโหลดรูป…', picTurn: 'ชิ้นที่มีรูปอยู่ด้วยหมุนที่นี่ไม่ได้ ให้หมุนไฟล์รูปก่อนแล้วนำเข้าใหม่', picSlow: 'รูปละเอียดเกินกว่าที่สาย USB จะส่งทันที่ความเร็วนี้ หัวอาจสะดุดและรอยไม่สม่ำเสมอ ให้ตั้งความเร็วไม่เกิน # มม./นาที หรือใช้การ์ดแทน',
    foldFine: 'รอยตัดและความละเอียด', foldMach: 'ตั้งค่าเครื่อง', foldSpec: 'ข้อมูลเครื่องโดยละเอียด', kerfShort: 'เผื่อรอยตัด', offL: 'ปิด', assignT: 'ใช้รูปที่เลือกสำหรับ',
    kerfOn: 'เผื่อเนื้อวัสดุที่เลเซอร์กินไป', kerfMm: 'ความกว้างรอยตัด (มม.)', fillGapL: 'ระยะห่างเส้นสลัก (มม.)', kerfTagL: 'เผื่อรอยตัดให้เลเยอร์', checkBtn: 'ตรวจหาเส้นที่มีปัญหา', checkOk: 'ไม่พบเส้นที่ไม่ชนกันหรือรูปที่ซ้อนกัน',
    checkRes: 'ปลายเส้นที่ไม่ชนกัน', checkDup: 'รูปที่ซ้อนกัน', sheetT: 'แผ่นวัสดุ', sheetW: 'กว้าง (มม.)', sheetH: 'สูง (มม.)', addSheet: 'เพิ่มแผ่น',
    sheetUtil: 'ใช้วัสดุไป', sheetOut: 'ชิ้นอยู่นอกแผ่น', sheetNone: 'ใส่ขนาดแล้วกด “เพิ่มแผ่น” จากนั้นลากชิ้นงานไปวางบนแผ่น',
    more: 'เครื่องมือเพิ่มเติม', radius: 'รัศมี', startAng: 'มุมเริ่มต้น (°)', endAng: 'มุมสิ้นสุด (°)',
    h_arc0: 'คลิกจุดศูนย์กลาง', h_arc1: 'คลิกจุดเริ่มต้นของส่วนโค้ง', h_arc2: 'คลิกจุดสิ้นสุด หรือพิมพ์มุม (°) แล้วกด Enter · กด Shift เพื่อวาดตามเข็มนาฬิกา',
    h_arc20: 'คลิกปลายข้างแรก', h_arc21: 'คลิกปลายอีกข้าง', h_arc22: 'เลื่อนเมาส์เพื่อปรับความโค้งแล้วคลิก หรือพิมพ์ความสูงแล้วกด Enter',
    h_arc30: 'คลิกจุดเริ่มต้น', h_arc31: 'คลิกจุดที่ต้องการให้เส้นโค้งผ่าน', h_arc32: 'คลิกจุดสิ้นสุด',
    h_rotate0: 'คลิกจุดหมุน (เลือกรูปไว้ก่อน หรือคลิกที่รูปได้เลย)', h_rotate1: 'คลิกเพื่อกำหนดแนวเริ่มต้น', h_rotate2: 'คลิกแนวใหม่ หรือพิมพ์มุม (°) แล้วกด Enter',
    h_scale0: 'คลิกจุดที่ต้องการให้อยู่กับที่ (เลือกรูปไว้ก่อน หรือคลิกที่รูปได้เลย)', h_scale1: 'คลิกจุดที่จะดึง', h_scale2: 'คลิกตำแหน่งใหม่ หรือพิมพ์จำนวนเท่า เช่น 2 แล้วกด Enter',
    l_arc: 'มุม', l_arc2: 'ความสูงโค้ง', l_arc3: 'รัศมี', l_rotate: 'มุม', l_scale: 'จำนวนเท่า',
    splitX: 'ตัดเส้นตรงจุดที่ตัดกัน', splitNone: 'ไม่มีเส้นไหนตัดกับรูปที่เลือก',
    reflect: 'สะท้อนด้วยเส้นกระจก', l_reflect: 'มุม',
    h_reflect0: 'เลือกรูปก่อน แล้วคลิกตำแหน่งของเส้นกระจก (Tab สลับแนวตั้ง / แนวนอน)',
    h_reflect1: 'หมุนเส้นกระจกให้ได้มุมแล้วคลิก ลูกศรชี้ด้านที่ภาพสะท้อนจะอยู่ · กด Ctrl เพื่อย้ายแทนการทำสำเนา',
    reflectSide: 'ภาพสะท้อนจะอยู่ด้านนี้',
    textSkip: 'ข้อความธรรมดาจะไม่ถูกยิงเลเซอร์ ให้ใช้เครื่องมือ “ตัวอักษรสำหรับเลเซอร์” แทน จำนวนข้อความที่ข้าม:', kerfLooseT: 'เส้นที่ปลายไม่ชนกันจะไม่ได้เผื่อรอยตัด จำนวนเส้น:', compUsed: 'ลบไม่ได้ เพราะคอมโพเนนต์นี้ยังถูกใช้อยู่ในแบบ', autosaved: 'บันทึกอัตโนมัติ', recoverT: 'กู้คืนงานที่ยังไม่ได้บันทึกไหม?', recover: 'กู้คืนงานล่าสุด', discard: 'ไม่กู้คืน', recoverLast: 'เปิดฉบับที่บันทึกไว้', closeT: 'บันทึกงานก่อนไหม?', closeMsg: 'มีการแก้ไขที่ยังไม่ได้บันทึก', dontSave: 'ไม่บันทึก', closeCancel: 'ยกเลิก', editingGroup: 'กำลังแก้ไขในกลุ่ม (คลิกที่ว่างหรือกด Esc เพื่อออก)',
    flipH: 'พลิกซ้าย-ขวา', flipV: 'พลิกบน-ล่าง', mirrorH: 'ทำสำเนากลับซ้าย-ขวา', mirrorV: 'ทำสำเนากลับบน-ล่าง', flipHint: 'กด Ctrl ค้างไว้เพื่อเก็บรูปเดิมและทำสำเนากลับด้าน',
    editPts: 'แก้ไขจุดบนเส้น', penline: 'ปากกา (เส้นตรง)', pencil: 'ดินสอ (วาดอิสระ)',
    h_penline0: 'คลิกเพื่อวางจุดต่อกันไป · คลิกจุดแรกเพื่อปิดรูป · Enter หรือคลิกขวาเพื่อจบ', h_penline1: 'คลิกเพื่อวางจุดต่อกันไป · คลิกจุดแรกเพื่อปิดรูป · Enter หรือคลิกขวาเพื่อจบ',
    h_pencil0: 'กดเมาส์ค้างแล้วลากเพื่อวาด พอปล่อยเมาส์ โปรแกรมจะปรับเส้นให้เรียบ', l_penline: '', l_pencil: '',
    pen: 'ปากกา (เส้นโค้ง)', node: 'แก้ไขจุดบนเส้น', bucket: 'เทสี', stext: 'ตัวอักษรสำหรับเลเซอร์', h_stext0: 'พิมพ์ข้อความและเลือกฟอนต์ในกล่องมุมซ้ายบน แล้วคลิกตำแหน่งที่จะวาง', radial: 'บอกเส้นผ่านศูนย์กลาง (Ø)', radialR: 'บอกรัศมี (R)', h_radial0: 'คลิกวงกลมหรือส่วนโค้งที่ต้องการบอกเส้นผ่านศูนย์กลาง', h_radialR0: 'คลิกวงกลมหรือส่วนโค้งที่ต้องการบอกรัศมี', h_radial1: 'คลิกตำแหน่งที่จะวางตัวเลข · เปลี่ยนเป็น Ø หรือ R ภายหลังได้ที่แผงข้อมูลรูป', h_radialR1: 'คลิกตำแหน่งที่จะวางตัวเลข · เปลี่ยนเป็น Ø หรือ R ภายหลังได้ที่แผงข้อมูลรูป', l_stext: '', l_radial: '', l_radialR: '', stextPh: 'พิมพ์ข้อความ…', stextSize: 'ขนาด (มม.)', stextSolid: 'ตัวทึบ', stextBold: 'ตัวหนา', addFont: 'เพิ่มฟอนต์ (.ttf / .otf)…', rmFont: 'ลบฟอนต์นี้', badFont: 'เปิดไฟล์ฟอนต์นี้ไม่ได้', typeText: 'พิมพ์ข้อความก่อน', h_bucket0: 'เลือกสีที่มุมซ้ายบน แล้วคลิกข้างในรูปเพื่อเทสี · Shift+คลิกเพื่อลบสี', toPath: 'แปลงเป็นเส้นเพื่อแก้ไขจุด', fillL: 'สีพื้น', noFill: 'ไม่มีสีพื้น', colorL: 'สี', colorAuto: 'อัตโนมัติ', notClosed: 'เทสีไม่ได้ เพราะเส้นรอบรูปยังต่อกันไม่ครบ', nodesL: 'จำนวนจุด',
    h_pen0: 'คลิกเพื่อวางจุดมุม · คลิกแล้วลากเพื่อทำเส้นโค้ง · คลิกจุดแรกเพื่อปิดรูป · Enter เพื่อจบ · Backspace ลบจุดล่าสุด',
    h_pen1: 'คลิกเพื่อวางจุดมุม · คลิกแล้วลากเพื่อทำเส้นโค้ง · คลิกจุดแรกเพื่อปิดรูป · Enter เพื่อจบ · Backspace ลบจุดล่าสุด',
    h_node0: 'คลิกรูปที่จะแก้ · คลิกบนเส้นเพื่อเพิ่มจุด · ลากจุดเพื่อย้าย · ดับเบิลคลิกจุดเพื่อสลับมุม / โค้ง · Alt+ลากเส้นเพื่อดัด · Delete ลบจุด',
    h_node1: 'ลากจุดเพื่อย้าย หรือลากวงกลมเล็กเพื่อดัดโค้ง · กด Alt เพื่อดัดทีละข้าง · ดับเบิลคลิกจุดเพื่อสลับมุม / โค้ง · Delete ลบจุด', l_pen: '', l_node: '',
    gridSnap: 'ดูดเข้าตาราง', axisH: 'แนวนอน', axisV: 'แนวตั้ง',
    mWindow: 'หน้าต่าง', selAll: 'เลือกทั้งหมด', group: 'จัดกลุ่ม', ungroup: 'แยกกลุ่ม', makeComp: 'สร้างคอมโพเนนต์', explode: 'แยกออกเป็นเส้น',
    selectFirst: 'เลือกรูปก่อน แล้วลองอีกครั้ง', component: 'คอมโพเนนต์', insert: 'นำมาวาง', editComp: 'แก้ไข', done: 'เสร็จแล้ว',
    tagsT: 'เลเยอร์', compsT: 'คอมโพเนนต์', entityT: 'ข้อมูลรูป', addTag: 'เพิ่มเลเยอร์', tagL: 'เลเยอร์', nSel: 'รูปที่เลือกไว้',
    posx: 'X', posy: 'Y', close: 'ปิด', activeTag: 'วาดลงในเลเยอร์นี้', visible: 'แสดง / ซ่อน', locked: 'ล็อก', editing: 'กำลังแก้ไขคอมโพเนนต์',
    noComps: 'ยังไม่มีคอมโพเนนต์ เลือกรูปแล้วกด “สร้างคอมโพเนนต์”', h_place0: 'คลิกตำแหน่งที่จะวาง · Esc เพื่อหยุด',
    length: 'ความยาว', angle: 'มุม (°)', width: 'กว้าง', height: 'สูง', diameter: 'เส้นผ่านศูนย์กลาง',
    corner: 'รัศมีมุมโค้ง', size: 'ขนาดตัวอักษร', offsetf: 'ระยะห่างจากรูป', sides: 'จำนวนด้าน', flat: 'ความกว้าง (ด้านถึงด้าน)', content: 'ข้อความ',
    opacity: 'ความทึบ (%)', vertices: 'จำนวนจุด', closedL: 'รูปปิด', openL: 'เส้นเปิด', guideL: 'เส้นไกด์ (ไม่ติดไปกับไฟล์ที่ส่งออก)', imageL: 'ภาพต้นแบบ (ไม่ติดไปกับไฟล์ที่ส่งออก)',
    empty: 'คลิกรูปเพื่อดูและแก้ขนาด หรือเริ่มวาดด้วยปุ่ม L (เส้น), R (สี่เหลี่ยม), C (วงกลม)', props: 'คุณสมบัติ',
    h_select0: 'คลิกรูปเพื่อเลือก · กด Delete เพื่อลบ',
    h_eraser0: 'คลิกหรือลากผ่านรูปเพื่อลบ',
    h_line0: 'คลิกจุดเริ่มต้น · กด Ctrl เพื่อเริ่มจากกึ่งกลางเส้น',
    h_line1: 'คลิกจุดปลาย หรือพิมพ์ความยาวแล้วกด Enter · Tab สลับไปพิมพ์มุม · Shift ล็อกแนวเส้น · Esc เพื่อจบ',
    h_rect0: 'คลิกมุมแรก · กด Ctrl เพื่อวาดจากกึ่งกลาง',
    h_rect1: 'คลิกมุมตรงข้าม หรือพิมพ์ กว้าง,สูง แล้วกด Enter',
    h_circle0: 'คลิกจุดศูนย์กลาง', h_circle1: 'คลิกเพื่อกำหนดรัศมี หรือพิมพ์รัศมีแล้วกด Enter',
    h_poly0: 'คลิกจุดศูนย์กลาง · เปลี่ยนจำนวนด้านโดยพิมพ์ เช่น 8s แล้วกด Enter',
    h_poly1: 'คลิกเพื่อกำหนดขนาด หรือพิมพ์ความกว้าง (ด้านถึงด้าน) แล้วกด Enter',
    h_offset0: 'คลิกรูปที่ต้องการสร้างเส้นขนานขอบ',
    h_offset1: 'เลื่อนเข้าหรือออกแล้วคลิก หรือพิมพ์ระยะแล้วกด Enter',
    h_fillet0: 'คลิกมุมที่ต้องการให้โค้ง · Shift+คลิกสี่เหลี่ยมเพื่อทำทั้งสี่มุม',
    h_fillet1: 'เลื่อนเมาส์กำหนดรัศมีแล้วคลิก หรือพิมพ์รัศมีแล้วกด Enter',
    h_move0: 'คลิกจุดที่จะจับ (เลือกรูปไว้ก่อน หรือคลิกที่รูปได้เลย)',
    h_move1: 'คลิกตำแหน่งใหม่ หรือพิมพ์ระยะแล้วกด Enter · Shift ล็อกแนว · Ctrl ทำสำเนา',
    h_tape0: 'คลิกสองจุดเพื่อวัดระยะ หรือคลิกที่ขอบแล้วดึงเส้นไกด์ออกมา',
    h_tape1: 'คลิกจุดที่สองเพื่อดูระยะ',
    h_tape2: 'คลิกตำแหน่งที่จะวางเส้นไกด์ หรือพิมพ์ระยะแล้วกด Enter',
    h_protractor0: 'คลิกตรงมุมที่จะวัด', h_protractor1: 'คลิกบนเส้นแรกของมุม', h_protractor2: 'คลิกบนเส้นที่สองเพื่อดูมุม',
    h_dim0: 'คลิกจุดแรก', h_dim1: 'คลิกจุดที่สอง', h_dim2: 'คลิกตำแหน่งที่จะวางตัวเลขขนาด',
    h_text0: 'คลิกตำแหน่งที่จะวางข้อความ', h_leader0: 'คลิกจุดที่จะให้เส้นชี้ไป', h_leader1: 'คลิกตำแหน่งที่จะวางข้อความ',
    l_line: 'ความยาว', l_rect: 'ขนาด', l_circle: 'รัศมี', l_poly: 'ความกว้าง', l_offset: 'ระยะ', l_fillet: 'รัศมี',
    l_move: 'ระยะ', l_tape: 'ระยะ', l_protractor: 'มุม', l_dim: 'ความยาว', l_text: '', l_leader: '', l_select: '', l_eraser: '', l_bucket: '',
    endpoint: 'จุดปลาย', midpoint: 'จุดกึ่งกลาง', center: 'จุดศูนย์กลาง', quadrant: 'ขอบวงกลม (บน ล่าง ซ้าย ขวา)', onedge: 'บนขอบ', onguide: 'บนเส้นไกด์', intersect: 'จุดตัด', align: 'ตรงแนวกับจุด', parallel: 'ขนานกับขอบ', perpendicular: 'ตั้งฉากกับขอบ',
    pageSetup: 'ตั้งค่าหน้ากระดาษ', paper: 'กระดาษ', orient: 'แนวกระดาษ', landscape: 'แนวนอน', portrait: 'แนวตั้ง', pscale: 'มาตราส่วน',
    fit: 'พอดีหน้ากระดาษ', custom: 'กำหนดเอง 1 :', margin: 'ขอบกระดาษ (มม.)', lineW: 'ความหนาเส้น (มม.)', centerPage: 'จัดไว้กลางหน้า',
    cancel: 'ยกเลิก', print: 'พิมพ์…', dlPdf: 'บันทึก PDF', drawing: 'ขนาดงาน', tooBig: 'งานใหญ่เกินกระดาษ ลองเปลี่ยนมาตราส่วนหรือขนาดกระดาษ',
    pdfThai: 'ข้อความภาษาไทยอาจไม่ขึ้นในไฟล์ PDF ให้กด “พิมพ์…” แล้วเลือก “บันทึกเป็น PDF” แทน',
    resolution: 'ความละเอียด (dpi)', whiteBg: 'พื้นหลังสีขาว', exportBtn: 'ส่งออก',
    nothing: 'ยังไม่มีรูปให้ส่งออก', imported: 'นำเข้าแล้ว', shapesW: 'รูป', skipped: 'ข้ามรายการที่ยังไม่รองรับ',
    dwgNote: 'ยังเปิดไฟล์ DWG ไม่ได้ ให้บันทึกเป็น DXF จากโปรแกรม CAD เดิมก่อน',
    badFile: 'เปิดไฟล์นี้ไม่ได้', unsupported: 'ยังไม่รองรับไฟล์ชนิดนี้', saved: 'บันทึกแล้ว',
  },
}
type Key = keyof typeof T.en
let lang: 'th' | 'en' = 'th'
const tr = (k: Key) => T[lang][k]
/** Date and time in the language of the interface, not the language of Windows. */
const when = (ts: number, timeOnly = false) => new Date(ts).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', timeOnly ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' })
const trs = (k: string) => (T[lang] as Record<string, string>)[k] ?? k

// ---------- state ----------
const UNIT: Record<string, number> = { mm: 1, cm: 10, m: 1000, in: 25.4 }
const DWELL = 500 // ms hover before centre/midpoint appears when idle (instant while drawing)
let unit = 'mm'
let shapes: Shape[] = []
let sel = -1 // primary selected index (drives the properties panel)
let selSet = new Set<number>()
let activeTag = '0'
let placeDef = ''
let apts: Pt[] = [] // clicked points for arcs, rotate, scale and reflect
let mirrorVert = true // reflect: orientation of the mirror line before it is placed
let lastRise = 0
let laser: Laser = defaultLaser()
let check: Check | null = null // result of the last path check (drawn as rings)
let marquee: { a: Pt; b: Pt; add: boolean } | null = null
let editCtx: { id: string; saved: Shape[]; before: string; undo: string[]; redo: string[] } | null = null
let hover = -1
let tool: Tool = 'line'
let start: Pt | null = null
let dimB: Pt | null = null
let dimEnd: 'a' | 'b' | null = null // Move tool: dragging one measured end of the selected dimension (moveSet[0])
let filletIdx = -1
/** The corner being rounded: where it is, which shapes it touches, and how to build the result for a radius (null when it cannot be made). */
type Fix = { r: number; set: [number, Shape][]; del: number[]; add: Shape[] }
let fcor: { v: Pt; sel: number[]; make: (r: number) => Fix | null } | null = null
let moveSet: number[] = []
let offsetIdx = -1
let offsetMag = 0
let tapeEdge: [Pt, Pt] | null = null
let tapeHover: [Pt, Pt] | null = null
let prot: Pt[] = []
let protRes: Pt[] | null = null
let tapeRes: [Pt, Pt] | null = null
let sides = 6
let cur: Pt = { x: 0, y: 0 }
let typed = ''
let typedAng = ''
let angMode = false
let shift = false
let ctrl = false
let fromCenter = false
let penNodes: BNode[] = [] // path being drawn with the pen
let penDrag = false
let openGroup = 0 // group id whose members are being edited one by one (0 = none)
let free: Pt[] | null = null // pencil stroke in progress
const isPen = () => tool === 'pen' || tool === 'penline'
let nodeSel = -1 // selected anchor while editing points
let segDrag: { seg: number; t: number; base: BNode[] } | null = null // dragging a curve segment to bend it
let nodeDrag: { kind: 'p' | 'hi' | 'ho'; i: number } | null = null
let gridSnap = false // off by default: lines follow your direction, not the grid
let axisHit: { ref: Pt; axis: 'h' | 'v' } | null = null
type SnapKey = 'endpoint' | 'midpoint' | 'center' | 'quadrant' | 'onedge' | 'onguide' | 'intersect'
let snapHit: { p: Pt; l: SnapKey; ln?: [Pt, Pt] } | null = null
let touched: Pt[] = [] // points the cursor has rested on: later moves line up with them (dotted guide)
let refEdges: [Pt, Pt][] = [] // edges / guides at the start point or under the cursor: moves can lock parallel / perpendicular to them
let infer: { a: Pt; b: Pt; l: 'align' | 'parallel' | 'perpendicular' }[] = []
let reveal = -1, dwellIdx = -1, dwellTimer = 0
let pending: { p: Pt; tip?: Pt } | null = null
const view: View = { ox: 0, oy: 0, s: 2 }
const undoStack: string[] = []
const redoStack: string[] = []

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const cv = $<HTMLCanvasElement>('cv')
const ctx = cv.getContext('2d')!
let props: HTMLElement = document.createElement('div') // body of the Entity info panel
const tb = $<HTMLInputElement>('tb')

env.textW = (s: Txt) => { ctx.save(); ctx.font = `${s.size * 10}px ${FONT}`; const w = ctx.measureText(s.s).width / 10; ctx.restore(); return w }
setImageLoadHandler(() => { draw(); if (jobD.open) renderJob() })

// ---------- helpers ----------
const fmt = (mm: number) => String(+(mm / UNIT[unit]).toFixed(3))
const toMM = (v: number) => v * UNIT[unit]
const sx = (x: number) => view.ox + x * view.s
const sy = (y: number) => view.oy - y * view.s
const wx = (px: number) => (px - view.ox) / view.s
const wy = (py: number) => (view.oy - py) / view.s
const effCenter = () => fromCenter !== ctrl
const busy = () => start !== null || penNodes.length > 0 || apts.length > 0 || prot.length > 0 || offsetIdx >= 0 || filletIdx >= 0 || radialIdx >= 0
function setSel(ix: number[]) {
  const set = new Set<number>()
  for (const i of ix) {
    const s = shapes[i]
    if (!s) continue
    set.add(i)
    if (s.g && s.g !== openGroup) shapes.forEach((q, j) => { if (q.g === s.g) set.add(j) }) // a group selects as one
  }
  selSet = set; sel = ix.length ? ix[ix.length - 1] : -1
}
const tagged = <T extends Shape>(s: T): T => (activeTag === '0' || s.t === 'guide' ? s : { ...s, tag: activeTag })
const uid = () => Math.random().toString(36).slice(2, 10)

type SP = { p: Pt; l: SnapKey; ln?: [Pt, Pt] } // ln = the straight edge / guide the point sits on
function basePoints(): SP[] {
  const out: SP[] = []
  for (const s of flat(shapes)) {
    if (s.t === 'bz') { if (!(nodeDrag && s === shapes[sel])) s.nodes.forEach((n) => out.push({ p: n.p, l: 'endpoint' })); continue }
    if (s.t === 'line' || s.t === 'dim') out.push({ p: s.a, l: 'endpoint' }, { p: s.b, l: 'endpoint' })
    else if (s.t === 'circle') out.push({ p: s.c, l: 'center' })
    else if (s.t === 'arc') out.push({ p: arcAt(s, 0), l: 'endpoint' }, { p: arcAt(s, 1), l: 'endpoint' }, { p: s.c, l: 'center' })
    else if (s.t === 'poly') { out.push({ p: s.c, l: 'center' }); polyVerts(s).forEach((p) => out.push({ p, l: 'endpoint' })) }
    else if (s.t === 'pl') s.pts.forEach((p) => out.push({ p, l: 'endpoint' }))
    else if (s.t === 'text') { out.push({ p: s.p, l: 'endpoint' }); if (s.tip) out.push({ p: s.tip, l: 'endpoint' }) }
    else if (s.t === 'rect') {
      if (s.r > 0) {
        const { x, y, w, h, r } = s
        for (const p of [{ x: x + r, y }, { x: x + w - r, y }, { x: x + w, y: y + r }, { x: x + w, y: y + h - r }, { x: x + w - r, y: y + h }, { x: x + r, y: y + h }, { x, y: y + h - r }, { x, y: y + r }])
          out.push({ p, l: 'endpoint' })
      } else for (const [a] of rectEdges(s)) out.push({ p: a, l: 'endpoint' })
    }
  }
  return out
}
function revealPoints(i: number): SP[] {
  const s = shapes[i]
  if (!s) return []
  if (s.t === 'line') return [{ p: mid(s.a, s.b), l: 'midpoint' }]
  if (s.t === 'arc') return [{ p: arcAt(s, 0.5), l: 'midpoint' }]
  if (s.t === 'circle') return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => ({ p: { x: s.c.x + a * s.r, y: s.c.y + b * s.r }, l: 'quadrant' as SnapKey }))
  if (s.t === 'rect') return [{ p: { x: s.x + s.w / 2, y: s.y + s.h / 2 }, l: 'center' }, ...rectEdges(s).map(([a, b]) => ({ p: mid(a, b), l: 'midpoint' as SnapKey }))]
  if (s.t === 'poly') return polyEdges(s).map(([a, b]) => ({ p: mid(a, b), l: 'midpoint' as SnapKey }))
  if (s.t === 'pl') return straightEdges(s).map(([a, b]) => ({ p: mid(a, b), l: 'midpoint' as SnapKey }))
  return []
}
function gridStep() {
  const raw = 20 / view.s
  const k = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map((m) => m * k).find((v) => v >= raw)!
}
/** Closest point lying ON any edge, circle or guide (so a line can start "on" a circle). */
function edgeSnap(p: Pt): SP | null {
  const tol = 10 / view.s
  let best: SP | null = null, bd = tol
  shapes.forEach((s, i) => {
    if (moveSet.includes(i) || !isVisible(s) || (nodeDrag && i === sel)) return
    const c: Pt[] = []
    let ln: [Pt, Pt] | undefined
    if (s.t === 'bz') for (const [a, b] of bzEdges(s)) c.push(nearestOnSeg(p, a, b))
    if (s.t === 'circle') { const d = dist(p, s.c) || 1; c.push({ x: s.c.x + ((p.x - s.c.x) / d) * s.r, y: s.c.y + ((p.y - s.c.y) / d) * s.r }) }
    else if (s.t === 'arc') { const a = Math.atan2(p.y - s.c.y, p.x - s.c.x); if (inArc(s, a)) c.push({ x: s.c.x + s.r * Math.cos(a), y: s.c.y + s.r * Math.sin(a) }) }
    else if (s.t === 'guide') { const t = (p.x - s.p.x) * s.d.x + (p.y - s.p.y) * s.d.y; c.push({ x: s.p.x + s.d.x * t, y: s.p.y + s.d.y * t }); ln = [s.p, { x: s.p.x + s.d.x, y: s.p.y + s.d.y }] }
    else for (const [a, b] of straightEdges(s)) { const q = nearestOnSeg(p, a, b); c.push(q); if (dist(p, q) < bd) ln = [a, b] }
    for (const q of c) { const d = dist(p, q); if (d < bd) { bd = d; best = { p: q, l: s.t === 'guide' ? 'onguide' : 'onedge', ln } } }
  })
  return best
}
/** Where two edges, guides, circles or arcs cross near the cursor (circles and arcs exactly, not as flattened pieces). */
function interSnap(p: Pt): SP | null {
  const tol = 10 / view.s
  const segs: [Pt, Pt][] = [], rings: { c: Pt; r: number; arc?: Extract<Shape, { t: 'arc' }> }[] = []
  shapes.forEach((s, i) => {
    if (moveSet.includes(i) || !isVisible(s) || (nodeDrag && i === sel)) return
    const e: [Pt, Pt][] = s.t === 'guide' ? [[{ x: s.p.x - s.d.x * 1e5, y: s.p.y - s.d.y * 1e5 }, { x: s.p.x + s.d.x * 1e5, y: s.p.y + s.d.y * 1e5 }]] : s.t === 'bz' ? bzEdges(s) : straightEdges(s)
    for (const [a, b] of e) if (segDist(p, a, b) < tol * 1.5) segs.push([a, b])
    for (const q of s.t === 'inst' ? expandInst(s) : [s]) if ((q.t === 'circle' || q.t === 'arc') && Math.abs(dist(p, q.c) - q.r) < tol * 1.5) rings.push({ c: q.c, r: q.r, arc: q.t === 'arc' ? q : undefined })
  })
  const onRing = (g: (typeof rings)[number], q: Pt) => !g.arc || inArc(g.arc, Math.atan2(q.y - g.c.y, q.x - g.c.x))
  const hits: Pt[] = []
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) { const q = segCross(segs[i][0], segs[i][1], segs[j][0], segs[j][1]); if (q) hits.push(q) }
  for (const g of rings) for (const [a, b] of segs) hits.push(...circleSegHits(g.c, g.r, a, b).filter((q) => onRing(g, q)))
  for (let i = 0; i < rings.length; i++) for (let j = i + 1; j < rings.length; j++) hits.push(...ringHits(rings[i], rings[j]).filter((q) => onRing(rings[i], q) && onRing(rings[j], q)))
  let best: SP | null = null, bd = tol
  for (const q of hits) if (dist(p, q) < bd) { bd = dist(p, q); best = { p: q, l: 'intersect' } }
  return best
}
/** The 0, 1 or 2 points where two circles cross. */
function ringHits(A: { c: Pt; r: number }, B: { c: Pt; r: number }): Pt[] {
  const d = dist(A.c, B.c)
  if (d < 1e-9 || d > A.r + B.r + 1e-9 || d < Math.abs(A.r - B.r) - 1e-9) return []
  const a = (A.r * A.r - B.r * B.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, A.r * A.r - a * a))
  const ux = (B.c.x - A.c.x) / d, uy = (B.c.y - A.c.y) / d, mx = A.c.x + ux * a, my = A.c.y + uy * a
  return h < 1e-9 ? [{ x: mx, y: my }] : [{ x: mx - uy * h, y: my + ux * h }, { x: mx + uy * h, y: my - ux * h }]
}
/** Arc, third click: the end snaps to where the radius circle crosses an edge or guide, then the sweep follows the mouse round. */
function arcFollow(raw: Pt) {
  const c = apts[0], r = dist(c, apts[1]), tol = 10 / view.s
  let best: Pt | null = null, bd = tol
  shapes.forEach((s, i) => {
    if (!isVisible(s) || (nodeDrag && i === sel)) return
    const e: [Pt, Pt][] = s.t === 'guide' ? [[{ x: s.p.x - s.d.x * 1e5, y: s.p.y - s.d.y * 1e5 }, { x: s.p.x + s.d.x * 1e5, y: s.p.y + s.d.y * 1e5 }]] : s.t === 'bz' ? bzEdges(s) : straightEdges(s)
    for (const [a, b] of e) for (const q of circleSegHits(c, r, a, b)) if (dist(q, raw) < bd) { bd = dist(q, raw); best = q }
  })
  if (best) { cur = best; snapHit = { p: best, l: 'intersect' } }
  if (r < 1e-9) return
  const th = Math.atan2(cur.y - c.y, cur.x - c.x)
  arcSweep = Math.max(-TAU, Math.min(TAU, arcSweep + ((((th - arcLastAng + Math.PI) % TAU) + TAU) % TAU) - Math.PI))
  arcLastAng = th
}
function snap(p: Pt): Pt {
  const tol = 10 / view.s
  let best: SP | null = null, bd = tol
  for (const q of [...basePoints(), ...revealPoints(reveal)]) {
    const d = dist(p, q.p)
    if (d < bd) { bd = d; best = q }
  }
  best = best ?? interSnap(p) ?? edgeSnap(p)
  snapHit = best
  if (best) return best.p
  if (!gridSnap) return p
  const g = gridStep()
  return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g }
}
/** Point the current drag started from, if horizontal/vertical locking makes sense for this tool. */
function axisRef(): Pt | null {
  if (tool === 'reflect') return apts[0] ?? null
  if (isPen()) return penNodes.length ? penNodes[penNodes.length - 1].p : null
  if (tool === 'line' || tool === 'move' || tool === 'leader') return start
  if (tool === 'dim') return dimB ? null : start
  if (tool === 'tape') return tapeEdge ? null : start
  if ((tool === 'arc' || tool === 'arc2' || tool === 'arc3') && apts.length === 1) return apts[0] // radius / chord lines lock horizontal or vertical
  return null
}
/** Cursor is on an edge / guide: slide along it to where it meets a horizontal / vertical / parallel / perpendicular inference line. */
function inferOnLine([a, b]: [Pt, Pt], ref: Pt | null) {
  const dx = b.x - a.x, dy = b.y - a.y
  const rays: { o: Pt; d: Pt }[] = []
  for (const q of ref ? [...touched, ref] : touched) rays.push({ o: q, d: { x: 1, y: 0 } }, { o: q, d: { x: 0, y: 1 } })
  if (ref) for (const [e0, e1] of refEdges) {
    const ex = e1.x - e0.x, ey = e1.y - e0.y
    rays.push({ o: ref, d: { x: ex, y: ey } }, { o: ref, d: { x: -ey, y: ex } })
  }
  let best: { p: Pt; o: Pt } | null = null, bd = 10 / view.s
  for (const { o, d } of rays) {
    const den = dx * d.y - dy * d.x
    if (Math.abs(den) < 1e-9 * Math.hypot(dx, dy) * Math.hypot(d.x, d.y)) continue
    const t = ((o.x - a.x) * d.y - (o.y - a.y) * d.x) / den
    const q = { x: a.x + t * dx, y: a.y + t * dy }
    if (dist(q, cur) < bd && dist(q, o) > 1e-6) { bd = dist(q, cur); best = { p: q, o } }
  }
  if (!best) return
  cur = best.p; snapHit = { p: best.p, l: 'intersect' }
  infer.push({ a: best.o, b: best.p, l: 'align' })
}
/** Lean the cursor onto: parallel/perpendicular to refEdge, or the x / y of a point we rested on earlier. */
function inferCur(ref: Pt | null) {
  infer = []
  if (ref && !axisHit) for (const [a, b] of refEdges) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x)
    const vx = cur.x - ref.x, vy = cur.y - ref.y
    if (Math.hypot(vx, vy) * view.s > 14) {
      for (const [off, l] of [[0, 'parallel'], [Math.PI, 'parallel'], [Math.PI / 2, 'perpendicular'], [-Math.PI / 2, 'perpendicular']] as const) {
        const ux = Math.cos(ang + off), uy = Math.sin(ang + off), along = vx * ux + vy * uy
        if (along > 0 && Math.abs(vx * uy - vy * ux) * view.s < 6) { cur = { x: ref.x + ux * along, y: ref.y + uy * along }; infer.push({ a: ref, b: cur, l }); return }
      }
    }
  }
  const tol = 8 / view.s
  let ax: Pt | null = null, ay: Pt | null = null
  for (const q of touched) {
    if (axisHit?.axis !== 'v' && Math.abs(q.x - cur.x) < tol && (!ax || Math.abs(q.x - cur.x) < Math.abs(ax.x - cur.x))) ax = q
    if (axisHit?.axis !== 'h' && Math.abs(q.y - cur.y) < tol && (!ay || Math.abs(q.y - cur.y) < Math.abs(ay.y - cur.y))) ay = q
  }
  if (ax) cur = { x: ax.x, y: cur.y }
  if (ay) cur = { x: cur.x, y: ay.y }
  if (ax) infer.push({ a: ax, b: cur, l: 'align' })
  if (ay) infer.push({ a: ay, b: cur, l: 'align' })
}
// revealed points stay while the cursor is inside the shape (or 30px around it)
function inZone(s: Shape | undefined, p: Pt) {
  if (!s) return false
  const tol = 30 / view.s
  if (s.t === 'circle' || s.t === 'arc') return dist(p, s.c) <= s.r + tol
  if (s.t === 'poly') return dist(p, s.c) <= s.ap / Math.cos(Math.PI / s.n) + tol
  if (s.t === 'rect') return p.x >= s.x - tol && p.x <= s.x + s.w + tol && p.y >= s.y - tol && p.y <= s.y + s.h + tol
  return shapeDist(s, p) <= tol
}
const noDwell = (s: Shape) => s.t === 'inst' || s.t === 'dim' || s.t === 'text' || s.t === 'guide' || s.t === 'image'
function updateDwell(raw: Pt) {
  if (reveal >= 0 && !inZone(shapes[reveal], raw)) reveal = -1
  let idx = -1, bd = 14 / view.s
  shapes.forEach((s, i) => {
    if (noDwell(s) || !isVisible(s) || moveSet.includes(i)) return
    const d = shapeDist(s, raw)
    if (d < bd) { bd = d; idx = i }
  })
  if (idx >= 0 && (busy() || tool === 'dim' || tool === 'tape') && idx !== reveal) { clearTimeout(dwellTimer); dwellIdx = idx; reveal = idx; return } // mid-operation: show at once
  if (idx === dwellIdx) return
  dwellIdx = idx
  clearTimeout(dwellTimer)
  if (idx >= 0 && idx !== reveal) dwellTimer = window.setTimeout(() => { reveal = idx; draw() }, DWELL)
}
function pick(p: Pt, only?: Shape['t']) {
  let best = -1, bd = 7 / view.s
  const eraser = tool === 'eraser'
  shapes.forEach((s, i) => { if ((only && s.t !== only) || !isVisible(s) || isLocked(s) || (openGroup && s.g !== openGroup) || (eraser && s.fo)) return; const d = shapeDist(s, p); if (d < bd) { bd = d; best = i } })
  if (best < 0 && eraser) best = shapes.findIndex((s) => s.fo && isVisible(s) && !isLocked(s) && pointInside(s, p)) // lines first; colour only when no line is under the eraser
  return best
}
function guideAt(p: Pt): [Pt, Pt] | null {
  for (const s of shapes) if (s.t === 'guide' && isVisible(s) && Math.abs((p.x - s.p.x) * -s.d.y + (p.y - s.p.y) * s.d.x) < 8 / view.s) return [s.p, { x: s.p.x + s.d.x, y: s.p.y + s.d.y }]
  return null
}
function edgeAt(p: Pt): [Pt, Pt] | null {
  let best: [Pt, Pt] | null = null, bd = 8 / view.s
  for (const s of shapes) if (isVisible(s)) for (const [a, b] of straightEdges(s)) { const d = segDist(p, a, b); if (d < bd) { bd = d; best = [a, b] } }
  return best
}
function contains(s: Shape, p: Pt) {
  if (s.t === 'rect') return p.x > s.x && p.x < s.x + s.w && p.y > s.y && p.y < s.y + s.h
  if (s.t === 'circle' || s.t === 'arc') return dist(p, s.c) < s.r
  if (s.t === 'poly') return Array.from({ length: s.n }, (_, k) => s.rot + Math.PI / s.n + (2 * Math.PI * k) / s.n)
    .every((a) => (p.x - s.c.x) * Math.cos(a) + (p.y - s.c.y) * Math.sin(a) <= s.ap)
  if ((s.t === 'pl' || s.t === 'bz') && s.closed) return pointInside(s, p)
  return false
}

// ---------- history ----------
const snapshot = () => JSON.stringify({ shapes, defs, tags })
const UNDO_MAX = 300 // each step is a full copy; without a limit a long session keeps growing
function pushUndo(snap = snapshot()) { undoStack.push(snap); if (undoStack.length > UNDO_MAX) undoStack.shift(); redoStack.length = 0 }
/** Components go back to their old contents; components and layers deleted since then come back. Names, colours and visibility are not undo steps, so they stay. */
function restore(snap: string) {
  const o = JSON.parse(snap) as { shapes: Shape[]; defs: typeof defs; tags: typeof tags }
  shapes = o.shapes
  for (const [id, d] of Object.entries(o.defs)) defs[id] = { ...d, name: defs[id]?.name ?? d.name }
  o.tags.forEach((t, i) => { if (!tags.some((q) => q.id === t.id)) tags.splice(i, 0, t) })
}
function commitEdit(fn: () => void) {
  check = null
  pushUndo()
  fn()
  refresh()
}
function undo() { if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()!); setSel([]); reveal = -1; cancel(); refresh() }
function redo() { if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()!); setSel([]); reveal = -1; cancel(); refresh() }
function cancel() {
  start = null; dimB = null; dimEnd = null; filletIdx = -1; fcor = null; moveSet = []; offsetIdx = -1; marquee = null; apts = []; penNodes = []; penDrag = false; free = null; nodeDrag = null; segDrag = null; nodeSel = -1; tapeEdge = null; tapeHover = null; arcSweep = 0; arcEnd = null; radialIdx = -1; touched = []; refEdges = []; infer = []
  prot = []; protRes = null; tapeRes = null; check = null; typed = ''; typedAng = ''; angMode = false; hideTextBox()
}

// ---------- previews ----------
function lockAxis(a: Pt, p: Pt): Pt {
  if (!shift) return p
  return Math.abs(p.x - a.x) > Math.abs(p.y - a.y) ? { x: p.x, y: a.y } : { x: a.x, y: p.y }
}
const nums = () => (typed && !typed.endsWith('s') ? typed.split(',').map((v) => toMM(parseFloat(v))) : [])
function moveVec(): { dx: number; dy: number } {
  if (!start) return { dx: 0, dy: 0 }
  const e = lockAxis(start, cur)
  let dx = e.x - start.x, dy = e.y - start.y
  const n = nums()
  if (n.length && isFinite(n[0])) { const L = Math.hypot(dx, dy) || 1; dx = (dx / L) * n[0]; dy = (dy / L) * n[0] }
  return { dx, dy }
}
let textSize = 6 // height for new text / dimension labels; follows the last size you typed in the properties
let radialIdx = -1 // radius / diameter arrow: the circle or arc picked
const isRadial = () => tool === 'radial' || tool === 'radialR' // Ø arrow / R arrow
let arcSweep = 0, arcLastAng = 0 // arc tool: signed sweep, followed as the mouse goes round (either way, up to a full circle)
let arcEnd: Pt | null = null
let fcorner: Pt = { x: 0, y: 0 }
/**
 * The corner under p, if any: two loose lines that end at the same point, or a plain corner of a rectangle / polygon / polyline / path.
 * With three or more lines at one point it takes the pair whose wedge holds the cursor.
 */
function findCorner(p: Pt): NonNullable<typeof fcor> | null {
  let best: NonNullable<typeof fcor> | null = null, bd = 12 / view.s
  const usable = (s: Shape) => isVisible(s) && !isLocked(s) && !(openGroup && s.g !== openGroup) && !s.fo
  const cr = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x, sub = (a: Pt, b: Pt) => ({ x: a.x - b.x, y: a.y - b.y })
  type End = { i: number; v: Pt; o: Pt; end: 'a' | 'b' }
  const ends: End[] = shapes.flatMap((s, i) => (s.t === 'line' && usable(s) ? [{ i, v: s.a, o: s.b, end: 'a' as const }, { i, v: s.b, o: s.a, end: 'b' as const }] : []))
  for (const e of ends) {
    if (dist(e.v, p) >= bd) continue
    const here = ends.filter((q) => dist(q.v, e.v) < 1e-3), w = sub(p, e.v)
    let pair: [End, End] | null = null
    for (const x of here) for (const y of here) {
      if (x.i >= y.i || !cornerFillet(x.o, e.v, y.o, Infinity)) continue
      const ua = sub(x.o, e.v), ub = sub(y.o, e.v), s = Math.sign(cr(ua, ub)), holds = s * cr(ua, w) >= 0 && s * cr(w, ub) >= 0
      if (!pair || holds) pair = [x, y]
      if (holds) break
    }
    if (!pair) continue
    const [x, y] = pair, v = e.v
    bd = dist(v, p)
    best = {
      v, sel: [x.i, y.i],
      make: (r) => {
        const f = cornerFillet(x.o, v, y.o, r)
        if (!f) return null
        const set: [number, Shape][] = [], del: number[] = []
        for (const [q, t] of [[x, f.t0], [y, f.t1]] as const) { // a line the arc swallows completely goes away
          const ln = shapes[q.i] as Extract<Shape, { t: 'line' }>
          if (dist(q.o, t) < 1e-6) del.push(q.i)
          else set.push([q.i, q.end === 'a' ? { ...ln, a: t } : { ...ln, b: t }])
        }
        return { r: f.r, set, del, add: [filletArc(f, shapes[x.i])] }
      },
    }
  }
  shapes.forEach((s, i) => {
    if ((s.t !== 'rect' && s.t !== 'poly' && s.t !== 'pl' && s.t !== 'bz') || !usable(s) || (s.t === 'pl' && s.holes?.length)) return
    const z = toBz(s)
    z?.nodes.forEach((n, k) => {
      const d = dist(n.p, p)
      if (d >= bd || !filletNode(z, k, Infinity)) return
      bd = d
      best = { v: n.p, sel: [i], make: (r) => { const o = filletNode(z, k, r); return o && { r: o.r, set: [[i, o.s]], del: [], add: [] } } }
    })
  })
  return best
}
const filletR = () => { const n = nums(); return Math.max(0, n.length > 0 && isFinite(n[0]) ? n[0] : fcor ? dist(cur, fcor.v) : 0) }
const filletFix = () => (fcor ? fcor.make(filletR()) : null)
function offsetSigned(s: Shape, k: number): Shape | null {
  // k > 0 pulls the edge inward, k < 0 pushes it outward
  if (s.t === 'rect') {
    const w = s.w - 2 * k, h = s.h - 2 * k
    return w > 1e-6 && h > 1e-6 ? { ...s, x: s.x + k, y: s.y + k, w, h, r: s.r > 0 ? Math.max(0, s.r - k) : 0 } : null
  }
  if (s.t === 'circle' || s.t === 'arc') return s.r - k > 1e-6 ? { ...s, r: s.r - k } : null
  if (s.t === 'poly') return s.ap - k > 1e-6 ? { ...s, ap: s.ap - k } : null
  if ((s.t === 'pl' || s.t === 'bz') && s.closed) { // closed polyline / curve: offset its outline (a curve comes back as a fine polyline)
    const q = offsetPoly(s.t === 'pl' ? s.pts : bzEdges(s).map(([a]) => a), k)
    return q ? { t: 'pl', pts: q, closed: true, tag: s.tag, g: s.g } : null
  }
  return null
}
function previewShape(): Shape | null {
  const n = nums()
  const has = n.length > 0 && isFinite(n[0])
  if (tool === 'move' || tool === 'rotate' || tool === 'scale') return null // see movePreview() / xfPreview()
  if (tool === 'arc' || tool === 'arc2' || tool === 'arc3') return arcPreview()
  if (tool === 'place') return placeDef ? { t: 'inst', def: placeDef, x: cur.x, y: cur.y } : null
  if (tool === 'fillet') {
    const s = shapes[filletIdx]
    if (fcor || !s || s.t !== 'rect') return null // one corner: drawn from fcor in draw()
    const lim = Math.min(s.w, s.h) / 2
    let r = has ? n[0] : Math.min(Math.max(Math.abs(cur.x - fcorner.x), Math.abs(cur.y - fcorner.y)), lim)
    r = Math.max(0, Math.min(r, lim))
    return { ...s, r }
  }
  if (tool === 'offset') {
    const s = shapes[offsetIdx]
    if (!s) return null
    if (s.t === 'line') {
      const L = dist(s.a, s.b) || 1
      const nx = -(s.b.y - s.a.y) / L, ny = (s.b.x - s.a.x) / L
      const signed = (cur.x - s.a.x) * nx + (cur.y - s.a.y) * ny
      const d = has ? (signed < 0 ? -1 : 1) * n[0] : signed
      offsetMag = Math.abs(d)
      return translate(s, nx * d, ny * d)
    }
    const mag = has ? n[0] : shapeDist(s, cur)
    offsetMag = mag
    return offsetSigned(s, contains(s, cur) ? mag : -mag)
  }
  if (isRadial()) { // an arrow that points at the circle, with the size (Ø or R) at its tail; the tail follows the cursor
    const s = shapes[radialIdx]
    if (!s || (s.t !== 'circle' && s.t !== 'arc')) return null
    const { c, r } = s
    let ang = Math.atan2(cur.y - c.y, cur.x - c.x)
    if (s.t === 'arc' && !inArc(s, ang)) { // an arc only has a surface between its ends: aim at the nearer end
      const gap = (a: number) => Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a)))
      ang = gap(s.a0) <= gap(s.a1) ? s.a0 : s.a1
    }
    const ux = Math.cos(ang), uy = Math.sin(ang), tip = { x: c.x + ux * r, y: c.y + uy * r }, wx = cur.x - tip.x, wy = cur.y - tip.y
    const diam = tool === 'radial'
    return { t: 'dim', kind: diam ? 'diam' : 'rad', a: diam ? { x: c.x - ux * r, y: c.y - uy * r } : c, b: tip, off: -uy * wx + ux * wy, tx: Math.max(0, wx * ux + wy * uy), size: textSize }
  }
  if (tool === 'tape') {
    if (!start) return null
    if (!tapeEdge) return { t: 'line', a: start, b: lockAxis(start, cur) }
    const [a, b] = tapeEdge, L = dist(a, b) || 1
    const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, nrm = { x: -u.y, y: u.x }
    const signed = (cur.x - start.x) * nrm.x + (cur.y - start.y) * nrm.y
    const d = has ? (signed < 0 ? -1 : 1) * n[0] : signed
    offsetMag = Math.abs(d)
    return { t: 'guide', p: { x: start.x + nrm.x * d, y: start.y + nrm.y * d }, d: u } as Guide
  }
  if (tool === 'dim') {
    if (!start) return null
    if (!dimB) return { t: 'line', a: start, b: cur }
    const dx = dimB.x - start.x, dy = dimB.y - start.y, L = Math.hypot(dx, dy) || 1
    const off = ((cur.x - start.x) * -dy + (cur.y - start.y) * dx) / L
    return { t: 'dim', a: start, b: dimB, off, size: textSize }
  }
  if (tool === 'leader') return start ? { t: 'line', a: start, b: cur } : null
  if (!start) return null
  const c = effCenter()
  if (tool === 'line') {
    let end = lockAxis(start, cur)
    const hasA = typedAng !== '' && isFinite(parseFloat(typedAng))
    if (has || hasA) {
      const ang = hasA ? (parseFloat(typedAng) * Math.PI) / 180 : Math.atan2(end.y - start.y, end.x - start.x)
      const len = (has ? n[0] : dist(start, end)) * (c ? 0.5 : 1)
      end = { x: start.x + len * Math.cos(ang), y: start.y + len * Math.sin(ang) }
    }
    return c ? { t: 'line', a: { x: 2 * start.x - end.x, y: 2 * start.y - end.y }, b: end } : { t: 'line', a: start, b: end }
  }
  if (tool === 'rect') {
    let dx = cur.x - start.x, dy = cur.y - start.y
    if (has) {
      const k = c ? 0.5 : 1
      dx = (dx < 0 ? -1 : 1) * n[0] * k
      dy = (dy < 0 ? -1 : 1) * (n.length > 1 && isFinite(n[1]) ? n[1] : n[0]) * k
    }
    if (c) return { t: 'rect', x: start.x - Math.abs(dx), y: start.y - Math.abs(dy), w: 2 * Math.abs(dx), h: 2 * Math.abs(dy), r: 0 }
    return { t: 'rect', x: Math.min(start.x, start.x + dx), y: Math.min(start.y, start.y + dy), w: Math.abs(dx), h: Math.abs(dy), r: 0 }
  }
  if (tool === 'circle') return { t: 'circle', c: start, r: has ? n[0] : dist(start, cur) }
  if (tool === 'poly') {
    const ang = Math.atan2(cur.y - start.y, cur.x - start.x)
    return { t: 'poly', c: start, n: sides, ap: has ? n[0] / 2 : dist(start, cur), rot: ang - Math.PI / sides } as Poly
  }
  return null
}
function arcPreview(): Shape | null {
  const P = apts, E = P[2] ?? cur
  if (!P.length) return null
  if (P.length === 1) return { t: 'line', a: P[0], b: cur }
  const raw = parseFloat(typed), has = typed !== '' && isFinite(raw)
  if (tool === 'arc') {
    const c = P[0], r = dist(c, P[1])
    if (r < 1e-9) return null
    const a0 = Math.atan2(P[1].y - c.y, P[1].x - c.x)
    const sw = has ? (raw * Math.PI) / 180 : arcSweep
    arcEnd = { x: c.x + r * Math.cos(a0 + sw), y: c.y + r * Math.sin(a0 + sw) }
    if (Math.abs(sw) < 1e-9) return null
    return { t: 'arc', c, r, a0: sw >= 0 ? a0 : a0 + sw, a1: sw >= 0 ? a0 + sw : a0 }
  }
  if (tool === 'arc2') {
    const [A, B] = P, L = dist(A, B) || 1
    let h = ((E.x - A.x) * -(B.y - A.y) + (E.y - A.y) * (B.x - A.x)) / L
    if (has) h = (h < 0 ? -1 : 1) * toMM(raw)
    lastRise = Math.abs(h)
    return arcFromBulge(A, B, h)
  }
  return arcFrom3(P[0], P[1], E)
}
/** Direction (radians) of the mirror line: fixed orientation before it is placed, then the pivot -> cursor direction (or a typed angle). */
function mirrorAngle(): number {
  if (!apts.length) return mirrorVert ? Math.PI / 2 : 0
  const raw = parseFloat(typed)
  if (typed !== '' && isFinite(raw)) return (raw * Math.PI) / 180
  return Math.atan2(cur.y - apts[0].y, cur.x - apts[0].x)
}
const mirrorPivot = () => apts[0] ?? cur
function reflectPreview(): Shape[] {
  const ix = apts.length ? moveSet : [...selSet]
  return ix.map((i) => reflectShape(shapes[i], mirrorPivot(), mirrorAngle()))
}
function xfParams(): { a: number; k: number } | null {
  if (apts.length < 2) return null
  const [c, r] = apts, e = apts[2] ?? cur, raw = parseFloat(typed), has = typed !== '' && isFinite(raw)
  if (tool === 'rotate') return { a: has ? (raw * Math.PI) / 180 : Math.atan2(e.y - c.y, e.x - c.x) - Math.atan2(r.y - c.y, r.x - c.x), k: 1 }
  const k = has ? raw : dist(c, e) / (dist(c, r) || 1)
  return k > 0 ? { a: 0, k } : null
}
function xfPreview(): Shape[] {
  const m = xfParams()
  if (!m) return []
  return moveSet.map((i) => (tool === 'rotate' ? rotateShape(shapes[i], apts[0], m.a) : scaleShape(shapes[i], apts[0], m.k)))
}
/** Moving nothing but dimensions slides the dimension itself (line distance + label place); the measured points stay. Anything else, or Ctrl = copy, moves whole. */
const labelOnly = (ix: number[]) => !ctrl && ix.length > 0 && ix.every((i) => shapes[i].t === 'dim')
const moved = (s: Shape, dx: number, dy: number, label: boolean) => (label && s.t === 'dim' ? dimSlide(s, dx, dy) : translate(s, dx, dy))
const isLinDim = (s: Shape | undefined): s is Dim => !!s && s.t === 'dim' && s.kind !== 'diam' && s.kind !== 'rad'
/** The measured end of the single selected linear dimension under the cursor point, if any. */
function dimHandle(p: Pt): { i: number; end: 'a' | 'b' } | null {
  const s = shapes[sel]
  if (selSet.size !== 1 || !isLinDim(s)) return null
  const tol = 9 / view.s
  const da = dist(p, s.a), db = dist(p, s.b)
  return Math.min(da, db) > tol ? null : { i: sel, end: da <= db ? 'a' : 'b' }
}
function movePreview(): Shape[] {
  if (!start) return []
  if (dimEnd) return [{ ...(shapes[moveSet[0]] as Dim), [dimEnd]: cur }]
  const { dx, dy } = moveVec(), label = labelOnly(moveSet)
  return moveSet.map((i) => moved(shapes[i], dx, dy, label))
}
function isEmpty(s: Shape) {
  return s.t === 'line' ? dist(s.a, s.b) < 1e-6 : s.t === 'rect' ? s.w < 1e-6 || s.h < 1e-6
    : s.t === 'circle' ? s.r < 1e-6 : s.t === 'poly' ? s.ap < 1e-6 : false
}
function commit() {
  if (tool === 'reflect') {
    const P = apts[0], a = mirrorAngle(), ix = moveSet
    if (!P || !ix.length) return
    const out = ix.map((i) => reflectShape(shapes[i], P, a))
    if (ctrl) commitEdit(() => ix.forEach((i, k) => (shapes[i] = out[k]))) // Ctrl = move (flip in place)
    else {
      const add = cloneGroups(out)
      commitEdit(() => shapes.push(...add))
      setSel(add.map((_, k) => shapes.length - add.length + k))
    }
    apts = []; moveSet = []; typed = ''; return
  }
  if (tool === 'rotate' || tool === 'scale') {
    const m = xfParams()
    if (!m) return
    const C = apts[0], ix = moveSet, rotating = tool === 'rotate'
    commitEdit(() => ix.forEach((i) => (shapes[i] = rotating ? rotateShape(shapes[i], C, m.a) : scaleShape(shapes[i], C, m.k))))
    apts = []; moveSet = []; typed = ''; return
  }
  if (tool === 'arc' || tool === 'arc2' || tool === 'arc3') {
    const a = arcPreview()
    if (!a || a.t !== 'arc') return
    commitEdit(() => shapes.push(tagged(a)))
    setSel([shapes.length - 1]); apts = []; typed = ''; return
  }
  if (tool === 'move' && dimEnd) {
    const i = moveSet[0], e = dimEnd
    commitEdit(() => (shapes[i] = { ...(shapes[i] as Dim), [e]: cur }))
    start = null; dimEnd = null; moveSet = []; return
  }
  if (tool === 'move') {
    const { dx, dy } = moveVec(), ix = moveSet
    if (ctrl) { // Ctrl = leave the original and drop a copy
      const add = cloneGroups(ix.map((i) => translate(shapes[i], dx, dy)))
      commitEdit(() => shapes.push(...add))
      setSel(add.map((_, k) => shapes.length - add.length + k))
    } else { const label = labelOnly(ix); commitEdit(() => ix.forEach((i) => (shapes[i] = moved(shapes[i], dx, dy, label)))) }
    start = null; moveSet = []; typed = ''; return
  }
  if (tool === 'fillet' && fcor) { // one corner
    const fx = filletFix()
    if (!fx) return
    commitEdit(() => {
      fx.set.forEach(([i, s]) => (shapes[i] = s))
      shapes.push(...fx.add)
      if (fx.del.length) shapes = shapes.filter((_, i) => !fx.del.includes(i))
      setSel([])
    })
    filletIdx = -1; fcor = null; typed = ''; return
  }
  const pv = previewShape()
  if (!pv) return
  if (tool === 'place') { commitEdit(() => shapes.push(tagged(pv))); return }
  if (tool === 'fillet') { commitEdit(() => (shapes[filletIdx] = pv)); filletIdx = -1; typed = ''; return }
  if (tool === 'offset') { commitEdit(() => shapes.push(tagged(pv))); offsetIdx = -1; typed = ''; return }
  if (tool === 'tape') { commitEdit(() => shapes.push(pv)); start = null; tapeEdge = null; typed = ''; return }
  if (isRadial()) { commitEdit(() => shapes.push(tagged(pv))); radialIdx = -1; return }
  if (tool === 'dim') { if (dimB && pv.t === 'dim') { commitEdit(() => shapes.push(tagged(pv))); start = dimB = null } return }
  if (isEmpty(pv)) return
  commitEdit(() => { shapes.push(tagged(pv)); if (tool === 'line') shapes = weldLast(shapes) })
  reveal = -1; setSel([shapes.length - 1])
  start = pv.t === 'line' && !effCenter() ? pv.b : null // plain lines chain
  typed = ''; typedAng = ''; angMode = false
}

// ---------- text box ----------
function showTextBox(p: Pt, tip?: Pt) {
  pending = { p, tip }
  tb.hidden = false; tb.value = ''
  tb.style.left = `${sx(p.x)}px`; tb.style.top = `${sy(p.y) - 30}px`
  tb.focus()
}
function hideTextBox() { pending = null; if (!tb.hidden) tb.hidden = true }
tb.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && pending && tb.value.trim()) {
    const { p, tip } = pending, s = tb.value
    hideTextBox()
    commitEdit(() => shapes.push(tagged({ t: 'text', p, s, size: textSize, tip })))
    setSel([shapes.length - 1]); refresh()
  } else if (e.key === 'Escape') hideTextBox()
})
tb.addEventListener('blur', hideTextBox)

// ---------- drawing ----------
const col: Record<string, string> = {}
function readColors() {
  const cs = getComputedStyle(document.documentElement)
  for (const k of ['paper', 'panel', 'line', 'ink', 'ink-2', 'accent', 'grid', 'grid-major', 'shape', 'warn', 'snap-pt', 'snap-mid', 'snap-edge', 'guide']) col[k] = cs.getPropertyValue('--' + k).trim()
}
const label = (mm: number) => fmt(mm)
/** What leaves the app: components expanded, hidden layers and sheet frames dropped, kerf applied if the user turned it on. */
const outShapes = (): Shape[] => {
  const l = flat(shapes).filter((s) => !(s.t === 'rect' && s.sheet))
  return laser.on ? hatchFills(kerfApply(joinLoops(l, laser), laser), laser.fillGap) : l
}
/** Pieces that can go on separate pages: each group, each component copy, and everything else together. */
function outUnits(): Unit[] {
  const parts: Unit[] = [{ id: 'loose', name: tr('looseT'), shapes: [] }]
  const groups = new Map<number, Unit>()
  for (const s of shapes) {
    if (!isVisible(s) || s.t === 'guide' || s.t === 'image' || (s.t === 'rect' && s.sheet)) continue
    if (s.t === 'inst') parts.push({ id: `i:${s.def}:${s.x.toFixed(2)},${s.y.toFixed(2)}`, name: defs[s.def]?.name ?? tr('component'), shapes: expandInst(s) })
    else if (s.g) {
      const u = groups.get(s.g) ?? { id: `g:${s.g}`, name: `${tr('group')} ${s.g}`, shapes: [] }
      u.shapes.push(s); groups.set(s.g, u)
    } else parts[0].shapes.push(s)
  }
  parts.push(...groups.values())
  if (laser.on) for (const u of parts) u.shapes = joinLoops(u.shapes, laser)
  const all = parts.flatMap((u) => u.shapes), done = laser.on ? kerfApply(all, laser) : all // same length as `all`; fill lines are added per piece, after the split
  let k = 0
  return parts.map((u) => { const mine = done.slice(k, (k += u.shapes.length)); return { ...u, shapes: laser.on ? hatchFills(mine, laser.fillGap) : mine } }).filter((u) => u.shapes.length || parts.length === 1)
}
const outColor = () => (laser.on && laser.colors ? laserColor : null)
const ACI = ['', '#e53935', '#f9a825', '#43a047', '#00acc1', '#1e88e5', '#d81b60', ''] // layer colours (AutoCAD index 1-6); 0 and 7 follow the theme
let skipFill = false // fills are painted in a first pass so a bucket region never hides outlines
function stroke(s: Shape, color: string, w: number, dash: number[] = []) { drawShape(ctx, s, view, { color, w, dash, label, noFill: skipFill, paper: col.paper }) }
function marker(p: Pt, l: SnapKey) {
  const x = sx(p.x), y = sy(p.y)
  const c = l === 'endpoint' || l === 'quadrant' ? col['snap-pt'] : l === 'midpoint' || l === 'center' ? col['snap-mid'] : col['snap-edge']
  ctx.fillStyle = c; ctx.strokeStyle = col.paper; ctx.lineWidth = 1.5
  ctx.beginPath()
  if (l === 'endpoint') ctx.rect(x - 5, y - 5, 10, 10) // square
  else if (l === 'midpoint') { ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y + 5); ctx.lineTo(x - 6, y + 5); ctx.closePath() } // triangle
  else if (l === 'quadrant') { ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 6, y); ctx.closePath() } // diamond
  else if (l === 'intersect') { ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6); ctx.strokeStyle = c; ctx.lineWidth = 2.5; ctx.stroke(); return } // cross
  else ctx.arc(x, y, l === 'center' ? 6 : 4.5, 0, Math.PI * 2) // circle
  ctx.fill(); ctx.stroke()
  if (l === 'center') { ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fillStyle = col.paper; ctx.fill() } // ring
}
function tag(text: string, x: number, y: number) {
  ctx.font = `12px ${FONT}`
  const w = ctx.measureText(text).width + 12
  ctx.fillStyle = col.panel; ctx.strokeStyle = col.line; ctx.lineWidth = 1
  ctx.beginPath(); ctx.roundRect(x, y - 16, w, 22, 5); ctx.fill(); ctx.stroke()
  ctx.fillStyle = col.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(text, x + 6, y)
}
function protAngle(v: Pt, b: Pt, e: Pt) {
  let d = Math.abs(Math.atan2(e.y - v.y, e.x - v.x) - Math.atan2(b.y - v.y, b.x - v.x))
  if (d > Math.PI) d = 2 * Math.PI - d
  return deg(d)
}
function drawProtractor(pts: Pt[], live: boolean) {
  const [v, b, e] = pts
  ctx.strokeStyle = col.accent; ctx.lineWidth = 1.5; ctx.setLineDash(live ? [6, 4] : [])
  ctx.beginPath(); ctx.moveTo(sx(v.x), sy(v.y)); ctx.lineTo(sx(b.x), sy(b.y))
  if (e) { ctx.moveTo(sx(v.x), sy(v.y)); ctx.lineTo(sx(e.x), sy(e.y)) }
  ctx.stroke(); ctx.setLineDash([])
  if (!e) return
  const a1 = Math.atan2(b.y - v.y, b.x - v.x), a2 = Math.atan2(e.y - v.y, e.x - v.x)
  let d = a2 - a1
  while (d > Math.PI) d -= 2 * Math.PI
  while (d <= -Math.PI) d += 2 * Math.PI
  ctx.beginPath(); ctx.arc(sx(v.x), sy(v.y), 32, -a1, -a2, d > 0); ctx.stroke()
  const am = a1 + d / 2
  tag(`${+protAngle(v, b, e).toFixed(2)}°`, sx(v.x) + 40 * Math.cos(am), sy(v.y) - 40 * Math.sin(am))
}
function anchorBox(p: Pt, on: boolean) {
  const x = sx(p.x), y = sy(p.y)
  ctx.fillStyle = on ? col.accent : col.paper; ctx.strokeStyle = col.accent; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.rect(x - 4, y - 4, 8, 8); ctx.fill(); ctx.stroke()
}
function handleDot(from: Pt, off: Pt) {
  const to = { x: from.x + off.x, y: from.y + off.y }
  ctx.strokeStyle = col['ink-2']; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(sx(from.x), sy(from.y)); ctx.lineTo(sx(to.x), sy(to.y)); ctx.stroke()
  ctx.fillStyle = col.paper; ctx.strokeStyle = col.accent; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.arc(sx(to.x), sy(to.y), 3.5, 0, TAU); ctx.fill(); ctx.stroke()
}
function drawNodeOverlay() {
  const s = shapes[sel]
  if (!s || s.t !== 'bz') return
  s.nodes.forEach((n) => { if (n.hi) handleDot(n.p, n.hi); if (n.ho) handleDot(n.p, n.ho) })
  s.nodes.forEach((n, i) => anchorBox(n.p, i === nodeSel))
  if (!segDrag && !nodeDrag) for (const c of bzSegs(s)) { // faint dots on each segment's middle: click the line to add a point
    const m = cubicAt(c, 0.5)
    ctx.strokeStyle = col['ink-2']; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx(m.x), sy(m.y), 3, 0, TAU); ctx.stroke()
  }
}
function drawPenPreview() {
  stroke({ t: 'bz', nodes: penNodes, closed: false }, col.accent, 1.5)
  const last = penNodes[penNodes.length - 1]
  stroke({ t: 'bz', nodes: [last, { p: cur }], closed: false }, col.accent, 1, [5, 4]) // rubber band to the cursor
  if (last.hi) handleDot(last.p, last.hi)
  if (last.ho) handleDot(last.p, last.ho)
  penNodes.forEach((n, i) => anchorBox(n.p, i === 0 && penNodes.length > 1 && Math.hypot(sx(n.p.x) - sx(cur.x), sy(n.p.y) - sy(cur.y)) < 9))
}
function drawReflect() {
  const P = mirrorPivot(), a = mirrorAngle(), d = { x: Math.cos(a), y: Math.sin(a) }, L = 1e5
  reflectPreview().forEach((s) => stroke(s, col.accent, 1.5, [6, 4]))
  ctx.save(); ctx.strokeStyle = col['snap-edge']; ctx.lineWidth = 1.5; ctx.setLineDash([10, 5])
  ctx.beginPath(); ctx.moveTo(sx(P.x - d.x * L), sy(P.y - d.y * L)); ctx.lineTo(sx(P.x + d.x * L), sy(P.y + d.y * L)); ctx.stroke(); ctx.setLineDash([])
  const b = bounds((apts.length ? moveSet : [...selSet]).map((i) => shapes[i]), [])
  if (b) { // arrow towards the side the copy lands on (the side opposite the originals)
    const C = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }
    const n = { x: -d.y, y: d.x }, side = n.x * (C.x - P.x) + n.y * (C.y - P.y) > 0 ? -1 : 1
    const ax = sx(P.x), ay = sy(P.y), vx = n.x * side, vy = -n.y * side // screen y is flipped
    const ex = ax + vx * 54, ey = ay + vy * 54
    ctx.fillStyle = col['snap-edge']; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ex, ey); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(ex + vx * 8, ey + vy * 8); ctx.lineTo(ex - vy * 6, ey + vx * 6); ctx.lineTo(ex + vy * 6, ey - vx * 6); ctx.closePath(); ctx.fill()
    tag(tr('reflectSide'), ex + vx * 14 + 6, ey + vy * 14 + 4)
  }
  ctx.restore()
}
function draw() {
  readColors(); setLineGap(laser.fillGap)
  const dpr = devicePixelRatio
  const W = cv.clientWidth, H = cv.clientHeight
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = col.paper; ctx.fillRect(0, 0, W, H)
  const g = gridStep()
  ctx.lineWidth = 1
  for (let i = Math.floor(wx(0) / g); i <= Math.ceil(wx(W) / g); i++) {
    ctx.strokeStyle = i % 5 === 0 ? col['grid-major'] : col.grid
    const x = Math.round(sx(i * g)) + 0.5
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke()
  }
  for (let j = Math.floor(wy(H) / g); j <= Math.ceil(wy(0) / g); j++) {
    ctx.strokeStyle = j % 5 === 0 ? col['grid-major'] : col.grid
    const y = Math.round(sy(j * g)) + 0.5
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
  }
  const drawing = ['line', 'rect', 'circle', 'poly', 'tape', 'protractor', 'dim', 'text', 'leader'].includes(tool)
  const paint = (s: Shape, i: number) => {
    const isHover = i === hover && !drawing
    if (!isVisible(s)) return
    const faded = openGroup && s.g !== openGroup // while a group is open, everything else steps back
    if (faded) ctx.globalAlpha = 0.3
    paintOne(s, i, isHover)
    ctx.globalAlpha = 1
  }
  const paintOne = (s: Shape, i: number, isHover: boolean) => {
    if (moveSet.includes(i) && (start || apts.length)) return stroke(s, col['ink-2'], 1, [3, 4]) // ghost of original
    const on = selSet.has(i) || (isHover && tool !== 'eraser')
    const color = s.t === 'guide' ? col.guide : on ? col.accent : s.t === 'image' ? col['ink-2'] : (ACI[tagOf(s).color] || col.shape)
    stroke(s, color, on ? 2.25 : s.t === 'guide' ? 1 : 1.5)
  }
  shapes.forEach((s, i) => s.t === 'image' && paint(s, i)) // underlay first
  for (const fo of [false, true]) for (const s of shapes) if (isVisible(s) && !!s.fo === fo) drawShape(ctx, s, view, { color: ACI[tagOf(s).color] || col.shape, w: 1, label, fillOnly: true, paper: col.paper })
  skipFill = true
  shapes.forEach((s, i) => s.t !== 'image' && paint(s, i))
  skipFill = false
  // centre marks on circles and polygons so you can see what a line is attached to
  ctx.strokeStyle = col['snap-mid']; ctx.lineWidth = 1
  for (const s of shapes) if (isVisible(s) && (s.t === 'circle' || s.t === 'poly' || s.t === 'arc')) {
    const x = sx(s.c.x), y = sy(s.c.y)
    ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.stroke()
  }
  if (isPen() && penNodes.length) drawPenPreview()
  if (free && free.length > 1) stroke({ t: 'pl', pts: free, closed: false }, col.accent, 1.5)
  if (tool === 'node') drawNodeOverlay()
  if (tool === 'move') movePreview().forEach((s) => stroke(s, col.accent, 1.5))
  if (tool === 'reflect' && (selSet.size || moveSet.length)) drawReflect()
  if (tool === 'rotate' || tool === 'scale') {
    xfPreview().forEach((s) => stroke(s, col.accent, 1.5))
    apts.forEach((q, i) => { if (i) stroke({ t: 'line', a: apts[0], b: q }, col['ink-2'], 1, [3, 4]) })
    if (apts.length === 2) stroke({ t: 'line', a: apts[0], b: cur }, col.accent, 1, [3, 4])
  }
  const pv = previewShape()
  if (pv) stroke(pv, pv.t === 'guide' ? col.guide : col.accent, 1.5, tool === 'move' || tool === 'fillet' ? [] : [6, 4])
  if (tool === 'fillet') { // the corner under the cursor, then the rounded result for the radius
    if (!fcor) { const c = shift ? null : findCorner(cur); if (c) marker(c.v, 'endpoint') }
    else { const fx = filletFix(); fx?.set.forEach(([, s]) => stroke(s, col.accent, 1.5)); fx?.add.forEach((s) => stroke(s, col.accent, 2)) }
  }
  if (tool === 'tape' && !start && tapeHover) stroke({ t: 'line', a: tapeHover[0], b: tapeHover[1] }, col.accent, 2.5)
  if (tapeRes) {
    stroke({ t: 'line', a: tapeRes[0], b: tapeRes[1] }, col.accent, 1.5, [2, 4])
    const m = mid(tapeRes[0], tapeRes[1])
    tag(`${fmt(dist(tapeRes[0], tapeRes[1]))} ${unit}`, sx(m.x) + 8, sy(m.y) - 8)
  }
  if (protRes) drawProtractor(protRes, false)
  else if (prot.length) drawProtractor(prot.length === 1 ? [prot[0], cur] : [prot[0], prot[1], cur], true)
  if (check) {
    ctx.lineWidth = 2
    for (const q of check.open) { ctx.strokeStyle = col.warn; ctx.beginPath(); ctx.arc(sx(q.x), sy(q.y), 8, 0, TAU); ctx.stroke() }
    for (const q of check.dup) { ctx.strokeStyle = col['snap-edge']; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(sx(q.x), sy(q.y), 8, 0, TAU); ctx.stroke(); ctx.setLineDash([]) }
  }
  if (axisHit && busy()) {
    const { ref, axis } = axisHit
    ctx.save(); ctx.strokeStyle = axis === 'h' ? col['snap-edge'] : col['snap-pt']; ctx.lineWidth = 1.5; ctx.setLineDash([2, 4])
    ctx.beginPath(); ctx.moveTo(sx(ref.x), sy(ref.y)); ctx.lineTo(sx(cur.x), sy(cur.y)); ctx.stroke(); ctx.restore()
    if (!snapHit) tag(tr(axis === 'h' ? 'axisH' : 'axisV'), sx(cur.x) + 12, sy(cur.y) + 26)
  }
  for (const g of infer) {
    ctx.save(); ctx.strokeStyle = g.l === 'align' ? col['snap-mid'] : col['snap-edge']; ctx.lineWidth = 1.5; ctx.setLineDash([2, 4])
    ctx.beginPath(); ctx.moveTo(sx(g.a.x), sy(g.a.y)); ctx.lineTo(sx(g.b.x), sy(g.b.y)); ctx.stroke(); ctx.restore()
    if (!snapHit) tag(tr(g.l), sx(g.b.x) + 12, sy(g.b.y) + 26)
    else marker(g.a, 'endpoint')
  }
  if (tool === 'arc' && apts.length === 2) {
    const c = apts[0], r = dist(c, apts[1])
    ctx.save(); ctx.strokeStyle = col['ink-2']; ctx.globalAlpha = 0.5; ctx.lineWidth = 1; ctx.setLineDash([2, 5])
    ctx.beginPath(); ctx.arc(sx(c.x), sy(c.y), r * view.s, 0, TAU); ctx.stroke(); ctx.restore()
    previewShape() // keeps arcEnd current
    if (arcEnd) stroke({ t: 'line', a: c, b: arcEnd }, col.accent, 1, [4, 3])
  }
  if (tool === 'stext' && textCache.length) {
    ctx.save(); ctx.globalAlpha = 0.75
    textCache.forEach((q) => stroke(translate(q, cur.x, cur.y), col.accent, 1.25))
    ctx.restore()
  }
  if (tool === 'eraser') { // only the stretch that will go
    if (hover >= 0 && shapes[hover]) stroke(erasedPart(shapes, hover, cur) ?? shapes[hover], col.warn, 2.75)
    eraseGhosts.forEach((g) => stroke(g, col.accent, 2.75))
  }
  if (marquee) {
    const { a, b } = marquee
    ctx.save(); ctx.fillStyle = col.accent; ctx.globalAlpha = 0.1
    ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); ctx.restore()
    ctx.strokeStyle = col.accent; ctx.lineWidth = 1; ctx.setLineDash(b.x < a.x ? [5, 3] : [])
    ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); ctx.setLineDash([])
  }
  if (reveal >= 0) revealPoints(reveal).forEach((q) => marker(q.p, q.l))
  if (tool === 'move' && !start && selSet.size === 1) { const s = shapes[sel]; if (isLinDim(s)) { marker(s.a, 'endpoint'); marker(s.b, 'endpoint') } } // the ends you can drag
  if (snapHit && !['select', 'eraser', 'offset'].includes(tool)) {
    marker(snapHit.p, snapHit.l)
    tag(tr(snapHit.l), sx(snapHit.p.x) + 12, sy(snapHit.p.y) - 12)
  }
  $('vcbl').textContent = trs(`l_${tool}`)
  $('vcb').textContent = vcb()
}
function vcb(): string {
  if (tool === 'arc' || tool === 'arc2' || tool === 'arc3') {
    if (typed) return typed + '▏'
    const a = arcPreview()
    if (!a || a.t !== 'arc') return ''
    return tool === 'arc' ? `${+((sweepOf(a) * 180) / Math.PI).toFixed(2)}°` : tool === 'arc2' ? fmt(lastRise) : fmt(a.r)
  }
  if (tool === 'reflect') return typed ? typed + '▏' : `${+deg(mirrorAngle()).toFixed(2)}°`
  if (tool === 'rotate' || tool === 'scale') {
    if (typed) return typed + '▏'
    const m = xfParams()
    return m ? (tool === 'rotate' ? `${+deg(m.a).toFixed(2)}°` : `×${+m.k.toFixed(4)}`) : ''
  }
  if (tool === 'protractor') {
    if (protRes) return `${+protAngle(...(protRes as [Pt, Pt, Pt])).toFixed(2)}°`
    return prot.length === 2 ? `${+protAngle(prot[0], prot[1], cur).toFixed(2)}°` : ''
  }
  if (tool === 'tape' && !start && tapeRes) return fmt(dist(tapeRes[0], tapeRes[1]))
  if (tool === 'fillet' && fcor) return typed ? typed + '▏' : fmt(filletFix()?.r ?? 0)
  if ((tool === 'offset' && offsetIdx >= 0) || (tool === 'tape' && tapeEdge)) { previewShape(); return typed ? typed + '▏' : fmt(offsetMag) }
  const pv = previewShape()
  if (tool === 'line' && pv && pv.t === 'line') {
    const lenS = typed || fmt(dist(pv.a, pv.b))
    const angS = typedAng || String(+deg(Math.atan2(pv.b.y - pv.a.y, pv.b.x - pv.a.x)).toFixed(2))
    return `${lenS}${typed && !angMode ? '▏' : ''}  ∠ ${angS}°${angMode ? '▏' : ''}`
  }
  if (typed) return typed + '▏'
  if (!pv) return tool === 'poly' ? `${sides}s` : ''
  if (tool === 'move') { const v = moveVec(); return fmt(Math.hypot(v.dx, v.dy)) }
  if (pv.t === 'line') return fmt(dist(pv.a, pv.b))
  if (pv.t === 'rect') return tool === 'fillet' ? fmt(pv.r) : `${fmt(pv.w)}, ${fmt(pv.h)}`
  if (pv.t === 'circle') return fmt(pv.r)
  if (pv.t === 'poly') return `${fmt(pv.ap * 2)}  (${pv.n}s)`
  if (pv.t === 'dim') return fmt(dist(pv.a, pv.b))
  return ''
}
function zoomExtents() {
  const b = bounds(shapes)
  if (!b) return
  const W = cv.clientWidth, H = cv.clientHeight, m = 60
  const s = Math.min((W - 2 * m) / Math.max(b.x1 - b.x0, 1e-6), (H - 2 * m) / Math.max(b.y1 - b.y0, 1e-6))
  view.s = Math.min(Math.max(s, 0.02), 200)
  view.ox = W / 2 - ((b.x0 + b.x1) / 2) * view.s
  view.oy = H / 2 + ((b.y0 + b.y1) / 2) * view.s
  draw()
}

// ---------- toolbar ----------
const ICONS: Record<ToolBtn, string> = {
  select: '<path d="M5 3l12 7-5 1.5L9.5 17z"/>',
  eraser: '<path d="M4 13l7-8 6 5-5 6H7z"/><path d="M8.5 9.5l5.5 5"/><path d="M7 16h9"/>',
  line: '<circle cx="5" cy="15" r="1.6"/><circle cx="15" cy="5" r="1.6"/><path d="M6.2 13.8L13.8 6.2"/>',
  rect: '<rect x="3.5" y="5.5" width="13" height="9" rx="0.5"/>',
  circle: '<circle cx="10" cy="10" r="6.5"/>',
  poly: '<path d="M10 3l6 3.5v7L10 17l-6-3.5v-7z"/>',
  offset: '<rect x="3" y="4" width="14" height="12" rx="2.5"/><rect x="6.5" y="7.5" width="7" height="5" rx="1" stroke-dasharray="2 2"/>',
  fillet: '<path d="M4 16V9a5 5 0 015-5h7"/><path d="M4 16h4M16 4v4" stroke-dasharray="1 2.5"/>',
  move: '<path d="M10 2.5v15M2.5 10h15M10 2.5L8 4.5M10 2.5l2 2M10 17.5l-2-2M10 17.5l2-2M2.5 10l2-2M2.5 10l2 2M17.5 10l-2-2M17.5 10l-2 2"/>',
  tape: '<rect x="2.5" y="5.5" width="9.5" height="9.5" rx="2.5"/><circle cx="7.25" cy="10.25" r="1.6"/><path d="M12 13h5.5v-3M14.2 13v-1.4M16.2 13v-1.4"/>',
  protractor: '<path d="M3 15a7 7 0 0114 0z"/><path d="M10 15V9M10 15l4-4"/>',
  dim: '<path d="M3 15h14M3 12v6M17 12v6M7 7h6"/><path d="M5 7l2-1.5v3zM15 7l-2-1.5v3z"/>',
  arc: '<circle cx="4" cy="16" r="1.3"/><path d="M4 16V8"/><path d="M4 8a8 8 0 018 8" stroke-dasharray="1 0"/>',
  arc2: '<path d="M3 15q7-13 14 0"/><circle cx="3" cy="15" r="1.3"/><circle cx="17" cy="15" r="1.3"/>',
  arc3: '<path d="M3 16q1-11 14-10"/><circle cx="3" cy="16" r="1.3"/><circle cx="8" cy="8.2" r="1.3"/><circle cx="17" cy="6" r="1.3"/>',
  reflect: '<path d="M10 2v16" stroke-dasharray="2 2"/><path d="M7.5 6L3 10l4.5 4z"/><path d="M12.5 6L17 10l-4.5 4z" stroke-dasharray="2 1.6"/>',
  rotate: '<path d="M16 10a6 6 0 11-2-4.5"/><path d="M16 3v3.5h-3.5"/>',
  scale: '<rect x="3" y="9" width="8" height="8" rx="1"/><path d="M11 9l6-6M12 3h5v5"/>',
  pen: '<path d="M4 16l2-6 7-7 3 3-7 7z"/><path d="M6 10l3 3M11 5l3 3"/>',
  penline: '<path d="M4 15l5-8 4 5 3-8"/><rect x="2.5" y="13.5" width="3" height="3"/><rect x="7.5" y="5.5" width="3" height="3"/><rect x="14.5" y="3.5" width="3" height="3"/>',
  pencil: '<path d="M3 17c3-1 4-5 7-4s3-6 7-9"/><path d="M13 3l4 4-7 7H6v-4z" transform="translate(0 2) scale(.6) translate(4 -1)"/>',
  node: '<path d="M5 3l9 7-4 1.2 1.6 4.3-1.9.7-1.6-4.3L5 14z"/><rect x="13" y="12.5" width="4" height="4" rx="0.5"/>',
  text: '<path d="M5 5h10M10 5v10M8 15h4"/>',
  bucket: '<path d="M4 11l6-6 6 6-5.5 5.5a1.4 1.4 0 01-2 0z"/><path d="M4 11h12"/><path d="M9 5.5V4a1.5 1.5 0 013 0"/><path d="M17 13.5c1 1.5 1.5 2.3 1.5 3a1.5 1.5 0 01-3 0c0-.7.5-1.5 1.5-3z"/>',
  stext: '<path d="M3 15V6.5a2.5 2.5 0 015 0V15M3 11h5"/><path d="M13 6v9M13 9.5c0-1.5 1-2.5 2.5-2.5S17.5 8 17.5 9.5V15" />',
  radial: '<circle cx="9" cy="11" r="6"/><path d="M4.8 15.2L13.2 6.8M13.2 6.8l.2 2.4M13.2 6.8l-2.4-.2"/><path d="M15 4h3"/>',
  radialR: '<circle cx="9" cy="11" r="6"/><path d="M9 11l4.2-4.2M13.2 6.8l.2 2.4M13.2 6.8l-2.4-.2"/><path d="M15 4h3"/>',
  leader: '<path d="M3 16l5-5M3 16l.5-3M3 16l3-.5"/><path d="M10 4h7M13.5 4v5"/>',
}
const ACT_ICONS = {
  flipH: '<path d="M10 2.5v15" stroke-dasharray="2 2"/><path d="M8 5L3 15h5z"/><path d="M12 5l5 10h-5z"/>',
  flipV: '<path d="M2.5 10h15" stroke-dasharray="2 2"/><path d="M5 8L15 3v5z"/><path d="M5 12l10 5v-5z"/>',
}
const KEYS: Record<ToolBtn, string> = { select: 'V', eraser: 'E', line: 'L', rect: 'R', circle: 'C', arc: 'A', arc2: '', arc3: '', poly: 'P', offset: 'O', fillet: 'F', move: 'M', rotate: 'Q', scale: 'S', reflect: 'I', tape: 'T', protractor: 'G', dim: 'D', text: 'X', leader: 'K', pen: 'B', penline: '', pencil: 'H', node: 'N', bucket: 'U', stext: 'W', radial: 'J', radialR: '' }
const ORDER: (ToolBtn | 'flipH' | 'flipV' | '|')[] = ['select', 'eraser', '|', 'line', 'rect', 'circle', 'poly', '|', 'move', 'rotate', 'scale', 'reflect', 'flipH', 'flipV', 'offset', 'fillet', '|', 'tape', 'protractor', 'dim', 'radial', 'text', 'leader', '|', 'pen', 'node', 'bucket', '|', 'stext']
const CIRCLE_GROUP: ToolBtn[] = ['circle', 'arc', 'arc2', 'arc3'] // the circle button opens a small menu with the arcs
const PEN_GROUP: ToolBtn[] = ['pen', 'penline', 'pencil'] // curve pen / straight pen / freehand pencil
const RADIAL_GROUP: ToolBtn[] = ['radial', 'radialR'] // diameter arrow / radius arrow
const GROUPS: Record<string, ToolBtn[]> = { circle: CIRCLE_GROUP, pen: PEN_GROUP, radial: RADIAL_GROUP }
const groupCur: Record<string, ToolBtn> = { circle: 'circle', pen: 'pen', radial: 'radial' }
function buildTools() {
  const nav = $('tools')
  for (const [k, g] of Object.entries(GROUPS)) if (g.includes(tool as ToolBtn)) groupCur[k] = tool as ToolBtn
  nav.innerHTML = ORDER.map((t) => {
    if (t === '|') return '<span class="sep"></span>'
    if (t === 'flipH' || t === 'flipV') return `<div class="tg"><button class="btn tool act" data-act="${t}" title="${tr(t)} — ${tr('flipHint')}" aria-label="${tr(t)}"><svg viewBox="0 0 20 20">${ACT_ICONS[t]}</svg></button></div>`
    const grp = GROUPS[t] ? t : ''
    const b = grp ? groupCur[grp] : t
    return `<div class="tg"><button class="btn tool" data-tool="${b}" aria-pressed="${grp ? GROUPS[grp].includes(tool as ToolBtn) : t === tool}" title="${tr(b)}${KEYS[b] ? ` (${KEYS[b]})` : ''}" aria-label="${tr(b)}"><svg viewBox="0 0 20 20">${ICONS[b]}</svg><kbd>${KEYS[b]}</kbd></button>`
      + (grp ? `<button class="chev" data-g="${grp}" aria-label="${tr('more')}" title="${tr('more')}"></button>` : '') + '</div>'
  }).join('') + '<div id="flyout" hidden></div>'
  nav.querySelectorAll<HTMLButtonElement>('.tool:not(.act)').forEach((b) => (b.onclick = () => setTool(b.dataset.tool as Tool)))
  nav.querySelectorAll<HTMLButtonElement>('.act').forEach((b) => (b.onclick = (e) => flipSel(b.dataset.act === 'flipH' ? 'h' : 'v', e.ctrlKey)))
  nav.querySelectorAll<HTMLButtonElement>('.chev').forEach((chev) => (chev.onclick = (e) => {
    e.stopPropagation()
    const fly = $('flyout'), g = chev.dataset.g!
    if (!fly.hidden && fly.dataset.g === g) { fly.hidden = true; return }
    fly.dataset.g = g
    fly.innerHTML = GROUPS[g].map((t) => `<button class="btn fo" data-tool="${t}"><svg viewBox="0 0 20 20">${ICONS[t]}</svg><span>${tr(t)}</span><kbd>${KEYS[t]}</kbd></button>`).join('')
    const r = chev.parentElement!.getBoundingClientRect()
    fly.style.left = `${r.left}px`; fly.style.top = `${r.bottom + 2}px`; fly.hidden = false
    fly.querySelectorAll<HTMLButtonElement>('.fo').forEach((b) => (b.onclick = () => { fly.hidden = true; setTool(b.dataset.tool as Tool) }))
  }))
}
document.addEventListener('click', (e) => { const f = document.getElementById('flyout'); if (f && !f.contains(e.target as Node)) f.hidden = true })
// outline text panel
let textCache: Shape[] = [] // the current text laid out at the origin
const fontBytes = new Map<string, ArrayBuffer>()
const textBar = document.createElement('div')
textBar.className = 'textbar'; textBar.hidden = true
textBar.innerHTML = `<textarea id="stxt" rows="2" spellcheck="false">ABC กขค</textarea>
<select id="sfont" aria-label="Font">${FONTS.map((f) => `<option value="${f.id}">${f.name}</option>`).join('')}</select>
<label><span data-i="stextSize"></span> <input id="ssize" type="number" min="1" step="1" value="20"></label>
<label><input id="ssolid" type="checkbox"> <span data-i="stextSolid"></span></label>
<label><input id="sbold" type="checkbox"> <span data-i="stextBold"></span></label>
<button type="button" id="saddfont" class="btn" data-i="addFont"></button>
<button type="button" id="srmfont" class="btn" data-i="rmFont" hidden></button>
<input id="sfontfile" type="file" accept=".ttf,.otf" hidden>`
document.querySelector('.stage')!.appendChild(textBar)
// fonts the user added (.ttf / .otf): kept in the browser database, so they are there next time
type UserFont = { id: string; name: string; bytes: ArrayBuffer }
let userFonts: UserFont[] = []
const sfont = () => $<HTMLSelectElement>('sfont')
function fontOptions(select?: string) {
  sfont().innerHTML = FONTS.map((f) => `<option value="${f.id}">${f.name}</option>`).join('') + userFonts.map((f) => `<option value="${f.id}">★ ${esc(f.name)}</option>`).join('')
  if (select) sfont().value = select
  $('srmfont').hidden = !userFonts.some((f) => f.id === sfont().value)
}
void kvGet<UserFont[]>('userFonts').then((l) => { if (l?.length) { userFonts = l; fontOptions() } }).catch(() => {})
const saveUserFonts = () => kvSet('userFonts', userFonts).catch(() => toast(tr('badFont')))
$('saddfont').onclick = () => $<HTMLInputElement>('sfontfile').click()
$('sfontfile').onchange = async (e) => {
  const inp = e.target as HTMLInputElement, f = inp.files?.[0]
  inp.value = ''
  if (!f) return
  const bytes = await f.arrayBuffer(), id = 'u' + uid()
  try { if (!layoutText('probe:' + id, bytes, 'Ag', 10).length) throw new Error('empty') } catch { return toast(`${tr('badFont')}: ${f.name}`) }
  userFonts.push({ id, name: f.name.replace(/\.[^.]+$/, ''), bytes })
  void saveUserFonts(); fontOptions(id); void rebuildText()
}
$('srmfont').onclick = () => {
  userFonts = userFonts.filter((f) => f.id !== sfont().value)
  void saveUserFonts(); fontOptions(FONTS[0].id); void rebuildText()
}
let textToken = 0
async function rebuildText() {
  const me = ++textToken, g = (id: string) => $<HTMLInputElement>(id)
  $('srmfont').hidden = !userFonts.some((x) => x.id === sfont().value)
  const uf = userFonts.find((x) => x.id === sfont().value), f = FONTS.find((x) => x.id === sfont().value) ?? FONTS[0]
  const url = uf ? 'u:' + uf.id : g('sbold').checked ? f.bold : f.regular
  const txt = g('stxt').value, size = parseFloat(g('ssize').value)
  if (!txt.trim() || !(size > 0)) { textCache = []; return draw() }
  let b = uf ? uf.bytes : fontBytes.get(url)
  if (!b) { try { b = await (await fetch(url)).arrayBuffer() } catch { return } fontBytes.set(url, b) }
  if (me !== textToken) return
  try { textCache = textShapes(layoutText(url, b, txt, size), g('ssolid').checked, {}) } catch { textCache = [] }
  draw()
}
textBar.addEventListener('input', () => void rebuildText())
let bucketColor = '#1e88e5'
const bucketBar = document.createElement('div')
bucketBar.className = 'bucketbar'; bucketBar.hidden = true
const SWATCHES = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#d81b60', '#6d4c41', '#9e9e9e', '#212121', '#ffffff']
bucketBar.innerHTML = SWATCHES.map((c) => `<button class="sw" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('') + '<input type="color" aria-label="Custom colour">'
const bucketIn = bucketBar.querySelector('input')!
const pickColor = (c: string) => { bucketColor = c; bucketIn.value = c; bucketBar.querySelectorAll<HTMLElement>('.sw').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === c))) }
bucketBar.onclick = (e) => { const c = (e.target as HTMLElement).dataset.c; if (c) pickColor(c) }
bucketIn.oninput = () => pickColor(bucketIn.value)
document.querySelector('.stage')!.appendChild(bucketBar)
pickColor(bucketColor)
function setTool(t: Tool) {
  bucketBar.hidden = t !== 'bucket'
  textBar.hidden = t !== 'stext'
  if (t === 'stext') { $('stxt').setAttribute('placeholder', tr('stextPh')); void rebuildText() }
  if (isPen() && penNodes.length > 1) finishPen(false) // keep a half-drawn path
  tool = t; cancel(); hover = -1
  if (!['select', 'move', 'rotate', 'scale', 'node', 'reflect'].includes(t)) setSel([])
  if (t !== 'place') placeDef = ''
  buildTools(); refresh()
}
function hint() {
  const stage =
    tool === 'dim' ? (dimB ? 2 : start ? 1 : 0)
    : tool === 'fillet' ? (filletIdx >= 0 ? 1 : 0)
    : tool === 'offset' ? (offsetIdx >= 0 ? 1 : 0)
    : isRadial() ? (radialIdx >= 0 ? 1 : 0)
    : tool === 'protractor' ? prot.length
    : tool === 'tape' ? (tapeEdge ? 2 : start ? 1 : 0)
    : ['arc', 'arc2', 'arc3', 'rotate', 'scale', 'reflect'].includes(tool) ? apts.length
    : isPen() ? (penNodes.length ? 1 : 0)
    : tool === 'node' ? (nodeSel >= 0 ? 1 : 0)
    : start ? 1 : 0
  $('hint').textContent = trs(`h_${tool}${stage}`)
}

// ---------- menus ----------
type MI = { k?: Key; run?: () => void; hint?: string; sep?: true; panel?: string; label?: () => string }
const MENUS: { k: Key; items: MI[] }[] = [
  { k: 'mFile', items: [
    { k: 'new', run: () => void newDoc() }, { k: 'open', run: () => chooseFile('open'), hint: 'Ctrl+O' }, { k: 'importf', run: () => chooseFile('import') }, { sep: true },
    { k: 'save', run: () => void saveProject(), hint: 'Ctrl+S' }, { k: 'saveAs', run: () => void saveProject(true), hint: 'Ctrl+Shift+S' }, { sep: true },
    { k: 'exDxf', run: () => exportText(toDxf(outShapes().filter((s) => !s.fo)), 'drawing.dxf', 'application/dxf') },
    { k: 'exGcode', run: () => openJob() },
    { k: 'exSvg', run: () => openSvg() },
    { k: 'exPng', run: () => (shapes.length ? $<HTMLDialogElement>('pngd').showModal() : toast(tr('nothing'))) },
    { k: 'exPdf', run: () => (shapes.length ? page.open() : toast(tr('nothing'))), hint: 'Ctrl+P' },
  ] },
  { k: 'mEdit', items: [
    { k: 'undo', run: undo, hint: 'Ctrl+Z' }, { k: 'redo', run: redo, hint: 'Ctrl+Y' }, { sep: true },
    { k: 'copy', run: copySel, hint: 'Ctrl+C' }, { k: 'paste', run: paste, hint: 'Ctrl+V' }, { k: 'dupl', run: duplicate, hint: 'Ctrl+D' }, { sep: true },
    { k: 'selAll', run: selectAll, hint: 'Ctrl+A' }, { k: 'del', run: deleteSel, hint: 'Del' }, { sep: true },
    { k: 'flipH', run: () => flipSel('h') }, { k: 'flipV', run: () => flipSel('v') }, { k: 'mirrorH', run: () => flipSel('h', true) }, { k: 'mirrorV', run: () => flipSel('v', true) }, { sep: true },
    { k: 'group', run: group, hint: 'Ctrl+G' }, { k: 'ungroup', run: ungroup, hint: 'Ctrl+Shift+G' },
    { k: 'makeComp', run: makeComponent }, { k: 'explode', run: explode }, { k: 'editPts', run: editPoints }, { k: 'toPath', run: toPath }, { k: 'splitX', run: splitSel }, { sep: true }, { k: 'clearGuides', run: clearGuides },
  ] },
  { k: 'mView', items: [{ k: 'zoomExt', run: zoomExtents }, { k: 'theme', run: toggleTheme }] },
  { k: 'mWindow', items: [
    { panel: 'info', label: () => tr('entityT'), run: () => (tray.toggle('info'), refresh()) },
    { panel: 'tags', label: () => tr('tagsT'), run: () => (tray.toggle('tags'), refresh()) },
    { panel: 'comps', label: () => tr('compsT'), run: () => (tray.toggle('comps'), refresh()) },
    { panel: 'laser', label: () => tr('laserT'), run: () => (tray.toggle('laser'), refresh()) },
  ] },
]
const menuEl = $('menu')
function buildMenus() {
  $('menus').innerHTML = MENUS.map((m, i) => `<button class="btn mb" data-m="${i}" aria-expanded="false">${tr(m.k)}</button>`).join('')
  document.querySelectorAll<HTMLButtonElement>('.mb').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); openMenu(+b.dataset.m!, b) }))
}
function openMenu(i: number, anchor: HTMLElement) {
  const was = !menuEl.hidden && menuEl.dataset.m === String(i)
  closeMenu()
  if (was) return
  menuEl.dataset.m = String(i)
  menuEl.innerHTML = MENUS[i].items.map((it, j) => it.sep ? '<div class="msep"></div>'
    : `<button class="btn mi" data-j="${j}"><span>${it.panel ? (tray.isOpen(it.panel) ? '\u2713 ' : '\u2003') + it.label!() : tr(it.k!)}</span>${it.hint ? `<kbd>${it.hint}</kbd>` : ''}</button>`).join('')
  const r = anchor.getBoundingClientRect()
  menuEl.style.left = `${r.left}px`; menuEl.style.top = `${r.bottom + 2}px`
  menuEl.hidden = false; anchor.setAttribute('aria-expanded', 'true')
  menuEl.querySelectorAll<HTMLButtonElement>('.mi').forEach((b) => (b.onclick = () => { closeMenu(); MENUS[i].items[+b.dataset.j!].run?.() }))
}
function contextMenu(x: number, y: number) {
  closeMenu()
  const ix = [...selSet], one = ix.length === 1 ? shapes[ix[0]] : undefined
  const hasGroup = ix.some((i) => shapes[i].g), inst = ix.some((i) => shapes[i].t === 'inst')
  const items: (MI & { off?: boolean })[] = [
    { k: 'editPts', run: editPoints, off: !(one && toBz(one)) },
    { k: 'splitX', run: splitSel, off: !ix.length },
    { sep: true },
    { k: 'copy', run: copySel, hint: 'Ctrl+C', off: !ix.length },
    { k: 'paste', run: paste, hint: 'Ctrl+V', off: !clipboard.length },
    { k: 'dupl', run: duplicate, hint: 'Ctrl+D', off: !ix.length },
    { sep: true },
    { k: 'flipH', run: () => flipSel('h'), off: !ix.length },
    { k: 'flipV', run: () => flipSel('v'), off: !ix.length },
    { sep: true },
    { k: 'group', run: group, hint: 'Ctrl+G', off: ix.length < 2 },
    { k: 'ungroup', run: ungroup, hint: 'Ctrl+Shift+G', off: !hasGroup },
    { sep: true },
    { k: 'makeComp', run: makeComponent, off: !ix.length },
    { k: 'editComp', run: () => one?.t === 'inst' && editDef(one.def), off: one?.t !== 'inst' },
    { k: 'explode', run: explode, off: !hasGroup && !inst },
    { k: 'toPath', run: toPath, off: !ix.some((i) => shapes[i].t !== 'bz' && toBz(shapes[i])) },
    { sep: true },
    { k: 'del', run: deleteSel, hint: 'Del', off: !ix.length },
    { k: 'selAll', run: selectAll, hint: 'Ctrl+A' },
  ]
  menuEl.dataset.m = 'ctx'
  menuEl.innerHTML = items.map((it, j) => it.sep ? '<div class="msep"></div>'
    : `<button class="btn mi" data-j="${j}"${it.off ? ' disabled' : ''}><span>${tr(it.k!)}</span>${it.hint ? `<kbd>${it.hint}</kbd>` : ''}</button>`).join('')
  menuEl.hidden = false
  menuEl.style.left = `${Math.min(x, window.innerWidth - menuEl.offsetWidth - 8)}px`
  menuEl.style.top = `${Math.min(y, window.innerHeight - menuEl.offsetHeight - 8)}px`
  menuEl.querySelectorAll<HTMLButtonElement>('.mi').forEach((b) => (b.onclick = () => { closeMenu(); items[+b.dataset.j!].run?.() }))
}
function closeMenu() { menuEl.hidden = true; document.querySelectorAll('.mb').forEach((b) => b.setAttribute('aria-expanded', 'false')) }
document.addEventListener('click', (e) => { if (!menuEl.contains(e.target as Node)) closeMenu() })

// ---------- properties ----------
function field(l: Key, id: string, value: number) {
  return `<label>${tr(l)} (${unit})<input data-f="${id}" value="${fmt(value)}" inputmode="decimal"></label>`
}
const pair = (h: string) => `<div class="pair">${h}</div>`
function buildProps() {
  const s = shapes[sel]
  if (!s) { props.innerHTML = `<p class="empty">${tr('empty')}</p>`; return }
  const fillRow = fillable(s) ? `<label>${tr('fillL')}<span class="fillrow"><input type="color" data-f="fillc" value="${/^#[0-9a-f]{6}$/i.test(s.fill ?? '') ? s.fill : '#1e88e5'}"><button class="btn" data-f="fillx">${tr('noFill')}</button></span></label>` : ''
  const inkRow = s.t === 'text' || s.t === 'dim' ? `<label>${tr('colorL')}<span class="fillrow"><input type="color" data-f="inkc" value="${/^#[0-9a-f]{6}$/i.test(s.color ?? '') ? s.color : '#222222'}"><button class="btn" data-f="inkx">${tr('colorAuto')}</button></span></label>` : ''
  const tagSel = `<label>${tr('tagL')}<select data-f="tag">${tags.map((t) => `<option value="${esc(t.id)}"${tagOf(s).id === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`
  let h = ''
  if (selSet.size > 1) { h = `<p class="note">${selSet.size} ${tr('nSel')}</p>` + fillRow + tagSel; wireProps(); return }
  if (s.t === 'line') {
    const ang = deg(Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x))
    h += field('length', 'len', dist(s.a, s.b)) + `<label>${tr('angle')}<input data-f="ang" value="${+ang.toFixed(3)}"></label>`
  } else if (s.t === 'rect') h += pair(field('width', 'w', s.w) + field('height', 'h', s.h)) + field('corner', 'r', s.r)
  else if (s.t === 'circle') h += field('diameter', 'd', s.r * 2)
  else if (s.t === 'arc') h += field('radius', 'r', s.r) + `<label>${tr('startAng')}<input data-f="a0" value="${+deg(s.a0).toFixed(3)}"></label><label>${tr('endAng')}<input data-f="a1" value="${+deg(s.a0 + sweepOf(s)).toFixed(3)}"></label>`
  else if (s.t === 'poly') h += field('flat', 'flat', s.ap * 2) + `<label>${tr('sides')}<input data-f="n" value="${s.n}" inputmode="numeric"></label>`
  else if (s.t === 'text') h += inkRow + `<label>${tr('content')}<input data-f="s" value="${esc(s.s)}"></label>` + field('size', 'size', s.size)
  else if (s.t === 'dim') h += inkRow + ((s.kind === 'diam' || s.kind === 'rad') ? `<label>${tr('dimAsL')}<select data-f="dkind"><option value="diam"${s.kind === 'diam' ? ' selected' : ''}>${tr('diameter')} (Ø)</option><option value="rad"${s.kind === 'rad' ? ' selected' : ''}>${tr('radius')} (R)</option></select></label>` : '') + field('offsetf', 'off', s.off) + field('size', 'size', s.size)
  else if (s.t === 'pl') h += `<p class="note">${tr('vertices')}: ${s.pts.length} · ${s.closed ? tr('closedL') : tr('openL')}</p>`
  else if (s.t === 'bz') h += `<p class="note">${tr('nodesL')}: ${s.nodes.length} · ${s.closed ? tr('closedL') : tr('openL')}</p>`
  else if (s.t === 'guide') h += `<p class="note">${tr('guideL')}</p>`
  else if (s.t === 'inst') h += `<p class="note">${tr('component')}: ${esc(defs[s.def]?.name ?? '?')}</p>` + pair(field('posx', 'x', s.x) + field('posy', 'y', s.y))
  else if (s.t === 'image' && s.eng) h += engProps(s, field)
  else if (s.t === 'image') h += `<div class="btnrow"><button class="btn" data-f="eng:on">${tr('engOn')}</button></div><p class="note">${tr('imageL')}</p>` + pair(field('width', 'w', s.w) + field('height', 'h', s.h)) + `<label>${tr('opacity')}<input data-f="op" value="${Math.round(s.op * 100)}" inputmode="numeric"></label>`
  h += fillRow + tagSel
  wireProps()
  function wireProps() {
    props.innerHTML = h
    props.querySelectorAll<HTMLInputElement>('input').forEach((inp) => {
      inp.onchange = () => applyField(inp.dataset.f!, inp.value)
      inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur() }
    })
    props.querySelectorAll<HTMLSelectElement>('select').forEach((sl) => (sl.onchange = () => applyField(sl.dataset.f!, sl.value)))
    props.querySelectorAll<HTMLButtonElement>('button[data-f]').forEach((bt) => (bt.onclick = () => applyField(bt.dataset.f!, '')))
  }
}
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** Panel of an engraved picture. Power and speed belong to its layer and are set in the laser job window. */
function engProps(s: Img, field: (k: Key, f: string, v: number) => string) {
  const e = s.eng!, bar = (k: Key, f: string, v: number, lo: number, unitL = '') => `<label class="bar"><span>${tr(k)}</span><b>${v}${unitL}</b><input type="range" data-f="eng:${f}" min="${lo}" max="100" value="${v}"></label>`
  const chk = (k: Key, f: string, on?: boolean) => `<label class="chk"><input type="checkbox" data-f="eng:${f}"${on ? ' checked' : ''}><span>${tr(k)}</span></label>`
  return `<label>${tr('engKind')}<select data-f="eng:mode">${([['dither', 'engDots'], ['gray', 'engGray'], ['line', 'engLine']] as const).map(([v, k]) => `<option value="${v}"${e.mode === v ? ' selected' : ''}>${tr(k)}</option>`).join('')}</select></label>`
    + pair(field('width', 'w', s.w) + field('height', 'h', s.h))
    + (e.mode === 'line' ? bar('engThr', 'thr', e.thr, 1, '%') : '') + bar('engBright', 'bright', e.bright, -100) + bar('engContrast', 'contrast', e.contrast, -100)
    + chk('engInv', 'inv', e.inv) + chk('engMir', 'mir', e.mir)
    + `<label>${tr('fillGapL')}<input type="number" data-f="eng:gap" min="0.02" step="0.01" value="${laser.fillGap}"></label>`
    + (isCut(tagOf(s)) ? `<p class="note warn">${tr('picCut')}</p>` : '') + (burnOf(s) === 'big' ? `<p class="note warn">${tr('picBig')}</p>` : '')
    + `<p class="note">${tr('engNote')}</p><div class="btnrow"><button class="btn" data-f="eng:off">${tr('engOff')}</button></div>`
}
function applyEng(s: Img, f: string, raw: string) {
  if (f === 'gap') { laser.fillGap = Math.max(0.02, +raw || 0.1); return refresh() }
  commitEdit(() => {
    if (f === 'off') { delete s.eng; return }
    if (f === 'on') {
      if (isCut(tagOf(s)) || (s.tag ?? '0') === '0') { // its own power, never that of a cutting layer
        let t = tags.find((q) => q.name === 'Engrave' && !isCut(q))
        if (!t) { t = { id: uid(), name: 'Engrave', color: 5, visible: true, locked: false }; tags.push(t) }
        s.tag = t.id
      }
      s.eng = defaultEng(); return
    }
    const e = { ...(s.eng ?? defaultEng()) }
    if (f === 'mode') e.mode = raw === 'line' || raw === 'gray' ? raw : 'dither'
    else if (f === 'inv' || f === 'mir') { if (e[f]) delete e[f]; else e[f] = true }
    else if (f === 'thr' || f === 'bright' || f === 'contrast') e[f] = Math.max(f === 'thr' ? 1 : -100, Math.min(100, Math.round(+raw || 0)))
    s.eng = e
  })
}
function applyField(f: string, raw: string) {
  if (f.startsWith('eng:')) { const q = shapes[sel]; return q?.t === 'image' ? applyEng(q, f.slice(4), raw) : undefined }
  if (f === 'fillc' || f === 'fillx') {
    const ix = [...selSet].filter((i) => fillable(shapes[i]))
    return commitEdit(() => ix.forEach((i) => { if (f === 'fillx') delete shapes[i].fill; else shapes[i].fill = raw }))
  }
  if (f === 'inkc' || f === 'inkx') {
    const ix = [...selSet].filter((i) => shapes[i].t === 'text' || shapes[i].t === 'dim')
    return commitEdit(() => ix.forEach((i) => { const q = shapes[i] as Shape & { color?: string }; if (f === 'inkx') delete q.color; else q.color = raw }))
  }
  if (f === 'dkind') { // a radius / diameter dimension shown the other way
    const ix = [...selSet].filter((i) => shapes[i].t === 'dim')
    return commitEdit(() => ix.forEach((i) => (shapes[i] = dimAs(shapes[i] as Dim, raw as 'diam' | 'rad'))))
  }
  if (f === 'tag') {
    const ix = [...selSet]
    return commitEdit(() => ix.forEach((i) => { if (raw === '0') delete shapes[i].tag; else shapes[i].tag = raw }))
  }
  const s = shapes[sel]
  const v = parseFloat(raw)
  if (!s || (f !== 's' && !isFinite(v))) return buildProps()
  const mm = toMM(v)
  commitEdit(() => {
    if (s.t === 'line') {
      const ang = f === 'ang' ? (v * Math.PI) / 180 : Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x)
      const len = f === 'len' ? mm : dist(s.a, s.b)
      s.b = { x: s.a.x + len * Math.cos(ang), y: s.a.y + len * Math.sin(ang) }
    } else if (s.t === 'rect') {
      if (f === 'w' && mm > 0) s.w = mm
      if (f === 'h' && mm > 0) s.h = mm
      if (f === 'r') s.r = Math.max(0, mm)
      s.r = Math.min(s.r, Math.min(s.w, s.h) / 2)
    } else if (s.t === 'circle') { if (mm > 0) s.r = mm / 2 }
    else if (s.t === 'arc') { if (f === 'r' && mm > 0) s.r = mm; if (f === 'a0') { const sw = sweepOf(s); s.a0 = (v * Math.PI) / 180; s.a1 = s.a0 + sw } if (f === 'a1') s.a1 = (v * Math.PI) / 180 }
    else if (s.t === 'poly') { if (f === 'flat' && mm > 0) s.ap = mm / 2; if (f === 'n') s.n = Math.max(3, Math.min(64, Math.round(v))) }
    else if (s.t === 'text') { if (f === 's' && raw.trim()) s.s = raw; if (f === 'size' && mm > 0) s.size = textSize = mm }
    else if (s.t === 'dim') { if (f === 'off') s.off = mm; else if (mm > 0) s.size = textSize = mm }
    else if (s.t === 'inst') { if (f === 'x') s.x = mm; if (f === 'y') s.y = mm }
    else if (s.t === 'image') {
      const asp = s.h / s.w
      if (f === 'w' && mm > 0) { s.w = mm; s.h = mm * asp }
      if (f === 'h' && mm > 0) { s.h = mm; s.w = mm / asp }
      if (f === 'op') s.op = Math.max(0.05, Math.min(1, v / 100))
    }
  })
}
function refresh() {
  ;($('undo') as HTMLButtonElement).disabled = !undoStack.length
  ;($('redo') as HTMLButtonElement).disabled = !redoStack.length
  if (reveal >= shapes.length) reveal = -1
  tray.refresh(); hint(); draw(); scheduleAutosave()
}
function applyLang() {
  document.documentElement.lang = lang
  document.querySelectorAll<HTMLElement>('[data-i]').forEach((e) => (e.textContent = trs(e.dataset.i!)))
  $('lang').textContent = lang === 'th' ? 'EN' : 'ไทย'
  buildMenus(); buildTools(); tray.rebuild(); refresh(); showSavedAt()
}
function toggleTheme() {
  const r = document.documentElement
  r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark'
  draw()
}

// ---------- files ----------
let toastTimer = 0
function toast(msg: string) {
  const el = $('toast')
  el.textContent = msg; el.hidden = false
  el.popover = 'manual'; el.hidePopover(); el.showPopover() // top layer: stays readable over an open dialog
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (el.hidden = true), 6000)
}
async function saveBlob(b: Blob, name: string) { // asks where to save when the browser engine can; otherwise it lands in Downloads
  const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> }
  const ext = name.split('.').pop() ?? ''
  if (w.showSaveFilePicker) {
    try {
      const h = await w.showSaveFilePicker({ suggestedName: name, types: [{ description: ext.toUpperCase(), accept: { [b.type || 'application/octet-stream']: ['.' + ext] } }] })
      const ws = await h.createWritable(); await ws.write(b); await ws.close()
      return toast(`${tr('saved')}: ${h.name}`)
    } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const exportText = (text: string, name: string, type: string) => (shapes.length ? saveBlob(new Blob([text], { type }), name) : toast(tr('nothing')))
let fileHandle: FileSystemFileHandle | null = null // the .sketchcad this drawing was opened from / last saved to: plain Save writes straight back to it
async function saveProject(as = false) {
  const blob = new Blob([snapshotProject()], { type: 'application/json' })
  const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> }
  if (w.showSaveFilePicker) {
    try {
      const h = !as && fileHandle ? fileHandle : await w.showSaveFilePicker({ suggestedName: fileHandle?.name ?? 'drawing.sketchcad', types: [{ description: 'SketchCAD', accept: { 'application/json': ['.sketchcad'] } }] })
      const ws = await h.createWritable(); await ws.write(blob); await ws.close()
      fileHandle = h; markClean(); return toast(`${tr('saved')}: ${h.name}`)
    } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  saveBlob(blob, 'drawing.sketchcad'); markClean(); toast(tr('saved'))
}
function deleteSel() { if (selSet.size) { const del = selSet; commitEdit(() => (shapes = shapes.filter((_, i) => !del.has(i)))); setSel([]); refresh() } }
function clearGuides() { if (shapes.some((s) => s.t === 'guide')) commitEdit(() => (shapes = shapes.filter((s) => s.t !== 'guide'))) }
/** Finish component / group editing: the drawing itself is back in `shapes`. */
function endEdit() { if (openGroup) leaveGroup(); if (editCtx) doneEdit() }
async function newDoc() { if (!(await okToReplace())) return; endEdit(); cancel(); commitEdit(() => { shapes = [] }); setSel([]); fileHandle = null; markClean(); refresh() }
const fileIn = $<HTMLInputElement>('file')
let fileMode: 'open' | 'import' = 'open'
async function chooseFile(mode: 'open' | 'import') {
  const w = window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<FileSystemFileHandle[]> }
  if (mode === 'open' && w.showOpenFilePicker) { // the picker hands back the file itself, so Save can later write to it
    try {
      const [h] = await w.showOpenFilePicker({ types: [{ description: 'SketchCAD / DXF / SVG', accept: { 'application/octet-stream': ['.sketchcad', '.json', '.dxf', '.svg', '.dwg'] } }] })
      const f = await h.getFile()
      if (!(await okToReplace()) || !(await ingest(f, 'open'))) return
      fileHandle = /\.(sketchcad|json)$/i.test(f.name) ? h : null // a DXF / SVG opened is saved as a new .sketchcad
      return
    } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  fileMode = mode
  fileIn.accept = mode === 'open' ? '.sketchcad,.json,.dxf,.svg,.dwg' : '.dxf,.svg,.png,.jpg,.jpeg,.webp,.dwg'
  fileIn.value = ''; fileIn.click()
}
fileIn.onchange = async () => { const f = fileIn.files?.[0], mode = fileMode; if (!f || (mode === 'open' && !(await okToReplace()))) return; if ((await ingest(f, mode)) && mode === 'open') fileHandle = null }
const readDataUrl = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(f) })
async function ingest(f: File, mode: 'open' | 'import'): Promise<boolean> { // true = the file is in
  const ext = f.name.split('.').pop()!.toLowerCase()
  try {
    let add: Shape[] = [], note = '', undoSnap = ''
    if (ext === 'dwg') { toast(tr('dwgNote')); return false }
    if (ext === 'sketchcad' || ext === 'json') {
      const p = parseProject(await f.text())
      if (!p.shapes.length) throw new Error('empty')
      if (mode === 'open') { endEdit(); undoSnap = snapshot() }
      Object.assign(images, p.images); add = p.shapes
      if (mode === 'open') { for (const k of Object.keys(defs)) delete defs[k]; tags.splice(0, tags.length, ...p.tags); activeTag = tags[0].id }
      else for (const t of p.tags) if (!tags.some((q) => q.id === t.id)) tags.push(t)
      Object.assign(defs, p.defs)
      if (mode === 'open') laser = { ...defaultLaser(), ...p.laser }
      if (mode === 'open' && UNIT[p.unit]) { unit = p.unit; $<HTMLSelectElement>('unit').value = unit }
    } else if (ext === 'dxf') { const r = parseDxf(await f.text()); add = r.shapes; for (const t of r.layers) if (!tags.some((q) => q.id === t.id)) tags.push(t)
      if (r.skipped.length) note = ` · ${tr('skipped')}: ${r.skipped.join(', ')}` }
    else if (ext === 'svg') add = parseSvg(await f.text())
    else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      const url = await readDataUrl(f)
      const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
      const id = uid(); images[id] = url
      const k = 25.4 / 96 // assume 96 dpi; resize later in the properties panel
      add = [{ t: 'image', x: 0, y: 0, w: im.naturalWidth * k, h: im.naturalHeight * k, img: id, op: 0.5 }]
    } else { toast(`${tr('unsupported')}: .${ext}`); return false }
    if (!add.length) { toast(`${tr('badFile')}: ${f.name}`); return false }
    if (mode === 'open') endEdit()
    cancel()
    commitEdit(() => { shapes = mode === 'open' ? add : [...shapes, ...add] }); setSel(add[0].t === 'image' && add.length === 1 ? [shapes.length - 1] : [])
    if (undoSnap) undoStack[undoStack.length - 1] = undoSnap // taken before the layers and components were replaced
    if (mode === 'open') markClean()
    zoomExtents(); refresh()
    toast(`${tr('imported')} ${add.length} ${tr('shapesW')}${note}`)
    return true
  } catch (e) { toast(`${tr('badFile')}: ${f.name} (${(e as Error).message})`); return false }
}
const page = initPage({ units: outUnits, color: outColor, label, t: trs, toast, save: saveBlob })
function exportPng() {
  const fs = outShapes()
  const b = bounds(fs, ['guide', 'image'])
  if (!b) return toast(tr('nothing'))
  const dpi = +$<HTMLSelectElement>('pngDpi').value, m = 5
  const k = Math.min(dpi / 25.4, 16000 / Math.max(b.x1 - b.x0 + 2 * m, b.y1 - b.y0 + 2 * m))
  const c = document.createElement('canvas')
  c.width = Math.ceil((b.x1 - b.x0 + 2 * m) * k); c.height = Math.ceil((b.y1 - b.y0 + 2 * m) * k)
  const g = c.getContext('2d')!
  if ($<HTMLInputElement>('pngWhite').checked) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) }
  const v: View = { ox: -(b.x0 - m) * k, oy: (b.y1 + m) * k, s: k }
  for (const s of fs) if (s.t !== 'guide' && s.t !== 'image') drawShape(g, s, v, { color: outColor()?.(s) ?? '#111', w: Math.max(1, 0.25 * k), label, exact: true })
  c.toBlob((bl) => bl && saveBlob(bl, 'drawing.png'), 'image/png')
  $<HTMLDialogElement>('pngd').close()
}
$('pngCancel').onclick = () => $<HTMLDialogElement>('pngd').close()
$('pngGo').onclick = exportPng

// ---------- events ----------
let panning: { x: number; y: number } | null = null
let spaceDown = false
let erasing = false
const mouse = (e: { clientX: number; clientY: number }): Pt => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
let erasePts: Pt[] = [] // spots the eraser passed over; nothing is deleted until the button is released
let eraseGhosts: Shape[] = [] // the stretches that will be removed when the button is released
function markErase(p: Pt) {
  const i = pick(p)
  if (i < 0) return
  erasePts.push(p); eraseGhosts.push(erasedPart(shapes, i, p) ?? shapes[i]); draw()
}
function applyErase() {
  const pts = erasePts; erasePts = []; eraseGhosts = []
  if (!pts.length) return draw()
  pushUndo()
  for (const p of pts) {
    const i = pick(p)
    if (i < 0) continue
    const rep = trimErase(shapes, i, p) // crossing shapes: remove just the stretch between crossings
    if (rep) shapes.splice(i, 1, ...rep); else shapes.splice(i, 1)
  }
  setSel([]); hover = -1; reveal = -1; refresh()
}
const pickingNow = () => ['select', 'eraser', 'fillet', 'offset', 'bucket'].includes(tool) || (isRadial() && radialIdx < 0) || (tool === 'move' && !start)
const POINT_SNAPS: SnapKey[] = ['endpoint', 'midpoint', 'center', 'quadrant']

cv.addEventListener('pointermove', (e) => {
  const m = mouse(e)
  if (panning) { view.ox += m.x - panning.x; view.oy += m.y - panning.y; panning = m; draw(); return }
  if (marquee) { marquee.b = m; draw(); return }
  if (free) {
    const w = { x: wx(m.x), y: wy(m.y) }, last = free[free.length - 1]
    if (Math.hypot((w.x - last.x) * view.s, (w.y - last.y) * view.s) > 2) free.push(w)
    draw(); return
  }
  if (segDrag) { bendSegment({ x: wx(m.x), y: wy(m.y) }); draw(); return }
  if (nodeDrag || penDrag) {
    const w = { x: wx(m.x), y: wy(m.y) }
    if (nodeDrag) dragNode(nodeDrag.kind === 'p' ? snap(w) : w, e.altKey)
    else {
      const n = penNodes[penNodes.length - 1], off = { x: w.x - n.p.x, y: w.y - n.p.y }
      if (Math.hypot(off.x, off.y) * view.s > 4) { n.ho = off; n.hi = { x: -off.x, y: -off.y }; n.sm = true } else { delete n.ho; delete n.hi; n.sm = false }
    }
    draw(); return
  }
  shift = e.shiftKey; ctrl = e.ctrlKey
  const raw = { x: wx(m.x), y: wy(m.y) }
  const picking = pickingNow()
  cur = picking ? raw : snap(raw)
  if (picking) snapHit = null
  axisHit = null
  const ref = picking || snapHit ? null : axisRef()
  if (ref) { // lean towards horizontal / vertical without needing Shift
    const dx = (cur.x - ref.x) * view.s, dy = (cur.y - ref.y) * view.s
    if (Math.hypot(dx, dy) > 14) {
      if (Math.abs(dy) < 8) { cur = { x: cur.x, y: ref.y }; axisHit = { ref, axis: 'h' } }
      else if (Math.abs(dx) < 8) { cur = { x: ref.x, y: cur.y }; axisHit = { ref, axis: 'v' } }
    }
  }
  infer = []
  if (tool === 'arc' && apts.length === 2) arcFollow(raw)
  if (picking) touched = []
  else if (snapHit?.ln) inferOnLine(snapHit.ln, axisRef())
  else if (!snapHit) {
    const r0 = axisRef()
    if (!r0) refEdges = []; else for (const e of [guideAt(r0), edgeAt(r0), guideAt(raw), edgeAt(raw)]) if (e && !refEdges.some((f) => f[0] === e[0] && f[1] === e[1])) refEdges = [...refEdges.slice(-3), e]
    inferCur(ref)
  }
  if (snapHit && (POINT_SNAPS.includes(snapHit.l) || snapHit.l === 'intersect')) { const q = snapHit.p; if (!touched.some((t) => dist(t, q) < 1e-6)) touched = [...touched.slice(-5), q] }
  hover = picking && !(tool === 'offset' && offsetIdx >= 0) && !(tool === 'fillet' && !shift) ? pick(raw, tool === 'fillet' ? 'rect' : undefined) : -1
  tapeHover = tool === 'tape' && !start && !(snapHit && POINT_SNAPS.includes(snapHit.l)) ? edgeAt(raw) : null
  if (erasing) markErase(raw)
  if (!picking) updateDwell(raw)
  $('coord').textContent = `${fmt(cur.x)}, ${fmt(cur.y)} ${unit}`
  draw()
})
// PointerEvent.detail is always 0, so count quick repeated presses ourselves
let clicks = 0, lastDown = { t: 0, x: 0, y: 0 }
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId)
  const m = mouse(e)
  const now = performance.now()
  clicks = now - lastDown.t < 450 && Math.hypot(m.x - lastDown.x, m.y - lastDown.y) < 8 ? clicks + 1 : 1
  lastDown = { t: now, x: m.x, y: m.y }
  const p = { x: wx(m.x), y: wy(m.y) }
  if (e.button === 1 || spaceDown) { panning = m; return }
  if (e.button === 2) {
    if (isPen() && penNodes.length > 1) { finishPen(false); return }
    if (busy() || marquee || pending) { cancel(); refresh(); return } // right-click still cancels a drawing in progress
    const i = pick(p)
    if (i >= 0 && !selSet.has(i)) { setSel([i]); refresh() }
    contextMenu(e.clientX, e.clientY); return
  }
  if (e.button !== 0) return
  e.preventDefault() // keep focus on the text box when it opens
  if (tool === 'select') {
    const i = pick(p)
    if (i >= 0) {
      if (e.shiftKey && selSet.has(i)) { selSet = new Set([...selSet].filter((j) => j !== i)); sel = [...selSet].pop() ?? -1 } // take out just this one, even from a group
      else setSel(e.shiftKey ? [...selSet, i] : [i])
      refresh()
      if (clicks >= 2) { // double / triple click
        const s = shapes[i]
        if (s.t === 'inst') editDef(s.def)
        else if (s.g && s.g !== openGroup) enterGroup(s.g, i)
        else quickEdit()
      }
      return
    }
    if (!e.shiftKey) { setSel([]); if (openGroup) leaveGroup() }
    marquee = { a: m, b: m, add: e.shiftKey }; refresh(); return
  }
  if (tool === 'place') return commit()
  if (tool === 'pencil') { free = [p]; return }
  if (isPen()) {
    const first = penNodes[0]
    if (penNodes.length > 1 && Math.hypot(sx(first.p.x) - m.x, sy(first.p.y) - m.y) < 9) return finishPen(true)
    if (clicks >= 2 && penNodes.length > 1) return finishPen(false) // double-click ends the path
    penNodes.push({ p: cur }); penDrag = tool === 'pen' // the straight pen ignores dragging
    return refresh()
  }
  if (tool === 'node') {
    const s = shapes[sel]
    if (s && s.t === 'bz') {
      const hit = nodeHit(s, m)
      if (hit) {
        nodeSel = hit.i
        if (clicks === 2 && hit.kind === 'p') { commitEdit(() => (shapes[sel] = toggleSmooth(s, hit.i))); return }
        pushUndo(); nodeDrag = { kind: hit.kind, i: hit.i }
        return refresh()
      }
      const n = nearestOnBz(s, p)
      if (n && n.d * view.s < 10) {
        pushUndo()
        if (e.altKey) { // Alt+drag: bend the line directly, no new point
          segDrag = { seg: n.seg, t: Math.min(0.88, Math.max(0.12, n.t)), base: s.nodes.map((q) => ({ ...q })) }
          nodeSel = -1; return refresh()
        }
        // plain click on the line: put a point right there (snapping to the middle when close), select it, show its handles
        const mid = cubicAt(bzSegs(s)[n.seg], 0.5)
        const t = Math.hypot((mid.x - p.x) * view.s, (mid.y - p.y) * view.s) < 12 ? 0.5 : n.t
        shapes[sel] = insertNode(s, n.seg, t); nodeSel = n.seg + 1; nodeDrag = { kind: 'p', i: nodeSel }
        return refresh()
      }
    }
    const i = pick(p)
    nodeSel = -1
    if (i < 0) { setSel([]); return refresh() }
    const conv = toBz(shapes[i]) // any basic shape becomes an editable path the moment you click it
    if (conv && shapes[i].t !== 'bz') commitEdit(() => (shapes[i] = conv))
    setSel([i]); return refresh()
  }
  if (tool === 'eraser') { erasing = true; markErase(p); return }
  if (isRadial()) {
    if (radialIdx >= 0) return commit()
    const i = Math.max(pick(p, 'circle'), pick(p, 'arc'))
    if (i < 0) return
    radialIdx = i; setSel([i]); return refresh()
  }
  if (tool === 'stext') {
    if (!textCache.length) return toast(tr('typeText'))
    const g = Math.max(0, ...shapes.map((q) => q.g ?? 0)) + 1, at = cur
    const add = textCache.map((q) => ({ ...translate(q, at.x, at.y), g, ...(activeTag === '0' ? {} : { tag: activeTag }) }) as Shape)
    commitEdit(() => shapes.push(...add))
    setSel(add.map((_, k) => shapes.length - add.length + k)); return refresh()
  }
  if (tool === 'bucket') {
    let i = -1
    shapes.forEach((q, k) => { if (fillable(q) && !q.fo && isVisible(q) && !isLocked(q) && (pointInside(q, p) || shapeDist(q, p) < 7 / view.s)) i = k })
    const ring = (q: Pt[]) => q.reduce((a, b, k) => { const c = q[(k + 1) % q.length]; return a + b.x * c.y - c.x * b.y }, 0) / 2 // signed
    const area = (r: { pts: Pt[]; holes?: Pt[][] }) => Math.abs(ring(r.pts)) - (r.holes ?? []).reduce((a, h) => a + Math.abs(ring(h)), 0)
    const same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(a, b) + 1e-9
    const fo = shapes.findIndex((q) => q.fo && q.t === 'pl' && pointInside(q, p))
    if (e.shiftKey) {
      if (fo >= 0) commitEdit(() => shapes.splice(fo, 1)); else if (i >= 0) commitEdit(() => delete shapes[i].fill)
      return
    }
    const face = faceAt(shapes, p) // the enclosed area: lines, arcs and other shapes can cut a shape into parts
    const own = i >= 0 ? faceAt([shapes[i]], p) : null
    if (i >= 0 && (!face || !own || same(area(face), area(own)))) return commitEdit(() => (shapes[i].fill = bucketColor)) // nothing cuts it: fill the shape itself
    if (!face) return toast(tr('notClosed'))
    if (fo >= 0 && same(area(face), area(shapes[fo] as Shape & { t: 'pl' }))) return commitEdit(() => (shapes[fo].fill = bucketColor))
    commitEdit(() => shapes.push(tagged({ t: 'pl', pts: face.pts, closed: true, fill: bucketColor, fo: true, ...(face.holes.length ? { holes: face.holes } : {}) })))
    return
  }
  if (tool === 'fillet') {
    if (filletIdx >= 0) return commit()
    const i = shift ? pick(p, 'rect') : -1 // Shift + a rectangle: all four corners at once
    if (i >= 0) {
      filletIdx = i; fcor = null; setSel([i])
      fcorner = rectEdges(shapes[i] as Rect).map(([a]) => a).sort((a, b) => dist(a, p) - dist(b, p))[0]
      return refresh()
    }
    const c = findCorner(p)
    if (!c) return toast(tr('noCorner'))
    fcor = c; filletIdx = c.sel[0]; setSel(c.sel)
    return refresh()
  }
  if (tool === 'offset') {
    if (offsetIdx >= 0) return commit()
    const i = pick(p)
    if (i < 0 || ['dim', 'text', 'guide', 'image'].includes(shapes[i].t) || ((shapes[i].t === 'pl' || shapes[i].t === 'bz') && !(shapes[i] as { closed: boolean }).closed)) return
    offsetIdx = i; setSel([i]); return refresh()
  }
  if (tool === 'move') {
    if (!start) {
      const h = dimHandle(p)
      if (h) { dimEnd = h.end; moveSet = [h.i]; start = (shapes[h.i] as Dim)[h.end]; return refresh() } // grab a measured end of the selected dimension
      const i = pick(p)
      if (i >= 0 && shapes[i].t === 'dim' && !selSet.has(i)) setSel([i]) // clicking a dimension takes that dimension, not whatever was selected before
      else if (!selSet.size) { if (i < 0) return; setSel([i]) }
      moveSet = [...selSet]; start = snap(p); return refresh()
    }
    return commit()
  }
  if (tool === 'tape') {
    if (tapeEdge) return commit()
    if (!start) {
      tapeRes = null
      if (tapeHover) { tapeEdge = tapeHover; start = nearestOnSeg(p, tapeHover[0], tapeHover[1]) } else start = cur
    } else { tapeRes = [start, lockAxis(start, cur)]; start = null }
    return refresh()
  }
  if (tool === 'arc' || tool === 'arc2' || tool === 'arc3') {
    apts.push(cur)
    if (apts.length === 2 && tool === 'arc') { arcSweep = 0; arcLastAng = Math.atan2(apts[1].y - apts[0].y, apts[1].x - apts[0].x) }
    if (apts.length === 3) commit()
    return refresh()
  }
  if (tool === 'reflect') {
    if (!apts.length) {
      if (!selSet.size) { const i = pick(p); if (i < 0) return toast(tr('selectFirst')); setSel([i]) }
      moveSet = [...selSet]; apts = [cur]; return refresh()
    }
    return commit()
  }
  if (tool === 'rotate' || tool === 'scale') {
    if (!apts.length) {
      if (!selSet.size) { const i = pick(p); if (i < 0) return; setSel([i]) }
      moveSet = [...selSet]
    }
    apts.push(cur)
    if (apts.length === 3) commit()
    return refresh()
  }
  if (tool === 'protractor') {
    if (protRes) protRes = null
    prot.push(cur)
    if (prot.length === 3) { protRes = prot; prot = [] }
    return refresh()
  }
  if (tool === 'dim') {
    if (!start) start = cur
    else if (!dimB) dimB = cur
    else commit()
    return refresh()
  }
  if (tool === 'text') { showTextBox(cur); return }
  if (tool === 'leader') {
    if (!start) { start = cur; return refresh() }
    const tip = start; start = null; showTextBox(cur, tip); return refresh()
  }
  if (!start) { start = cur; typed = ''; return refresh() }
  commit()
})
cv.addEventListener('pointerup', () => {
  panning = null
  if (erasing) { erasing = false; applyErase() }
  if (nodeDrag) { nodeDrag = null; refresh() }
  if (segDrag) { segDrag = null; refresh() }
  penDrag = false
  if (free) finishFree()
  if (marquee) finishMarquee()
})
function finishMarquee() {
  const q = marquee!
  marquee = null
  const x0 = Math.min(q.a.x, q.b.x), x1 = Math.max(q.a.x, q.b.x), y0 = Math.min(q.a.y, q.b.y), y1 = Math.max(q.a.y, q.b.y)
  if (x1 - x0 < 4 && y1 - y0 < 4) { // a plain click with no line under it picks the picture there; dragging still draws a box
    const p = { x: wx(q.a.x), y: wy(q.a.y) }, i = shapes.findLastIndex((s) => s.t === 'image' && isVisible(s) && !isLocked(s) && (!openGroup || s.g === openGroup) && p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h)
    if (i >= 0) setSel(q.add ? [...selSet, i] : [i])
    return refresh()
  }
  const cross = q.b.x < q.a.x // dragging right-to-left selects anything touched
  const w = { x0: wx(x0), x1: wx(x1), y0: wy(y1), y1: wy(y0) }
  const hit = shapes.map((_, i) => i).filter((i) => {
    const s = shapes[i]
    if (!isVisible(s) || isLocked(s) || s.t === 'guide' || (openGroup && s.g !== openGroup)) return false
    const b = bounds([s], [])
    if (!b) return false
    return cross ? !(b.x1 < w.x0 || b.x0 > w.x1 || b.y1 < w.y0 || b.y0 > w.y1) : b.x0 >= w.x0 && b.x1 <= w.x1 && b.y0 >= w.y0 && b.y1 <= w.y1
  })
  setSel([...(q.add ? selSet : []), ...hit]); refresh()
}
document.addEventListener('contextmenu', (e) => e.preventDefault()) // no browser menu on top of ours
cv.addEventListener('wheel', (e) => {
  e.preventDefault()
  const m = mouse(e)
  const s = Math.min(200, Math.max(0.02, view.s * Math.exp(-e.deltaY * 0.0015)))
  const k = s / view.s
  view.ox = m.x - (m.x - view.ox) * k
  view.oy = m.y - (m.y - view.oy) * k
  view.s = s
  draw()
}, { passive: false })

window.addEventListener('keydown', (e) => {
  if (e.key === ' ') spaceDown = true
  ctrl = e.ctrlKey; shift = e.shiftKey
  const inField = (e.target as HTMLElement).matches('input, select, textarea')
  if (inField && e.key !== 'Escape') return
  if (document.querySelector('dialog[open]')) { if (e.ctrlKey && /^[sop]$/i.test(e.key)) e.preventDefault(); return } // the drawing behind a window must not react
  const k = e.key
  if (e.ctrlKey && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
  if (e.ctrlKey && k.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
  if (e.ctrlKey && k.toLowerCase() === 's') { e.preventDefault(); void saveProject(e.shiftKey); return }
  if (e.ctrlKey && k.toLowerCase() === 'o') { e.preventDefault(); chooseFile('open'); return }
  if (e.ctrlKey && k.toLowerCase() === 'p') { e.preventDefault(); shapes.length ? page.open() : toast(tr('nothing')); return }
  if (k === 'Control' || k === 'Shift') { draw(); return }
  if (isPen() && penNodes.length && (k === 'Enter' || (k === 'Escape' && penNodes.length > 1))) { finishPen(false); return }
  if (isPen() && k === 'Backspace' && penNodes.length) { penNodes.pop(); draw(); return }
  if (tool === 'node' && k === 'Delete' && nodeSel >= 0) { deleteNode(); return }
  if (k === 'Escape' && openGroup) { leaveGroup(); return }
  if (k === 'Escape') { if (tool === 'place') { tool = 'select'; placeDef = ''; buildTools() } cancel(); setSel([]); closeMenu(); (document.activeElement as HTMLElement)?.blur(); refresh(); return }
  if (e.ctrlKey && k.toLowerCase() === 'a') { e.preventDefault(); selectAll(); return }
  if (e.ctrlKey && k.toLowerCase() === 'c') { e.preventDefault(); copySel(); return }
  if (e.ctrlKey && k.toLowerCase() === 'v') { e.preventDefault(); paste(); return }
  if (e.ctrlKey && k.toLowerCase() === 'd') { e.preventDefault(); duplicate(); return }
  if (e.ctrlKey && k.toLowerCase() === 'g') { e.preventDefault(); e.shiftKey ? ungroup() : group(); return }
  if (k === 'Delete' && selSet.size && !busy()) { deleteSel(); return }
  if (k === 'Tab' && tool === 'reflect') { e.preventDefault(); if (!apts.length) mirrorVert = !mirrorVert; draw(); return }
  if (k === 'Tab' && tool === 'line' && start) { e.preventDefault(); angMode = !angMode; draw(); return }
  const typing = (busy() || tool === 'poly') && !['dim', 'protractor', 'text', 'leader'].includes(tool) && (tool !== 'tape' || tapeEdge !== null) && (!['rotate', 'scale', 'arc', 'arc2', 'arc3'].includes(tool) || apts.length >= 2) && (tool !== 'reflect' || apts.length >= 1)
  const angField = tool === 'line' && angMode
  const allowed = angField || tool === 'rotate' || tool === 'reflect' || tool === 'arc' ? /^[0-9.-]$/ : tool === 'poly' ? /^[0-9.,s]$/ : /^[0-9.,]$/
  if (typing && allowed.test(k)) { angField ? (typedAng += k) : (typed += k); draw(); return }
  if (typing && k === 'Backspace') { angField ? (typedAng = typedAng.slice(0, -1)) : (typed = typed.slice(0, -1)); draw(); return }
  if (typing && k === 'Enter' && (typed || typedAng)) {
    if (tool === 'poly' && typed.endsWith('s')) { sides = Math.max(3, Math.min(64, parseInt(typed) || sides)); typed = '' }
    else if (busy()) commit()
    refresh(); return
  }
  const t = Object.entries(KEYS).find(([, v]) => v === k.toUpperCase())?.[0] as Tool | undefined
  if (t && !e.ctrlKey) setTool(t)
})
window.addEventListener('keyup', (e) => { if (e.key === ' ') spaceDown = false; ctrl = e.ctrlKey; shift = e.shiftKey; draw() })
window.addEventListener('resize', draw)

$('undo').onclick = undo
$('redo').onclick = redo
$('unit').onchange = (e) => { unit = (e.target as HTMLSelectElement).value; refresh() }
$('lang').onclick = () => { lang = lang === 'th' ? 'en' : 'th'; applyLang() }
$('gs').onclick = () => { gridSnap = !gridSnap; $('gs').setAttribute('aria-pressed', String(gridSnap)); draw() }
$('fc').onclick = () => { fromCenter = !fromCenter; $('fc').setAttribute('aria-pressed', String(fromCenter)); draw() }
$('theme').onclick = toggleTheme

// resizable side panel
const split = $('split')
split.addEventListener('pointerdown', (e) => {
  split.setPointerCapture(e.pointerId); split.classList.add('drag')
  const move = (ev: PointerEvent) => document.documentElement.style.setProperty('--tray', `${Math.min(560, Math.max(180, window.innerWidth - ev.clientX))}px`)
  const up = () => { split.classList.remove('drag'); split.removeEventListener('pointermove', move); split.removeEventListener('pointerup', up); draw() }
  split.addEventListener('pointermove', move); split.addEventListener('pointerup', up)
})

// ---------- pen / node editing ----------
function finishPen(closed: boolean) {
  const nodes = penNodes
  penNodes = []; penDrag = false
  if (nodes.length < 2) return refresh()
  commitEdit(() => shapes.push(tagged({ t: 'bz', nodes, closed })))
  setSel([shapes.length - 1]); toNodeTool()
}
/** Drop into point editing with the current selection, so a fresh path can be adjusted straight away. */
function toNodeTool() { tool = 'node'; cancel(); nodeSel = -1; buildTools(); refresh() }
function finishFree() {
  const pts = free
  free = null
  if (!pts || pts.length < 3) return refresh()
  const { nodes, closed } = fitFree(pts, 1.5 / view.s, 10 / view.s)
  if (nodes.length < 2) return refresh()
  commitEdit(() => shapes.push(tagged({ t: 'bz', nodes, closed })))
  setSel([shapes.length - 1]); toNodeTool()
}
/** Any basic shape (line, rect, circle, arc...) becomes an editable path and the point editor opens on it. */
function editPoints() {
  const i = sel, s = shapes[i], conv = s && selSet.size === 1 ? toBz(s) : null
  if (!conv) return toast(tr('selectFirst'))
  if (s.t !== 'bz') commitEdit(() => (shapes[i] = conv))
  setSel([i]); toNodeTool()
}
/** Which handle or anchor of the selected path is under the mouse (screen coords)? */
function nodeHit(s: Bz, m: Pt): { kind: 'p' | 'hi' | 'ho'; i: number } | null {
  const near = (p: Pt, r: number) => Math.hypot(sx(p.x) - m.x, sy(p.y) - m.y) < r
  for (let i = 0; i < s.nodes.length; i++) {
    const n = s.nodes[i]
    for (const k of ['hi', 'ho'] as const) {
      const h = n[k]
      if (h && Math.hypot(h.x, h.y) * view.s > 8 && near({ x: n.p.x + h.x, y: n.p.y + h.y }, 8)) return { kind: k, i }
    }
  }
  for (let i = 0; i < s.nodes.length; i++) if (near(s.nodes[i].p, 9)) return { kind: 'p', i }
  return null
}
function dragNode(w: Pt, alt: boolean) {
  const s = shapes[sel]
  if (!nodeDrag || !s || s.t !== 'bz') return
  const nodes = s.nodes.map((n) => ({ ...n })), n = nodes[nodeDrag.i]
  if (nodeDrag.kind === 'p') n.p = w
  else {
    const k = nodeDrag.kind, o = k === 'ho' ? 'hi' : 'ho'
    const off = { x: w.x - n.p.x, y: w.y - n.p.y }
    n[k] = off
    if (alt) n.sm = false
    else if (n.sm) { // keep the other handle in line, with its own length
      const len = n[o] ? Math.hypot(n[o]!.x, n[o]!.y) : Math.hypot(off.x, off.y), L = Math.hypot(off.x, off.y) || 1
      n[o] = { x: (-off.x / L) * len, y: (-off.y / L) * len }
    }
  }
  shapes[sel] = { ...s, nodes }
}
/** Pull the point under the mouse towards w by moving both handles of that segment (Illustrator-style segment drag). */
function bendSegment(w: Pt) {
  const s = shapes[sel]
  if (!segDrag || !s || s.t !== 'bz') return
  const { seg, t, base } = segDrag, N = base.length
  const nodes = base.map((n) => ({ ...n }))
  const a = nodes[seg], b = nodes[(seg + 1) % N]
  const at = cubicAt([a.p, { x: a.p.x + (a.ho?.x ?? 0), y: a.p.y + (a.ho?.y ?? 0) }, { x: b.p.x + (b.hi?.x ?? 0), y: b.p.y + (b.hi?.y ?? 0) }, b.p], t)
  const k = 1 / (3 * t * (1 - t)), d = { x: (w.x - at.x) * k, y: (w.y - at.y) * k }
  a.ho = { x: (a.ho?.x ?? 0) + d.x, y: (a.ho?.y ?? 0) + d.y }
  b.hi = { x: (b.hi?.x ?? 0) + d.x, y: (b.hi?.y ?? 0) + d.y }
  const mirror = (from: Pt, other?: Pt): Pt => { const L = Math.hypot(from.x, from.y) || 1, len = other ? Math.hypot(other.x, other.y) : L; return { x: (-from.x / L) * len, y: (-from.y / L) * len } }
  if (a.sm && a.hi) a.hi = mirror(a.ho, a.hi)
  if (b.sm && b.ho) b.ho = mirror(b.hi, b.ho)
  shapes[sel] = { ...s, nodes }
}
function deleteNode() {
  const s = shapes[sel]
  if (!s || s.t !== 'bz' || nodeSel < 0) return
  const i = sel, k = nodeSel
  if (s.nodes.length <= 2) { commitEdit(() => shapes.splice(i, 1)); setSel([]); nodeSel = -1; return refresh() }
  commitEdit(() => { const nodes = s.nodes.filter((_, j) => j !== k); shapes[i] = { ...s, nodes, closed: s.closed && nodes.length > 2 } })
  nodeSel = -1; refresh()
}
function toPath() {
  const ix = [...selSet], conv = ix.map((i) => toBz(shapes[i]))
  if (!ix.some((i, k) => conv[k] && shapes[i].t !== 'bz')) return toast(tr('selectFirst'))
  commitEdit(() => ix.forEach((i, k) => { const c = conv[k]; if (c) shapes[i] = c }))
}
const fillable = (q: Shape) => q.t === 'rect' || q.t === 'circle' || q.t === 'poly' || (q.t === 'pl' && q.closed) || (q.t === 'bz' && q.closed)

// ---------- group editing, quick size edit ----------
function enterGroup(g: number, i: number) {
  openGroup = g; setSel([i])
  $('editname').textContent = tr('editingGroup'); $('editbar').hidden = false
  refresh()
}
function leaveGroup() {
  openGroup = 0; setSel([]); $('editbar').hidden = true; refresh()
}
/** Double/triple click: jump to the size field of the picked shape (length, diameter, width...) ready to overtype. */
function quickEdit() {
  const s = shapes[sel]
  if (!s) return
  if (s.t === 'pl' || s.t === 'bz') return editPoints() // no size fields: edit its points instead
  tray.open('info'); refresh()
  const inp = props.querySelector<HTMLInputElement>('input[data-f]:not([type="color"])')
  inp?.focus(); inp?.select()
}

// ---------- auto-save and recovery ----------
const docShapes = () => (editCtx ? editCtx.saved : shapes)
/** Components as they would be if the one being edited were finished now. */
const docDefs = () => (editCtx ? { ...defs, [editCtx.id]: { ...defs[editCtx.id], shapes: compShapes() } } : defs)
const snapshotProject = () => toProject(docShapes(), unit, laser, docDefs())
let cleanData = '' // what the last saved / opened / new document looked like
let lastWritten = ''
let asTimer = 0
let recoveryPending = true // never overwrite a recoverable autosave before the user has decided
const markClean = (persist = true) => { // persist: remember this as "the last saved version" for crash recovery
  cleanData = snapshotProject(); lastWritten = ''
  if (persist) kvSet('saved', { ts: Date.now(), n: docShapes().length, data: cleanData }).catch(() => {})
}
function scheduleAutosave() { clearTimeout(asTimer); asTimer = window.setTimeout(() => void autosave(), 1500) }
let savedAt = 0 // time of the last autosave, 0 = none or failed
async function autosave() {
  if (recoveryPending) return
  const data = snapshotProject()
  if (data === lastWritten) return
  lastWritten = data
  try {
    await kvSet('autosave', { ts: Date.now(), dirty: data !== cleanData, n: docShapes().length, data })
    savedAt = Date.now()
  } catch { savedAt = 0 }
  showSavedAt()
}
function showSavedAt() { $('asv').textContent = savedAt ? `${tr('autosaved')} ${when(savedAt, true)}` : '' }
function applyProjectOpen(p: Project) {
  endEdit()
  Object.assign(images, p.images)
  for (const k of Object.keys(defs)) delete defs[k]
  tags.splice(0, tags.length, ...p.tags); activeTag = tags[0].id
  Object.assign(defs, p.defs)
  laser = { ...defaultLaser(), ...p.laser }
  if (UNIT[p.unit]) { unit = p.unit; $<HTMLSelectElement>('unit').value = unit }
  cancel(); undoStack.length = 0; redoStack.length = 0; shapes = p.shapes; setSel([]); refresh(); zoomExtents()
}
async function offerRecovery() {
  let rec: { ts: number; dirty: boolean; n: number; data: string } | undefined
  try { rec = await kvGet('autosave') } catch { recoveryPending = false; markClean(); return }
  if (!rec?.dirty || !rec.n) { recoveryPending = false; markClean(); return }
  // the app did not close normally: offer the edited version, or the file as it was last saved
  let sv: { ts: number; n: number; data: string } | undefined
  try { sv = await kvGet('saved') } catch { /* none */ }
  const hasSaved = !!sv?.n
  const dlg = $<HTMLDialogElement>('recd')
  dlg.oncancel = (e) => e.preventDefault() // Esc must not silently throw the work away
  $('recMsg').textContent = lang === 'th'
    ? `โปรแกรมถูกปิดก่อนบันทึก พบงานที่ค้างไว้เมื่อ ${when(rec.ts)} (${rec.n} รูป)`
    : `Found unsaved work from ${when(rec.ts)} (${rec.n} objects): the app closed before it was saved.`
  if (hasSaved) $('recMsg').textContent += lang === 'th' ? ` · ฉบับที่บันทึกไว้เมื่อ ${when(sv!.ts)} (${sv!.n} รูป) ยังอยู่` : ` · The last saved version from ${when(sv!.ts)} (${sv!.n} objects) is still available.`
  const recSaved = $('recSaved'); recSaved.hidden = !hasSaved
  $('recGo').onclick = () => { dlg.close(); recoveryPending = false; try { applyProjectOpen(parseProject(rec!.data)) } catch { toast(tr('badFile')) } } // stays "unsaved": closing will ask to save
  recSaved.onclick = () => { dlg.close(); recoveryPending = false; try { applyProjectOpen(parseProject(sv!.data)); markClean() } catch { toast(tr('badFile')) } }
  $('recDiscard').onclick = () => { dlg.close(); recoveryPending = false; markClean(); void kvSet('autosave', { ts: Date.now(), dirty: false, n: 0, data: '' }) }
  dlg.showModal()
}
window.addEventListener('pagehide', () => void autosave())

// ---------- closing: ask to save; only a crash leaves work to recover ----------
const isDirty = () => snapshotProject() !== cleanData
async function askClose(): Promise<boolean> { // true = go ahead and close
  if (recoveryPending) return true // an unanswered recovery offer must survive
  const exit = async () => { clearTimeout(asTimer); try { await kvSet('autosave', { ts: Date.now(), dirty: false, n: 0, data: '' }) } catch { /* ignore */ } return true }
  return (await okToReplace()) ? exit() : false
}
/** Unsaved changes: ask what to do with them. true = go ahead. */
async function okToReplace(): Promise<boolean> {
  if (!isDirty()) return true
  const dlg = $<HTMLDialogElement>('closd')
  if (dlg.open) return false
  const choice = await new Promise<'save' | 'no' | 'cancel'>((res) => {
    $('closeYes').onclick = () => res('save'); $('closeNo').onclick = () => res('no'); $('closeCancel').onclick = () => res('cancel')
    dlg.oncancel = (e) => { e.preventDefault(); res('cancel') }
    dlg.showModal()
  })
  dlg.close()
  if (choice === 'cancel') return false
  if (choice === 'save') { await saveProject(); if (isDirty()) return false } // save dialog cancelled: stay
  return true
}
if ('__TAURI_INTERNALS__' in window) {
  const win = getCurrentWindow()
  void win.onCloseRequested(async (ev) => { ev.preventDefault(); if (send.busy()) return toast(send.busyText()); if (await askClose()) await win.destroy() })
} else window.addEventListener('beforeunload', (e) => { if (isDirty()) e.preventDefault() })

// ---------- split at crossings ----------
function splitSel() {
  const ix = new Set(selSet)
  if (!ix.size) return toast(tr('selectFirst'))
  let changed = false
  const out: Shape[] = []
  shapes.forEach((s, i) => {
    const r = ix.has(i) ? splitShape(shapes, i) : null
    if (r) changed = true
    out.push(...(r ?? [s]))
  })
  if (!changed) return toast(tr('splitNone'))
  commitEdit(() => (shapes = out)); setSel([]); refresh()
}

// ---------- flip / mirror ----------
/** Mirror the selection about the centre of its own box. Copy = keep the original and add a mirrored copy. */
function flipSel(axis: 'h' | 'v', copy = false) {
  const ix = [...selSet]
  if (!ix.length) return toast(tr('selectFirst'))
  const b = bounds(ix.map((i) => shapes[i]), [])
  if (!b) return
  const c = axis === 'h' ? (b.x0 + b.x1) / 2 : (b.y0 + b.y1) / 2
  const out = ix.map((i) => flipShape(shapes[i], axis, c))
  if (copy) {
    const add = cloneGroups(out)
    commitEdit(() => shapes.push(...add))
    setSel(add.map((_, k) => shapes.length - add.length + k))
  } else commitEdit(() => ix.forEach((i, k) => (shapes[i] = out[k])))
  refresh()
}

// ---------- copy / paste ----------
let clipboard: Shape[] = []
/** Copies of grouped shapes get a fresh group id, so the copy is its own group. */
function cloneGroups(list: Shape[]): Shape[] {
  const map = new Map<number, number>()
  let g = Math.max(0, ...shapes.map((q) => q.g ?? 0))
  return list.map((q) => {
    if (!q.g) return q
    if (!map.has(q.g)) map.set(q.g, ++g)
    return { ...q, g: map.get(q.g) }
  })
}
function copySel() {
  if (!selSet.size) return toast(tr('selectFirst'))
  clipboard = [...selSet].map((i) => JSON.parse(JSON.stringify(shapes[i])) as Shape)
}
function pasteAt(dx: number, dy: number, intoActive = false) {
  if (!clipboard.length) return
  const add = cloneGroups(clipboard.map((q) => translate(q, dx, dy))).map((q) => { // Ctrl+V: whatever layer it was copied from, it lands in the active one
    if (!intoActive || q.t === 'guide') return q
    const c = { ...q }
    if (activeTag === '0') delete c.tag; else c.tag = activeTag
    return c
  })
  commitEdit(() => shapes.push(...add)) // component copies keep pointing at the same definition
  setSel(add.map((_, k) => shapes.length - add.length + k)); refresh()
}
function paste() { const b = bounds(clipboard, []); if (b) pasteAt(cur.x - b.x0, cur.y - b.y0, true) }
function duplicate() { copySel(); if (clipboard.length) pasteAt(10, 10) }

// ---------- selection, groups, components ----------
function selectAll() { setSel(shapes.map((_, i) => i).filter((i) => isVisible(shapes[i]) && !isLocked(shapes[i]) && shapes[i].t !== 'guide')); refresh() }
function group() {
  if (selSet.size < 2) return toast(tr('selectFirst'))
  const g = Math.max(0, ...shapes.map((s) => s.g ?? 0)) + 1, ix = [...selSet]
  commitEdit(() => ix.forEach((i) => (shapes[i].g = g)))
}
function ungroup() {
  if (!selSet.size) return toast(tr('selectFirst'))
  const ix = [...selSet]
  commitEdit(() => ix.forEach((i) => delete shapes[i].g))
}
function makeComponent() {
  const items = [...selSet].map((i) => shapes[i]).filter((s) => s.t !== 'guide' && s.t !== 'image')
  const b = bounds(items)
  if (!b) return toast(tr('selectFirst'))
  const id = uid(), keep = new Set(selSet)
  commitEdit(() => {
    defs[id] = { name: `${tr('component')} ${Object.keys(defs).length + 1}`, shapes: items.map((s) => ({ ...translate(s, -b.x0, -b.y0), g: undefined })) }
    shapes = shapes.filter((_, i) => !keep.has(i))
    shapes.push(tagged({ t: 'inst', def: id, x: b.x0, y: b.y0 }))
  })
  setSel([shapes.length - 1]); refresh()
}
function explode() {
  if (!selSet.size) return toast(tr('selectFirst'))
  const keep = new Set(selSet)
  commitEdit(() => {
    const out: Shape[] = []
    shapes.forEach((s, i) => { if (!keep.has(i)) out.push(s); else if (s.t === 'inst') out.push(...expandInst(s)); else out.push({ ...s, g: undefined }) })
    shapes = out
  })
  setSel([]); refresh()
}
function startPlace(id: string) { cancel(); setSel([]); tool = 'place'; placeDef = id; buildTools(); refresh() }
function editDef(id: string) {
  if (editCtx || !defs[id]) return
  cancel()
  editCtx = { id, saved: shapes, before: snapshot(), undo: [...undoStack], redo: [...redoStack] }
  shapes = JSON.parse(JSON.stringify(defs[id].shapes)) as Shape[]
  undoStack.length = 0; redoStack.length = 0; setSel([])
  $('editname').textContent = `${tr('editing')}: ${defs[id].name}`; $('editbar').hidden = false
  refresh()
}
const compShapes = () => shapes.filter((s) => s.t !== 'guide' && s.t !== 'image')
function doneEdit() {
  if (openGroup) return leaveGroup()
  if (!editCtx) return
  const was = JSON.stringify((JSON.parse(editCtx.before) as { defs: typeof defs }).defs[editCtx.id]?.shapes)
  if (!defs[editCtx.id]) defs[editCtx.id] = { name: tr('component'), shapes: [] }
  defs[editCtx.id].shapes = compShapes()
  const changed = JSON.stringify(defs[editCtx.id].shapes) !== was, before = editCtx.before
  shapes = editCtx.saved
  undoStack.splice(0, undoStack.length, ...editCtx.undo); redoStack.splice(0, redoStack.length, ...editCtx.redo)
  if (changed) pushUndo(before)
  editCtx = null; $('editbar').hidden = true; setSel([]); refresh()
}
$('editdone').onclick = doneEdit

// ---------- tray panels ----------
const IC = {
  eye: '<path d="M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z"/><circle cx="10" cy="10" r="2.2"/>',
  eyeOff: '<path d="M3 3l14 14M8.2 5.2A8 8 0 0110 5c5 0 8 5 8 5a14 14 0 01-2.4 2.9M5.4 6.6C3.4 8 2 10 2 10s3 5 8 5a8 8 0 003-.6"/>',
  lock: '<rect x="4.5" y="9" width="11" height="8" rx="1.5"/><path d="M7 9V6.5a3 3 0 016 0V9"/>',
  unlock: '<rect x="4.5" y="9" width="11" height="8" rx="1.5"/><path d="M7 9V6.5a3 3 0 015.6-1.5"/>',
}
const ico = (k: keyof typeof IC) => `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg>`
const COLN = { en: ['Auto', 'Red', 'Yellow', 'Green', 'Cyan', 'Blue', 'Magenta'], th: ['อัตโนมัติ', 'แดง', 'เหลือง', 'เขียว', 'ฟ้า', 'น้ำเงิน', 'ม่วงแดง'] }
function renderTags(b: HTMLElement) {
  b.innerHTML = tags.map((t) => `<div class="tagrow" data-t="${esc(t.id)}">
    <div class="row"><input type="radio" name="activeTag" data-a="act" title="${tr('activeTag')}"${t.id === activeTag ? ' checked' : ''}>
      <input data-a="name" value="${esc(t.name)}">
      ${tags.length > 1 ? '<button class="btn" data-a="del" title="×">×</button>' : ''}</div>
    <div class="row sub"><button class="btn" data-a="eye" title="${tr('visible')}" aria-pressed="${t.visible}">${ico(t.visible ? 'eye' : 'eyeOff')}</button>
      <button class="btn" data-a="lock" title="${tr('locked')}" aria-pressed="${t.locked}">${ico(t.locked ? 'lock' : 'unlock')}</button>
      <span class="sw" style="background:${ACI[t.color] || 'transparent'}"></span>
      <select data-a="col" aria-label="colour">${COLN[lang].map((n, i) => `<option value="${i}"${i === t.color ? ' selected' : ''}>${n}</option>`).join('')}</select></div></div>`).join('')
    + `<button class="btn" data-a="add" style="border-color:var(--line)">+ ${tr('addTag')}</button>`
  const row = (el: Element) => tags.find((t) => t.id === (el.closest('[data-t]') as HTMLElement | null)?.dataset.t)
  b.onclick = (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')
    if (!el) return
    const t = row(el), a = el.dataset.a
    if (a === 'add') tags.push({ id: uid(), name: `${tr('tagL')} ${tags.length}`, color: 0, visible: true, locked: false })
    else if (!t) return
    else if (a === 'act') activeTag = t.id
    else if (a === 'eye') t.visible = !t.visible
    else if (a === 'lock') t.locked = !t.locked
    else if (a === 'del') {
      if (tags.length < 2) return // one layer always stays; its shapes fall back to the first remaining one
      commitEdit(() => { shapes.forEach((s) => { if (s.tag === t.id) delete s.tag }); tags.splice(tags.indexOf(t), 1) })
      if (!tags.some((q) => q.id === activeTag)) activeTag = tags[0].id
    } else return
    refresh()
  }
  b.onchange = (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement, t = row(el)
    if (!t) return
    if (el.dataset.a === 'col') t.color = +el.value
    else if (el.dataset.a === 'name' && el.value.trim()) t.name = el.value.trim()
    else return
    refresh()
  }
}
function renderComps(b: HTMLElement) {
  const all = [...docShapes(), ...(editCtx ? shapes : []), ...Object.values(defs).flatMap((d) => d.shapes)] // copies inside other components count too
  const count = (id: string) => all.filter((s) => s.t === 'inst' && s.def === id).length
  b.innerHTML = `<div class="btnrow"><button class="btn" data-a="make">${tr('makeComp')}</button><button class="btn" data-a="group">${tr('group')}</button><button class="btn" data-a="ungroup">${tr('ungroup')}</button><button class="btn" data-a="explode">${tr('explode')}</button></div>`
    + (Object.keys(defs).length ? Object.entries(defs).map(([id, d]) => `<div class="row" data-d="${esc(id)}"><input data-a="rename" value="${esc(d.name)}"><span class="cnt">×${count(id)}</span><button class="btn" data-a="ins">${tr('insert')}</button><button class="btn" data-a="edit">${tr('editComp')}</button><button class="btn" data-a="del" title="×"${count(id) ? ' disabled' : ''}>×</button></div>`).join('')
      : `<p class="note">${tr('noComps')}</p>`)
  b.onclick = (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')
    if (!el) return
    const id = (el.closest('[data-d]') as HTMLElement | null)?.dataset.d ?? '', a = el.dataset.a
    if (a === 'make') makeComponent()
    else if (a === 'group') group()
    else if (a === 'ungroup') ungroup()
    else if (a === 'explode') explode()
    else if (a === 'ins') startPlace(id)
    else if (a === 'edit') editDef(id)
    else if (a === 'del') { if (count(id) || editCtx?.id === id) return toast(tr('compUsed')); commitEdit(() => { delete defs[id] }) }
  }
  b.onchange = (e) => {
    const el = e.target as HTMLInputElement, id = (el.closest('[data-d]') as HTMLElement | null)?.dataset.d
    if (id && el.dataset.a === 'rename' && el.value.trim()) { defs[id].name = el.value.trim(); refresh() }
  }
}
function setPreset(name: string, color: number) {
  let t = tags.find((q) => q.name === name)
  if (!t) { t = { id: uid(), name, color, visible: true, locked: false }; tags.push(t) }
  const id = t.id, ix = [...selSet]
  if (ix.length) commitEdit(() => ix.forEach((i) => (shapes[i].tag = id)))
  activeTag = id; refresh()
}
// materials: the maker's table plus the user's own (saved in the browser database)
let userMats: Mat[] = []
let matSel = '', matRow = 0
void kvGet<Mat[]>('userMaterials').then((l) => { if (l) userMats = l }).catch(() => {})
const allMats = () => [...MATERIALS, ...userMats]
/** The chosen material's numbers for cutting (the chosen thickness row) or engraving; null when the maker gives none. */
function matOp(cut: boolean) {
  const m = allMats().find((q) => q.name === matSel), c = m?.cut[matRow] ?? m?.cut[0], e = m?.engrave
  return cut ? (c ? { power: c[2], speed: c[1], passes: c[3] } : null) : e ? { power: e[1], speed: e[0], passes: 1 } : null
}
/** Every layer takes the material's numbers for what it does. Runs when the material or thickness changes. */
function applyMaterial() {
  for (const t of tags) { const o = matOp(isCut(t)); if (o) t.op = { ...t.op, ...o } }
  const e = allMats().find((q) => q.name === matSel)?.engrave
  if (e) laser.fillGap = e[2]
}
// SVG export with a layer pick: the machine\'s own screen takes one SVG at a time, so cut and engrave can leave as separate files.
// Every file uses the whole drawing's frame, so the files line up on the bed.
const svgD = document.createElement('dialog')
svgD.className = 'dlg'
document.body.appendChild(svgD)
function openSvg() {
  const l = outShapes(), used = tags.filter((t) => l.some((q) => tagOf(q) === t))
  if (!used.length) return toast(tr('nothing'))
  svgD.innerHTML = `<h2>${tr('exSvg')}</h2><p class="note">${tr('svgPick')}</p>
    ${used.map((t) => `<label class="chk"><input type="checkbox" data-t="${esc(t.id)}" checked><span><span class="sw" style="background:${ACI[t.color] || 'var(--ink)'}"></span> ${esc(t.name)}</span></label>`).join('')}
    <div class="dlgbtns"><button class="btn" data-a="close">${tr('cancelL')}</button><button class="btn primary" data-a="go">${tr('exSvg')}</button></div>`
  svgD.showModal()
}
svgD.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
  if (a === 'close') svgD.close()
  if (a !== 'go') return
  const on = [...svgD.querySelectorAll<HTMLInputElement>('[data-t]:checked')].map((i) => i.dataset.t), l = outShapes().filter((q) => on.includes(tagOf(q).id))
  if (!l.length) return toast(tr('nothing'))
  const one = on.length === 1 ? tags.find((t) => t.id === on[0])?.name.replace(/[^\w฀-๿-]+/g, '_') : ''
  svgD.close()
  exportText(toSvg(l, label, outColor() ?? undefined, bounds(shapes.filter((q) => !(q.t === 'rect' && q.sheet)))), one ? `drawing-${one}.svg` : 'drawing.svg', 'image/svg+xml')
})
const send = initSend({ lang: () => lang, toast, esc })
const jobName = () => fileHandle?.name.replace(/\.[^.]*$/, '') ?? 'drawing'
// ---------- laser job window (slicer style): material, layers, preview, time, then export ----------
const jobD = document.createElement('dialog')
jobD.className = 'dlg wide job'
document.body.appendChild(jobD)
/** Which part a shape belongs to on the bed: each component copy, each group, the material sheet, or all loose shapes together. */
const pieceKey = (s: Shape) => s.t === 'guide' || (s.t === 'image' && !s.eng) ? '' : s.t === 'rect' && s.sheet ? 'sheet' : s.t === 'inst' ? `i:${s.def}:${s.x}:${s.y}` : s.g != null ? 'g' + s.g : 'loose'
/** The drawing as laid out on the bed: each part shifted by its job offset. The drawing itself is never changed. */
/** Extent of what the laser works on: engraved pictures count, underlays do not. */
const jobBounds = (l: Shape[]) => bounds(l.filter((s) => s.t !== 'image' || s.eng), ['guide', 'dim', 'text'])
const hasPic = (k: string) => shapes.some((s) => s.t === 'image' && s.eng && pieceKey(s) === k)
const pieceCentre = (k: string): Pt => { const b = jobBounds(flat(shapes.filter((s) => pieceKey(s) === k))); return b ? { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 } : { x: 0, y: 0 } }
const jobPlaced = () => {
  const cs = new Map<string, Pt>()
  return shapes.map((s) => {
    const k = pieceKey(s), o = laser.layout?.[k]
    if (!o) return s
    if (o.r && hasPic(k)) return translate(s, o.x, o.y) // pictures cannot turn, so what lies with them stays put too
    if (o.r && !cs.has(k)) cs.set(k, pieceCentre(k))
    return translate(o.r ? rotateShape(s, cs.get(k)!, (o.r * Math.PI) / 180) : s, o.x, o.y)
  })
}
/** Turn the picked part by `deg` about its centre (the sheet never turns). */
function jobTurn(deg: number, abs = false) {
  if (!jobSel || jobSel === 'sheet') return
  if (hasPic(jobSel)) return toast(tr('picTurn'))
  const o = ((laser.layout ??= {})[jobSel] ??= { x: 0, y: 0 })
  o.r = ((((abs ? deg : (o.r ?? 0) + deg) % 360) + 360) % 360)
  const b = jobPieces().find((q) => q.k === jobSel)?.b, bed = bedBox() // a turn that pokes past the bed edge slides back in
  if (b) {
    o.x += b.x0 < bed.x0 ? bed.x0 - b.x0 : b.x1 > bed.x1 ? bed.x1 - b.x1 : 0
    o.y += b.y0 < bed.y0 ? bed.y0 - b.y0 : b.y1 > bed.y1 ? bed.y1 - b.y1 : 0
  }
  renderJob()
}
const jobSheet = () => jobPlaced().find((q): q is Rect => q.t === 'rect' && !!q.sheet)
const jobJoined = () => joinLoops(flat(jobPlaced()).filter((q) => !(q.t === 'rect' && q.sheet)), laser)
const jobShapes = () => hatchFills(kerfApply(jobJoined(), laser), laser.fillGap).filter((q) => paths(q).length)
const jobPics = () => jobPlaced().filter((s): s is Img => s.t === 'image' && !!s.eng && isVisible(s))
/** What the job needs of each picture; wait / big = some are not ready or too detailed. */
function jobRaster() {
  setLineGap(laser.fillGap)
  const l = jobPics(), b = l.map((s) => burnOf(s)), pics: Pic[] = []
  l.forEach((s, i) => { const q = b[i]; if (q && q !== 'big') pics.push({ x: s.x, y: s.y, w: s.w, h: s.h, cols: q.cols, rows: q.rows, map: q.map, tag: s.tag }) })
  return { l, pics, wait: b.includes(null), big: b.includes('big') }
}
const jobCode = (write: boolean) => { const r = jobRaster(); return { ...r, g: toGcode(jobShapes(), laser.smax, { x: laser.bx!, y: laser.by! }, airOf(), r.pics, laser.bedW, write) } }
type Piece = { k: string; b: Box; sheet: boolean }
function jobPieces(): Piece[] {
  const by = new Map<string, Shape[]>(), placed = jobPlaced()
  shapes.forEach((s, i) => { const k = pieceKey(s); if (k && isVisible(s)) by.set(k, [...(by.get(k) ?? []), placed[i]]) }) // key from the drawn shape, not the shifted one
  return [...by].flatMap(([k, l]) => { const b = jobBounds(flat(l)); return b ? [{ k, b, sheet: k === 'sheet' }] : [] })
}
const bedBox = (): Box => ({ x0: laser.bx!, y0: laser.by!, x1: laser.bx! + laser.bedW, y1: laser.by! + laser.bedH })
const outside = (b: Box, o: Box) => b.x0 < o.x0 - 1e-6 || b.y0 < o.y0 - 1e-6 || b.x1 > o.x1 + 1e-6 || b.y1 > o.y1 + 1e-6
/** Start over: parts back where they are drawn, bed (0,0) at the sheet's corner or else the lower-left of the work. */
function bedHere() { laser.layout = {}; const s = jobSheet(), b = jobBounds([...jobShapes(), ...jobPics()]); laser.bx = s?.x ?? b?.x0 ?? 0; laser.by = s?.y ?? b?.y0 ?? 0 }
let jobV: View = { ox: 0, oy: 0, s: 1 }, jobSel = '', jobDrag: { k: string; at: Pt } | null = null
function openJob() {
  if (!jobShapes().length && !jobPics().length) return toast(tr('nothing'))
  if (laser.bx == null || laser.by == null) bedHere()
  jobSel = ''; renderJob(); jobD.showModal()
}
/** Canvas only: bed with a 10 mm grid, the toolpaths, the sheet, and a box round the picked part (red when it is off the bed). */
function drawJob() {
  const c = jobD.querySelector<HTMLCanvasElement>('#jobcv')
  if (!c) return
  const k = c.getContext('2d')!, v = jobV, bed = bedBox(), X = (x: number) => v.ox + x * v.s, Y = (y: number) => v.oy - y * v.s
  k.fillStyle = col.paper; k.fillRect(0, 0, c.width, c.height)
  k.lineWidth = 1
  for (let d = 0; d <= Math.max(laser.bedW, laser.bedH); d += 10) {
    k.strokeStyle = col['ink-2']; k.globalAlpha = d % 50 ? 0.12 : 0.3; k.beginPath()
    if (d <= laser.bedW) { k.moveTo(X(bed.x0 + d), Y(bed.y0)); k.lineTo(X(bed.x0 + d), Y(bed.y1)) }
    if (d <= laser.bedH) { k.moveTo(X(bed.x0), Y(bed.y0 + d)); k.lineTo(X(bed.x1), Y(bed.y0 + d)) }
    k.stroke()
  }
  k.globalAlpha = 1; k.strokeStyle = col.ink; k.lineWidth = 1.5; k.strokeRect(X(bed.x0), Y(bed.y1), laser.bedW * v.s, laser.bedH * v.s)
  const hc = MACHINE.honeycomb; k.lineWidth = 1; k.setLineDash([6, 4]); k.strokeRect(X(bed.x0), Y(bed.y0 + Math.min(hc, laser.bedH)), Math.min(hc, laser.bedW) * v.s, Math.min(hc, laser.bedH) * v.s); k.setLineDash([]) // ponytail: honeycomb assumed flush with the front-left corner; the maker doesn't say where it sits
  k.fillStyle = col['ink-2']; k.font = `11px ${FONT}`; k.fillText('0,0', X(bed.x0) + 3, Y(bed.y0) - 4); k.fillText(`${laser.bedW} × ${laser.bedH} mm`, X(bed.x0) + 3, Y(bed.y1) + 13)
  const sheet = jobSheet()
  if (sheet) drawShape(k, { ...sheet, sheet: false }, v, { color: col['ink-2'], w: 1, dash: [6, 4], label, exact: true })
  for (const q of [...jobPics().filter((p) => !isCut(tagOf(p))), ...jobShapes()]) { const t = tagOf(q); if (!t.op?.skip) drawShape(k, q, v, { color: ACI[t.color] || col.ink, w: 1, label, exact: true }) }
  if (jobTestOpen) { // where the test grid lands (it ignores the drawing)
    const T = jobTest(), s = T.size
    k.strokeStyle = col.accent; k.lineWidth = 1; k.setLineDash([3, 2])
    for (let r = 0; r < T.rows; r++) for (let c = 0; c < T.cols; c++) k.strokeRect(X(bed.x0 + T.x + c * s * 1.5), Y(bed.y0 + T.y + r * s * 1.5 + s), s * v.s, s * v.s)
    k.setLineDash([]); k.beginPath(); k.moveTo(X(bed.x0 + T.x - 3), Y(bed.y0 + T.y)); k.lineTo(X(bed.x0 + T.x - 3), Y(bed.y0 + T.y + s)); k.stroke()
  }
  for (const p of jobPieces()) {
    const off = !p.sheet && outside(p.b, bed), picked = p.k === jobSel
    if (!off && !picked) continue
    k.strokeStyle = off ? '#e03131' : col.accent; k.lineWidth = 1.5; k.setLineDash(picked ? [] : [4, 3])
    k.strokeRect(X(p.b.x0) - 3, Y(p.b.y1) - 3, (p.b.x1 - p.b.x0) * v.s + 6, (p.b.y1 - p.b.y0) * v.s + 6); k.setLineDash([])
    if (picked) { k.fillStyle = k.strokeStyle; k.fillText(`${fmt(p.b.x1 - p.b.x0)} × ${fmt(p.b.y1 - p.b.y0)} ${unit} @ ${fmt(p.b.x0 - bed.x0)}, ${fmt(p.b.y0 - bed.y0)}`, X(p.b.x0) - 3, Y(p.b.y1) - 7) }
  }
}
const airOf = () => (laser.air ? { on: laser.airOnCmd, off: laser.airOffCmd } : undefined)
// material test grid: starting ranges are wide on purpose, narrow them after the first test
const testDefaults = (cut: boolean): Test => cut ? { cut, p0: 60, p1: 100, v0: 100, v1: 900, cols: 5, rows: 5, size: 10, passes: 1, x: 10, y: 10 }
  : { cut, p0: 20, p1: 100, v0: 2000, v1: 20000, cols: 5, rows: 5, size: 10, passes: 1, x: 10, y: 10 }
const jobTest = () => (laser.test ??= testDefaults(true))
let jobTestOpen = false
/** Collapsible group for settings that are rarely touched. The header shows the current value, so nothing important is out of sight. */
const folds = new Set<string>()
const fold = (id: string, title: string, now: string, body: string) => `<details class="fold" data-fold="${id}"${folds.has(id) ? ' open' : ''}><summary><span class="ft">${title}</span><span class="fv">${now}</span></summary><div class="fb">${body}</div></details>`
document.addEventListener('toggle', (e) => { // panels are rebuilt on every change: remember what was open
  const d = e.target as HTMLDetailsElement, id = d.dataset?.fold
  if (id && d.isConnected) d.open ? folds.add(id) : folds.delete(id)
}, true)
function testPanel(num: (a: string, v: number, min: number, step?: number) => string) {
  const T = jobTest(), rows = Array.from({ length: T.rows }, (_, i) => T.rows - 1 - i) // top row = fastest, as on the bed
  return `<details class="fold"${jobTestOpen ? ' open' : ''}><summary data-a="testToggle"><span class="ft">${tr('testT')}</span></summary><div class="fb">
    <label>${tr('testMode')}<select data-a="t:cut"><option value="cut"${T.cut ? ' selected' : ''}>${tr('modeCut')}</option><option value="engrave"${T.cut ? '' : ' selected'}>${tr('modeEng')}</option></select></label>
    <div class="row"><span>${tr('testP')}</span>${num('t:p0', T.p0, 1)}<span>–</span>${num('t:p1', T.p1, 1)}</div>
    <div class="row"><span>${tr('testV')}</span>${num('t:v0', T.v0, 1)}<span>–</span>${num('t:v1', T.v1, 1)}</div>
    <div class="row"><span>${tr('testGrid')}</span>${num('t:cols', T.cols, 1)}<span>×</span>${num('t:rows', T.rows, 1)}</div>
    <div class="row"><span>${tr('testSize')}</span>${num('t:size', T.size, 1)}<span>${tr('passesL')}</span>${num('t:passes', T.passes, 1)}</div>
    <div class="row"><span>${tr('testPos')}</span>${num('t:x', T.x, 0)}<span>,</span>${num('t:y', T.y, 0)}</div>
    <table><tr><th>mm/min \\ %</th>${Array.from({ length: T.cols }, (_, c) => `<th>${testCell(T, c, 0).power}</th>`).join('')}</tr>
    ${rows.map((r) => `<tr><th>${testCell(T, 0, r).speed}</th>${Array.from({ length: T.cols }, () => '<td>□</td>').join('')}</tr>`).join('')}</table>
    <p class="note">${tr('testHint')}</p>
    <div class="btnrow"><button class="btn" data-a="testGo">${tr('testGo')}</button><button class="btn" data-a="testUsb">${tr('viaUsb')}</button><button class="btn" data-a="testCard">${tr('viaCard')}</button></div></div></details>`
}
function renderJob() {
  const { l: pics, wait, big, g } = jobCode(false), list = [...jobShapes(), ...pics], sheet = jobSheet(), bed = bedBox()
  const many = big || g.moves > MAX_MOVES, stop = wait || many || g.box.x0 === Infinity
  const used = tags.filter((t) => list.some((q) => tagOf(q) === t)), m = allMats().find((q) => q.name === matSel)
  const offBed = !stop && outside(g.box, bed), noText = flat(shapes).filter((q) => q.t === 'text').length, loose = kerfLoose(jobJoined(), laser)
  const num = (a: string, v: number, min: number, step = 1) => `<input data-a="${a}" type="number" min="${min}" step="${step}" value="${v}">`
  const out = sheet && outside(g.box, { x0: sheet.x, y0: sheet.y, x1: sheet.x + sheet.w, y1: sheet.y + sheet.h })
  jobD.innerHTML = `<h2>${tr('jobT')}</h2><div class="pgwrap"><div class="jobset">
    <label>${tr('matT')}<select data-a="mat"><option value="">—</option>${allMats().map((q) => `<option value="${esc(q.name)}"${q.name === matSel ? ' selected' : ''}>${userMats.includes(q) ? '★ ' : ''}${esc(q.name)}</option>`).join('')}</select></label>
    ${m?.cut.length ? `<label>${tr('thickL')}<select data-a="matrow">${m.cut.map((c, i) => `<option value="${i}"${i === matRow ? ' selected' : ''}>${c[0] ? c[0] + ' mm · ' : ''}${c[2]}% · ${c[1]} mm/min × ${c[3]}</option>`).join('')}</select></label>` : ''}
    ${m && !m.cut.length ? `<p class="note warn">${tr('noCutMat')}</p>` : ''}${m && !m.engrave ? `<p class="note warn">${tr('noEngMat')}</p>` : ''}${m && /chloride|pvc/i.test(m.name) ? `<p class="note warn">${tr('pvcWarn')}</p>` : ''}${m && /acrylic/i.test(m.name) ? `<p class="note">${tr('acrylNote')}</p>` : ''}
    ${m && userMats.includes(m) ? `<div class="btnrow"><button class="btn" data-a="rmMat">${tr('rmMat')}</button></div>` : ''}
    <h3 class="sub">${tr('layersT')}</h3>
    <table><tr><th></th><th>${tr('onL')}</th><th></th><th>${tr('powerL')}</th><th>${tr('speedL')}</th><th>${tr('passesL')}</th>${laser.air ? `<th>${tr('airCol')}</th>` : ''}</tr>
    ${used.map((t) => { const o = t.op ?? defaultOp(isCut(t)); return `<tr><td title="${esc(t.name)}"><span class="sw" style="background:${ACI[t.color] || 'var(--ink)'}"></span> ${esc(t.name)}</td>
      <td><input type="checkbox" data-a="op:${esc(t.id)}:skip"${o.skip ? '' : ' checked'}></td>
      <td><select data-a="op:${esc(t.id)}:mode"><option value="cut"${isCut(t) ? ' selected' : ''}>${tr('modeCut')}</option><option value="engrave"${isCut(t) ? '' : ' selected'}>${tr('modeEng')}</option></select></td>
      <td>${num(`op:${esc(t.id)}:power`, o.power, 0)}</td><td>${num(`op:${esc(t.id)}:speed`, o.speed, 1)}</td><td>${num(`op:${esc(t.id)}:passes`, o.passes, 1)}</td>${laser.air ? `<td><input type="checkbox" data-a="op:${esc(t.id)}:air"${o.air === false ? '' : ' checked'}></td>` : ''}</tr>` }).join('')}</table>
    ${fold('fine', tr('foldFine'), `${laser.fillGap} mm · ${tr('kerfShort')} ${laser.kerfOn ? laser.kerf + ' mm' : tr('offL')}`, `
    <label>${tr('fillGapL')}${num('fillGap', laser.fillGap, 0.02, 0.01)}</label>
    <label class="chk"><input type="checkbox" data-a="kerfOn"${laser.kerfOn ? ' checked' : ''}><span>${tr('kerfOn')}</span></label>
    ${laser.kerfOn ? `<label>${tr('kerfMm')}${num('kerf', laser.kerf, 0, 0.05)}</label>` : ''}
    <div class="row"><input data-a="matName" placeholder="${tr('matName')}"><button class="btn" data-a="saveMat" style="border-color:var(--line)">${tr('saveMat')}</button></div>
    `)}
    ${fold('mach', tr('foldMach'), `${laser.bedW} × ${laser.bedH} mm · S${laser.smax}`, `
    <h3 class="sub">${tr('bedT')}</h3>
    <div class="row">${num('bedW', laser.bedW, 10)}<span>×</span>${num('bedH', laser.bedH, 10)}<span>mm</span></div>
    <label>${tr('sMaxL')}${num('smax', laser.smax, 1)}</label>
    <label class="chk"><input type="checkbox" data-a="air"${laser.air ? ' checked' : ''}><span>${tr('airL')}</span></label>
    ${laser.air ? `<label>${tr('airOnL')}<input data-a="airOnCmd" value="${esc(laser.airOnCmd)}"></label><label>${tr('airOffL')}<input data-a="airOffCmd" value="${esc(laser.airOffCmd)}"></label><p class="note">${tr('airNote')}</p>` : ''}
    <h3 class="sub">${tr('machT')}</h3>
    <div class="btnrow"><button class="btn" data-a="machSet">${tr('machSet')}</button></div>
    ${fold('spec', tr('foldSpec'), '', `<p class="note">${tr('machInfo')}</p>`)}
    `)}
    ${testPanel(num)}
  </div><div class="jobview"><canvas id="jobcv" width="640" height="560"></canvas>
    <div class="jobtools">${jobSel && jobSel !== 'sheet' ? `<div class="row"><span>${tr('turnL')}</span><button class="btn" data-a="turnL" title="+90°">↺ 90°</button><button class="btn" data-a="turnR" title="−90°">↻ 90°</button>${num('turn', laser.layout?.[jobSel]?.r ?? 0, -360)}<span>°</span></div>` : `<p class="note">${tr('turnHint')}</p>`}<button class="btn" data-a="bedHere">${tr('bedHere')}</button></div>
    <p class="note">${tr('jobHint')}</p></div></div>
  <div class="jobbar"><div class="jobsum" role="status">
    <p class="stat"><span>${tr('jobTime')}</span> <b>${Math.floor(g.minutes)}:${String(Math.round((g.minutes % 1) * 60)).padStart(2, '0')}</b> ${stop ? '' : `<span>${tr('jobSize')}</span> <b>${fmt(g.box.x1 - g.box.x0)} × ${fmt(g.box.y1 - g.box.y0)} ${unit}</b>`}</p>
    ${wait ? `<p class="note">${tr('picWait')}</p>` : ''}${many ? `<p class="note warn">${tr('picBig')}</p>` : ''}${pics.some((s) => isCut(tagOf(s))) ? `<p class="note warn">${tr('picCut')}</p>` : ''}${g.slow && !many ? `<p class="note warn">${tr('picSlow').replace('#', String(g.slow))}</p>` : ''}
    ${offBed ? `<p class="note warn">${tr('bedOut')}</p>` : ''}${out ? `<p class="note warn">${tr('bedBig')}</p>` : ''}
    ${noText ? `<p class="note warn">${tr('textSkip')} ${noText}</p>` : ''}${loose ? `<p class="note warn">${tr('kerfLooseT')} ${loose}</p>` : ''}
  </div><div class="dlgbtns"><button class="btn quiet" data-a="close">${tr('cancelL')}</button><button class="btn" data-a="go"${offBed || stop ? ' disabled' : ''}>${tr('go')}</button><button class="btn" data-a="goCard"${offBed || stop ? ' disabled' : ''}>${tr('viaCard')}</button><button class="btn primary" data-a="goUsb"${offBed || stop ? ' disabled' : ''}>${tr('viaUsb')}</button></div></div>`
  // view: the whole bed plus anything lying off it, so stray parts can be dragged back
  const c = jobD.querySelector<HTMLCanvasElement>('#jobcv')!, fb = [bed, ...jobPieces().map((p) => p.b)].reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }))
  const sc = Math.min((c.width - 40) / Math.max(1e-6, fb.x1 - fb.x0), (c.height - 40) / Math.max(1e-6, fb.y1 - fb.y0))
  jobV = { ox: (c.width - (fb.x1 - fb.x0) * sc) / 2 - fb.x0 * sc, oy: (c.height + (fb.y1 - fb.y0) * sc) / 2 + fb.y0 * sc, s: sc }
  drawJob()
}
// drag a part on the bed: only its job offset changes (saved with the project), never the drawing
const jobPt = (e: PointerEvent): Pt => { const c = e.target as HTMLCanvasElement, r = c.getBoundingClientRect(), k = c.width / r.width; return { x: ((e.clientX - r.left) * k - jobV.ox) / jobV.s, y: (jobV.oy - (e.clientY - r.top) * k) / jobV.s } }
jobD.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).id !== 'jobcv') return
  const p = jobPt(e), ar = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0)
  const hit = jobPieces().filter((q) => p.x >= q.b.x0 && p.x <= q.b.x1 && p.y >= q.b.y0 && p.y <= q.b.y1).sort((a, b) => +a.sheet - +b.sheet || ar(a.b) - ar(b.b))[0]
  jobSel = hit?.k ?? ''
  if (hit) { jobDrag = { k: hit.k, at: p }; (e.target as HTMLElement).setPointerCapture(e.pointerId); drawJob() }
  else renderJob() // clears the turn controls
})
jobD.addEventListener('pointermove', (e) => {
  if (!jobDrag) return
  const p = jobPt(e), dx = p.x - jobDrag.at.x, dy = p.y - jobDrag.at.y
  const o = (laser.layout ??= {})[jobDrag.k] ?? { x: 0, y: 0 }
  laser.layout[jobDrag.k] = { x: o.x + dx, y: o.y + dy }
  jobDrag.at = p
  drawJob() // ponytail: recomputes kerf + engrave fill every move; cache per piece if big engravings lag
})
jobD.addEventListener('pointerup', () => {
  if (!jobDrag) return
  jobDrag = null; renderJob()
})
jobD.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'r' && !(e.target instanceof HTMLInputElement) && jobSel) { e.preventDefault(); jobTurn(e.shiftKey ? -90 : 90) } })
jobD.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement, a = el.dataset.a ?? ''
  if (a === 'mat') { matSel = el.value; matRow = 0; applyMaterial() }
  else if (a === 'matrow') { matRow = +el.value; applyMaterial() }
  else if (a === 'fillGap') laser.fillGap = Math.max(0.02, +el.value || 0.1)
  else if (a === 'kerfOn') laser.kerfOn = (el as HTMLInputElement).checked
  else if (a === 'kerf') laser.kerf = Math.max(0, +el.value || 0)
  else if (a === 'smax') laser.smax = Math.max(1, +el.value || 1000)
  else if (a === 'bedW' || a === 'bedH') laser[a] = Math.max(10, +el.value || 400)
  else if (a === 'air') laser.air = (el as HTMLInputElement).checked
  else if (a === 'airOnCmd' || a === 'airOffCmd') laser[a] = el.value.trim().toUpperCase()
  else if (a === 'turn') return jobTurn(+el.value || 0, true)
  else if (a === 't:cut') laser.test = testDefaults(el.value === 'cut')
  else if (a.startsWith('t:')) { const k = a.slice(2) as keyof Test; (jobTest() as Record<string, unknown>)[k] = Math.max(k === 'x' || k === 'y' ? 0 : 1, +el.value || 0) }
  else if (a.startsWith('op:')) {
    const f = a.slice(a.lastIndexOf(':') + 1), id = a.slice(3, a.lastIndexOf(':')), t = tags.find((q) => q.id === id)
    if (!t) return
    const o = { ...(t.op ?? defaultOp(isCut(t))) }
    if (f === 'skip') o.skip = !(el as HTMLInputElement).checked
    else if (f === 'air') o.air = (el as HTMLInputElement).checked
    else if (f === 'mode') { o.mode = el.value as 'cut' | 'engrave'; Object.assign(o, matOp(o.mode === 'cut') ?? defaultOp(o.mode === 'cut')) } // cut and engrave never share numbers
    else (o as Record<string, unknown>)[f] = Math.max(f === 'passes' || f === 'speed' ? 1 : 0, Math.round(+el.value || 0))
    t.op = o
  } else return
  renderJob()
})
jobD.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
  if (a === 'close') jobD.close()
  else if (a === 'bedHere') { bedHere(); renderJob() }
  else if (a === 'turnL') jobTurn(90)
  else if (a === 'turnR') jobTurn(-90)
  else if (a === 'testToggle') { e.preventDefault(); jobTestOpen = !jobTestOpen; renderJob() }
  else if (a === 'machSet') { Object.assign(laser, { bedW: MACHINE.bedW, bedH: MACHINE.bedH, smax: MACHINE.smax, airOnCmd: MACHINE.airOn, airOffCmd: MACHINE.airOff }); renderJob() }
  else if (a === 'testGo' || a === 'testUsb' || a === 'testCard') {
    const T = jobTest(), b = testBox(T)
    if (outside(b, { x0: 0, y0: 0, x1: laser.bedW, y1: laser.bedH })) return toast(tr('testOut'))
    const g = testGcode(T, laser.smax, laser.fillGap, airOf()), name = `test-${T.cut ? 'cut' : 'engrave'}`
    if (a === 'testGo') exportText(g.text, `${name}.nc`, 'text/plain')
    else void send.open(a === 'testUsb' ? 'usb' : 'card', { ...g, name, bedW: laser.bedW, bedH: laser.bedH, smax: laser.smax })
  }
  else if (a === 'rmMat') { userMats = userMats.filter((m) => m.name !== matSel); matSel = ''; void kvSet('userMaterials', userMats); renderJob() }
  else if (a === 'saveMat') {
    const name = jobD.querySelector<HTMLInputElement>('[data-a="matName"]')!.value.trim(), c = tags.find((t) => isCut(t))?.op ?? defaultOp(true), en = tags.find((t) => !isCut(t))?.op ?? defaultOp()
    if (!name) return
    userMats = [...userMats.filter((m) => m.name !== name), { name, cut: [[0, c.speed, c.power, c.passes]], engrave: [en.speed, en.power, laser.fillGap] }]
    matSel = name; matRow = 0; void kvSet('userMaterials', userMats); renderJob()
  } else if (a === 'go' || a === 'goUsb' || a === 'goCard') {
    const { g, wait, big } = jobCode(true)
    if (wait || big || g.moves > MAX_MOVES) return toast(tr(wait ? 'picWait' : 'picBig'))
    if (outside(g.box, bedBox())) return toast(tr('bedOut'))
    if (a !== 'go') return void send.open(a === 'goUsb' ? 'usb' : 'card', { text: g.text, minutes: g.minutes, name: jobName(), bedW: laser.bedW, bedH: laser.bedH, smax: laser.smax })
    jobD.close()
    exportText(g.text, 'drawing.nc', 'text/plain')
  }
})
function renderLaser(b: HTMLElement) {
  const sheet = shapes.find((s): s is Rect => s.t === 'rect' && !!s.sheet)
  const chk = (a: string, on: boolean, text: string) => `<label class="chk"><input type="checkbox" data-a="${a}"${on ? ' checked' : ''}><span>${text}</span></label>`
  let h = chk('on', laser.on, tr('laserOn'))
  if (laser.on) {
    const kt = kerfLayer(laser)
    const st = sheet && sheetStats(flat(shapes).filter((q) => !(q.t === 'rect' && q.sheet)), sheet)
    h += `<h3 class="sub">${tr('assignT')}</h3><div class="btnrow"><button class="btn" data-a="cut">${tr('setCut')}</button><button class="btn" data-a="eng">${tr('setEngrave')}</button><button class="btn" data-a="score">${tr('setScore')}</button></div>`
      + `<div class="btnrow"><button class="btn" data-a="check">${tr('checkBtn')}</button></div>`
      + (check ? `<p class="note">${check.open.length || check.dup.length ? `${check.open.length} ${tr('checkRes')} · ${check.dup.length} ${tr('checkDup')}` : tr('checkOk')}</p>` : '')
      + fold('kerf', tr('foldFine'), `${tr('kerfShort')} ${laser.kerfOn ? laser.kerf + ' mm' : tr('offL')}`, chk('kerfOn', laser.kerfOn, tr('kerfOn'))
        + `<label>${tr('kerfMm')}<input data-a="kerf" type="number" min="0" step="0.05" value="${laser.kerf}"></label>`
        + `<label>${tr('kerfTagL')}<select data-a="kerfTag">${tags.map((t) => `<option value="${esc(t.id)}"${t.id === kt ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`
        + `<label>${tr('fillGapL')}<input data-a="fillGap" type="number" min="0.02" step="0.01" value="${laser.fillGap}"></label>`
        + chk('colors', laser.colors, tr('laserColors')))
      + fold('sheet', tr('sheetT'), sheet ? `${sheet.w} × ${sheet.h} mm` : tr('offL'), `<div class="row"><input data-a="sw" type="number" min="1" value="${sheet?.w ?? 600}" title="${tr('sheetW')}"><span>×</span><input data-a="sh" type="number" min="1" value="${sheet?.h ?? 400}" title="${tr('sheetH')}"></div><div class="btnrow"><button class="btn" data-a="sheet">${tr('addSheet')}</button></div>`
        + `<p class="note">${st ? `${tr('sheetUtil')}: ${(st.util * 100).toFixed(1)}%` : tr('sheetNone')}</p>`)
      + (st?.outside ? `<p class="note warn">${st.outside} ${tr('sheetOut')}</p>` : '')
  }
  b.innerHTML = h
  b.onclick = (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a
    if (a === 'cut') setPreset('Cut', 1)
    else if (a === 'eng') setPreset('Engrave', 5)
    else if (a === 'score') setPreset('Score', 3)
    else if (a === 'check') { check = checkPaths(flat(shapes).filter((q) => !(q.t === 'rect' && q.sheet) && !q.fo)); refresh() }
    else if (a === 'sheet') {
      const w = +(b.querySelector<HTMLInputElement>('[data-a="sw"]')!.value) || 600, hh = +(b.querySelector<HTMLInputElement>('[data-a="sh"]')!.value) || 400
      commitEdit(() => { shapes = shapes.filter((q) => !(q.t === 'rect' && q.sheet)); shapes.push({ t: 'rect', x: wx(cv.clientWidth / 2) - w / 2, y: wy(cv.clientHeight / 2) - hh / 2, w, h: hh, r: 0, sheet: true }) })
    }
  }
  b.onchange = (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement, a = el.dataset.a
    if (a === 'on') laser.on = (el as HTMLInputElement).checked
    else if (a === 'colors') laser.colors = (el as HTMLInputElement).checked
    else if (a === 'kerfOn') laser.kerfOn = (el as HTMLInputElement).checked
    else if (a === 'kerf') laser.kerf = Math.max(0, +el.value || 0)
    else if (a === 'fillGap') laser.fillGap = Math.max(0.02, +el.value || 0.1)
    else if (a === 'kerfTag') laser.kerfTag = el.value
    else return
    refresh()
  }
}
const panelList: Panel[] = [
  { id: 'info', title: () => tr('entityT'), render: (b) => { props = b; buildProps() } },
  { id: 'tags', title: () => tr('tagsT'), render: renderTags },
  { id: 'comps', title: () => tr('compsT'), render: renderComps, startClosed: true },
  { id: 'laser', title: () => tr('laserT'), render: renderLaser, startClosed: true },
]
const tray = initTray($('tray'), panelList, () => tr('close'))

// ---------- boot ----------
if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark'
view.ox = 120; view.oy = innerHeight - 200
applyLang()
markClean(false) // the real baseline is stored once we know whether a recovery is pending
void offerRecovery()

// ponytail: tiny dev-only self-check of the pure helpers
if (import.meta.env.DEV) {
  console.assert(Math.abs(segDist({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }) - 3) < 1e-9, 'segDist')
  console.assert(Math.abs(protAngle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }) - 90) < 1e-9, 'protAngle')
  console.assert(offsetSigned({ t: 'circle', c: { x: 0, y: 0 }, r: 10 }, 3)?.t === 'circle', 'offset')
  console.assert(ringHits({ c: { x: 0, y: 0 }, r: 5 }, { c: { x: 6, y: 0 }, r: 5 }).every((q) => Math.abs(q.x - 3) < 1e-9 && Math.abs(Math.abs(q.y) - 4) < 1e-9), 'ringHits')
}
