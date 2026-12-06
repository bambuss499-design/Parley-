use futures_util::StreamExt;
use reqwest::header::RANGE;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

use crate::models::{curated_pc_models, CuratedModel, DownloadProgressEvent, LocalModelEntry};

#[derive(Default)]
pub struct DownloadManager {
    cancels: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl DownloadManager {
    pub fn cancel(&self, model_id: &str) {
        if let Ok(map) = self.cancels.lock() {
            if let Some(flag) = map.get(model_id) {
                flag.store(true, Ordering::Relaxed);
            }
        }
    }

    fn register(&self, model_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut map) = self.cancels.lock() {
            map.insert(model_id.to_string(), flag.clone());
        }
        flag
    }

    fn unregister(&self, model_id: &str) {
        if let Ok(mut map) = self.cancels.lock() {
            map.remove(model_id);
        }
    }
}

fn collect_gguf_files(root: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let Ok(entries) = std::fs::read_dir(root) else {
        return found;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if path
                .extension()
                .and_then(|s| s.to_str())
                .map(|e| e.eq_ignore_ascii_case("gguf"))
                .unwrap_or(false)
            {
                found.push(path);
            }
        } else if path.is_dir() {
            if let Ok(sub) = std::fs::read_dir(&path) {
                for s in sub.flatten() {
                    let sp = s.path();
                    if sp.is_file()
                        && sp
                            .extension()
                            .and_then(|e| e.to_str())
                            .map(|e| e.eq_ignore_ascii_case("gguf"))
                            .unwrap_or(false)
                    {
                        found.push(sp);
                    }
                }
            }
        }
    }
    found
}

fn find_matching_mmproj(model_path: &Path, mmproj_files: &[PathBuf], curated: Option<&CuratedModel>) -> Option<PathBuf> {
    if let Some(c) = curated {
        if let Some(ref expected) = c.mmproj_filename {
            if let Some(parent) = model_path.parent() {
                let candidate = parent.join(expected);
                if candidate.exists() {
                    return Some(candidate);
                }
            }
            if let Some(exact) = mmproj_files.iter().find(|p| {
                p.file_name()
                    .and_then(|s| s.to_str())
                    .map(|n| n.eq_ignore_ascii_case(expected))
                    .unwrap_or(false)
            }) {
                return Some(exact.clone());
            }
        }
        return None;
    }

    let model_name = model_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let model_prefix: String = model_name
        .split(['.', '-'])
        .take(3)
        .collect::<Vec<_>>()
        .join("-");

    mmproj_files
        .iter()
        .find(|p| {
            let same_dir = p.parent() == model_path.parent();
            let mp = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            same_dir && (mp.contains(&model_prefix) || (model_name.contains("vl") && mp.contains("vl")))
        })
        .cloned()
}

