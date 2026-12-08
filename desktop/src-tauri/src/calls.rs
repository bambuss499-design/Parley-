//! Opt-in companion pairing, encrypted read-only chat sync, and reconnect.
use std::{collections::HashMap, net::{Ipv4Addr, SocketAddrV4}, sync::{Arc, Mutex}, time::Duration};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use futures_util::StreamExt;
use parley_calls_crypto::{Invitation, PairedKey, Role};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};
use tokio::{net::TcpListener, sync::{mpsc, oneshot, watch}, time::timeout};
use tokio_tungstenite::{accept_hdr_async_with_config, connect_async_with_config, tungstenite::{client::IntoClientRequest, handshake::server::{ErrorResponse, Request, Response}, http::StatusCode, protocol::{Message, WebSocketConfig}}};
use zeroize::Zeroizing;

#[derive(Default)]
pub struct CallsManager { inner: Mutex<Inner>, submissions: Mutex<HashMap<String, oneshot::Sender<String>>>, outgoing: Mutex<Option<(String, mpsc::Sender<String>)>> }
#[derive(Default)]
struct Inner { active_id: Option<String>, cancel: Option<watch::Sender<bool>>, approval: Option<oneshot::Sender<bool>> }

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PairEvent { invitation_id: String, state: &'static str, message: &'static str, fingerprint: Option<String> }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InvitationView { id: String, code: String, room: String, lan_url: String, expires_in_seconds: u64 }

fn event(app: &AppHandle, id: &str, state: &'static str, message: &'static str, fingerprint: Option<String>) {
    let _ = app.emit("calls-pairing", PairEvent { invitation_id: id.to_owned(), state, message, fingerprint });
}
fn hex(bytes: &[u8]) -> String { bytes.iter().map(|b| format!("{b:02x}")).collect() }
fn reject(status: StatusCode) -> ErrorResponse { let mut response = ErrorResponse::new(None); *response.status_mut() = status; response }

#[cfg(target_os = "windows")]
fn credential() -> Result<keyring::Entry, String> {
    keyring::Entry::new("app.parley.calls", "paired-key").map_err(|_| "Windows secure storage is unavailable.".into())
}
#[cfg(target_os = "windows")]
fn ensure_unpaired() -> Result<(), String> {
    match credential()?.get_password() {
        Ok(_) => Err("A computer is already paired. Unpair it first.".into()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Could not check Windows secure storage.".into()),
    }
}
#[cfg(not(target_os = "windows"))]
fn ensure_unpaired() -> Result<(), String> { Err("Companion pairing is currently supported only on Windows.".into()) }
#[cfg(target_os = "windows")]
fn save_key(room: &[u8; 32], secret: &[u8; 32], device: &str) -> Result<(), String> {
    let encoded = Zeroizing::new(STANDARD.encode(secret));
    let record = Zeroizing::new(serde_json::json!({"version": 1, "room": hex(room), "device": device, "key": &*encoded}).to_string());
    credential()?.set_password(&record).map_err(|_| "Could not save the pairing in Windows secure storage.".into())
}
#[derive(Deserialize)]
struct StoredPair { version: u8, room: String, device: String, key: String }
impl Drop for StoredPair { fn drop(&mut self) { zeroize::Zeroize::zeroize(&mut self.key); } }
fn parse_hex_32(value: &str) -> Option<[u8; 32]> {
    if value.len() != 64 || !value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) { return None; }
    let mut bytes = [0u8; 32];
    for (index, chunk) in value.as_bytes().chunks_exact(2).enumerate() {
        bytes[index] = u8::from_str_radix(std::str::from_utf8(chunk).ok()?, 16).ok()?;
    }
    Some(bytes)
}
#[cfg(target_os = "windows")]
fn load_key() -> Result<(PairedKey, String, String), String> {
    let raw = Zeroizing::new(credential()?.get_password().map_err(|_| "No saved pairing was found. Pair a phone first.")?);
    let stored: StoredPair = serde_json::from_str(&raw).map_err(|_| "Saved pairing is invalid; unpair and pair again.")?;
    let room = parse_hex_32(&stored.room).ok_or("Saved pairing is invalid; unpair and pair again.")?;
    if stored.version != 1 || stored.device.len() != 32 || !stored.device.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) { return Err("Saved pairing is invalid; unpair and pair again.".into()); }
    let decoded = Zeroizing::new(STANDARD.decode(&stored.key).map_err(|_| "Saved pairing is invalid; unpair and pair again.")?);
    let mut secret: [u8; 32] = decoded.as_slice().try_into().map_err(|_| "Saved pairing is invalid; unpair and pair again.")?;
    let key = PairedKey::from_secure_storage(Role::Desktop, room, secret);
    zeroize::Zeroize::zeroize(&mut secret);
    Ok((key, stored.room.clone(), stored.device.clone()))
}
#[cfg(not(target_os = "windows"))]
fn load_key() -> Result<(PairedKey, String, String), String> { Err("Windows secure storage is unavailable.".into()) }

