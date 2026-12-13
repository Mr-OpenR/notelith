// SPDX-License-Identifier: MIT
// Notelith desktop shell. All app logic lives in the web front end (src/);
// this opens the window and provides file, dialog and link-opening access,
// plus a few fast native helpers:
//
// - `scan_vault` lists a whole vault in one call (instead of one call per folder).
// - `read_text_files` reads many notes in one call, in parallel.
// - `resolve_open_target` turns a file or folder path into "which vault, which note".
// - Launch requests (command-line paths, "Open with", notelith:// links from
//   other apps) are queued and handed to the front end by `take_launch_args`.
//   A second copy of the app forwards its request to the running window.

use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Emitter, Manager};

/// Folders never walked into: they can be huge and never hold notes.
/// Every folder whose name starts with "." is skipped as well.
const SKIP_DIRS: &[&str] = &["node_modules"];
/// Deepest folder level scanned, as a guard against loops through links.
const MAX_DEPTH: usize = 64;
/// The URL scheme other apps use to open things in Notelith.
const SCHEME: &str = "notelith:";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    path: String,
    is_folder: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    mtime: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    size: Option<u64>,
}

fn mtime_ms(meta: &fs::Metadata) -> Option<f64> {
    let d = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(d.as_secs_f64() * 1000.0)
}

/// Join a vault-relative path ("Folder/Note.md") to the vault root, refusing
/// anything that would leave the vault ("..", absolute paths, drive letters).
fn safe_join(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel);
    let mut out = root.to_path_buf();
    for c in rel_path.components() {
        match c {
            Component::Normal(part) => out.push(part),
            Component::CurDir => {}
            _ => return Err(format!("path is outside the vault: {rel}")),
        }
    }
    Ok(out)
}

fn walk(dir: &Path, rel: &str, depth: usize, out: &mut Vec<Entry>, seen: &mut HashSet<PathBuf>) {
    if depth > MAX_DEPTH {
        return;
    }
    let Ok(read) = fs::read_dir(dir) else { return };
    let mut subdirs: Vec<(PathBuf, String)> = Vec::new();
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let Ok(kind) = item.file_type() else { continue };
        // Follow links to files and folders, but never walk the same folder twice.
        let meta = if kind.is_symlink() { fs::metadata(item.path()) } else { item.metadata() };
        let Ok(meta) = meta else { continue };
        let path = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        if meta.is_dir() {
            if SKIP_DIRS.contains(&name.as_str()) {
                continue;
            }
            if kind.is_symlink() {
                let Ok(real) = fs::canonicalize(item.path()) else { continue };
                if !seen.insert(real) {
                    continue;
                }
            }
            out.push(Entry { path: path.clone(), is_folder: true, mtime: None, size: None });
            subdirs.push((item.path(), path));
        } else if meta.is_file() {
            out.push(Entry { path, is_folder: false, mtime: mtime_ms(&meta), size: Some(meta.len()) });
        }
    }
    for (abs, rel) in subdirs {
        walk(&abs, &rel, depth + 1, out, seen);
    }
}

/// Every file and folder in the vault, with modified time and size, in one call.
#[tauri::command]
async fn scan_vault(root: String) -> Result<Vec<Entry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = PathBuf::from(root);
        if !root.is_dir() {
            return Err(format!("not a folder: {}", root.display()));
        }
        let mut out = Vec::new();
        let mut seen = HashSet::new();
        if let Ok(real) = fs::canonicalize(&root) {
            seen.insert(real);
        }
        walk(&root, "", 0, &mut out, &mut seen);
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn read_text(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    let text = String::from_utf8_lossy(&bytes);
    // Same result as the browser's TextDecoder: drop a leading byte-order mark.
    Some(text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned())
}

