mod attachments;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::Engine as _;
use tauri::Manager;

struct AppIconState(Mutex<Option<String>>);

#[derive(Default)]
struct SpeechState(Mutex<Option<Arc<Mutex<Option<Child>>>>>);

const LOCAL_STT_WORKER_SCRIPT: &str = r#"
import contextlib, json, sys
import whisper
try:
    with contextlib.redirect_stdout(sys.stderr):
        model = whisper.load_model("base")
    print(json.dumps({"ready": True}), flush=True)
except Exception as exc:
    print(json.dumps({"ready": False, "error": "Could not load local Whisper: %s" % exc}), flush=True)
    sys.exit(0)
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        req = json.loads(line)
        with contextlib.redirect_stdout(sys.stderr):
            result = model.transcribe(
                req["path"],
                fp16=False,
                verbose=False,
                task="transcribe",
                condition_on_previous_text=False,
            )
        text = " ".join(
            seg.get("text", "").strip()
            for seg in result.get("segments", [])
            if seg.get("text")
        )
        print(json.dumps({"ok": True, "text": text.strip()}, ensure_ascii=False), flush=True)
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), flush=True)
"#;

struct LocalSttWorker {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
}

struct LocalSttState(Arc<Mutex<Option<LocalSttWorker>>>);

impl Drop for LocalSttState {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.0.lock() {
            if let Some(mut worker) = guard.take() {
                let _ = worker.child.kill();
                let _ = worker.child.wait();
            }
        }
    }
}

fn local_whisper_binary() -> Option<PathBuf> {
    for candidate in ["/opt/homebrew/bin/whisper", "/usr/local/bin/whisper"] {
        let path = PathBuf::from(candidate);
        if path.is_file() {
            return Some(path);
        }
    }
    None
}

fn local_whisper_python() -> Option<PathBuf> {
    let whisper = local_whisper_binary()?;
    let source = std::fs::read_to_string(&whisper).ok()?;
    let first_line = source.lines().next()?.trim();
    let shebang = first_line.strip_prefix("#!")?.trim();
    let mut parts = shebang.split_whitespace();
    let interpreter = parts.next()?;
    let path = PathBuf::from(interpreter);
    if path.is_file() {
        return Some(path);
    }
    None
}

fn local_tool_path_env() -> String {
    let current_path = std::env::var("PATH").unwrap_or_default();
    if current_path.split(':').any(|part| part == "/opt/homebrew/bin") {
        current_path
    } else {
        format!("/opt/homebrew/bin:/usr/local/bin:{current_path}")
    }
}

fn spawn_local_stt_worker() -> Result<LocalSttWorker, String> {
    let python = local_whisper_python().ok_or_else(|| {
        "Local transcription requires the Whisper CLI. Install it with: brew install openai-whisper"
            .to_string()
    })?;
    let mut command = Command::new(&python);
    command
        .arg("-u")
        .arg("-c")
        .arg(LOCAL_STT_WORKER_SCRIPT)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .env("PATH", local_tool_path_env());
    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not start local transcription: {error}"))?;
    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Could not open local transcription input.".to_string())?;
    let stdout_child = child
        .stdout
        .take()
        .ok_or_else(|| "Could not open local transcription output.".to_string())?;
    let mut stdout = BufReader::new(stdout_child);
    let mut ready_line = String::new();
    let read = stdout.read_line(&mut ready_line);
    let ready = match read {
        Ok(count) if count > 0 => serde_json::from_str::<serde_json::Value>(ready_line.trim())
            .ok()
            .and_then(|value| value.get("ready").and_then(|flag| flag.as_bool()))
            .unwrap_or(false),
        _ => false,
    };
    if !ready {
        let message = serde_json::from_str::<serde_json::Value>(ready_line.trim())
            .ok()
            .and_then(|value| value.get("error").and_then(|error| error.as_str()).map(str::to_string))
            .unwrap_or_else(|| "Local Whisper could not start.".to_string());
        let _ = child.kill();
        let _ = child.wait();
        return Err(message);
    }
    Ok(LocalSttWorker {
        child,
        stdin,
        stdout,
    })
}

