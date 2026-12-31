//! GRBL sender without any I/O: feed it what the port received, write out what it returns.
use serde::Serialize;
use std::collections::VecDeque;
use std::time::{Duration, Instant};

const RESET: u8 = 0x18;
const IN_FLIGHT: usize = 1024; // bytes sent but not yet answered; the machine reports a 65535 byte buffer
const POLL: Duration = Duration::from_millis(250); // faster polling slowed the real machine down
const SILENCE: Duration = Duration::from_secs(5);
const HOME_SILENCE: Duration = Duration::from_secs(60); // homing may not answer until it is done

#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Task { None, Check, Home, Frame, Laser } // Check = reading who the machine is ($I) and its settings ($$); never writes anything

#[derive(Clone, Serialize)]
pub struct View {
  pub ready: bool,
  pub state: String, // as the machine says: Idle, Run, Hold:0, Alarm...
  pub task: Task,
  pub sent: usize,
  pub total: usize,
  pub x: f64,
  pub y: f64,
  pub homed: bool,
  pub framed: bool,
  pub finished: bool, // the last laser job ran to its end
  pub error: String,
  pub model: String, // what $I answered; empty until read
  pub mode: Option<f64>, // $32, laser mode
  pub smax: Option<f64>, // $30
  pub bedx: Option<f64>, // $130
  pub bedy: Option<f64>, // $131
}

pub struct Engine {
  out: Vec<u8>,
  line: Vec<u8>,
  queue: VecDeque<String>,
  flight: VecDeque<String>,
  view: View,
  job: Option<String>, // text the running frame is for
  framed: Option<String>,
  idles: u8,
  go_on: bool, // resume asked for, not yet running again
  nudged: Option<Instant>, // when ~ was last sent for it
  known: bool, // $I and $$ were asked on this connection
  polled: Instant,
  heard: Instant,
}

/// Only the code of each line. Refuses anything that is not plain G / M code ($ settings, realtime characters, other bytes).
fn clean(text: &str) -> Result<Vec<String>, String> {
  let mut v = vec![];
  for l in text.lines() {
    let c = l.split(';').next().unwrap_or("").trim().to_uppercase();
    if c.is_empty() { continue }
    let ok = c.starts_with(['G', 'M']) && c.chars().all(|ch| ch.is_ascii_alphanumeric() || " .-+".contains(ch));
    if !ok || c.len() > 200 { return Err(format!("bad line: {l}")) }
    v.push(c)
  }
  if v.is_empty() { Err("empty job".into()) } else { Ok(v) }
}
/// True when a line could turn the beam on.
fn beam(l: &str) -> bool {
  let l: String = l.chars().filter(|c| *c != ' ').collect();
  let word = |k: char| l.match_indices(k).filter_map(|(i, _)| {
    let n: String = l[i + 1..].chars().take_while(|c| c.is_ascii_digit() || ".+-".contains(*c)).collect();
    n.parse::<f64>().ok()
  }).collect::<Vec<_>>();
  word('S').iter().any(|s| *s != 0.0) || word('M').iter().any(|m| *m == 3.0 || *m == 4.0)
}

const EDGE: f64 = 0.01; // mm of slack when comparing places
type Area = [f64; 4]; // x0, y0, x1, y1
/// Everything the lines reach with G1, and with any move. Only absolute straight moves in mm are understood; anything else is refused rather than guessed.
fn reach(lines: &[String]) -> Result<(Option<Area>, Option<Area>), String> {
  let grow = |a: &mut Option<Area>, x: f64, y: f64| *a = Some(a.map_or([x, y, x, y], |b| [b[0].min(x), b[1].min(y), b[2].max(x), b[3].max(y)]));
  let (mut cut, mut all, mut x, mut y, mut g) = (None, None, 0.0, 0.0, 0);
  for l in lines {
    let c: String = l.chars().filter(|c| *c != ' ').collect();
    let (mut nx, mut ny, mut moves, mut i) = (x, y, false, 0);
    while i < c.len() { // clean() let only ASCII through
      let k = c.as_bytes()[i];
      let n: String = c[i + 1..].chars().take_while(|c| c.is_ascii_digit() || ".+-".contains(*c)).collect();
      i += 1 + n.len();
      let v: f64 = n.parse().map_err(|_| format!("bad line: {l}"))?;
      match k {
        b'G' if v == 0.0 || v == 1.0 => g = v as i32,
        b'G' if [4.0, 21.0, 54.0, 90.0].contains(&v) => {}
        b'X' => { nx = v; moves = true }
        b'Y' => { ny = v; moves = true }
        b'M' | b'S' | b'F' | b'P' => {}
        _ => return Err(format!("not allowed in a job: {l}")),
      }
    }
    if moves {
      if g == 1 { grow(&mut cut, x, y); grow(&mut cut, nx, ny) }
      grow(&mut all, nx, ny);
      (x, y) = (nx, ny);
    }
  }
  Ok((cut, all))
}