/// Read many notes at once, spread over the CPU cores. Unreadable files give null.
#[tauri::command]
async fn read_text_files(root: String, paths: Vec<String>) -> Result<Vec<Option<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = PathBuf::from(root);
        let full: Vec<Option<PathBuf>> = paths.iter().map(|p| safe_join(&root, p).ok()).collect();
        let workers = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).clamp(1, 8);
        let mut out: Vec<Option<String>> = vec![None; full.len()];
        if full.len() < 16 || workers == 1 {
            for (slot, p) in out.iter_mut().zip(&full) {
                *slot = p.as_deref().and_then(read_text);
            }
            return Ok(out);
        }
        let chunk = full.len().div_ceil(workers);
        std::thread::scope(|scope| {
            for (slots, inputs) in out.chunks_mut(chunk).zip(full.chunks(chunk)) {
                scope.spawn(move || {
                    for (slot, p) in slots.iter_mut().zip(inputs) {
                        *slot = p.as_deref().and_then(read_text);
                    }
                });
            }
        });
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenTarget {
    /// Folder to open as the vault.
    vault: String,
    /// Note to open inside it (vault-relative, "/" separators), if a file was given.
    file: Option<String>,
}

/// For a folder: open it as a vault. For a file: open the nearest folder above
/// it that is already a vault (has a .notelith or .obsidian settings folder),
/// or else the file's own folder, and then the file itself.
#[tauri::command]
fn resolve_open_target(path: String) -> Result<OpenTarget, String> {
    let p = PathBuf::from(&path);
    let meta = fs::metadata(&p).map_err(|e| format!("{path}: {e}"))?;
    if meta.is_dir() {
        return Ok(OpenTarget { vault: path, file: None });
    }
    let parent = p.parent().ok_or("file has no folder")?.to_path_buf();
    let mut vault = parent.clone();
    let mut dir = Some(parent.as_path());
    while let Some(d) = dir {
        if d.join(".notelith").is_dir() || d.join(".obsidian").is_dir() {
            vault = d.to_path_buf();
            break;
        }
        dir = d.parent();
    }
    let rel = p.strip_prefix(&vault).map_err(|e| e.to_string())?;
    let rel = rel.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect::<Vec<_>>().join("/");
    Ok(OpenTarget { vault: vault.to_string_lossy().into_owned(), file: Some(rel) })
}

/// Paths and links waiting for the front end to handle.
#[derive(Default)]
struct LaunchQueue(Mutex<Vec<String>>);

/// Take (and clear) the queued launch requests.
#[tauri::command]
fn take_launch_args(queue: tauri::State<'_, LaunchQueue>) -> Vec<String> {
    std::mem::take(&mut *queue.0.lock().unwrap_or_else(|e| e.into_inner()))
}

/// Keep command-line arguments that name a file or folder, made absolute
/// using the folder the command ran in. notelith:// links are left out here:
/// the deep-link plugin delivers those (see `setup`).
fn launch_items(args: impl IntoIterator<Item = String>, cwd: &Path) -> Vec<String> {
    args.into_iter()
        .filter(|a| !a.is_empty() && !a.starts_with('-') && !a.to_ascii_lowercase().starts_with(SCHEME))
        .map(|a| {
            let p = PathBuf::from(&a);
            let abs = if p.is_absolute() { p } else { cwd.join(p) };
            fs::canonicalize(&abs).map(strip_unc).unwrap_or(abs).to_string_lossy().into_owned()
        })
        .collect()
}

/// Windows canonical paths start with \\?\; the rest of the app expects normal paths.
fn strip_unc(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if !rest.starts_with("UNC\\") => PathBuf::from(rest),
        _ => p,
    }
}

fn queue_launch(app: &AppHandle, items: Vec<String>) {
    if items.is_empty() {
        return;
    }
    if let Some(queue) = app.try_state::<LaunchQueue>() {
        queue.0.lock().unwrap_or_else(|e| e.into_inner()).extend(items);
    }
    // Tell the front end there is something to take (it may not be listening yet;
    // then it takes the queue when it starts).
    let _ = app.emit("notelith://launch", ());
}