#[cfg(not(target_os = "windows"))]
fn save_key(_room: &[u8; 32], _secret: &[u8; 32], _device: &str) -> Result<(), String> { Err("Secure storage unavailable.".into()) }

impl CallsManager {
    /// True while a listener is running, whether or not a phone has attached.
    fn is_live(&self) -> bool {
        self.inner.lock().map(|inner| inner.active_id.is_some()).unwrap_or(false)
    }
    fn stop(&self) {
        if let Ok(mut inner) = self.inner.lock() {
            if let Some(cancel) = inner.cancel.take() { let _ = cancel.send(true); }
            inner.approval = None;
            inner.active_id = None;
        }
        if let Ok(mut outgoing) = self.outgoing.lock() { *outgoing = None; }
        // Fail outstanding submissions if the listener is stopped or unpaired.
        if let Ok(mut pending) = self.submissions.lock() { pending.clear(); }
    }
    fn complete_if_current(&self, id: &str) {
        if let Ok(mut inner) = self.inner.lock() {
            if inner.active_id.as_deref() == Some(id) { inner.active_id = None; inner.approval = None; inner.cancel = None; }
        }
    }
}

type BoxedSocket = Box<dyn parley_calls_transport::Socket>;
struct Peer { socket: BoxedSocket, initial: Option<Vec<u8>>, direct_device: Option<String> }
fn valid_autopilot_request(action: &str, prompt: &str, turns: u64, minutes: u64, errors: u64) -> bool {
    action == "stop" || (action == "start" && !prompt.trim().is_empty() && prompt.len() <= 4000 && (1..=40).contains(&turns) && (1..=120).contains(&minutes) && (1..=3).contains(&errors))
}
fn valid_device(value: &str) -> bool { value.len() == 32 && value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) }
fn relay_endpoint(base: Option<String>, room: &str) -> Result<Option<String>, String> {
    let Some(base) = base.filter(|v| !v.trim().is_empty()) else { return Ok(None) };
    let mut url = url::Url::parse(base.trim()).map_err(|_| "Enter a valid HTTPS relay URL.")?;
    if url.scheme() != "https" || url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
        return Err("Use an HTTPS relay URL without credentials, query or fragment.".into());
    }
    let path = format!("{}/v1/rooms/{room}", url.path().trim_end_matches('/'));
    url.set_path(&path);
    url.set_scheme("wss").map_err(|_| "Could not configure relay URL.")?;
    Ok(Some(url.to_string()))
}
async fn connect_relay(endpoint: &str, device: &str) -> Option<BoxedSocket> {
    let mut request = endpoint.into_client_request().ok()?;
    request.headers_mut().insert("X-Parley-Device", device.parse().ok()?);
    let config = WebSocketConfig::default().max_message_size(Some(256 * 1024)).max_frame_size(Some(256 * 1024));
    let result = timeout(Duration::from_secs(8), connect_async_with_config(request, Some(config), false)).await.ok()?.ok()?;
    Some(Box::new(result.0))
}
async fn next_peer(listener: &TcpListener, path: &str, relay: Option<&str>, desktop_device: &str, known_device: Option<&str>) -> Result<Peer, String> {
    let mut relay_socket: Option<BoxedSocket> = None;
    let mut retry_at = tokio::time::Instant::now();
    loop {
        let need_relay = relay_socket.is_none();
        tokio::select! {
            incoming = listener.accept() => {
                let (stream, _) = incoming.map_err(|_| "LAN listener stopped.")?;
                let device_slot = Arc::new(Mutex::new(None::<String>));
                let slot = device_slot.clone(); let expected = path.to_owned(); let known = known_device.map(str::to_owned);
                let callback = move |request: &Request, response: Response| -> Result<Response, ErrorResponse> {
                    let device = request.headers().get("X-Parley-Device").and_then(|v| v.to_str().ok()).filter(|value| valid_device(value));
                    if request.uri().path() != expected || request.uri().query().is_some() || device.is_none() || known.as_deref().map_or(false, |wanted| device != Some(wanted)) { return Err(reject(StatusCode::FORBIDDEN)); }
                    match slot.lock() { Ok(mut target) => *target = device.map(str::to_owned), Err(_) => return Err(reject(StatusCode::INTERNAL_SERVER_ERROR)) }
                    Ok(response)
                };
                let config = WebSocketConfig::default().max_message_size(Some(256 * 1024)).max_frame_size(Some(256 * 1024));
                let Ok(Ok(socket)) = timeout(Duration::from_secs(10), accept_hdr_async_with_config(stream, callback, Some(config))).await else { continue };
                let Some(device) = device_slot.lock().ok().and_then(|value| value.clone()) else { continue };
                return Ok(Peer { socket: Box::new(socket), initial: None, direct_device: Some(device) });
            },
            connected = async {
                if let Some(endpoint) = relay.filter(|_| need_relay) {
                    tokio::time::sleep_until(retry_at).await;
                    connect_relay(endpoint, desktop_device).await
                } else { std::future::pending().await }
            } => {
                if connected.is_some() { relay_socket = connected; }
                else { retry_at = tokio::time::Instant::now() + Duration::from_secs(5); }
            },
            message = async {
                match relay_socket.as_mut() { Some(socket) => socket.next().await, None => std::future::pending().await }
            } => match message {
                Some(Ok(Message::Binary(data))) if data.as_ref() == b"PARLEY-READY-1" => {},
                Some(Ok(Message::Binary(data))) if !data.is_empty() && data.len() <= 256 * 1024 => {
                    if let Some(socket) = relay_socket.take() { return Ok(Peer { socket, initial: Some(data.to_vec()), direct_device: None }); }
                }
                Some(Ok(Message::Ping(_) | Message::Pong(_))) => {},
                _ => { relay_socket = None; retry_at = tokio::time::Instant::now() + Duration::from_secs(5); }
            }
        }
    }
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanAddress {
    pub address: String,
    pub adapter: String,
    pub virtual_adapter: bool,
    pub preferred: bool,
}

/// Virtual-machine, container and VPN adapters usually cannot be reached by a
/// phone. Recognising them prevents inviting a phone to 192.168.56.1 (VirtualBox)
/// or a VPN address and then failing with "cannot reach the computer".
fn looks_virtual(adapter: &str, ip: Ipv4Addr) -> bool {
    let name = adapter.to_ascii_lowercase();
    if ["virtual", "vbox", "vmware", "hyper-v", "hyperv", "vethernet", "docker", "wsl", "tailscale", "zerotier", "vpn", "wireguard", "loopback", "bluetooth", "teredo", "isatap", "npcap"]
        .iter().any(|keyword| name.contains(keyword)) { return true; }
    let octets = ip.octets();
    (octets[0] == 192 && octets[1] == 168 && octets[2] == 56)
        || (octets[0] == 172 && (17..=31).contains(&octets[1]))
        || (octets[0] == 10 && octets[1] == 0 && octets[2] == 2)
        || ip.is_link_local()
}

/// Ask the OS which local address it would use for outbound traffic. A UDP
/// connect sends no packets; it only selects a route.
fn route_addresses() -> Vec<Ipv4Addr> {
    let mut found = Vec::new();
    for target in ["1.1.1.1:9", "192.168.1.1:9", "10.0.0.1:9", "172.16.0.1:9"] {
        if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
            if socket.connect(target).is_ok() {
                if let Ok(std::net::SocketAddr::V4(address)) = socket.local_addr() {
                    let ip = *address.ip();
                    if !found.contains(&ip) { found.push(ip); }
                }
            }
        }
    }
    found
}