fn stop_local_stt_worker(shared: &Arc<Mutex<Option<LocalSttWorker>>>) {
    if let Ok(mut guard) = shared.lock() {
        if let Some(mut worker) = guard.take() {
            let _ = worker.child.kill();
            let _ = worker.child.wait();
        }
    }
}

fn ensure_local_stt_worker(shared: &Arc<Mutex<Option<LocalSttWorker>>>) -> Result<(), String> {
    let mut guard = shared
        .lock()
        .map_err(|_| "Local transcription is unavailable.".to_string())?;
    if guard.is_some() {
        return Ok(());
    }
    *guard = Some(spawn_local_stt_worker()?);
    Ok(())
}

fn transcribe_local_blocking(
    shared: &Arc<Mutex<Option<LocalSttWorker>>>,
    data_url: &str,
) -> Result<String, String> {
    let encoded = data_url
        .split_once(";base64,")
        .map(|(_, payload)| payload.trim())
        .ok_or_else(|| "The recording was not a valid audio payload.".to_string())?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .map_err(|error| format!("Could not decode the recording: {error}"))?;
    if bytes.is_empty() {
        return Err("The recording was empty.".to_string());
    }
    let mime = data_url
        .strip_prefix("data:")
        .and_then(|rest| rest.split_once(';'))
        .map(|(kind, _)| kind)
        .unwrap_or("audio/wav");
    let extension = if mime.contains("wav") {
        "wav"
    } else if mime.contains("ogg") {
        "ogg"
    } else if mime.contains("mpeg") || mime.contains("mp3") {
        "mp3"
    } else if mime.contains("mp4") || mime.contains("m4a") {
        "m4a"
    } else {
        "webm"
    };

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_nanos())
        .unwrap_or(0);
    let work_dir = std::env::temp_dir().join(format!("hermes-voice-{}-{stamp}", std::process::id()));
    let audio_path: PathBuf = work_dir.join(format!("audio.{extension}"));
    std::fs::create_dir_all(&work_dir)
        .map_err(|error| format!("Could not prepare local transcription: {error}"))?;
    std::fs::write(&audio_path, &bytes)
        .map_err(|error| format!("Could not save the recording: {error}"))?;

    let result = (|| -> Result<String, String> {
        let mut guard = shared
            .lock()
            .map_err(|_| "Local transcription is unavailable.".to_string())?;
        if guard.is_none() {
            *guard = Some(spawn_local_stt_worker()?);
        }
        let worker = guard
            .as_mut()
            .ok_or_else(|| "Local transcription is unavailable.".to_string())?;
        let request = serde_json::json!({ "path": audio_path.to_string_lossy() }).to_string();
        let request_result = (|| -> Result<String, String> {
            worker
                .stdin
                .write_all(request.as_bytes())
                .and_then(|_| worker.stdin.write_all(b"\n"))
                .and_then(|_| worker.stdin.flush())
                .map_err(|error| format!("Could not send audio to local Whisper: {error}"))?;
            let mut line = String::new();
            let count = worker
                .stdout
                .read_line(&mut line)
                .map_err(|error| format!("Could not read local Whisper response: {error}"))?;
            if count == 0 {
                return Err("Local Whisper stopped unexpectedly.".to_string());
            }
            let value: serde_json::Value = serde_json::from_str(line.trim())
                .map_err(|error| format!("Local Whisper returned an invalid response: {error}"))?;
            if value.get("ok").and_then(|flag| flag.as_bool()) == Some(true) {
                Ok(value
                    .get("text")
                    .and_then(|text| text.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string())
            } else {
                Err(value
                    .get("error")
                    .and_then(|error| error.as_str())
                    .unwrap_or("Local transcription failed.")
                    .to_string())
            }
        })();
        if request_result.is_err() {
            if let Some(mut worker) = guard.take() {
                let _ = worker.child.kill();
                let _ = worker.child.wait();
            }
        }
        request_result
    })();
    let _ = std::fs::remove_dir_all(&work_dir);
    result
}

/// Start the local Whisper worker early so its model is ready while the user speaks.
#[tauri::command]
async fn warm_local_stt(state: tauri::State<'_, LocalSttState>) -> Result<(), String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || ensure_local_stt_worker(&shared))
        .await
        .map_err(|error| format!("Local transcription task failed: {error}"))?
}

