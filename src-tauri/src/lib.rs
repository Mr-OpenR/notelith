// SPDX-License-Identifier: MIT
// Notelith desktop shell. All app logic lives in the web front end (src/);
// this only opens the window and provides file, dialog and link-opening access.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running Notelith");
}