#[cfg(target_os = "windows")]
fn adapter_addresses() -> Vec<(String, Ipv4Addr)> {
    use std::os::windows::process::CommandExt;
    let mut found = Vec::new();
    let Some(executable) = std::env::var_os("SystemRoot").map(std::path::PathBuf::from).map(|path| path.join("System32").join("ipconfig.exe")) else { return found };
    let Ok(output) = std::process::Command::new(executable).creation_flags(0x08000000).output() else { return found };
    let text = String::from_utf8_lossy(&output.stdout);
    let mut adapter = String::from("Network adapter");
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() { continue; }
        // Interface headers end with ':' and are not the IPv4 value line.
        if line.ends_with(':') && !line.to_ascii_lowercase().contains("ipv4") {
            adapter = line.trim_end_matches(':').to_string();
            continue;
        }
        // "IPv4" is printed in Latin letters even in localised Windows builds.
        if line.to_ascii_lowercase().contains("ipv4") {
            for token in line.split_whitespace() {
                let token = token.trim_end_matches(|ch: char| !ch.is_ascii_digit() && ch != '.');
                if let Ok(ip) = token.parse::<Ipv4Addr>() {
                    if ip.is_private() || ip.is_link_local() {
                        found.push((adapter.clone(), ip));
                        break;
                    }
                }
            }
        }
    }
    found
}

/// List only local, bindable private IPv4 addresses. No packets are sent.
#[tauri::command]
pub async fn calls_detect_lan_addresses() -> Result<Vec<LanAddress>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let routes = route_addresses();
        let mut candidates: Vec<(String, Ipv4Addr)> = Vec::new();
        #[cfg(target_os = "windows")]
        { candidates.extend(adapter_addresses()); }
        for ip in &routes {
            if !candidates.iter().any(|(_, existing)| existing == ip) {
                candidates.push(("Default route".to_string(), *ip));
            }
        }
        if candidates.is_empty() {
            for ip in ["192.168.1.2", "192.168.0.2", "10.0.0.2"] {
                if let Ok(ip) = ip.parse::<Ipv4Addr>() {
                    if std::net::UdpSocket::bind(SocketAddrV4::new(ip, 0)).is_ok() { candidates.push(("Local network".into(), ip)); }
                }
            }
        }
        let mut list: Vec<LanAddress> = candidates.into_iter()
            .filter(|(_, ip)| (ip.is_private() || ip.is_link_local()) && std::net::UdpSocket::bind(SocketAddrV4::new(*ip, 0)).is_ok())
            .map(|(adapter, ip)| {
                let virtual_adapter = looks_virtual(&adapter, ip);
                let preferred = !virtual_adapter && routes.contains(&ip);
                LanAddress { address: ip.to_string(), adapter, virtual_adapter, preferred }
            })
            .collect();
        list.sort_by_key(|item| (!item.preferred, item.virtual_adapter, item.address.clone()));
        Ok::<Vec<LanAddress>, String>(list)
    }).await.map_err(|_| "Could not detect local addresses. Enter the computer's Wi-Fi IPv4 address manually.".to_string())?
}

