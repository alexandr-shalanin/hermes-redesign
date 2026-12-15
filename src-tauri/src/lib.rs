#[tauri::command]
async fn system_font_families() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        font_kit::source::SystemSource::new()
            .all_families()
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(target_os = "macos")]
fn apply_native_icon(app: &tauri::AppHandle, bytes: &'static [u8]) -> Result<(), String> {
    use objc2::{AllocAnyThread, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::NSData;

    app.run_on_main_thread(move || {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let data = NSData::with_bytes(bytes);
        let Some(image) = NSImage::initWithData(NSImage::alloc(), &data) else {
            return;
        };
        let application = NSApplication::sharedApplication(mtm);
        // SAFETY: Called on the main thread with a valid NSImage.
        unsafe {
            application.setApplicationIconImage(Some(&image));
        }
    })
    .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "macos"))]
fn apply_native_icon(app: &tauri::AppHandle, bytes: &'static [u8]) -> Result<(), String> {
    use tauri::image::Image;
    use tauri::Manager;

    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    let image = Image::from_bytes(bytes).map_err(|error| error.to_string())?;
    window.set_icon(image).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_app_icon(app: tauri::AppHandle, icon: String) -> Result<(), String> {
    let bytes: &'static [u8] = match icon.as_str() {
        "daylight" => include_bytes!("../icons/app-icon-daylight.png"),
        _ => include_bytes!("../icons/app-icon-midnight.png"),
    };
    apply_native_icon(&app, bytes)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_websocket::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![system_font_families, set_app_icon]);

    #[cfg(target_os = "windows")]
    let builder = builder.setup(|app| {
        use tauri::Manager;
        if let Some(window) = app.get_webview_window("main") {
            window.set_decorations(false)?;
        }
        Ok(())
    });

    builder
        .run(tauri::generate_context!())
        .expect("error while running Hermes desktop");
}
