//! The laser on a USB port (one worker thread) and removable drives.
use crate::engine::{Engine, View};
use serde::Serialize;
use std::io::{ErrorKind, Read, Write};
use std::path::Path;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::State;

type Res<T> = Result<T, String>;
type Act = Box<dyn FnOnce(&mut Engine) -> Res<()> + Send>;
struct Link { tx: Sender<(Act, Sender<Res<()>>)>, view: Arc<Mutex<View>>, thread: JoinHandle<()> }
#[derive(Default)]
pub struct Machine(Mutex<Option<Link>>);

/// Writes what the port takes now and keeps the rest: the machine may be slow for a moment, which is not a pulled cable.
fn push(port: &mut impl Write, late: &mut Vec<u8>) -> std::io::Result<()> {
  while !late.is_empty() {
    match port.write(late) {
      Ok(0) => break,
      Ok(n) => { late.drain(..n); }
      Err(x) if matches!(x.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock | ErrorKind::Interrupted) => break,
      Err(x) => return Err(x),
    }
  }
  Ok(())
}
fn worker(mut port: Box<dyn serialport::SerialPort>, rx: Receiver<(Act, Sender<Res<()>>)>, view: Arc<Mutex<View>>) {
  let mut e = Engine::new(Instant::now());
  let mut buf = [0u8; 4096];
  let mut late: Vec<u8> = vec![]; // accepted by us, not yet by the port
  let mut closing: Option<Instant> = None;
  loop {
    match rx.recv_timeout(Duration::from_millis(1)) {
      Ok((act, back)) => { let r = act(&mut e); *view.lock().unwrap() = e.view(); let _ = back.send(r); } // view first: whoever asked sees the new state
      Err(RecvTimeoutError::Timeout) => {}
      Err(RecvTimeoutError::Disconnected) => { if closing.is_none() { closing = Some(Instant::now()); if e.busy() { e.stop("closed") } } }
    }
    let n = match port.read(&mut buf) { // waits up to the port's 5 ms timeout
      Ok(n) => n,
      Err(x) if matches!(x.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock | ErrorKind::Interrupted) => 0,
      Err(_) => { e.stop("cable disconnected"); *view.lock().unwrap() = View { ready: false, state: "Lost".into(), ..e.view() }; return }
    };
    let out = e.tick(&buf[..n], Instant::now());
    if out.contains(&0x18) { late.clear() } // a reset overtakes whatever is still waiting
    late.extend(out);
    if push(&mut port, &mut late).is_err() { e.stop("cable disconnected"); *view.lock().unwrap() = View { ready: false, state: "Lost".into(), ..e.view() }; return }
    *view.lock().unwrap() = e.view();
    if let Some(t) = closing && (late.is_empty() || t.elapsed() > Duration::from_secs(1)) { let _ = port.flush(); return }
  }
}

impl Machine {
  pub fn open(&self, name: &str) -> Res<()> {
    self.close();
    let mut port = serialport::new(name, 115_200).timeout(Duration::from_millis(5)).open().map_err(|e| e.to_string())?;
    port.write_data_terminal_ready(true).map_err(|e| e.to_string())?;
    let (tx, rx) = channel();
    let view = Arc::new(Mutex::new(Engine::new(Instant::now()).view()));
    let v = view.clone();
    let thread = std::thread::spawn(move || worker(port, rx, v));
    *self.0.lock().unwrap() = Some(Link { tx, view, thread });
    Ok(())
  }
  /// Ends the worker; a running job gets a soft reset first.
  pub fn close(&self) {
    let link = self.0.lock().unwrap().take();
    if let Some(Link { tx, thread, .. }) = link { drop(tx); let _ = thread.join(); }
  }
  pub fn view(&self) -> Option<View> { self.0.lock().unwrap().as_ref().map(|l| l.view.lock().unwrap().clone()) }
  pub fn act(&self, f: impl FnOnce(&mut Engine) -> Res<()> + Send + 'static) -> Res<()> {
    let (tx, rx) = channel();
    self.0.lock().unwrap().as_ref().ok_or("not connected")?.tx.send((Box::new(f), tx)).map_err(|_| "cable disconnected".to_string())?;
    rx.recv_timeout(Duration::from_secs(3)).map_err(|_| "cable disconnected".to_string())?
  }
}