#[tauri::command]
pub async fn calls_start_pairing(app: AppHandle, state: State<'_, crate::AppState>, lan_address: String, relay_url: Option<String>) -> Result<InvitationView, String> {
    ensure_unpaired()?;
    let ip: Ipv4Addr = lan_address.trim().parse().map_err(|_| "Enter this computer's private IPv4 address.")?;
    if !(ip.is_private() || ip.is_link_local()) { return Err("Use a private LAN IPv4 address, not a public or loopback address.".into()); }
    state.calls.stop();
    let listener = TcpListener::bind(SocketAddrV4::new(ip, 47822)).await.map_err(|_| "Could not listen on that address. Check the address, firewall, and whether the port is already in use.")?;
    let mut invite = Invitation::new();
    let room = invite.room();
    let room_hex = hex(&room);
    let relay = relay_endpoint(relay_url, &room_hex)?;
    let desktop_device = uuid::Uuid::new_v4().simple().to_string();
    let id = uuid::Uuid::new_v4().to_string();
    let view = InvitationView { id: id.clone(), code: invite.code().map_err(str::to_string)?.to_string(), room: room_hex.clone(), lan_url: format!("ws://{ip}:47822"), expires_in_seconds: invite.remaining_seconds() };
    let manager = state.calls.clone();
    let db = state.db.clone();
    let (cancel, mut cancelled) = watch::channel(false);
    {
        let mut inner = manager.inner.lock().map_err(|_| "Could not start pairing.")?;
        inner.active_id = Some(id.clone()); inner.cancel = Some(cancel);
    }
    tauri::async_runtime::spawn(async move {
        let path = format!("/v1/rooms/{room_hex}");
        while invite.remaining_seconds() > 0 {
            let peer = tokio::select! {
                _ = cancelled.changed() => break,
                _ = tokio::time::sleep(Duration::from_secs(invite.remaining_seconds())) => break,
                result = next_peer(&listener, &path, relay.as_deref(), &desktop_device, None) => result,
            };
            let Ok(peer) = peer else { break };
            let pending = tokio::select! {
                _ = cancelled.changed() => break,
                result = async {
                    match peer.initial {
                        Some(initial) => parley_calls_transport::pair_desktop_with_initial(peer.socket, &mut invite, initial).await,
                        None => parley_calls_transport::pair_desktop(peer.socket, &mut invite).await,
                    }
                } => result,
            };
            let direct_device = peer.direct_device;
            let pending = match pending { Ok(value) => value, Err(_) => { event(&app, &id, "waiting", "Pairing failed. Check the code and try again.", None); continue; } };
            let fingerprint = pending.fingerprint();
            let (approval_tx, approval_rx) = oneshot::channel();
            if let Ok(mut inner) = manager.inner.lock() {
                if inner.active_id.as_deref() != Some(&id) { break; }
                inner.approval = Some(approval_tx);
            } else { break; }
            event(&app, &id, "confirm", "Compare this string on both devices before approving.", Some(fingerprint));
            let approved = tokio::select! {
                _ = cancelled.changed() => false,
                result = timeout(Duration::from_secs(invite.remaining_seconds().min(120)), approval_rx) => matches!(result, Ok(Ok(true))),
            };
            if !approved { pending.reject().await; event(&app, &id, "cancelled", "Pairing was not approved.", None); break; }
            let connection = tokio::select! {
                _ = cancelled.changed() => break,
                result = pending.accept() => result,
            };
            match connection {
                Ok(mut connection) => {
                    // The encrypted identity is bound to the pairing, not trusted
                    // solely from the transport header or relay metadata.
                    let mut identity = match connection.receive().await { Ok(data) => data, Err(_) => { event(&app, &id, "error", "The phone did not complete pairing.", None); connection.close().await; break; } };
                    let parsed: Option<serde_json::Value> = serde_json::from_slice(&identity).ok();
                    zeroize::Zeroize::zeroize(&mut identity);
                    let identity_device = parsed.as_ref().and_then(|value| value.get("deviceId")).and_then(|value| value.as_str());
                    let device = match identity_device.filter(|device| valid_device(device)) {
                        Some(device) if direct_device.as_deref().map_or(true, |direct| direct == device) && parsed.as_ref().and_then(|value| value.get("type")).and_then(|value| value.as_str()) == Some("identity") => device.to_owned(),
                        _ => { event(&app, &id, "error", "The phone identity did not match. Pair again.", None); connection.close().await; break; }
                    };
                    let secret = connection.paired_key().secret_for_secure_storage();
                    let saved = match manager.inner.lock() {
                        Ok(inner) if inner.active_id.as_deref() == Some(&id) => save_key(&room, &secret, &device),
                        _ => Err("Pairing was cancelled.".into()),
                    };
                    match saved {
                        Ok(()) => {
                            event(&app, &id, "paired", "Paired. Open a chat on the computer to send from the phone.", None);
                            let key = connection.paired_key().clone();
                            serve_companion(connection, db.clone(), app.clone(), manager.clone(), &mut cancelled).await;
                            run_paired_listener(listener, key, path.clone(), device, relay.clone(), desktop_device.clone(), db.clone(), app.clone(), manager.clone(), &mut cancelled).await;
                        }
                        Err(_) => {
                            event(&app, &id, "error", "Could not save pairing in Windows secure storage. Unpair on the phone and retry.", None);
                            connection.close().await;
                        }
                    }
                    break;
                }
                Err(_) => { event(&app, &id, "error", "The phone did not approve pairing.", None); break; }
            }
        }
        manager.complete_if_current(&id);
    });
    Ok(view)
}

