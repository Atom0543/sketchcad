// Sending a job to the laser: over the USB cable (home, frame, then fire) or as two files on a card. The rules live in src-tauri/src/engine.rs; this is the window.
import { invoke } from '@tauri-apps/api/core'
import { MACHINE, frameBox, frameGcode, outlines, traceGcode } from './gcode'

export type Job = { text: string; name: string; minutes: number; bedW: number; bedH: number; smax: number }
type View = { ready: boolean; state: string; task: 'none' | 'check' | 'home' | 'frame' | 'laser'; sent: number; total: number; x: number; y: number; homed: boolean; framed: boolean; finished: boolean; error: string; model: string; mode: number | null; smax: number | null; bedx: number | null; bedy: number | null }
const S = {
  en: {
    usbT: 'Send to the laser by cable', cardT: 'Save to card / flash drive', appOnly: 'This works in the installed app only', off: 'Part of the job is outside the machine work area', none: 'Nothing in this job turns the beam on',
    where: 'Lands at', size: 'size', time: 'about', min: 'min', port: 'Port', noPort: 'No machine found. Switch it on, plug in the USB cable, then press Look again.', again: 'Look again', connect: 'Connect', disconnect: 'Disconnect', wait: 'Waiting for the machine to answer. Close LaserGRBL / LightBurn if it is open.',
    home: '1 Home', frame: '2 Trace the area (beam off)', fire: '3 Start laser', pause: 'Pause', resume: 'Resume', stop: 'STOP', close: 'Close',
    sHome: 'Press Home. The head goes to the front-left corner; keep the bed clear.', sFrame: 'Press Trace. The head goes round the area twice with the beam off. Watch that it stays on the material and touches nothing.', sFire: 'If the position is right, start. If not, close this, move the parts, and trace again.',
    kind: 'Trace', box: 'Rectangle round the job', shape: 'Real shape of the parts', mach: 'Machine', isOk: 'matches this app', isNot: 'This does not say it is an Alpha MK2 20W. Powers, speeds and materials in this app are for that machine; check them before firing. It answered:', noId: 'The machine did not say which model it is. This app is made for', bedDiff: 'Its work area is smaller than the one set in this app:', smaxDiff: 'Full power S on the machine differs from this app, so the power will be wrong. Machine / app:', modeOff: 'Laser mode ($32) is off on this machine. Starting is blocked: the beam would stay on while the head stands still.',
    run: { check: 'Reading the machine model…', home: 'Homing…', frame: 'Tracing the area, beam off…', laser: 'LASER ON' }, held: 'Paused', stuck: 'The machine is busy with something this window did not start. Let it finish, or press STOP to cancel it.', done: 'Job finished', stopped: 'Stopped. Home and trace again before the next job.', fail: 'The job was stopped',
    sure: 'The laser will fire now. Goggles for 450 nm on, air and extraction ready, nobody else near, and you stay until it ends.', yes: 'Fire now', no: 'Not yet', busy: 'The laser is working. Stop it first.',
    drive: 'Drive', noDrive: 'No card or flash drive found. Put it in this computer, then press Look again.', save: 'Save 2 files', saved: 'Saved. Eject the drive in Windows before pulling it out.', f1: 'run this first: the head traces the area, beam off', f2: 'the real job: run it only when the position is right',
    cardNote: 'Home the machine before each file. The machine is known to have a TF card slot; check for a USB port before relying on a flash drive.',
  },
  th: {
    usbT: 'ส่งงานผ่านสาย USB', cardT: 'บันทึกลงการ์ด / แฟลชไดรฟ์', appOnly: 'ใช้ได้เฉพาะในโปรแกรมที่ติดตั้งบนเครื่อง', off: 'งานบางส่วนอยู่นอกพื้นที่ทำงานของเครื่อง', none: 'งานนี้ไม่มีส่วนที่ต้องยิงเลเซอร์',
    where: 'ตำแหน่ง', size: 'ขนาด', time: 'ใช้เวลาประมาณ', min: 'นาที', port: 'พอร์ต', noPort: 'ไม่พบเครื่องเลเซอร์ ให้เปิดเครื่อง เสียบสาย USB แล้วกด “ค้นหาใหม่”', again: 'ค้นหาใหม่', connect: 'เชื่อมต่อ', disconnect: 'ตัดการเชื่อมต่อ', wait: 'กำลังรอเครื่องตอบ ถ้าเปิด LaserGRBL หรือ LightBurn อยู่ ให้ปิดก่อน',
    home: '1. กลับจุดเริ่มต้น (Home)', frame: '2. เดินดูกรอบ (ไม่ยิง)', fire: '3. เริ่มยิง', pause: 'หยุดชั่วคราว', resume: 'ทำต่อ', stop: 'หยุด', close: 'ปิด',
    sHome: 'กดข้อ 1 หัวเลเซอร์จะกลับไปมุมซ้ายหน้า ดูก่อนว่าไม่มีอะไรขวางทาง', sFrame: 'กดข้อ 2 หัวเลเซอร์จะเดินรอบงาน 2 รอบโดยไม่ยิง ดูว่ากรอบอยู่บนวัสดุและหัวไม่ชนอะไร', sFire: 'ถ้าตำแหน่งถูกแล้ว กดข้อ 3 เพื่อเริ่มยิง ถ้ายังไม่ถูก ให้ปิดหน้านี้ ย้ายชิ้นงาน แล้วเดินดูกรอบใหม่',
    kind: 'เดินดูกรอบแบบ', box: 'กรอบสี่เหลี่ยมรอบงาน', shape: 'ตามรูปทรงจริง', mach: 'เครื่อง', isOk: 'ตรงกับรุ่นที่โปรแกรมรองรับ', isNot: 'เครื่องนี้ไม่ได้แจ้งว่าเป็น Alpha MK2 20W แต่ค่ากำลัง ความเร็ว และวัสดุในโปรแกรมทำไว้สำหรับรุ่นนั้น ตรวจค่าให้ดีก่อนยิง เครื่องแจ้งว่า:', noId: 'เครื่องไม่ได้แจ้งรุ่น โปรแกรมนี้ทำไว้สำหรับ', bedDiff: 'พื้นที่ทำงานจริงของเครื่องเล็กกว่าที่ตั้งไว้ในโปรแกรม:', smaxDiff: 'ค่า S สูงสุดของเครื่องไม่ตรงกับโปรแกรม กำลังยิงจะผิดไปจากที่ตั้ง · เครื่อง / โปรแกรม:', modeOff: 'เริ่มยิงไม่ได้ เพราะเครื่องปิดโหมดเลเซอร์อยู่ ($32) ถ้ายิงในโหมดนี้ เลเซอร์จะยิงค้างเมื่อหัวหยุดนิ่ง',
    run: { check: 'กำลังอ่านรุ่นเครื่อง…', home: 'กำลังกลับจุดเริ่มต้น…', frame: 'กำลังเดินดูกรอบ ไม่ยิง…', laser: 'กำลังยิงเลเซอร์' }, held: 'หยุดชั่วคราวอยู่', stuck: 'เครื่องกำลังทำงานอื่น หรือมีงานค้างที่ไม่ได้สั่งจากหน้านี้ รอให้เสร็จ หรือกด “หยุด” เพื่อยกเลิก', done: 'งานเสร็จแล้ว', stopped: 'หยุดแล้ว ต้องกลับจุดเริ่มต้นและเดินดูกรอบใหม่ก่อนยิงงานถัดไป', fail: 'งานหยุดเพราะมีปัญหา',
    sure: 'เลเซอร์จะยิงจริง ก่อนเริ่ม: ใส่แว่นกันแสงเลเซอร์ 450 nm เปิดลมและที่ดูดควัน อย่าให้คนอื่นอยู่ใกล้ และอยู่เฝ้าเครื่องจนงานเสร็จ', yes: 'ยิงเลย', no: 'ยังไม่ยิง', busy: 'เครื่องกำลังทำงานอยู่ กด “หยุด” ก่อน',
    drive: 'ไดรฟ์', noDrive: 'ไม่พบการ์ดหรือแฟลชไดรฟ์ เสียบเข้าคอมพิวเตอร์แล้วกด “ค้นหาใหม่”', save: 'บันทึก 2 ไฟล์', saved: 'บันทึกแล้ว กด Eject ใน Windows ก่อนถอดออก', f1: 'เปิดไฟล์นี้ก่อน หัวเลเซอร์จะเดินรอบงานโดยไม่ยิง', f2: 'ไฟล์งานจริง เปิดเมื่อตำแหน่งถูกต้องแล้วเท่านั้น',
    cardNote: 'ให้เครื่องกลับจุดเริ่มต้น (Home) ก่อนเปิดแต่ละไฟล์ เท่าที่มีข้อมูล เครื่องนี้มีช่อง TF card ถ้าจะใช้แฟลชไดรฟ์ ให้ดูก่อนว่าเครื่องมีช่อง USB',
  },
}

