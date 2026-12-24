mod engine;
mod machine;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .manage(machine::Machine::default())
    .invoke_handler(tauri::generate_handler![
      machine::m_ports, machine::m_open, machine::m_close, machine::m_view, machine::m_home, machine::m_frame, machine::m_unframe, machine::m_fire,
      machine::m_pause, machine::m_stop, machine::m_drives, machine::m_save
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building tauri application")
    .run(|app, ev| if let tauri::RunEvent::Exit = ev { app.state::<machine::Machine>().close() }); // never leave a job running
}