#[derive(Serialize)]
pub struct PortItem { name: String, label: String, likely: bool }
#[tauri::command(async)]
pub fn m_ports() -> Vec<PortItem> {
  let mut v: Vec<_> = serialport::available_ports().unwrap_or_default().into_iter().filter_map(|p| match p.port_type {
    serialport::SerialPortType::UsbPort(u) => Some(PortItem { name: p.port_name, label: u.product.unwrap_or_default(), likely: u.vid == 0x303a }), // Espressif: the MK2's board
    _ => None, // Bluetooth and the like can hang on opening
  }).collect();
  v.sort_by_key(|p| !p.likely);
  v
}
#[tauri::command(async)]
pub fn m_open(m: State<Machine>, port: String) -> Res<()> { m.open(&port) }
#[tauri::command(async)]
pub fn m_close(m: State<Machine>) { m.close() }
#[tauri::command(async)]
pub fn m_view(m: State<Machine>) -> Option<View> { m.view() }
#[tauri::command(async)]
pub fn m_home(m: State<Machine>) -> Res<()> { m.act(|e| e.home(Instant::now())) }
#[tauri::command(async)]
pub fn m_frame(m: State<Machine>, frame: String, job: String) -> Res<()> { m.act(move |e| e.frame(&frame, &job, Instant::now())) }
#[tauri::command(async)]
pub fn m_unframe(m: State<Machine>) -> Res<()> { m.act(|e| { e.unframe(); Ok(()) }) }
#[tauri::command(async)]
pub fn m_fire(m: State<Machine>, job: String) -> Res<()> { m.act(move |e| e.fire(&job, Instant::now())) }
#[tauri::command(async)]
pub fn m_pause(m: State<Machine>, on: bool) -> Res<()> { m.act(move |e| { if on { e.pause() } else { e.resume() } Ok(()) }) }
#[tauri::command(async)]
pub fn m_stop(m: State<Machine>) -> Res<()> { m.act(|e| { e.stop("stopped"); Ok(()) }) }

#[derive(Serialize)]
pub struct Drive { path: String, label: String }
#[tauri::command(async)]
pub fn m_drives() -> Vec<Drive> {
  #[cfg(windows)] {
    use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW};
    let bits = unsafe { GetLogicalDrives() };
    (0..26u8).filter(|i| bits >> i & 1 == 1).filter_map(|i| {
      let path = format!("{}:\\", (b'A' + i) as char);
      let w: Vec<u16> = path.encode_utf16().chain([0]).collect();
      let mut name = [0u16; 64];
      // 2 = removable. An empty card reader has no volume and is left out.
      let ok = unsafe { GetDriveTypeW(w.as_ptr()) == 2 && GetVolumeInformationW(w.as_ptr(), name.as_mut_ptr(), 64, std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), 0) != 0 };
      ok.then(|| Drive { path, label: String::from_utf16_lossy(&name).trim_end_matches('\0').into() })
    }).collect()
  }
  #[cfg(not(windows))] { vec![] }
}
/// Writes the pair next to each other under a name that is still free, and waits until it is really on the card.
fn save_pair(dir: &Path, name: &str, frame: &str, job: &str) -> Res<Vec<String>> {
  let base: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || "-_".contains(*c)).take(40).collect(); // the machine's screen may not show Thai
  let base = if base.is_empty() { "job".to_string() } else { base };
  for n in 1..1000 {
    let b = if n == 1 { base.clone() } else { format!("{base}_{n}") };
    let names = [format!("{b}-1-frame.nc"), format!("{b}-2-laser.nc")];
    if names.iter().any(|f| dir.join(f).exists()) { continue }
    for (f, text) in names.iter().zip([frame, job]) {
      let mut h = std::fs::File::create_new(dir.join(f)).map_err(|e| e.to_string())?;
      h.write_all(text.as_bytes()).and_then(|_| h.sync_all()).map_err(|e| e.to_string())?;
    }
    return Ok(names.into())
  }
  Err("too many files with this name".into())
}
#[tauri::command(async)]
pub fn m_save(dir: String, name: String, frame: String, job: String) -> Res<Vec<String>> {
  if !m_drives().iter().any(|d| d.path == dir) { return Err("the drive is gone".into()) }
  save_pair(Path::new(&dir), &name, &frame, &job)
}