async fn run_paired_listener(listener: TcpListener, key: PairedKey, path: String, device: String, relay: Option<String>, desktop_device: String, db: Arc<crate::db::Database>, app: AppHandle, manager: Arc<CallsManager>, cancelled: &mut watch::Receiver<bool>) {
    let mut failures = 0u8;
    loop {
        let peer = tokio::select! { _ = cancelled.changed() => break, result = next_peer(&listener, &path, relay.as_deref(), &desktop_device, Some(&device)) => result };
        let Ok(peer) = peer else { break };
        let connection = tokio::select! {
            _ = cancelled.changed() => break,
            result = async {
                match peer.initial {
                    Some(initial) => parley_calls_transport::reconnect_desktop_with_initial(peer.socket, key.clone(), initial).await,
                    None => parley_calls_transport::reconnect_desktop(peer.socket, key.clone()).await,
                }
            } => result,
        };
        match connection {
            Ok(connection) => { failures = 0; serve_companion(connection, db.clone(), app.clone(), manager.clone(), cancelled).await; }
            Err(_) => { failures += 1; if failures >= 20 { break; } }
        }
    }
}

#[tauri::command]
pub async fn calls_resume_connection(app: AppHandle, state: State<'_, crate::AppState>, lan_address: String, relay_url: Option<String>) -> Result<(), String> {
    // Already listening or already connected: keep what is there.
    //
    // This used to call stop() unconditionally below, which closed the socket a
    // live call was running on. The caller (the app on launch, and the panel's
    // button) would then ask for a call that nothing was listening for, and the
    // phone was told it was not connected while it plainly was.
    if state.calls.is_live() { return Ok(()); }
    let (key, room, device) = load_key()?;
    let relay = relay_endpoint(relay_url, &room)?;
    let desktop_device = uuid::Uuid::new_v4().simple().to_string();
    let ip: Ipv4Addr = lan_address.trim().parse().map_err(|_| "Enter this computer's private IPv4 address.")?;
    if !(ip.is_private() || ip.is_link_local()) { return Err("Use a private LAN IPv4 address.".into()); }
    state.calls.stop();
    let listener = TcpListener::bind(SocketAddrV4::new(ip, 47822)).await.map_err(|_| "Could not listen on that address. Check the address, firewall, and port.")?;
    let manager = state.calls.clone(); let db = state.db.clone(); let id = uuid::Uuid::new_v4().to_string();
    let (cancel, mut cancelled) = watch::channel(false);
    { let mut inner = manager.inner.lock().map_err(|_| "Could not start the companion connection.")?; inner.active_id = Some(id.clone()); inner.cancel = Some(cancel); }
    tauri::async_runtime::spawn(async move {
        run_paired_listener(listener, key, format!("/v1/rooms/{room}"), device, relay, desktop_device, db, app, manager.clone(), &mut cancelled).await;
        manager.complete_if_current(&id);
    });
    Ok(())
}

