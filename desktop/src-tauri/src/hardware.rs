use std::path::{Path, PathBuf};
use std::process::Command;
use sysinfo::{Disks, System};

use crate::models::{AppSettings, DiskSpaceInfo, HardwareProfile, LaunchPlan};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn apply_hidden_window(_cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        _cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

fn probe_nvidia_smi() -> Option<(String, u64, u64)> {
    let candidates = [
        "nvidia-smi",
        r"C:\Windows\System32\nvidia-smi.exe",
        r"C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe",
    ];
    for bin in candidates {
        let mut cmd = Command::new(bin);
        cmd.args([
            "--query-gpu=name,memory.total,memory.free",
            "--format=csv,noheader,nounits",
        ]);
        apply_hidden_window(&mut cmd);

        let Ok(out) = cmd.output() else {
            continue;
        };
        if !out.status.success() {
            continue;
        }
        let text = String::from_utf8_lossy(&out.stdout);
        let Some(line) = text.lines().next().map(|l| l.trim()) else {
            continue;
        };
        let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
        if parts.len() >= 3 {
            let name = parts[0].to_string();
            if let (Ok(total), Ok(free)) = (parts[1].parse::<u64>(), parts[2].parse::<u64>()) {
                return Some((name, total, free));
            }
        }
    }
    None
}

fn parse_vulkan_vram_mib(line: &str) -> (Option<u64>, Option<u64>) {
    // Typical llama.cpp format: "Vulkan0: NVIDIA GeForce GTX 1050 (2047 MiB, 1780 MiB free)"
    let Some(start) = line.rfind('(') else {
        return (None, None);
    };
    let inside = &line[start + 1..];
    let nums: Vec<u64> = inside
        .split(|c: char| !c.is_ascii_digit())
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse::<u64>().ok())
        .collect();
    match nums.as_slice() {
        [total, free, ..] => (Some(*total), Some(*free)),
        [total] => (Some(*total), None),
        _ => (None, None),
    }
}

fn probe_vulkan_devices(engine_dir: Option<&PathBuf>) -> Vec<String> {
    let Some(dir) = engine_dir else {
        return Vec::new();
    };
    let server = dir.join(if cfg!(windows) {
        "llama-server.exe"
    } else {
        "llama-server"
    });
    if !server.exists() {
        return Vec::new();
    }
    let mut cmd = Command::new(&server);
    cmd.arg("--list-devices").current_dir(dir);
    apply_hidden_window(&mut cmd);

    let Ok(out) = cmd.output() else {
        return Vec::new();
    };
    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    combined
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| l.contains("Vulkan") || l.contains("GPU") || l.contains("NVIDIA") || l.contains("AMD") || l.contains("Intel"))
        .collect()
}

pub fn detect_hardware(engine_dir: Option<&PathBuf>) -> HardwareProfile {
    let mut sys = System::new_all();
    sys.refresh_memory();
    sys.refresh_cpu_all();

    let cpu_brand = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "x86_64 CPU".to_string());

    let logical_cores = sys.cpus().len().max(2);
    let physical_cores = sys
        .physical_core_count()
        .unwrap_or((logical_cores / 2).max(2));

    let total_ram_mb = sys.total_memory() / (1024 * 1024);
    let available_ram_mb = sys.available_memory() / (1024 * 1024);

    let nvidia = probe_nvidia_smi();
    let vulkan_devices = probe_vulkan_devices(engine_dir);
    let vulkan_available = vulkan_devices.iter().any(|d| d.contains("Vulkan")) || nvidia.is_some();

    let (gpu_name, gpu_vram_total_mb, gpu_vram_free_mb) = if let Some((n, t, f)) = nvidia {
        (Some(n), Some(t), Some(f))
    } else if let Some(first_vk) = vulkan_devices.iter().find(|d| d.contains("Vulkan")) {
        let (t, f) = parse_vulkan_vram_mib(first_vk);
        (Some(first_vk.clone()), t, f)
    } else {
        (None, None, None)
    };

    let is_low_vram_card = gpu_vram_total_mb.map(|v| v <= 3072).unwrap_or(true);
    let recommended_profile = if !vulkan_available {
        "cpu_only".to_string()
    } else if total_ram_mb >= 14_000 && is_low_vram_card {
        "auto".to_string()
    } else {
        "auto".to_string()
    };

    let ram_gb = (total_ram_mb as f64) / 1024.0;
    let summary = match (&gpu_name, gpu_vram_total_mb) {
        (Some(name), Some(vram)) => format!(
            "{name} ({vram} MiB VRAM) + {ram_gb:.1} GB RAM · Vulkan Hybrid Ready"
        ),
        (Some(name), None) => format!("{name} + {ram_gb:.1} GB RAM · Vulkan Ready"),
        (None, _) => format!("{cpu_brand} ({logical_cores} threads) + {ram_gb:.1} GB RAM · AVX2 CPU"),
    };

    HardwareProfile {
        cpu_brand,
        physical_cores,
        logical_cores,
        total_ram_mb,
        available_ram_mb,
        gpu_name,
        gpu_vram_total_mb,
        gpu_vram_free_mb,
        vulkan_available,
        vulkan_devices,
        is_low_vram_card,
        recommended_profile,
        summary,
    }
}