#[tauri::command]
async fn stop_local_stt(state: tauri::State<'_, LocalSttState>) -> Result<(), String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || stop_local_stt_worker(&shared))
        .await
        .map_err(|error| format!("Local transcription task failed: {error}"))
}

/// Transcribe the voice recording on this Mac with local Whisper and return text.
/// Only the resulting transcript is ever sent to the Hermes gateway.
#[tauri::command]
async fn transcribe_local(
    state: tauri::State<'_, LocalSttState>,
    data_url: String,
) -> Result<String, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || transcribe_local_blocking(&shared, &data_url))
        .await
        .map_err(|error| format!("Local transcription task failed: {error}"))?
}

impl Drop for SpeechState {
    fn drop(&mut self) {
        if let Ok(current) = self.0.lock() {
            if let Some(slot) = current.as_ref() {
                if let Ok(mut guard) = slot.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
        }
    }
}

#[cfg(target_os = "macos")]
fn macos_voice_for(language: &str) -> Option<String> {
    let output = Command::new("/usr/bin/say")
        .arg("-v")
        .arg("?")
        .output()
        .ok()?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let russian = language.to_lowercase().starts_with("ru");
    let preferred: &[&str] = if russian {
        &["Milena", "Yuri", "Katya"]
    } else {
        &[
            "Samantha (English (US))",
            "Daniel (English (UK))",
            "Karen",
            "Moira",
            "Tessa",
            "Eddy (English (US))",
            "Flo (English (US))",
            "Samantha",
            "Alex",
        ]
    };
    let novelty: &[&str] = &[
        "Albert",
        "Bad News",
        "Bahh",
        "Bells",
        "Boing",
        "Bubbles",
        "Cellos",
        "Fred",
        "Good News",
        "Jester",
        "Organ",
        "Superstar",
        "Trinoids",
        "Whisper",
        "Wobble",
        "Zarvox",
    ];
    let mut first_match: Option<String> = None;
    for line in stdout.lines() {
        let tokens: Vec<&str> = line.split_whitespace().collect();
        let locale_index = tokens.iter().position(|token| {
            let bytes = token.as_bytes();
            bytes.len() == 5
                && bytes[0..2].iter().all(u8::is_ascii_lowercase)
                && bytes[2] == b'_'
                && bytes[3..5].iter().all(u8::is_ascii_uppercase)
        });
        let Some(index) = locale_index else {
            continue;
        };
        let locale = tokens[index];
        if russian != locale.starts_with("ru") {
            continue;
        }
        if !russian && !locale.starts_with("en") {
            continue;
        }
        let name = tokens[..index].join(" ");
        if preferred.iter().any(|candidate| *candidate == name) {
            return Some(name);
        }
        if first_match.is_none() && !novelty.iter().any(|candidate| *candidate == name) {
            first_match = Some(name);
        }
    }
    first_match
}

#[cfg(target_os = "macos")]
fn spawn_say(text: &str, language: &str) -> Result<Child, String> {
    let mut command = Command::new("/usr/bin/say");
    if let Some(voice) = macos_voice_for(language) {
        command.arg("-v").arg(voice);
    }
    command.arg("-r").arg("190");
    let text = if text.starts_with('-') {
        format!(" {text}")
    } else {
        text.to_string()
    };
    command
        .arg(text)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("Could not start system speech: {error}"))
}