export function initSend(dep: { lang: () => 'en' | 'th'; toast: (m: string) => void; esc: (s: string) => string }) {
  const dlg = document.createElement('dialog'), { esc, toast } = dep, t = () => S[dep.lang()]
  dlg.className = 'dlg send'
  document.body.appendChild(dlg)
  let job: Job, mode: 'usb' | 'card' = 'usb', view: View | null = null, ports: { name: string; label: string; likely: boolean }[] = [], drives: { path: string; label: string }[] = [], pick = '', sure = false, saved: string[] = [], err = '', timer = 0, kind: 'box' | 'shape' = 'box', line: string | null = null, shown = '', lock: { release(): Promise<void> } | null = null
  const trace = (file = false) => (kind === 'shape' ? traceGcode(job.text, file) : frameGcode(frameBox(job.text)!, file))
  /** Who the machine says it is, and what does not fit this app. */
  const machine = (v: View) => {
    const s = t(), w: string[] = [], known = v.model.toLowerCase().replace(/[^a-z0-9]/g, '').includes('alphamk2')
    if (v.task === 'check' || !v.ready) return ''
    if (!v.model) w.push(`${s.noId} ${MACHINE.name}`)
    else if (!known) w.push(`${s.isNot} ${v.model.slice(0, 200)}`)
    if (v.mode != null && v.mode !== 1) w.push(s.modeOff)
    if (v.smax != null && v.smax !== job.smax) w.push(`${s.smaxDiff} ${v.smax} / ${job.smax}`)
    if (v.bedx != null && v.bedy != null && (v.bedx < job.bedW || v.bedy < job.bedH)) w.push(`${s.bedDiff} ${v.bedx} × ${v.bedy} mm`)
    return (known ? `<p>${s.mach}: <b>AlgoLaser Alpha MK2</b> ✓ ${s.isOk}</p>` : '') + w.map((x) => `<p class="note warn">${esc(x)}</p>`).join('')
  }
  const busy = () => !!view && view.task !== 'none'
  const btn = (a: string, label: string, on = true, cls = '') => `<button class="btn ${cls}" data-a="${a}"${on ? '' : ' disabled'}>${label}</button>`

  function html() {
    const s = t(), b = frameBox(job.text)!, n = (v: number) => +v.toFixed(1), v = view
    const info = `<p>${s.where} X ${n(b.x0)}–${n(b.x1)}, Y ${n(b.y0)}–${n(b.y1)} mm · ${s.size} ${n(b.x1 - b.x0)} × ${n(b.y1 - b.y0)} mm · ${s.time} ${Math.max(1, Math.round(job.minutes))} ${s.min}</p>`
    const map = `<svg class="sendmap" viewBox="-2 -2 ${job.bedW + 4} ${job.bedH + 4}" role="img" aria-label="${s.where}"><rect width="${job.bedW}" height="${job.bedH}"/>${kind === 'shape' ? `<path class="hit" d="${line ??= outlines(job.text).map((p) => 'M' + p.map((q) => `${n(q.x)} ${n(job.bedH - q.y)}`).join('L')).join('')}"/>` : `<rect class="hit" x="${b.x0}" y="${job.bedH - b.y1}" width="${Math.max(1, b.x1 - b.x0)}" height="${Math.max(1, b.y1 - b.y0)}"/>`}${v?.ready ? `<circle cx="${v.x}" cy="${job.bedH - v.y}" r="6"/>` : ''}</svg>`
    const sel = (k: string, items: [string, string][]) => `<div class="row"><label>${k} <select data-a="pick">${items.map(([a, l]) => `<option value="${esc(a)}"${a === pick ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${btn('look', s.again)}</div>`
    const kinds = `<div class="row"><label>${s.kind} <select data-a="kind"${busy() ? ' disabled' : ''}>${(['box', 'shape'] as const).map((k) => `<option value="${k}"${k === kind ? ' selected' : ''}>${s[k]}</option>`).join('')}</select></label></div>`
    let h = ''
    if (mode === 'card') {
      h = drives.length ? sel(s.drive, drives.map((d) => [d.path, `${d.path} ${d.label}`])) : `<p class="note warn">${s.noDrive}</p>${btn('look', s.again)}`
      if (saved.length) h += `<p><b>${esc(saved[0])}</b><br>${s.f1}</p><p><b>${esc(saved[1])}</b><br>${s.f2}</p><p>${s.saved}</p>`
      h += `${kinds}<p class="note">${s.cardNote}</p>`
    } else if (!v) h = ports.length ? sel(s.port, ports.map((p) => [p.name, `${p.name} ${p.label}`])) : `<p class="note warn">${s.noPort}</p>${btn('look', s.again)}`
    else {
      const held = /^(Hold|Door)/.test(v.state), stuck = v.ready && !busy() && !/^(Idle|Alarm)/.test(v.state), idle = !busy() && v.ready
      const msg = !v.ready && !busy() && !v.error ? s.wait : busy() ? (held ? s.held : `${s.run[v.task as 'home']} ${v.task === 'laser' ? Math.floor((v.sent / v.total) * 100) + '%' : ''}`)
        : stuck ? `${s.stuck} (${esc(v.state)})` : v.error === 'stopped' ? s.stopped : v.error ? `${s.fail}: ${esc(v.error)}` : v.finished ? s.done : !v.homed ? s.sHome : !v.framed ? s.sFrame : s.sFire
      h = `<p class="sendmsg${v.task === 'laser' ? ' hot' : ''}" role="status">${msg}</p>` + (busy() ? '' : machine(v) + kinds)
      if (v.task === 'check') h += ''
      else if (busy()) h += `<div class="btnrow">${v.task === 'home' ? '' : btn(held ? 'resume' : 'pause', held ? s.resume : s.pause)}${btn('stop', s.stop, true, 'stop')}</div>`
      else if (stuck) h += `<div class="btnrow">${btn('stop', s.stop, true, 'stop')}</div>`
      else if (sure) h += `<p class="note warn">${s.sure}</p><div class="btnrow">${btn('no', s.no)}${btn('yes', s.yes, idle && v.framed, 'stop')}</div>`
      else h += `<div class="btnrow">${btn('home', s.home, idle && /^(Idle|Alarm)/.test(v.state))}${btn('frame', s.frame, idle && v.homed && v.state === 'Idle')}${btn('fire', s.fire, idle && v.homed && v.framed && v.state === 'Idle' && (v.mode ?? 1) === 1)}</div>`
    }
    const main = mode === 'card' ? btn('save', s.save, drives.length > 0, 'primary') : v ? btn('disconnect', s.disconnect, !busy()) : btn('connect', s.connect, ports.length > 0, 'primary')
    return `<h2>${mode === 'usb' ? s.usbT : s.cardT}</h2>${info}${map}${h}${err ? `<p class="note warn">${esc(err)}</p>` : ''}<div class="dlgbtns">${btn('close', s.close, !busy())}${main}</div>`
  }
  function draw() { // the machine is asked 5 times a second; only touch the page when something shows differently, so clicks and focus survive
    const h = html()
    if (h === shown) return
    const bare = (x: string) => x.replace(/<circle[^>]*>/, ''), dot = dlg.querySelector('circle')
    if (dot && view && bare(h) === bare(shown)) { dot.setAttribute('cx', String(view.x)); dot.setAttribute('cy', String(job.bedH - view.y)) }
    else { const f = (document.activeElement as HTMLElement | null)?.dataset?.a; dlg.innerHTML = h; if (f) dlg.querySelector<HTMLElement>(`[data-a="${f}"]`)?.focus() }
    shown = h
  }
  async function look() {
    if (mode === 'usb') { ports = await invoke('m_ports'); pick = ports[0]?.name ?? '' } else { drives = await invoke('m_drives'); pick = drives[0]?.path ?? '' }
  }
  async function poll() {
    const was = busy()
    view = await invoke<View | null>('m_view')
    if (busy() && !lock) lock = await (navigator as unknown as { wakeLock?: { request(k: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').catch(() => null) ?? null // a sleeping computer would starve the job
    if (was && !busy()) { void lock?.release(); lock = null }
    if (dlg.open) draw()
  }
  async function act(a: string) {
    err = ''
    try {
      if (a === 'close') return busy() ? toast(t().busy) : dlg.close()
      if (a === 'look') await look()
      else if (a === 'connect') { await invoke('m_open', { port: pick }); await poll() }
      else if (a === 'disconnect') { await invoke('m_close'); view = null }
      else if (a === 'home') await invoke('m_home')
      else if (a === 'frame') await invoke('m_frame', { frame: trace(), job: job.text })
      else if (a === 'fire') sure = true
      else if (a === 'no') sure = false
      else if (a === 'yes') { sure = false; await invoke('m_fire', { job: job.text }) }
      else if (a === 'pause' || a === 'resume') await invoke('m_pause', { on: a === 'pause' })
      else if (a === 'stop') await invoke('m_stop')
      else if (a === 'save') saved = await invoke('m_save', { dir: pick, name: job.name, frame: trace(true), job: job.text })
    } catch (e) { err = String(e) }
    draw()
  }
  dlg.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('button[data-a]')?.dataset.a; if (a) void act(a) })
  dlg.addEventListener('change', (e) => { const el = e.target as HTMLSelectElement; if (el.dataset.a === 'pick') pick = el.value; if (el.dataset.a === 'kind') { kind = el.value as 'box'; saved = []; draw() } })
  dlg.addEventListener('cancel', (e) => { if (busy()) { e.preventDefault(); toast(t().busy) } })
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && busy()) { e.preventDefault(); toast(t().busy) } })
  // the browser may close a window on repeated Esc whatever we say: while the machine works, STOP must stay on screen
  dlg.addEventListener('close', () => { if (busy()) dlg.showModal(); else clearInterval(timer) })
  return {
    busy,
    async open(m: 'usb' | 'card', j: Job) {
      if (!('__TAURI_INTERNALS__' in window)) return toast(t().appOnly)
      const b = frameBox(j.text)
      if (!b) return toast(t().none)
      if (b.x0 < -1e-3 || b.y0 < -1e-3 || b.x1 > j.bedW + 1e-3 || b.y1 > j.bedH + 1e-3) return toast(t().off)
      // a frame belongs to one exact job: Rust refuses to fire another one; asking for a new trace here only keeps the buttons honest
      if (view?.framed && job?.text !== j.text) await invoke('m_unframe').catch(() => 0)
      job = j; mode = m; sure = false; saved = []; err = ''; shown = ''; line = null
      if (m === 'card' || !view) await look().catch((e) => { err = String(e) })
      if (m === 'usb') { await poll(); clearInterval(timer); timer = window.setInterval(() => void poll(), 200) }
      draw(); if (!dlg.open) dlg.showModal()
    },
    busyText: () => t().busy,
  }
}