#[cfg(test)]
mod tests {
  use super::*;
  #[test] fn slow_port_loses_nothing() {
    struct Slow(Vec<u8>, u8);
    impl Write for Slow {
      fn write(&mut self, b: &[u8]) -> std::io::Result<usize> { self.1 += 1; match self.1 % 3 { 0 => Err(ErrorKind::TimedOut.into()), 1 => Ok(0), _ => { let n = b.len().min(3); self.0.extend(&b[..n]); Ok(n) } } }
      fn flush(&mut self) -> std::io::Result<()> { Ok(()) }
    }
    let (mut p, mut late) = (Slow(vec![], 0), b"G1 X1 Y1 S0\nM5\n".to_vec());
    for _ in 0..50 { push(&mut p, &mut late).unwrap() }
    assert_eq!((p.0.as_slice(), late.len()), (&b"G1 X1 Y1 S0\nM5\n"[..], 0));
  }
  #[test] fn pair_is_never_overwritten() {
    let d = std::env::temp_dir().join(format!("sketchcad-{}", std::process::id()));
    std::fs::create_dir_all(&d).unwrap();
    assert_eq!(save_pair(&d, "../กa b", "F", "J").unwrap(), ["ab-1-frame.nc", "ab-2-laser.nc"]);
    assert_eq!(save_pair(&d, "ab", "F2", "J2").unwrap(), ["ab_2-1-frame.nc", "ab_2-2-laser.nc"]);
    assert_eq!(std::fs::read_to_string(d.join("ab-2-laser.nc")).unwrap(), "J");
    std::fs::remove_dir_all(&d).unwrap();
  }
  /// 3000 half-millimetre moves at 12000 mm/min (7.5 s if never starved), beam off.
  #[test] #[ignore] fn live_fast_lines() {
    let m = Machine::default(); m.open(&std::env::var("LASER_PORT").expect("LASER_PORT")).unwrap();
    let until = |f: &dyn Fn(&View) -> bool| { let t = Instant::now(); while !f(&m.view().unwrap()) { assert!(t.elapsed().as_secs() < 60, "{}", m.view().unwrap().error); std::thread::sleep(Duration::from_millis(20)) } t.elapsed().as_secs_f32() };
    until(&|v| v.ready && v.task == crate::engine::Task::None); m.act(|e| e.home(Instant::now())).unwrap(); until(&|v| v.homed);
    let r = 0.5 / (std::f64::consts::TAU / 1000.0);
    let job: String = (0..=3000).map(|i| { let a = i as f64 * std::f64::consts::TAU / 1000.0; format!("G1 X{:.3} Y{:.3} F12000 S0\n", 100.0 - r * a.cos(), 100.0 + r * a.sin()) }).collect();
    let f = format!("G21\nG90\nM5\n{job}G0 X0 Y0\n"); m.act(move |e| e.frame(&f, &f, Instant::now())).unwrap();
    let s = until(&|v| v.task == crate::engine::Task::None); println!("fast lines {s:.1}s [{}]", m.view().unwrap().error); m.close(); assert!(s < 14.0);
  }
  /// Pause and resume pressed right after each other, beam off. Same command with `quick`.
  #[test] #[ignore] fn live_quick_resume() {
    let m = Machine::default(); m.open(&std::env::var("LASER_PORT").expect("LASER_PORT")).unwrap();
    let until = |what: &str, f: &dyn Fn(&View) -> bool| { let t = Instant::now(); loop { let v = m.view().unwrap(); if f(&v) { println!("{what} {:.1}s {} x{} [{}]", t.elapsed().as_secs_f32(), v.state, v.x, v.error); return v } assert!(t.elapsed().as_secs() < 40, "{what}: {} [{}]", v.state, v.error); std::thread::sleep(Duration::from_millis(20)) } };
    until("connect", &|v| v.ready && v.task == crate::engine::Task::None); m.act(|e| e.home(Instant::now())).unwrap(); until("home", &|v| v.homed);
    let f = "G21\nG90\nM5\nG1 X200 F3000\nG1 X0\n"; m.act(move |e| e.frame(f, f, Instant::now())).unwrap();
    for _ in 0..3 {
      until("run", &|v| v.state == "Run" || v.error != ""); std::thread::sleep(Duration::from_millis(500));
      m.act(|e| { e.pause(); Ok(()) }).unwrap(); until("hold", &|v| v.state.starts_with("Hold")); m.act(|e| { e.resume(); Ok(()) }).unwrap();
    }
    let v = until("end", &|v| v.task == crate::engine::Task::None); m.close(); assert!(v.framed && v.error.is_empty());
  }
  /// Real machine, beam off: LASER_PORT=COM14 cargo test live -- --ignored --nocapture
  #[test] #[ignore] fn live() {
    let port = std::env::var("LASER_PORT").expect("LASER_PORT");
    let frame = "G21\nG90\nG54\nM5\nG0 X20 Y20\nG1 X120 F6000\nG1 Y80\nG1 X20\nG1 Y20\n";
    let job = format!("G21\nG90\nG54\nM3 S0\nG0 X20 Y20\n{}M5\nG0 X0 Y0\n", (0..150).map(|i| format!("G1 X{} Y{} F6000 S0\n", if i % 2 == 0 { 120 } else { 20 }, 20 + i / 4)).collect::<String>());
    let m = Machine::default();
    m.open(&port).unwrap();
    let wait = |what: &str, f: &dyn Fn(&View) -> bool, s: u64| { let t = Instant::now(); loop { let v = m.view().unwrap(); if f(&v) { println!("{what}: {:.1}s {} x{} y{} {}/{} err[{}]", t.elapsed().as_secs_f32(), v.state, v.x, v.y, v.sent, v.total, v.error); return v } assert!(t.elapsed().as_secs() < s, "{what} timed out: {} {}", v.state, v.error); std::thread::sleep(Duration::from_millis(50)) } };
    let free = |v: &View| v.task == crate::engine::Task::None;
    println!("{}", wait("connect", &|v| v.ready && free(v), 5).model);
    m.act(|e| e.home(Instant::now())).unwrap(); assert!(wait("home", &free, 60).homed);
    let (f, j) = (frame.to_string(), job.clone()); m.act(move |e| e.frame(&f, &j, Instant::now())).unwrap(); assert!(wait("frame", &free, 30).framed);
    let j = job.clone(); m.act(move |e| e.fire(&j, Instant::now())).unwrap();
    std::thread::sleep(Duration::from_secs(2)); m.act(|e| { e.pause(); Ok(()) }).unwrap(); let a = wait("paused", &|v| v.state.starts_with("Hold"), 5);
    std::thread::sleep(Duration::from_secs(1)); let b = m.view().unwrap(); println!("still: {} {} -> {} {}", a.x, a.y, b.x, b.y);
    m.act(|e| { e.resume(); Ok(()) }).unwrap(); wait("resumed", &|v| v.state.starts_with("Run"), 5);
    std::thread::sleep(Duration::from_secs(2)); let t = Instant::now(); m.act(|e| { e.stop("stopped"); Ok(()) }).unwrap(); println!("stop took {:?}", t.elapsed());
    std::thread::sleep(Duration::from_secs(2)); let v = wait("stopped", &free, 5); assert!(!v.homed && !v.framed);
    let j = job.clone(); assert!(m.act(move |e| e.fire(&j, Instant::now())).is_err());
    wait("answers again", &|v| v.ready && (v.state == "Idle" || v.state.starts_with("Alarm")), 10);
    m.act(|e| e.home(Instant::now())).unwrap(); assert!(wait("home again", &free, 60).homed);
    let short = job.lines().take(20).chain(["M5", "G0 X0 Y0"]).collect::<Vec<_>>().join("\n");
    let (f, j) = (frame.to_string(), short.clone()); m.act(move |e| e.frame(&f, &j, Instant::now())).unwrap(); wait("frame 2", &free, 30);
    m.act(move |e| e.fire(&short, Instant::now())).unwrap(); let v = wait("whole job", &free, 90); assert!(v.finished && v.error.is_empty());
    m.close();
  }
}