#[tauri::command]
async fn speak_text(
    state: tauri::State<'_, SpeechState>,
    text: String,
    language: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let text = text.trim().to_string();
        if text.is_empty() {
            return Ok(());
        }
        let language = language.unwrap_or_else(|| "en".to_string());
        let slot = Arc::new(Mutex::new(None));
        {
            let mut current = state
                .0
                .lock()
                .map_err(|_| "Speech state unavailable.".to_string())?;
            if let Some(previous) = current.take() {
                if let Ok(mut guard) = previous.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
            *current = Some(slot.clone());
        }
        let child = spawn_say(&text, &language)?;
        if let Ok(mut guard) = slot.lock() {
            *guard = Some(child);
        }
        let wait_slot = slot.clone();
        tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            loop {
                {
                    let mut guard = wait_slot
                        .lock()
                        .map_err(|_| "Speech state unavailable.".to_string())?;
                    match guard.as_mut() {
                        Some(child) => match child.try_wait() {
                            Ok(Some(_)) => {
                                *guard = None;
                                return Ok(());
                            }
                            Ok(None) => {}
                            Err(error) => {
                                *guard = None;
                                return Err(error.to_string());
                            }
                        },
                        None => return Ok(()),
                    }
                }
                thread::sleep(Duration::from_millis(50));
            }
        })
        .await
        .map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (state, text, language);
        Err("System speech is only available on macOS.".to_string())
    }
}

#[tauri::command]
fn stop_speech(state: tauri::State<'_, SpeechState>) -> Result<(), String> {
    let mut current = state
        .0
        .lock()
        .map_err(|_| "Speech state unavailable.".to_string())?;
    if let Some(slot) = current.take() {
        if let Ok(mut guard) = slot.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
    Ok(())
}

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

fn icon_name(icon: &str) -> &'static str {
    if icon == "daylight" {
        "daylight"
    } else {
        "midnight"
    }
}

fn icon_bytes(icon: &str) -> &'static [u8] {
    match icon_name(icon) {
        "daylight" => include_bytes!("../icons/app-icon-daylight.png"),
        _ => include_bytes!("../icons/app-icon-midnight.png"),
    }
}

fn icon_config_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join("app-icon"))
}

fn read_saved_icon(app: &tauri::AppHandle) -> Option<String> {
    let path = icon_config_path(app)?;
    let value = std::fs::read_to_string(path).ok()?;
    Some(icon_name(value.trim()).to_string())
}

#[derive(serde::Deserialize, serde::Serialize)]
struct OpenCodeConnection {
    url: String,
    username: String,
    password: String,
    address: Option<std::net::IpAddr>,
}

#[tauri::command]
fn read_opencode_connection(app: tauri::AppHandle) -> Option<OpenCodeConnection> {
    let path = app
        .path()
        .app_config_dir()
        .ok()?
        .join("opencode-connection.json");
    let value = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&value).ok()
}

#[derive(serde::Serialize)]
struct OpenCodeResponse {
    status: u16,
    body: String,
    content_type: String,
}

#[tauri::command]
async fn request_provisioned_opencode(
    app: tauri::AppHandle,
    url: String,
    method: String,
    body: Option<String>,
    timeout_ms: u64,
) -> Result<OpenCodeResponse, String> {
    use tauri_plugin_http::reqwest::{self, Method, Url};

    let connection = read_opencode_connection(app)
        .ok_or_else(|| "The provisioned OpenCode connection is unavailable.".to_string())?;
    let target = Url::parse(&url).map_err(|error| error.to_string())?;
    let base = Url::parse(&connection.url).map_err(|error| error.to_string())?;
    let prefix = format!("{}/", base.path().trim_end_matches('/'));
    if target.scheme() != "https"
        || target.origin() != base.origin()
        || !target.path().starts_with(&prefix)
        || !target.username().is_empty()
        || target.password().is_some()
    {
        return Err("The request is outside the provisioned OpenCode endpoint.".into());
    }

    let method = Method::from_bytes(method.as_bytes()).map_err(|error| error.to_string())?;
    if !matches!(
        method,
        Method::GET | Method::POST | Method::PATCH | Method::DELETE
    ) {
        return Err("Unsupported OpenCode HTTP method.".into());
    }

    let mut builder = reqwest::Client::builder()
        .no_proxy()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_millis(timeout_ms.clamp(1_000, 900_000)))
        .redirect(reqwest::redirect::Policy::none());
    if let Some(address) = connection.address {
        let host = target
            .host_str()
            .ok_or_else(|| "Missing hostname.".to_string())?;
        let port = target
            .port_or_known_default()
            .ok_or_else(|| "Missing port.".to_string())?;
        builder = builder.resolve(host, std::net::SocketAddr::new(address, port));
    }

    let client = builder.build().map_err(|error| error.to_string())?;
    let mut request = client
        .request(method, target)
        .header("Accept", "application/json")
        .basic_auth(connection.username, Some(connection.password));
    if let Some(body) = body {
        request = request
            .header("Content-Type", "application/json")
            .body(body);
    }
    let response = request.send().await.map_err(|error| error.to_string())?;
    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_string();
    let body = response.text().await.map_err(|error| error.to_string())?;
    Ok(OpenCodeResponse {
        status,
        body,
        content_type,
    })
}