pub fn scan_models_in_dir(dir: &Path) -> Vec<LocalModelEntry> {
    if !dir.exists() {
        return Vec::new();
    }
    let all = collect_gguf_files(dir);
    let curated_list = curated_pc_models();

    let mut mmproj_files = Vec::new();
    let mut main_files = Vec::new();

    for p in all {
        let lower = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if lower.contains("imatrix") {
            continue;
        }
        if lower.contains("mmproj") {
            mmproj_files.push(p);
        } else {
            main_files.push(p);
        }
    }

    let mut results = Vec::new();
    for model_path in main_files {
        let filename = model_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("model.gguf")
            .to_string();
        let lower = filename.to_lowercase();
        let size_bytes = std::fs::metadata(&model_path).map(|m| m.len()).unwrap_or(0);

        let curated = curated_list
            .iter()
            .find(|c| c.model_filename.eq_ignore_ascii_case(&filename));

        let mmproj_path = find_matching_mmproj(&model_path, &mmproj_files, curated);
        let mmproj_size_bytes = mmproj_path
            .as_ref()
            .and_then(|p| std::fs::metadata(p).ok())
            .map(|m| m.len())
            .unwrap_or(0);

        let has_vision = mmproj_path.is_some();
        let supports_thinking = curated
            .map(|c| c.supports_thinking)
            .unwrap_or_else(|| lower.contains("qwen3") || lower.contains("r1") || lower.contains("think"));

        let size_gb = (size_bytes as f64) / (1024.0 * 1024.0 * 1024.0);
        let fit_note = curated
            .map(|c| c.gtx1050_fit.clone())
            .unwrap_or_else(|| {
                if size_gb <= 1.5 {
                    "Fits ~100% in 2 GB VRAM · Ultra Fast".into()
                } else if size_gb <= 3.6 {
                    "Hybrid GPU + DDR4 · Optimal for GTX 1050 2GB".into()
                } else if size_gb <= 7.5 {
                    "16 GB DDR4 Hybrid · Partial GPU layers".into()
                } else {
                    "Large GGUF · CPU/RAM heavy mode".into()
                }
            });

        let clean_name = curated
            .map(|c| c.name.clone())
            .unwrap_or_else(|| {
                filename
                    .strip_suffix(".gguf")
                    .or_else(|| filename.strip_suffix(".GGUF"))
                    .unwrap_or(&filename)
                    .replace('_', " ")
            });

        results.push(LocalModelEntry {
            id: model_path.to_string_lossy().to_string(),
            name: clean_name,
            model_path: model_path.to_string_lossy().to_string(),
            mmproj_path: mmproj_path.map(|p| p.to_string_lossy().to_string()),
            size_bytes,
            mmproj_size_bytes,
            has_vision,
            supports_thinking,
            curated_id: curated.map(|c| c.id.clone()),
            fit_note,
        });
    }

    results.sort_by(|a, b| a.name.cmp(&b.name));
    results
}

async fn download_single_file(
    app: &AppHandle,
    client: &reqwest::Client,
    model_id: &str,
    url: &str,
    dest: &Path,
    base_progress: f32,
    weight: f32,
    label: &str,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<(), String> {
    if dest.exists() && std::fs::metadata(dest).map(|m| m.len()).unwrap_or(0) > 10_000_000 {
        return Ok(());
    }

    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Could not create target folder: {e}"))?;
    }

    let part_path = dest.with_extension("gguf.part");
    let existing_bytes = tokio::fs::metadata(&part_path)
        .await
        .map(|m| m.len())
        .unwrap_or(0);

    let mut req = client.get(url);
    if existing_bytes > 0 {
        req = req.header(RANGE, format!("bytes={existing_bytes}-"));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Network request failed: {e}"))?;

    let status = resp.status();
    if !status.is_success() && status.as_u16() != 206 {
        return Err(format!("Download server returned HTTP {}", status.as_u16()));
    }

    let (mut file, mut downloaded, total_bytes) = if status.as_u16() == 206 {
        let remaining = resp.content_length().unwrap_or(0);
        let f = tokio::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&part_path)
            .await
            .map_err(|e| e.to_string())?;
        (f, existing_bytes, existing_bytes + remaining)
    } else {
        let total = resp.content_length().unwrap_or(0);
        let f = tokio::fs::File::create(&part_path)
            .await
            .map_err(|e| e.to_string())?;
        (f, 0, total)
    };

    let filename = dest
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("model.gguf")
        .to_string();

    let mut stream = resp.bytes_stream();
    let started_at = Instant::now();
    let session_start_bytes = downloaded;
    let mut last_emit = Instant::now();

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::Relaxed) {
            let _ = file.flush().await;
            let _ = app.emit(
                "download-progress",
                DownloadProgressEvent {
                    model_id: model_id.to_string(),
                    stage: "cancelled".into(),
                    filename: filename.clone(),
                    downloaded_bytes: downloaded,
                    total_bytes,
                    progress: base_progress,
                    speed_mbps: 0.0,
                    eta_seconds: None,
                    message: "Paused (partial file kept for instant resume)".into(),
                },
            );
            return Err("__CANCELLED__".into());
        }

        let chunk = chunk_res.map_err(|e| format!("Stream interrupted: {e}"))?;
        file.write_all(&chunk).await.map_err(|e| e.to_string())?;
        downloaded += chunk.len() as u64;

        if last_emit.elapsed().as_millis() >= 140 {
            let elapsed = started_at.elapsed().as_secs_f64().max(0.1);
            let session_bytes = downloaded.saturating_sub(session_start_bytes);
            let bytes_per_sec = (session_bytes as f64) / elapsed;
            let speed_mbps = (bytes_per_sec / (1024.0 * 1024.0)) as f32;

            let file_frac = if total_bytes > 0 {
                (downloaded as f32 / total_bytes as f32).clamp(0.0, 1.0)
            } else {
                0.1
            };
            let eta_seconds = if total_bytes > downloaded && bytes_per_sec > 10_000.0 {
                Some(((total_bytes - downloaded) as f64 / bytes_per_sec) as u64)
            } else {
                None
            };

            let _ = app.emit(
                "download-progress",
                DownloadProgressEvent {
                    model_id: model_id.to_string(),
                    stage: "downloading".into(),
                    filename: filename.clone(),
                    downloaded_bytes: downloaded,
                    total_bytes,
                    progress: base_progress + file_frac * weight,
                    speed_mbps,
                    eta_seconds,
                    message: format!("Downloading {label}…"),
                },
            );
            last_emit = Instant::now();
        }
    }

    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);

    if dest.exists() {
        let _ = tokio::fs::remove_file(dest).await;
    }
    tokio::fs::rename(&part_path, dest)
        .await
        .map_err(|e| format!("Failed finalizing GGUF file: {e}"))?;

    Ok(())
}