// Requests arrive only after authenticated pairing. No raw tool results,
// reasoning or attachments are sent to the phone.
async fn serve_companion<S: parley_calls_transport::Socket>(
    mut connection: parley_calls_transport::SecureConnection<S>, db: Arc<crate::db::Database>, app: AppHandle, manager: Arc<CallsManager>, cancelled: &mut watch::Receiver<bool>,
) {
    let (outgoing, mut queued) = mpsc::channel::<String>(1);
    let session_id = uuid::Uuid::new_v4().to_string();
    if let Ok(mut slot) = manager.outgoing.lock() { *slot = Some((session_id.clone(), outgoing)); }
    loop {
        let request = tokio::select! {
            _ = cancelled.changed() => break,
            message = queued.recv() => {
                let Some(message) = message else { break };
                if connection.send(message.as_bytes()).await.is_err() { break; }
                continue;
            },
            result = connection.receive() => result,
        };
        let Ok(mut bytes) = request else { break };
        let value: Option<serde_json::Value> = serde_json::from_slice(&bytes).ok();
        zeroize::Zeroize::zeroize(&mut bytes);
        let response = match value.as_ref().and_then(|v| v.get("type")).and_then(|v| v.as_str()) {
            Some("list_chats") => match db.list_conversations() {
                Ok(chats) => {
                    let partial = chats.len() > 100;
                    let entries: Vec<_> = chats.into_iter().take(100).map(|chat| serde_json::json!({
                        "id": chat.id, "title": chat.title.chars().take(128).collect::<String>(), "updatedAt": chat.updated_at
                    })).collect();
                    serde_json::json!({"type":"chats", "chats":entries, "partial":partial})
                }
                Err(_) => serde_json::json!({"type":"error", "message":"Could not load chats on the computer."}),
            },
            Some("get_chat") => {
                let id = value.as_ref().and_then(|v| v.get("id")).and_then(|v| v.as_str()).filter(|id| !id.is_empty() && id.len() <= 128);
                match id.and_then(|id| db.list_messages(id).ok().map(|messages| (id, messages))) {
                    Some((id, messages)) => {
                        let count = messages.len();
                        let mut entries: Vec<_> = messages.into_iter().rev().take(40).map(|message| {
                            let partial = message.content.chars().count() > 768;
                            serde_json::json!({"id":message.id, "role":message.role, "content":message.content.chars().take(768).collect::<String>(), "createdAt":message.created_at, "partial":partial, "hasAttachments":!message.images.is_empty()})
                        }).collect();
                        entries.reverse();
                        serde_json::json!({"type":"chat", "id":id, "messages":entries, "partial":count > 40})
                    }
                    None => serde_json::json!({"type":"error", "message":"Could not load that chat on the computer."}),
                }
            }
            Some("autopilot_control") => {
                let id = value.as_ref().and_then(|v| v.get("id")).and_then(|v| v.as_str()).filter(|v| !v.is_empty() && v.len() <= 128);
                let action = value.as_ref().and_then(|v| v.get("action")).and_then(|v| v.as_str()).filter(|v| *v == "start" || *v == "stop");
                let prompt = value.as_ref().and_then(|v| v.get("prompt")).and_then(|v| v.as_str()).unwrap_or("");
                let turns = value.as_ref().and_then(|v| v.get("turns")).and_then(|v| v.as_u64()).unwrap_or(0);
                let minutes = value.as_ref().and_then(|v| v.get("minutes")).and_then(|v| v.as_u64()).unwrap_or(0);
                let errors = value.as_ref().and_then(|v| v.get("errors")).and_then(|v| v.as_u64()).unwrap_or(0);
                match (id, action) {
                    (Some(id), Some(action)) if valid_autopilot_request(action, prompt, turns, minutes, errors) => {
                        let request_id = uuid::Uuid::new_v4().to_string();
                        let (sender, receiver) = oneshot::channel();
                        let inserted = manager.submissions.lock().map(|mut pending| { pending.insert(request_id.clone(), sender); }).is_ok();
                        let payload = serde_json::json!({"requestId":request_id,"conversationId":id,"action":action,"prompt":prompt,"limits":{"maxTurns":turns,"maxMinutes":minutes,"maxErrors":errors}});
                        if !inserted || app.emit("calls-autopilot-request", payload).is_err() {
                            if let Ok(mut pending) = manager.submissions.lock() { pending.remove(&request_id); }
                            serde_json::json!({"type":"autopilot_result","ok":false,"message":"The desktop is unavailable."})
                        } else {
                            let outcome = tokio::select! { _ = cancelled.changed() => break, result = timeout(Duration::from_secs(30), receiver) => result };
                            if let Ok(mut pending) = manager.submissions.lock() { pending.remove(&request_id); }
                            match outcome {
                                Ok(Ok(message)) if message.is_empty() => serde_json::json!({"type":"autopilot_result","ok":true,"message":"Autopilot command accepted by the computer."}),
                                Ok(Ok(message)) => serde_json::json!({"type":"autopilot_result","ok":false,"message":message}),
                                _ => serde_json::json!({"type":"autopilot_result","ok":false,"message":"Desktop response timed out. Check the computer before retrying."}),
                            }
                        }
                    }
                    _ => serde_json::json!({"type":"autopilot_result","ok":false,"message":"Invalid autopilot request."}),
                }
            }
            Some("send_message") => {
                let id = value.as_ref().and_then(|v| v.get("id")).and_then(|v| v.as_str()).filter(|id| !id.is_empty() && id.len() <= 128);
                let text = value.as_ref().and_then(|v| v.get("text")).and_then(|v| v.as_str()).filter(|text| !text.trim().is_empty() && text.len() <= 8192);
                match (id, text) {
                    (Some(id), Some(text)) => {
                        let request_id = uuid::Uuid::new_v4().to_string();
                        let (sender, receiver) = oneshot::channel();
                        let inserted = manager.submissions.lock().map(|mut pending| { pending.insert(request_id.clone(), sender); }).is_ok();
                        if !inserted || app.emit("calls-message-request", serde_json::json!({"requestId":request_id,"conversationId":id,"text":text})).is_err() {
                            if let Ok(mut pending) = manager.submissions.lock() { pending.remove(&request_id); }
                            serde_json::json!({"type":"send_result","ok":false,"message":"The desktop is unavailable."})
                        } else {
                            let outcome = tokio::select! {
                                _ = cancelled.changed() => break,
                                result = timeout(Duration::from_secs(30), receiver) => result,
                            };
                            if let Ok(mut pending) = manager.submissions.lock() { pending.remove(&request_id); }
                            match outcome {
                                Ok(Ok(message)) if message.is_empty() => serde_json::json!({"type":"send_result","ok":true,"message":"Message accepted. Refresh to see the answer."}),
                                Ok(Ok(message)) => serde_json::json!({"type":"send_result","ok":false,"message":message}),
                                _ => serde_json::json!({"type":"send_result","ok":false,"message":"Desktop response timed out. Refresh the chat before retrying; the message may have been saved."}),
                            }
                        }
                    }
                    _ => serde_json::json!({"type":"send_result","ok":false,"message":"Enter a message of at most 8192 UTF-8 bytes."}),
                }
            }
            _ => serde_json::json!({"type":"error", "message":"Unsupported request."}),
        };
        let mut encoded = match serde_json::to_vec(&response) { Ok(value) => value, Err(_) => break };
        let sent = connection.send(&encoded).await;
        zeroize::Zeroize::zeroize(&mut encoded);
        if sent.is_err() { break; }
    }
    if let Ok(mut slot) = manager.outgoing.lock() {
        if slot.as_ref().map(|(id, _)| id.as_str()) == Some(session_id.as_str()) { *slot = None; }
    }
    connection.close().await;
}