pub fn get_disk_space(target: &Path) -> DiskSpaceInfo {
    let disks = Disks::new_with_refreshed_list();
    let canon = target
        .canonicalize()
        .unwrap_or_else(|_| target.to_path_buf());
    let target_str = canon.to_string_lossy().to_lowercase();

    let mut best_match: Option<(String, u64, u64)> = None;
    let mut best_len = 0usize;

    for disk in &disks {
        let mount = disk.mount_point().to_string_lossy().to_string();
        let mount_lower = mount.to_lowercase();
        if target_str.starts_with(&mount_lower) && mount_lower.len() >= best_len {
            best_len = mount_lower.len();
            best_match = Some((mount, disk.total_space(), disk.available_space()));
        }
    }

    if let Some((mount_point, total_bytes, available_bytes)) = best_match {
        return DiskSpaceInfo {
            path: target.to_string_lossy().to_string(),
            mount_point,
            total_bytes,
            available_bytes,
        };
    }

    DiskSpaceInfo {
        path: target.to_string_lossy().to_string(),
        mount_point: "".to_string(),
        total_bytes: 0,
        available_bytes: 0,
    }
}

/// Computes an OOM-safe hybrid GPU + DDR4 execution plan tailored for 2 GB VRAM cards
/// such as NVIDIA GeForce GTX 1050 paired with 16 GB DDR4 system RAM.
pub fn compute_launch_plan(
    model_size_bytes: u64,
    mmproj_size_bytes: u64,
    hw: &HardwareProfile,
    settings: &AppSettings,
) -> LaunchPlan {
    let model_mb = (model_size_bytes / (1024 * 1024)).max(100);
    let mmproj_mb = mmproj_size_bytes / (1024 * 1024);

    let default_threads = if hw.physical_cores >= 4 {
        hw.physical_cores.min(12) as u32
    } else {
        hw.logical_cores.saturating_sub(1).max(2) as u32
    };
    let threads = if settings.threads > 0 {
        settings.threads as u32
    } else {
        default_threads
    };

    let ctx_size = settings.ctx_size.clamp(1024, 32768);
    let profile = settings.performance_profile.as_str();

    if profile == "cpu_only" || !hw.vulkan_available || settings.gpu_layers == 0 {
        return LaunchPlan {
            n_gpu_layers: 0,
            use_kv_offload: false,
            use_mmproj_offload: false,
            use_fit: false,
            fit_target_mib: 384,
            batch_size: 512,
            ubatch_size: 256,
            ctx_size,
            threads,
            flash_attn: settings.flash_attn.clone(),
            strategy_label: format!("AVX2 CPU Mode · {threads} threads · 16GB RAM path"),
        };
    }

    let vram_total = hw.gpu_vram_total_mb.unwrap_or(2048);
    let vram_free = hw
        .gpu_vram_free_mb
        .unwrap_or_else(|| vram_total.saturating_sub(360));
    let safe_vram_budget_mb = vram_free.saturating_sub(320).max(512);

    let fits_fully_in_vram = model_mb + 420 <= safe_vram_budget_mb;

    // Decide KV offload: on 2 GB VRAM cards, keeping KV cache in 16 GB DDR4 frees VRAM for more model layers!
    let use_kv_offload = match settings.kv_offload.as_str() {
        "on" => true,
        "off" => false,
        _ => fits_fully_in_vram && profile != "ram_hybrid",
    };

    // Keep mmproj in system RAM on <=3 GB cards unless the whole base model + mmproj comfortably fits
    let use_mmproj_offload =
        mmproj_mb > 0 && (model_mb + mmproj_mb + 480 <= safe_vram_budget_mb) && vram_total > 2500;

    let fit_target_mib: u32 = if vram_total <= 2560 {
        match profile {
            "max_vram" => 220,
            "ram_hybrid" => 440,
            _ => 320,
        }
    } else {
        512
    };

    // Compute exact layer count:
    // - Auto (-1) delegates exact per-tensor VRAM budget fitting to llama.cpp's `--n-gpu-layers auto --fit on`
    //   which only activates when n_gpu_layers == -1 (`default_mparams.n_gpu_layers`) and reserves `fit_target_mib`
    //   for Windows DWM + WebView2 so GTX 1050 2 GB never hits VK_ERROR_OUT_OF_DEVICE_MEMORY.
    // - Manual (> 0) disables --fit so user's explicit layer count is applied verbatim.
    let (n_gpu_layers, use_fit, batch_size, ubatch_size, strategy_label) =
        if settings.gpu_layers > 0 {
            let ngl = settings.gpu_layers;
            let (bs, ubs) = if vram_total <= 2560 { (256, 128) } else { (512, 256) };
            (
                ngl,
                false,
                bs,
                ubs,
                format!(
                    "Manual Vulkan Hybrid · {ngl} GPU layers{}",
                    if use_kv_offload { " + KV on GPU" } else { " + KV in DDR4" }
                ),
            )
        } else if fits_fully_in_vram {
            (
                -1,
                true,
                if vram_total <= 2560 { 384 } else { 512 },
                if vram_total <= 2560 { 192 } else { 512 },
                format!("Full-VRAM Vulkan · {model_mb} MB model fits in GPU"),
            )
        } else {
            let (bs, ubs) = if vram_total <= 2560 { (256, 128) } else { (512, 256) };
            let gpu_tag = if vram_total <= 2560 {
                "GTX 1050 2GB Vulkan Hybrid"
            } else {
                "Vulkan Hybrid"
            };
            let kv_tag = if use_kv_offload { "KV on GPU" } else { "KV in 16GB DDR4" };
            (
                -1,
                true,
                bs,
                ubs,
                format!("{gpu_tag} · Auto-Fit ({fit_target_mib} MiB headroom) + {kv_tag}"),
            )
        };

    LaunchPlan {
        n_gpu_layers,
        use_kv_offload,
        use_mmproj_offload,
        use_fit,
        fit_target_mib,
        batch_size,
        ubatch_size,
        ctx_size,
        threads,
        flash_attn: settings.flash_attn.clone(),
        strategy_label,
    }
}