impl Engine {
  pub fn new(now: Instant) -> Self {
    let view = View { ready: false, state: String::new(), task: Task::None, sent: 0, total: 0, x: 0.0, y: 0.0, homed: false, framed: false, finished: false, error: String::new(), model: String::new(), mode: None, smax: None, bedx: None, bedy: None };
    Engine { out: vec![], line: vec![], queue: VecDeque::new(), flight: VecDeque::new(), view, job: None, framed: None, idles: 0, go_on: false, nudged: None, known: false, polled: now - POLL, heard: now }
  }
  pub fn view(&self) -> View { View { framed: self.framed.is_some(), ..self.view.clone() } }
  pub fn busy(&self) -> bool { self.view.task != Task::None }

  fn start(&mut self, task: Task, lines: Vec<String>, now: Instant) {
    self.view = View { task, sent: 0, total: lines.len(), finished: false, error: String::new(), ..self.view.clone() };
    self.queue = lines.into();
    self.flight.clear();
    self.idles = 0;
    self.go_on = false;
    self.heard = now;
  }
  fn free(&self, states: &[&str]) -> Result<(), String> {
    if self.busy() { return Err("busy".into()) }
    if !self.view.ready || !states.contains(&self.view.state.split(':').next().unwrap_or("")) { return Err(format!("machine is not ready ({})", self.view.state)) }
    Ok(())
  }
  pub fn home(&mut self, now: Instant) -> Result<(), String> {
    self.free(&["Idle", "Alarm"])?;
    self.view.homed = false;
    self.framed = None;
    self.start(Task::Home, vec!["$H".into()], now);
    Ok(())
  }
  pub fn frame(&mut self, frame: &str, job: &str, now: Instant) -> Result<(), String> {
    self.free(&["Idle"])?;
    if !self.view.homed { return Err("home first".into()) }
    let lines = clean(frame)?;
    if lines.iter().any(|l| beam(l)) { return Err("a frame may not turn the beam on".into()) }
    let ((round, moved), (burn, went)) = (reach(&lines)?, reach(&clean(job)?)?);
    let (Some(r), Some(b)) = (round, burn) else { return Err("nothing to trace".into()) };
    if r[0] > b[0] + EDGE || r[1] > b[1] + EDGE || r[2] < b[2] - EDGE || r[3] < b[3] - EDGE { return Err("the trace does not go round the whole job".into()) }
    for a in [moved, went].into_iter().flatten() {
      if a[0] < -EDGE || a[1] < -EDGE || self.view.bedx.is_some_and(|w| a[2] > w + EDGE) || self.view.bedy.is_some_and(|h| a[3] > h + EDGE) { return Err("the job leaves the machine's work area".into()) }
    }
    self.framed = None;
    self.job = Some(job.into());
    self.start(Task::Frame, lines, now);
    Ok(())
  }
  pub fn fire(&mut self, job: &str, now: Instant) -> Result<(), String> {
    self.free(&["Idle"])?;
    if !self.view.homed { return Err("home first".into()) }
    if self.framed.as_deref() != Some(job) { return Err("frame this job first".into()) }
    if self.view.mode.is_some_and(|m| m != 1.0) { return Err("laser mode is off on this machine ($32 is not 1): the beam would stay on while the head stands still".into()) }
    // M4 turns the beam off when the head stands still, so a pulled cable cannot leave it burning one spot
    let lines = clean(job)?.into_iter().map(|l| if l == "M3" || l.starts_with("M3 ") { l.replacen("M3", "M4", 1) } else { l }).collect();
    self.start(Task::Laser, lines, now);
    Ok(())
  }
  pub fn unframe(&mut self) { if !self.busy() { self.framed = None } }
  pub fn pause(&mut self) { if matches!(self.view.task, Task::Frame | Task::Laser) { self.go_on = false; self.out.push(b'!') } }
  /// The machine ignores ~ while it is still slowing down (Hold:1), so it is sent when a status says Hold:0.
  /// Only once: the machine takes 3 s to get going, and repeating ~ in that time made the real one stop answering.
  pub fn resume(&mut self) { self.go_on = matches!(self.view.task, Task::Frame | Task::Laser); self.nudged = None }
  /// Soft reset: beam off and motion dead at once. The position can no longer be trusted.
  pub fn stop(&mut self, why: &str) {
    self.out = vec![RESET];
    self.queue.clear();
    self.flight.clear();
    self.framed = None;
    self.job = None;
    self.view.homed = false;
    self.view.task = Task::None;
    self.view.error = why.into();
  }