/// Tell the phone that an answer has landed in a chat.
///
/// The reply to `send_message` only means the desktop *accepted* the message; the
/// model answer arrives later. Without this the phone sat in "waiting for an
/// answer" forever holding a conversation it had already been given. Push the
/// answer when it is saved rather than making the phone poll.
#[tauri::command]
pub fn calls_notify_answer(
    state: State<'_, crate::AppState>,
    conversation_id: String,
    message_id: String,
    text: String,
) -> Result<(), String> {
    if conversation_id.is_empty() || conversation_id.len() > 128 { return Err("Invalid chat.".into()); }
    if message_id.is_empty() || message_id.len() > 128 { return Err("Invalid message.".into()); }
    // The phone speaks this aloud, so cap what one answer can push at it.
    let clipped: String = text.chars().take(8000).collect();
    let message = serde_json::json!({
        "type": "assistant_answer",
        "conversationId": conversation_id,
        "messageId": message_id,
        "text": clipped,
    }).to_string();
    let outgoing = state.calls.outgoing.lock().map_err(|_| "Companion connection unavailable.")?;
    // Nothing to do when no phone is attached: an answer saved while the phone is
    // asleep is picked up by the next request the phone makes.
    match outgoing.as_ref() {
        Some((_, sender)) => { let _ = sender.try_send(message); Ok(()) }
        None => Ok(()),
    }
}

/// Send only over an already authenticated live session; there is no offline queue.
#[tauri::command]
pub fn calls_invite_voice_chat(state: State<'_, crate::AppState>, conversation_id: String) -> Result<(), String> {
    if conversation_id.is_empty() || conversation_id.len() > 128 { return Err("Invalid chat.".into()); }
    if !state.db.list_conversations().map_err(|_| "Could not check chat.")?.iter().any(|chat| chat.id == conversation_id) { return Err("Chat not found.".into()); }
    let message = serde_json::json!({"type":"voice_invitation", "conversationId":conversation_id}).to_string();
    let outgoing = state.calls.outgoing.lock().map_err(|_| "Companion connection unavailable.")?;
    outgoing.as_ref().ok_or("The paired phone is not connected.")?.1.try_send(message).map_err(|_| "The phone is busy or disconnected.".to_string())
}

/// Whether a listener is running, so a caller can bring it up before ringing.
///
/// `calls_invite_voice_chat` only reports that no phone is attached; it cannot
/// tell an idle listener from no listener at all. The frontend needs that
/// distinction to start the session first instead of failing a call.
#[tauri::command]
pub fn calls_is_live(state: State<'_, crate::AppState>) -> bool {
    state.calls.is_live()
}

#[tauri::command]
pub fn calls_message_active(state: State<'_, crate::AppState>, request_id: String) -> bool {
    state.calls.submissions.lock().map(|pending| pending.contains_key(&request_id)).unwrap_or(false)
}

#[tauri::command]
pub fn calls_message_result(state: State<'_, crate::AppState>, request_id: String, error: Option<String>) -> Result<(), String> {
    let sender = state.calls.submissions.lock().map_err(|_| "Companion request is unavailable.")?.remove(&request_id).ok_or("Companion request expired.")?;
    let message = error.unwrap_or_default().chars().take(300).collect();
    sender.send(message).map_err(|_| "Companion request expired.".into())
}