fn focus_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cwd = std::env::current_dir().unwrap_or_default();
    let first = launch_items(std::env::args().skip(1), &cwd);

    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        // Must be registered first: a second copy of the app hands its request
        // (paths, notelith:// links) to this one and quits.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            queue_launch(app, launch_items(argv.into_iter().skip(1), Path::new(&cwd)));
            focus_main(app);
        }));
    }
    let app = builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(LaunchQueue(Mutex::new(first)))
        .invoke_handler(tauri::generate_handler![scan_vault, read_text_files, resolve_open_target, take_launch_args])
        .setup(|app| {
            use tauri_plugin_deep_link::DeepLinkExt;
            // Installers register notelith:// for us. Portable builds (AppImage)
            // and development builds register it when they start.
            #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
            let _ = app.deep_link().register_all();
            // A link that started the app, then links that arrive while it runs
            // (including ones forwarded by a second copy of the app).
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                queue_launch(app.handle(), urls.into_iter().map(|u| u.to_string()).collect());
            }
            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                queue_launch(&handle, event.urls().into_iter().map(|u| u.to_string()).collect());
                focus_main(&handle);
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Notelith");

    app.run(|_app, _event| {
        // macOS hands over files chosen with "Open With" as an event, not as arguments.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = _event {
            let items = urls
                .into_iter()
                .filter_map(|u| if u.scheme() == "file" { u.to_file_path().ok().map(|p| p.to_string_lossy().into_owned()) } else { None })
                .collect();
            queue_launch(_app, items);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_join_stays_inside() {
        let root = Path::new("/vault");
        assert_eq!(safe_join(root, "a/b.md").unwrap(), PathBuf::from("/vault/a/b.md"));
        assert_eq!(safe_join(root, "./a.md").unwrap(), PathBuf::from("/vault/a.md"));
        assert!(safe_join(root, "../etc/passwd").is_err());
        assert!(safe_join(root, "a/../../x").is_err());
        assert!(safe_join(root, "/etc/passwd").is_err());
    }

    #[test]
    fn scan_and_read() {
        let dir = std::env::temp_dir().join(format!("notelith-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("Sub/.hidden")).unwrap();
        fs::create_dir_all(dir.join("node_modules/x")).unwrap();
        fs::write(dir.join("a.md"), "\u{feff}hello").unwrap();
        fs::write(dir.join("Sub/b.md"), "world").unwrap();
        fs::write(dir.join("Sub/.hidden/c.md"), "no").unwrap();
        let mut out = Vec::new();
        walk(&dir, "", 0, &mut out, &mut HashSet::new());
        let mut paths: Vec<_> = out.iter().map(|e| (e.path.as_str(), e.is_folder)).collect();
        paths.sort();
        assert_eq!(paths, vec![("Sub", true), ("Sub/b.md", false), ("a.md", false)]);
        assert!(out.iter().find(|e| e.path == "a.md").unwrap().mtime.is_some());

        let texts = tauri::async_runtime::block_on(read_text_files(
            dir.to_string_lossy().into_owned(),
            vec!["a.md".into(), "Sub/b.md".into(), "missing.md".into(), "../escape.md".into()],
        ))
        .unwrap();
        assert_eq!(texts, vec![Some("hello".into()), Some("world".into()), None, None]);

        let target = resolve_open_target(dir.join("Sub/b.md").to_string_lossy().into_owned()).unwrap();
        assert_eq!(target.file.as_deref(), Some("b.md"));
        fs::create_dir_all(dir.join(".notelith")).unwrap();
        let target = resolve_open_target(dir.join("Sub/b.md").to_string_lossy().into_owned()).unwrap();
        assert_eq!(target.file.as_deref(), Some("Sub/b.md"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn launch_items_keep_links_and_make_paths_absolute() {
        let items = launch_items(vec!["--flag".into(), "notelith://open?file=a".into(), "notes".into()], Path::new("/home/me"));
        assert_eq!(items.len(), 1);
        assert!(Path::new(&items[0]).is_absolute());
    }
}