pub async fn download_model_task(
    app: AppHandle,
    mgr: Arc<DownloadManager>,
    model_id: String,
    model_url: String,
    model_filename: String,
    mmproj_url: Option<String>,
    mmproj_filename: Option<String>,
    target_dir: PathBuf,
) -> Result<PathBuf, String> {
    let cancel_flag = mgr.register(&model_id);
    let client = reqwest::Client::builder()
        .user_agent("ParleyDesktop/1.0")
        .build()
        .map_err(|e| e.to_string())?;

    let has_mmproj = mmproj_url.is_some() && mmproj_filename.is_some();
    let model_weight = if has_mmproj { 0.80 } else { 1.0 };
    let model_dest = target_dir.join(&model_filename);

    let res = async {
        download_single_file(
            &app,
            &client,
            &model_id,
            &model_url,
            &model_dest,
            0.0,
            model_weight,
            &model_filename,
            &cancel_flag,
        )
        .await?;

        if let (Some(mu), Some(mf)) = (mmproj_url, mmproj_filename) {
            let mmproj_dest = target_dir.join(&mf);
            download_single_file(
                &app,
                &client,
                &model_id,
                &mu,
                &mmproj_dest,
                0.80,
                0.20,
                &mf,
                &cancel_flag,
            )
            .await?;
        }

        let _ = app.emit(
            "download-progress",
            DownloadProgressEvent {
                model_id: model_id.clone(),
                stage: "done".into(),
                filename: model_filename.clone(),
                downloaded_bytes: 1,
                total_bytes: 1,
                progress: 1.0,
                speed_mbps: 0.0,
                eta_seconds: Some(0),
                message: "Model ready to load!".into(),
            },
        );
        Ok::<PathBuf, String>(model_dest)
    }
    .await;

    mgr.unregister(&model_id);

    if let Err(ref err) = res {
        if err != "__CANCELLED__" {
            let _ = app.emit(
                "download-progress",
                DownloadProgressEvent {
                    model_id,
                    stage: "error".into(),
                    filename: model_filename,
                    downloaded_bytes: 0,
                    total_bytes: 0,
                    progress: 0.0,
                    speed_mbps: 0.0,
                    eta_seconds: None,
                    message: err.clone(),
                },
            );
        }
    }

    res
}

pub fn open_folder_in_os(path: &Path) -> Result<(), String> {
    std::fs::create_dir_all(path).map_err(|e| e.to_string())?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