  /// The position can no longer be trusted: home and trace again.
  fn lost(&mut self) { self.view.homed = false; self.framed = None; self.view.finished = false }
  fn done(&mut self) {
    match self.view.task {
      Task::Check => {}
      Task::Home => self.view.homed = true,
      Task::Frame => self.framed = self.job.take(),
      Task::Laser => self.view.finished = true,
      Task::None => {}
    }
    self.view.task = Task::None;
  }
  fn got(&mut self, l: &str) {
    if let Some(s) = l.strip_prefix('<') {
      let mut f = s.trim_end_matches('>').split('|');
      self.view.state = f.next().unwrap_or("").into();
      self.view.ready = true;
      for p in f {
        if let Some(m) = p.strip_prefix("MPos:") {
          let mut n = m.split(',').filter_map(|v| v.parse().ok());
          self.view.x = n.next().unwrap_or(self.view.x);
          self.view.y = n.next().unwrap_or(self.view.y);
        }
      }
      if self.view.state.starts_with("Alarm") { self.view.homed = false; self.framed = None }
      if !self.busy() && !self.known && ["Idle", "Alarm"].contains(&self.view.state.split(':').next().unwrap_or("")) {
        self.known = true;
        let error = self.view.error.clone();
        self.view = View { model: String::new(), mode: None, smax: None, bedx: None, bedy: None, ..self.view.clone() };
        self.start(Task::Check, vec!["$I".into(), "$$".into()], self.heard);
        self.view.error = error;
        return
      }
      if !self.busy() { return }
      if self.view.task == Task::Check { if self.queue.is_empty() && self.flight.is_empty() { self.done() } return }
      if !self.view.state.starts_with("Hold") && !self.view.state.starts_with("Door") { self.go_on = false }
      else if self.go_on && self.view.state.ends_with(":0") && self.nudged.is_none_or(|t| self.heard - t > Duration::from_secs(10)) { self.nudged = Some(self.heard); self.out.push(b'~') }
      if self.view.state.starts_with("Alarm") && self.view.task != Task::Home { return self.stop("alarm") }
      // two in a row, asked after the last answer: the first may be older than the last move
      self.idles = if self.queue.is_empty() && self.flight.is_empty() && self.view.state == "Idle" { self.idles + 1 } else { 0 };
      if self.idles >= 2 { self.done() }
    } else if self.view.task == Task::Check && (l == "ok" || l.starts_with("error:")) { // a machine that does not know $I is only unknown, not in trouble
      self.flight.pop_front();
    } else if self.view.task == Task::Check && l.starts_with('[') {
      if self.view.model.len() < 600 { self.view.model.push_str(l) }
    } else if self.view.task == Task::Check && l.starts_with('$') {
      if let Some((k, v)) = l.split_once('=') {
        let v = v.split_whitespace().next().and_then(|v| v.parse().ok());
        match k { "$30" => self.view.smax = v, "$32" => self.view.mode = v, "$130" => self.view.bedx = v, "$131" => self.view.bedy = v, _ => {} }
      }
    } else if !self.busy() && (l.starts_with("GrblHAL") || l.starts_with("Grbl ")) { // our own reset also greets, but by then nothing is trusted any more
      if self.view.homed || self.framed.is_some() { self.lost(); self.view.error = "the machine restarted".into() }
    } else if self.busy() {
      if l == "ok" {
        if self.flight.pop_front().is_some() { self.view.sent += 1 }
      } else if l.starts_with("error:") {
        let at = self.flight.front().cloned().unwrap_or_default();
        self.stop(&format!("{l} at \"{at}\""))
      } else if l.starts_with("ALARM:") { self.stop(l) }
      else if l.starts_with("GrblHAL") || l.starts_with("Grbl ") { self.stop("the machine restarted") }
    }
  }
  /// One step: takes received bytes, returns bytes to write.
  pub fn tick(&mut self, input: &[u8], now: Instant) -> Vec<u8> {
    if !input.is_empty() { self.heard = now }
    for b in input {
      if *b == b'\n' || *b == b'\r' {
        let l = String::from_utf8_lossy(&std::mem::take(&mut self.line)).trim().to_string();
        if !l.is_empty() { self.got(&l) }
      } else if self.line.len() < 4096 { self.line.push(*b) }
    }
    let quiet = now.duration_since(self.heard);
    if quiet > (if self.view.task == Task::Home { HOME_SILENCE } else { SILENCE }) {
      self.view.ready = false;
      self.lost(); // it may have been switched off, moved by hand or swapped
      self.known = false;
      if self.busy() { self.stop("no answer from the machine") }
    }
    while let Some(l) = self.queue.front() {
      if !self.flight.is_empty() && self.flight.iter().map(|f| f.len() + 1).sum::<usize>() + l.len() + 1 > IN_FLIGHT { break }
      let l = self.queue.pop_front().unwrap();
      self.out.extend_from_slice(l.as_bytes());
      self.out.push(b'\n');
      self.flight.push_back(l);
    }
    if now.duration_since(self.polled) >= POLL { self.polled = now; self.out.push(b'?') }
    std::mem::take(&mut self.out)
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  const IDLE: &[u8] = b"<Idle|MPos:1.000,2.000,0.000|FS:0,0>\r\n";
  const FRAME: &str = "G21\nG90\nM5\nG0 X0 Y0\nG1 X9 F6000 ; lap\n";
  const JOB: &str = "G21\nM3 S0 ; cut\nG1 X5 F100 S1000\nM5\n";
  struct Rig { e: Engine, t: Instant, sent: Vec<u8> }
  impl Rig {
    fn new() -> Self { let t = Instant::now(); let mut r = Rig { e: Engine::new(t), t, sent: vec![] }; r.rx(IDLE); r.finish(); r }
    fn rx(&mut self, b: &[u8]) { self.t += Duration::from_millis(260); let o = self.e.tick(b, self.t); self.sent.extend(o) }
    fn finish(&mut self) { for _ in 0..200 { if !self.e.busy() { return } self.rx(b"ok\r\n"); self.rx(IDLE) } panic!("never finished") }
    fn ready(&mut self) { self.e.home(self.t).unwrap(); self.finish(); self.e.frame(FRAME, JOB, self.t).unwrap(); self.finish() }
    fn text(&self) -> String { String::from_utf8_lossy(&self.sent).replace('?', "") }
  }
  #[test] fn order_is_home_frame_fire() {
    let mut r = Rig::new();
    assert!(r.e.frame(FRAME, JOB, r.t).is_err() && r.e.fire(JOB, r.t).is_err());
    r.e.home(r.t).unwrap(); r.finish();
    assert!(r.e.fire(JOB, r.t).is_err());
    r.e.frame(FRAME, JOB, r.t).unwrap(); r.finish();
    assert!(r.e.fire("G21\nG1 X6 S1000\nM5", r.t).is_err(), "a changed job needs its own frame");
    r.e.fire(JOB, r.t).unwrap(); r.finish();
    assert!(r.e.view().finished && r.text().contains("M4 S0\nG1 X5 F100 S1000\nM5\n") && !r.text().contains("M3"));
  }
  #[test] fn frame_cannot_fire_and_junk_is_refused() {
    let mut r = Rig::new(); r.e.home(r.t).unwrap(); r.finish();
    for bad in ["G1 X1 S1", "G1X1S0.5", "M3", "M04 S0", "M5 M3", "$32=0", "G1 X1 !", "G1 X\u{0e01}", ""] { assert!(r.e.frame(bad, JOB, r.t).is_err(), "{bad}") }
  }
  #[test] fn trouble_resets_and_needs_a_new_frame() {
    for bad in [&b"error:20\r\n"[..], b"ALARM:2\r\n", b"<Alarm|MPos:0,0,0>\r\n", b"GrblHAL 1.1f\r\n"] {
      let mut r = Rig::new(); r.ready(); r.e.fire(JOB, r.t).unwrap(); r.rx(b""); r.sent.clear(); r.rx(bad);
      assert_eq!(r.sent[0], RESET);
      let v = r.e.view(); assert!(!v.homed && !v.framed && !v.finished && v.error != "" && v.task == Task::None);
    }
  }
  #[test] fn silence_resets() {
    let mut r = Rig::new(); r.ready(); r.e.fire(JOB, r.t).unwrap();
    for _ in 0..25 { r.rx(b"") }
    assert!(r.sent.contains(&RESET) && r.e.view().error.contains("no answer") && !r.e.view().ready);
  }
  #[test] fn resume_waits_until_the_head_stands_still() {
    let mut r = Rig::new(); r.ready(); r.e.fire(JOB, r.t).unwrap(); r.e.pause(); r.rx(b"<Hold:1|MPos:0,0,0>\r\n"); r.e.resume(); r.sent.clear();
    r.rx(b"<Hold:1|MPos:0,0,0>\r\n"); assert!(!r.sent.contains(&b'~'));
    r.rx(b"<Hold:0|MPos:0,0,0>\r\n"); assert!(r.sent.contains(&b'~')); r.sent.clear();
    r.rx(b"<Hold:0|MPos:0,0,0>\r\n"); assert!(!r.sent.contains(&b'~'), "sent once");
    r.rx(b"<Run|MPos:0,0,0>\r\n"); r.rx(b"<Hold:0|MPos:0,0,0>\r\n"); assert!(!r.sent.contains(&b'~'), "a later hold on the machine is respected");
  }
  #[test] fn stop_drops_what_was_queued() {
    let mut r = Rig::new(); r.ready(); r.e.fire(JOB, r.t).unwrap(); r.e.stop("stopped"); r.sent.clear(); r.rx(b"");
    assert_eq!(r.sent, [RESET, b'?']);
  }
  /// Answers one ok for every line, like the machine does, until the job is over. Returns the most bytes ever waiting.
  fn play(r: &mut Rig) -> usize {
    let (mut wait, mut most, mut ok) = (VecDeque::new(), 0, String::new());
    for _ in 0..200_000 {
      if !r.e.busy() { return most }
      r.sent.clear(); r.rx(format!("{ok}<{}|MPos:0,0,0>\r\n", if wait.is_empty() { "Idle" } else { "Run" }).as_bytes()); ok.clear();
      for l in r.text().split_inclusive('\n') { wait.push_back(l.len()) }
      most = most.max(wait.iter().sum());
      for _ in 0..wait.len().min(20) { wait.pop_front(); ok += "ok\r\n" }
    }
    panic!("never finished")
  }
  /// A picture: Y is given once a line, the rest are X-only moves; the trace has to go round all of it.
  #[test] fn picture_job_is_checked_and_sent_whole() {
    let mut job = String::from("G21\nG90\nM4 S0\n");
    for y in 0..40 { job += &format!("G0 X{} Y{}.5\nG1 X10 F3000 S0\n", if y % 2 == 0 { 9 } else { 31 }, y + 5); for x in 10..30 { job += &format!("G1 X{x}.5 S{}\n", x * 9) } job += "G1 X31 S0\n" }
    job += "M5\n";
    let mut r = Rig::new(); r.e.home(r.t).unwrap(); r.finish();
    for bad in ["G0 X9 Y5\nG1 X30 Y44.5", "G0 X9 Y6\nG1 X31 Y44.5", "G0 X9 Y5\nG1 X31 Y44"] { assert!(r.e.frame(bad, &job, r.t).unwrap_err().contains("whole job"), "{bad}") }
    r.e.frame("G0 X9 Y5\nG1 X31 Y44.5", &job, r.t).unwrap(); r.finish();
    r.e.fire(&job, r.t).unwrap();
    assert!(play(&mut r) <= IN_FLIGHT);
    let v = r.e.view(); assert!(v.finished && v.error.is_empty() && v.sent == v.total && v.total == job.lines().count());
  }
  #[test] fn long_job_keeps_within_the_buffer() {
    let mut r = Rig::new(); r.e.home(r.t).unwrap(); r.finish();
    let job = "G1 X100.123 Y100.123 S500\n".repeat(500);
    r.e.frame("G1 X100.123 Y100.123 F6000", &job, r.t).unwrap(); r.finish(); r.sent.clear(); r.e.fire(&job, r.t).unwrap(); r.rx(b"");
    assert!(r.sent.len() <= IN_FLIGHT + 1 && r.sent.len() > 900);
  }
  #[test] fn one_idle_is_not_the_end_and_running_machine_is_left_alone() {
    let mut r = Rig::new(); r.e.home(r.t).unwrap(); r.rx(b""); r.rx(b"ok\r\n"); r.rx(IDLE); assert!(r.e.busy()); r.rx(IDLE); assert!(!r.e.busy());
    r.rx(b"<Run|MPos:0,0,0>\r\n"); assert!(r.e.home(r.t).is_err());
  }
  #[test] fn restart_or_silence_between_jobs_needs_home_and_a_new_frame() {
    let mut r = Rig::new(); r.ready(); assert!(r.e.view().framed);
    r.rx(b"\r\nGrblHAL 1.1f ['$' or '$HELP' for help]\r\n"); r.rx(IDLE);
    let v = r.e.view(); assert!(!v.homed && !v.framed && v.error.contains("restarted") && r.e.fire(JOB, r.t).is_err());
    let mut r = Rig::new(); r.ready(); for _ in 0..25 { r.rx(b"") } r.rx(IDLE); r.finish();
    let v = r.e.view(); assert!(v.ready && !v.homed && !v.framed && r.e.fire(JOB, r.t).is_err());
  }
  #[test] fn trace_must_go_round_the_job_and_stay_on_the_bed() {
    let mut r = Rig::new(); r.e.home(r.t).unwrap(); r.finish();
    for bad in ["G21", "G0 X9 Y9", "G1 X4 F6000", "G1 X9999\nG1 X-5", "G91\nG1 X9", "G2 X9 Y0 I4 J0"] { assert!(r.e.frame(bad, JOB, r.t).is_err(), "{bad}") }
    for bad in ["G20\nG1 X1 S9", "G1 X5 Y-3 S9", "M5"] { assert!(r.e.frame("G1 X-9 Y-9\nG1 X9 Y9", bad, r.t).is_err(), "{bad}") }
    r.e.frame(FRAME, JOB, r.t).unwrap();
  }
  fn told(settings: &str) -> Rig {
    let t = Instant::now(); let mut r = Rig { e: Engine::new(t), t, sent: vec![] };
    r.rx(IDLE); assert!(r.text().contains("$I\n$$\n") && r.e.home(r.t).is_err(), "asks first");
    r.rx(format!("[VER:1.1f.20240724:AlgoLaser Alpha MK2]\r\nok\r\n{settings}ok\r\n").as_bytes()); r.rx(IDLE); assert!(!r.e.busy()); r
  }
  #[test] fn machine_is_identified_and_its_own_limits_hold() {
    let mut r = told("$30=1000.000\r\n$32=1\r\n$130=400.000\r\n$131=300.000\r\n"); let v = r.e.view();
    assert!(v.model.contains("MK2") && v.smax == Some(1000.0) && v.mode == Some(1.0) && v.bedx == Some(400.0) && v.bedy == Some(300.0));
    r.e.home(r.t).unwrap(); r.finish();
    assert!(r.e.frame("G1 X10 Y350", "G1 X10 Y350 S9", r.t).unwrap_err().contains("work area"));
    r.e.frame("G1 X10 Y290", "G1 X10 Y290 S9", r.t).unwrap(); r.finish(); r.e.fire("G1 X10 Y290 S9", r.t).unwrap();
  }
  #[test] fn no_fire_without_laser_mode() { let mut r = told("$32=0\r\n"); r.ready(); assert!(r.e.fire(JOB, r.t).unwrap_err().contains("$32")); }
  #[test] fn unknown_machine_is_not_reset() {
    let t = Instant::now(); let mut r = Rig { e: Engine::new(t), t, sent: vec![] };
    r.rx(b"<Alarm|MPos:0,0,0>\r\n"); r.rx(b"error:3\r\nerror:3\r\n"); r.rx(b"<Alarm|MPos:0,0,0>\r\n");
    assert!(!r.e.busy() && !r.sent.contains(&RESET) && r.e.view().model.is_empty()); r.e.home(r.t).unwrap();
  }
}