fn save_icon(app: &tauri::AppHandle, icon: &str) {
    let Some(path) = icon_config_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = std::fs::write(path, icon_name(icon));
}

#[cfg(target_os = "macos")]
fn app_bundle_path() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let mut current = exe.parent()?;
    loop {
        if current.extension().and_then(|ext| ext.to_str()) == Some("app") {
            return Some(current.to_path_buf());
        }
        current = current.parent()?;
    }
}

#[cfg(target_os = "macos")]
fn apply_icon_on_main(bytes: &'static [u8], bundle: Option<PathBuf>) {
    use objc2::{AllocAnyThread, MainThreadMarker};
    use objc2_app_kit::{
        NSApplication, NSImage, NSWorkspace, NSWorkspaceIconCreationOptions,
    };
    use objc2_foundation::{NSData, NSString};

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
    // Give the .app bundle the same icon so Finder and the Dock keep the
    // chosen artwork while the app is closed or between launches.
    if let Some(bundle) = bundle {
        let path = NSString::from_str(bundle.to_string_lossy().as_ref());
        let _ = NSWorkspace::sharedWorkspace().setIcon_forFile_options(
            Some(&image),
            &path,
            NSWorkspaceIconCreationOptions::empty(),
        );
    }
}

#[cfg(target_os = "macos")]
fn apply_native_icon(app: &tauri::AppHandle, bytes: &'static [u8]) -> Result<(), String> {
    let bundle = app_bundle_path();
    if objc2::MainThreadMarker::new().is_some() {
        apply_icon_on_main(bytes, bundle);
        return Ok(());
    }
    app.run_on_main_thread(move || apply_icon_on_main(bytes, bundle))
        .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "macos"))]
fn apply_native_icon(app: &tauri::AppHandle, bytes: &'static [u8]) -> Result<(), String> {
    use tauri::image::Image;

    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    let image = Image::from_bytes(bytes).map_err(|error| error.to_string())?;
    window.set_icon(image).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_app_icon(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppIconState>,
    icon: String,
) -> Result<(), String> {
    let icon = icon_name(&icon);
    if let Ok(mut current) = state.0.lock() {
        if current.as_deref() == Some(icon) {
            return Ok(());
        }
        *current = Some(icon.to_string());
    }
    save_icon(&app, icon);
    apply_native_icon(&app, icon_bytes(icon))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_websocket::init())
        .plugin(tauri_plugin_opener::init())
        .manage(attachments::OpenFiles::default())
        .invoke_handler(tauri::generate_handler![
            attachments::open_chat_attachment,
            system_font_families,
            set_app_icon,
            speak_text,
            stop_speech,
            read_opencode_connection,
            request_provisioned_opencode,
            transcribe_local,
            warm_local_stt,
            stop_local_stt
        ])
        .setup(|app| {
            #[cfg(target_os = "windows")]
            if let Some(window) = app.get_webview_window("main") {
                window.set_decorations(false)?;
            }

            let saved = read_saved_icon(app.handle());
            #[cfg(target_os = "macos")]
            if saved.as_deref() == Some("daylight") {
                let _ = apply_native_icon(app.handle(), icon_bytes("daylight"));
            }
            #[cfg(target_os = "macos")]
            app.manage(AppIconState(Mutex::new(saved)));
            #[cfg(not(target_os = "macos"))]
            app.manage(AppIconState(Mutex::new(None::<String>)));
            app.manage(SpeechState::default());
            app.manage(LocalSttState(Arc::new(Mutex::new(None))));
            Ok(())
        });

    builder
        .run(tauri::generate_context!())
        .expect("error while running Hermes desktop");
}