#[tauri::command]
pub fn calls_approve_pairing(state: State<'_, crate::AppState>, invitation_id: String, approved: bool) -> Result<(), String> {
    let mut inner = state.calls.inner.lock().map_err(|_| "Could not confirm pairing.")?;
    if inner.active_id.as_deref() != Some(&invitation_id) { return Err("Pairing invitation is no longer active.".into()); }
    let sender = inner.approval.take().ok_or("Wait for the confirmation string first.")?;
    sender.send(approved).map_err(|_| "The pairing request has expired.".into())
}
#[tauri::command]
pub fn calls_cancel_pairing(state: State<'_, crate::AppState>) { state.calls.stop(); }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingStatus { pub paired: bool }

#[tauri::command]
pub fn calls_pairing_status() -> PairingStatus {
    #[cfg(target_os = "windows")]
    { PairingStatus { paired: credential().and_then(|entry| entry.get_password().map(|_| ()).map_err(|_| "unavailable".to_string())).is_ok() } }
    #[cfg(not(target_os = "windows"))]
    { PairingStatus { paired: false } }
}

#[tauri::command]
pub fn calls_unpair(state: State<'_, crate::AppState>) -> Result<(), String> {
    state.calls.stop();
    #[cfg(target_os = "windows")]
    { match credential()?.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(()), Err(_) => Err("Could not remove the pairing from Windows secure storage.".into()) } }
    #[cfg(not(target_os = "windows"))]
    { Err("Windows secure storage is unavailable.".into()) }
}

#[cfg(test)]
mod companion_validation_tests {
    use super::*;
    #[tokio::test]
    async fn real_lan_websocket_pairing_requires_both_approvals() {
        use tokio_tungstenite::tungstenite::client::IntoClientRequest;
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let mut invite = Invitation::new();
        let code = invite.code().unwrap().to_string();
        let room = invite.room();
        let path = format!("/v1/rooms/{}", hex(&room));
        let device = "ab".repeat(16);
        let desktop = async {
            let peer = next_peer(&listener, &path, None, "", None).await.unwrap();
            assert_eq!(peer.direct_device.as_deref(), Some(device.as_str()));
            parley_calls_transport::pair_desktop(peer.socket, &mut invite).await.unwrap()
        };
        let phone = async {
            let mut request = format!("ws://127.0.0.1:{port}{path}").into_client_request().unwrap();
            request.headers_mut().insert("X-Parley-Device", device.parse().unwrap());
            let (socket, _) = tokio_tungstenite::connect_async(request).await.unwrap();
            parley_calls_transport::pair_phone(socket, &code, room).await.unwrap()
        };
        let (a, b) = tokio::time::timeout(Duration::from_secs(15), async { tokio::join!(desktop, phone) }).await.unwrap();
        assert_eq!(a.fingerprint(), b.fingerprint());
        let (a, b) = tokio::join!(a.accept(), b.accept());
        let mut a = a.unwrap(); let mut b = b.unwrap();
        let (sent, received) = tokio::join!(b.send(b"secure test"), a.receive());
        sent.unwrap(); assert_eq!(received.unwrap(), b"secure test");
    }
    #[test]
    fn relay_urls_require_https_without_credentials_or_query() {
        let room = "a".repeat(64);
        assert_eq!(relay_endpoint(Some("https://relay.example".into()), &room).unwrap(), Some(format!("wss://relay.example/v1/rooms/{room}")));
        for value in ["http://relay.example", "https://user:pass@relay.example", "https://relay.example/?token=x", "https://relay.example/#fragment"] {
            assert!(relay_endpoint(Some(value.into()), &room).is_err());
        }
        assert_eq!(relay_endpoint(Some("  ".into()), &room).unwrap(), None);
    }
    #[test]
    fn remote_autopilot_requests_are_bounded() {
        assert!(valid_autopilot_request("start", "continue", 40, 120, 3));
        assert!(valid_autopilot_request("stop", "", 0, 0, 0));
        assert!(!valid_autopilot_request("start", " ", 40, 120, 3));
        assert!(!valid_autopilot_request("start", "continue", 41, 120, 3));
        assert!(!valid_autopilot_request("start", "continue", 40, 121, 3));
        assert!(!valid_autopilot_request("start", "continue", 40, 120, 4));
        assert!(!valid_autopilot_request("start", &"😀".repeat(1001), 1, 1, 1));
        assert!(!valid_autopilot_request("other", "continue", 1, 1, 1));
    }
    #[test]
    fn device_ids_are_strict_lowercase_random_id_shapes() {
        assert!(valid_device(&"a9".repeat(16)));
        for invalid in ["", "ABCDEF", "g0000000000000000000000000000000", "fffffffffffffffffffffffffffffffF"] {
            assert!(!valid_device(invalid));
        }
    }
}
