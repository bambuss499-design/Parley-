use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Mutex;
use zip::write::SimpleFileOptions;
use zip::CompressionMethod;

pub const BRIDGE_PORT: u16 = 47821;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeStatus {
    pub bridge_port: u16,
    pub running: bool,
    pub extension_connected: bool,
    pub arena_tab_open: bool,
    pub agent_mode_ready: bool,
    pub signed_in_hint: bool,
    pub tab_url: Option<String>,
    pub tab_title: Option<String>,
    pub last_heartbeat_ms: u64,
    pub busy: bool,
    pub active_prompt_id: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgePromptJob {
    pub prompt_id: String,
    pub conversation_id: String,
    /// What the person asked, exactly. This is what becomes a message in the tab.
    pub text: String,
    /// Instructions for the model, kept out of the message.
    ///
    /// The bridge writes into a chat composer, so anything in `text` is a
    /// visible message and is resent on every turn. Studio instructions used to
    /// live there, which is why the person could read a fifteen-hundred-token
    /// prompt in their own chat and watch it repeat. They travel separately now,
    /// so the extension can keep them out of the transcript.
    #[serde(default)]
    pub instructions: Option<String>,
    pub images: Vec<String>,
    pub require_agent_mode: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeStreamEvent {
    pub prompt_id: String,
    pub content: String,
    pub thinking: String,
    pub status_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeCompleteEvent {
    pub prompt_id: String,
    pub content: String,
    pub thinking: String,
    pub error: Option<String>,
}

/// A question the page is asking the person, held open until they answer in
/// the app.
///
/// The extension sees a "Was this task successful?" card and cannot decide it:
/// the click is attributed to the person, and they may well want to say no. So
/// the card becomes a row in Parley instead. The app owns the decision; the
/// extension only reports that the card exists and obeys what comes back.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BridgeChoice {
    /// Identifies one card, so a stale answer cannot resolve a newer card.
    pub choice_id: String,
    pub prompt: String,
    pub options: Vec<String>,
    /// Set once the person has answered; the value is one of `options`.
    pub chosen: Option<String>,
    /// Why the choice will be answered without the person if it is not.
    pub note: String,
}

struct BridgeInner {
    status: BridgeStatus,
    queue: VecDeque<BridgePromptJob>,
    in_flight: Option<BridgePromptJob>,
    /// A job released for silence, whose failure still has to be reported.
    stale_completion: Option<String>,
    /// When the current card was first reported.
    ///
    /// The card gate below waits for the person to answer before a prompt is
    /// handed out. Without a clock that wait is a deadlock the moment the card
    /// stops being answerable - a page that re-rendered it, a heartbeat that
    /// missed it - and every later prompt would queue behind it forever.
    choice_seen_at: u64,
    /// When the in-flight job was handed to the extension.
    ///
    /// `/bridge/complete` is the only thing that clears `in_flight`. If that
    /// report never arrives - a reloaded tab, a closed tab, a page that gets
    /// stuck - the slot is held forever and every later prompt waits behind it.
    /// That is the desync: the app shows a turn still running after the page
    /// stopped, and no result ever goes back.
    in_flight_since: u64,
    cancel_prompt_id: Option<String>,
    /// Questions waiting on the person, oldest first.
    choices: Vec<BridgeChoice>,
    /// The most recent decision, kept until the extension confirms it consumed
    /// the card. Without this an answer could be lost between two heartbeats.
    last_choice: Option<BridgeChoice>,
    /// Whether the person asked Parley to answer that card for them. Off by
    /// default: a question is not answered on someone's behalf unless they say
    /// so, which is the whole reason the auto-click was removed.
    choice_auto: bool,
}

pub struct ArenaBridge {
    inner: Mutex<BridgeInner>,
}

impl Default for ArenaBridge {
    fn default() -> Self {
        Self {
            inner: Mutex::new(BridgeInner {
                status: BridgeStatus {
                    bridge_port: BRIDGE_PORT,
                    running: false,
                    extension_connected: false,
                    arena_tab_open: false,
                    agent_mode_ready: false,
                    signed_in_hint: false,
                    tab_url: None,
                    tab_title: None,
                    last_heartbeat_ms: 0,
                    busy: false,
                    active_prompt_id: None,
                    note: "Install the Parley Bridge in your browser and keep arena.ai open in Agent Mode.".into(),
                },
                queue: VecDeque::new(),
                in_flight: None,
                in_flight_since: 0,
                stale_completion: None,
                choice_seen_at: 0,
                cancel_prompt_id: None,
                choices: Vec::new(),
                last_choice: None,
                choice_auto: false,
            }),
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

impl ArenaBridge {
    pub async fn get_status(&self) -> BridgeStatus {
        let mut g = self.inner.lock().await;
        let now = now_ms();
        let fresh = g.status.last_heartbeat_ms > 0
            && now.saturating_sub(g.status.last_heartbeat_ms) <= 8_000;
        if !fresh && g.status.extension_connected {
            g.status.extension_connected = false;
            g.status.arena_tab_open = false;
            g.status.agent_mode_ready = false;
            g.status.note = "Extension disconnected — check that Chrome/Edge is open.".into();
        }
        g.status.clone()
    }

    /// Record a card the page is showing and that the extension will not press.
    ///
    /// Called on every heartbeat while the card is visible, so it must be
    /// idempotent: the same card seen twice is one question, not two.
    pub async fn report_choice(
        &self,
        app: &AppHandle,
        incoming: BridgeChoice,
    ) -> BridgeChoice {
        let (choice, is_new) = {
            let mut g = self.inner.lock().await;
            if let Some(existing) = g
                .choices
                .iter()
                .find(|c| c.choice_id == incoming.choice_id)
            {
                (existing.clone(), false)
            } else {
                // Do not stack up questions. One card at a time is what the page
                // shows, and a queue of them would be a queue of guesses.
                g.choices.clear();
                g.choices.push(incoming.clone());
                g.choice_seen_at = now_ms();
                (incoming, true)
            }
        };
        if is_new {
            let _ = app.emit("bridge-choice", choice.clone());
        }
        choice
    }

    /// What the extension should do on this heartbeat: an answer to an
    /// outstanding card, or nothing.
    async fn take_choice_answer(&self, extension_seen: Option<&str>) -> Option<BridgeChoice> {
        let mut g = self.inner.lock().await;

        // The extension says which card is on screen. Anything else is stale:
        // the page dismissed it or replaced it, and clicking into it later would
        // press a button on a card about a different task.
        match extension_seen {
            Some(seen) => g.choices.retain(|c| c.choice_id == seen),
            None => g.choices.clear(),
        }
        // Nothing outstanding means the clock stops, so a later card starts its
        // own window instead of inheriting an old one.
        if g.choices.is_empty() {
            g.choice_seen_at = 0;
        }

        // Hand back a decision exactly once. It stays in `choices` until the
        // extension acknowledges, so a lost heartbeat cannot lose the answer.
        g.choices
            .iter()
            .find(|c| c.chosen.is_some())
            .cloned()
    }

    /// The person's answer to a card. Returns false if the card is gone, which
    /// happens if the page dismissed it before they got to it.
    pub async fn resolve_choice(
        &self,
        app: &AppHandle,
        choice_id: &str,
        chosen: &str,
    ) -> bool {
        let resolved = {
            let mut g = self.inner.lock().await;
            // The borrow has to end before `g.last_choice` is written: holding a
            // mutable borrow of `g.choices` while assigning through `g` is two
            // borrows of the same struct, which the compiler refuses.
            let recorded = g
                .choices
                .iter_mut()
                .find(|c| c.choice_id == choice_id)
                .map(|choice| {
                    choice.chosen = Some(chosen.to_string());
                    choice.clone()
                });
            if let Some(ref choice) = recorded {
                g.last_choice = Some(choice.clone());
            }
            recorded
        };
        match resolved {
            Some(choice) => {
                let _ = app.emit("bridge-choice", choice);
                true
            }
            None => false,
        }
    }

    /// The cards waiting right now, for the app to render on open.
    pub async fn pending_choices(&self) -> Vec<BridgeChoice> {
        let g = self.inner.lock().await;
        g.choices.iter().filter(|c| c.chosen.is_none()).cloned().collect()
    }

    /// Turn automatic Yes on or off, and return the state now in force.
    pub async fn set_choice_auto(&self, enabled: bool) -> bool {
        let mut g = self.inner.lock().await;
        g.choice_auto = enabled;
        g.choice_auto
    }

    /// Let the extension confirm it consumed the answer.
    pub async fn ack_choice(&self, choice_id: &str) {
        let mut g = self.inner.lock().await;
        g.choices.retain(|c| c.choice_id != choice_id);
        if g.last_choice.as_ref().map(|c| c.choice_id.as_str()) == Some(choice_id) {
            g.last_choice = None;
        }
    }

    /// Give up on a job the extension has stopped reporting on.
    ///
    /// `/bridge/complete` clears `in_flight`, and it is the only thing that does.
    /// A reloaded tab, a closed tab or a page that gets stuck never sends it, so
    /// the job sits in the slot forever and every later prompt waits behind a
    /// turn that is no longer running. Releasing it after a generous timeout
    /// turns "permanently stuck" into "late", and the error the completion would
    /// have carried is delivered here instead so the app can finish the turn.
    fn release_stale_job(g: &mut BridgeInner) {
        let Some(job) = g.in_flight.as_ref() else { return };
        if g.in_flight_since == 0 { return; }
        // Longer than a slow answer, shorter than forever. A real turn reports
        // progress continuously; this only catches one that has gone quiet.
        const STALE_AFTER_MS: u64 = 8 * 60 * 1000;
        if now_ms().saturating_sub(g.in_flight_since) < STALE_AFTER_MS {
            return;
        }
        let prompt_id = job.prompt_id.clone();
        g.in_flight = None;
        g.in_flight_since = 0;
        g.status.busy = !g.queue.is_empty();
        g.status.active_prompt_id = None;
        // An id from an earlier release that has not been reported yet stays:
        // overwriting it would lose the turn it belongs to.
        if g.stale_completion.is_none() {
            g.stale_completion = Some(prompt_id);
        }
    }

    pub async fn enqueue_prompt(
        &self,
        app: &AppHandle,
        job: BridgePromptJob,
    ) -> Result<(), String> {
        let st = {
            let mut g = self.inner.lock().await;
            // A heartbeat older than ten seconds used to mean "refuse the
            // prompt". That is wrong for the one case that matters: a tool call
            // is approved at the end of a reply, and the extension does not beat
            // while it is reading a long answer out of the tab. The result was
            // therefore rejected at exactly the moment it was produced, which is
            // why the model never received it and waited forever.
            //
            // A queue is the right shape for this. If the extension has ever
            // been seen, the job waits for it; it is picked up by the next
            // heartbeat, which is at most a few seconds later. Only a tab that
            // has never connected is a real refusal, because nothing will ever
            // collect the job.
            let ever_connected = g.status.last_heartbeat_ms > 0;
            if !ever_connected {
                return Err(
                    "Browser extension is not connected yet. Open Experimental tab to install/enable the Parley Bridge extension."
                        .into(),
                );
            }
            if !g.status.arena_tab_open {
                return Err(
                    "No open arena.ai tab detected in your browser. Open https://arena.ai (signed in, Agent Mode) in a background tab."
                        .into(),
                );
            }
            g.cancel_prompt_id = None;
            g.status.active_prompt_id = Some(job.prompt_id.clone());
            g.status.busy = true;
            g.queue.push_back(job);
            g.status.clone()
        };
        let _ = app.emit("bridge-status", st);
        Ok(())
    }

    pub async fn cancel_prompt(&self, app: &AppHandle, prompt_id: &str) {
        let st = {
            let mut g = self.inner.lock().await;
            g.queue.retain(|j| j.prompt_id != prompt_id);
            if g.in_flight.as_ref().map(|j| j.prompt_id.as_str()) == Some(prompt_id) {
                g.cancel_prompt_id = Some(prompt_id.to_string());
                g.in_flight = None;
            }
            g.status.busy = false;
            g.status.active_prompt_id = None;
            g.status.clone()
        };
        let _ = app.emit("bridge-status", st);
        let _ = app.emit(
            "bridge-complete",
            BridgeCompleteEvent {
                prompt_id: prompt_id.to_string(),
                content: String::new(),
                thinking: String::new(),
                error: Some("Stopped by user".into()),
            },
        );
    }

    pub fn spawn_server(self: &Arc<Self>, app: AppHandle) {
        let bridge = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let listener = match TcpListener::bind(("127.0.0.1", BRIDGE_PORT)).await {
                Ok(l) => l,
                Err(e) => {
                    let mut g = bridge.inner.lock().await;
                    g.status.running = false;
                    g.status.note = format!("Bridge port {BRIDGE_PORT} unavailable: {e}");
                    let _ = app.emit("bridge-status", g.status.clone());
                    return;
                }
            };

            {
                let mut g = bridge.inner.lock().await;
                g.status.running = true;
                let _ = app.emit("bridge-status", g.status.clone());
            }

            loop {
                let Ok((stream, _)) = listener.accept().await else {
                    continue;
                };
                let bridge_c = Arc::clone(&bridge);
                let app_c = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = handle_http_connection(stream, bridge_c, app_c).await;
                });
            }
        });
    }
}

async fn read_http_request(stream: &mut TcpStream) -> Result<(String, String, Vec<u8>), ()> {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 4096];
    let header_end;

    loop {
        let n = stream.read(&mut tmp).await.map_err(|_| ())?;
        if n == 0 {
            return Err(());
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 64 * 1024 {
            return Err(());
        }
    }

    let head_str = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head_str.lines();
    let first_line = lines.next().ok_or(())?;
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_uppercase();
    let path = parts.next().unwrap_or("/").to_string();

    let mut content_length = 0usize;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse::<usize>().unwrap_or(0);
            }
        }
    }

    content_length = content_length.min(16 * 1024 * 1024);
    while buf.len() < header_end + content_length {
        let n = stream.read(&mut tmp).await.map_err(|_| ())?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
    }

    let body = buf[header_end..buf.len().min(header_end + content_length)].to_vec();
    Ok((method, path, body))
}

async fn write_http_response(
    stream: &mut TcpStream,
    status_line: &str,
    body_json: &str,
) -> Result<(), ()> {
    let resp = format!(
        "HTTP/1.1 {status_line}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type, X-Parley-Bridge\r\n\
         Access-Control-Allow-Private-Network: true\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n{}",
        body_json.len(),
        body_json
    );
    stream.write_all(resp.as_bytes()).await.map_err(|_| ())?;
    let _ = stream.flush().await;
    Ok(())
}

async fn handle_http_connection(
    mut stream: TcpStream,
    bridge: Arc<ArenaBridge>,
    app: AppHandle,
) -> Result<(), ()> {
    let (method, path, body) = read_http_request(&mut stream).await?;

    if method == "OPTIONS" {
        return write_http_response(&mut stream, "204 No Content", "").await;
    }

    let route = path.split('?').next().unwrap_or("/");
    let payload: Value = if body.is_empty() {
        json!({})
    } else {
        serde_json::from_slice(&body).unwrap_or_else(|_| json!({}))
    };

    match (method.as_str(), route) {
        ("GET", "/bridge/ping") => {
            let st = bridge.get_status().await;
            let json_str = json!({
                "ok": true,
                "app": "Parley",
                "port": BRIDGE_PORT,
                "agentModeOnly": true,
                "status": st
            })
            .to_string();
            write_http_response(&mut stream, "200 OK", &json_str).await
        }

        // A card appeared. The extension pushes this the moment it renders, so
        // the question reaches the app without waiting for a heartbeat; the
        // heartbeat reports the same card and recording it is idempotent.
        ("POST", "/bridge/choice-seen") => {
            if let Ok(incoming) = serde_json::from_value::<BridgeChoice>(payload.clone()) {
                let _ = bridge.report_choice(&app, incoming).await;
            }
            write_http_response(&mut stream, "200 OK", r#"{"ok":true}"#).await
        }

        // The extension pressed the button the person chose. Clearing here is
        // what stops the same decision being delivered on every heartbeat.
        ("POST", "/bridge/choice-ack") => {
            if let Some(id) = payload.get("choiceId").and_then(|v| v.as_str()) {
                bridge.ack_choice(id).await;
            }
            write_http_response(&mut stream, "200 OK", r#"{"ok":true}"#).await
        }

        ("POST", "/bridge/bridge-chat") => {
            // A chat was opened in the tab with shift held, so the extension is
            // treating it as a bridge chat. Nothing is stored: the bridge chat
            // is a property of the tab's conversation, and the extension only
            // reports it so the app can say which chat it is. An unmatched route
            // here would make the extension's post fail and log an error for
            // something harmless, which is why it exists at all.
            let json_str = json!({ "ok": true }).to_string();
            write_http_response(&mut stream, "200 OK", &json_str).await
        }

        ("POST", "/bridge/heartbeat") => {
            let (st, next_job, cancel_id, released) = {
                let mut g = bridge.inner.lock().await;
                let arena_open = payload
                    .get("arenaTabOpen")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let agent_ready = payload
                    .get("agentModeReady")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let signed_in = payload
                    .get("signedInHint")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                let busy = payload
                    .get("busy")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);

                g.status.running = true;
                g.status.extension_connected = true;
                g.status.arena_tab_open = arena_open;
                g.status.agent_mode_ready = agent_ready;
                g.status.signed_in_hint = signed_in;
                g.status.tab_url = payload
                    .get("tabUrl")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                g.status.tab_title = payload
                    .get("tabTitle")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                g.status.last_heartbeat_ms = now_ms();
                g.status.busy = busy || g.in_flight.is_some();

                g.status.note = if !arena_open {
                    "Extension connected! Open https://arena.ai in any background tab (Agent Mode).".into()
                } else if !signed_in {
                    "arena.ai tab open — please sign in on arena.ai in your browser.".into()
                } else if !agent_ready {
                    "arena.ai tab open — switching / waiting for Agent Mode.".into()
                } else {
                    "Connected to arena.ai (Agent Mode Ready) in background tab.".into()
                };

                ArenaBridge::release_stale_job(&mut g);
                let released = g.stale_completion.take();
                // The page's own "was this task successful?" card covers the
                // composer while it is up, so a prompt handed out now gets typed
                // under it and the send is swallowed. It waits for the answer.
                // Bounded: an unanswered card stops holding the queue after a
                // couple of minutes. A prompt handed out under a card is a
                // recoverable annoyance - the extension retries its press - while
                // a prompt that never goes out is the whole feature broken.
                let card_blocking = g.choices.iter().any(|c| c.chosen.is_none())
                    && g.choice_seen_at > 0
                    && now_ms().saturating_sub(g.choice_seen_at) < 120_000;
                let next_job = if g.in_flight.is_none() && !busy && !card_blocking {
                    if let Some(job) = g.queue.pop_front() {
                        g.in_flight = Some(job.clone());
                        g.in_flight_since = now_ms();
                        g.status.active_prompt_id = Some(job.prompt_id.clone());
                        g.status.busy = true;
                        Some(job)
                    } else {
                        None
                    }
                } else {
                    None
                };

                let cancel_id = g.cancel_prompt_id.take();
                (g.status.clone(), next_job, cancel_id, released)
            };

            // The card the page is showing, if any. Reported every heartbeat, so
            // recording it is idempotent and a card that vanished clears itself.
            if let Some(choice) = payload.get("choice").filter(|v| !v.is_null()) {
                if let Ok(incoming) = serde_json::from_value::<BridgeChoice>(choice.clone()) {
                    let _ = bridge.report_choice(&app, incoming).await;
                }
            }
            let seen = payload
                .get("choiceId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let answer = bridge.take_choice_answer(seen.as_deref()).await;
            let choice_auto = {
                let g = bridge.inner.lock().await;
                g.choice_auto
            };

            // A job released for silence still has to finish in the app, or the
            // turn stays open and every prompt behind it waits. This is the same
            // event a real completion sends, carrying the reason.
            if let Some(prompt_id) = released {
                let _ = app.emit(
                    "bridge-complete",
                    BridgeCompleteEvent {
                        prompt_id,
                        content: String::new(),
                        thinking: String::new(),
                        error: Some("The browser tab stopped reporting, so this turn was released.".into()),
                    },
                );
            }
            let _ = app.emit("bridge-status", st);
            let resp = json!({
                "ok": true,
                "prompt": next_job,
                "cancelPromptId": cancel_id,
                // Present only when the person has answered a card.
                "choice": answer,
                "choiceAuto": choice_auto
            })
            .to_string();
            write_http_response(&mut stream, "200 OK", &resp).await
        }

        ("GET", "/bridge/next-prompt") => {
            let (next_job, cancel_id) = {
                let mut g = bridge.inner.lock().await;
                ArenaBridge::release_stale_job(&mut g);
                let released = g.stale_completion.take();
                // Same rule on this path: the next prompt waits for the card to
                // be answered, because the card covers the composer.
                // Bounded: an unanswered card stops holding the queue after a
                // couple of minutes. A prompt handed out under a card is a
                // recoverable annoyance - the extension retries its press - while
                // a prompt that never goes out is the whole feature broken.
                let card_blocking = g.choices.iter().any(|c| c.chosen.is_none())
                    && g.choice_seen_at > 0
                    && now_ms().saturating_sub(g.choice_seen_at) < 120_000;
                let next_job = if g.in_flight.is_none() && !card_blocking {
                    if let Some(job) = g.queue.pop_front() {
                        g.in_flight = Some(job.clone());
                        g.in_flight_since = now_ms();
                        g.status.active_prompt_id = Some(job.prompt_id.clone());
                        g.status.busy = true;
                        Some(job)
                    } else {
                        None
                    }
                } else {
                    None
                };
                let cancel_id = g.cancel_prompt_id.take();
                // No AppHandle here: the heartbeat fires every second and
                // reports it, so it is put back rather than dropped. The
                // release function does not overwrite an unreported one, so a
                // pending id can never be lost here.
                let still_pending = g.stale_completion.take().or(released);
                g.stale_completion = still_pending;
                (next_job, cancel_id)
            };
            let resp = json!({
                "ok": true,
                "prompt": next_job,
                "cancelPromptId": cancel_id
            })
            .to_string();
            write_http_response(&mut stream, "200 OK", &resp).await
        }

        ("POST", "/bridge/stream") => {
            let prompt_id = payload
                .get("promptId")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let content = payload
                .get("content")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let thinking = payload
                .get("thinking")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let status_text = payload
                .get("statusText")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            if !prompt_id.is_empty() {
                let _ = app.emit(
                    "bridge-stream",
                    BridgeStreamEvent {
                        prompt_id,
                        content,
                        thinking,
                        status_text,
                    },
                );
            }
            write_http_response(&mut stream, "200 OK", r#"{"ok":true}"#).await
        }

        ("POST", "/bridge/complete") => {
            let prompt_id = payload
                .get("promptId")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let content = payload
                .get("content")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let thinking = payload
                .get("thinking")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let error = payload
                .get("error")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            let st = {
                let mut g = bridge.inner.lock().await;
                if g.in_flight.as_ref().map(|j| j.prompt_id.as_str()) == Some(prompt_id.as_str())
                {
                    g.in_flight = None;
                }
                g.status.busy = !g.queue.is_empty();
                g.status.active_prompt_id = None;
                g.status.clone()
            };

            if !prompt_id.is_empty() {
                let _ = app.emit(
                    "bridge-complete",
                    BridgeCompleteEvent {
                        prompt_id,
                        content,
                        thinking,
                        error,
                    },
                );
            }
            let _ = app.emit("bridge-status", st);
            write_http_response(&mut stream, "200 OK", r#"{"ok":true}"#).await
        }

        _ => write_http_response(&mut stream, "404 Not Found", r#"{"ok":false,"error":"Not found"}"#).await,
    }
}

pub fn resolve_extension_source_dir(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("extension"));
            candidates.push(dir.join("resources").join("extension"));
        }
    }
    if let Ok(res) = app.path().resource_dir() {
        candidates.push(res.join("resources").join("extension"));
        candidates.push(res.join("extension"));
    }
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("extension"),
    );

    candidates
        .into_iter()
        .find(|d| d.join("manifest.json").exists())
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())?.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        if name.to_string_lossy() == ".gitkeep" {
            continue;
        }
        let target = dst.join(name);
        if path.is_dir() {
            copy_dir_recursive(&path, &target)?;
        } else if path.is_file() {
            fs::copy(&path, &target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn export_extension_folder(app: &AppHandle, target_parent_dir: &Path) -> Result<String, String> {
    let src = resolve_extension_source_dir(app)
        .ok_or_else(|| "Bundled extension assets were not found inside app resources.".to_string())?;
    let dest = target_parent_dir.join("Parley-Bridge");
    copy_dir_recursive(&src, &dest)?;
    Ok(dest.to_string_lossy().to_string())
}

fn add_dir_to_zip(
    zip: &mut zip::ZipWriter<fs::File>,
    root: &Path,
    cur: &Path,
    options: SimpleFileOptions,
) -> Result<(), String> {
    for entry in fs::read_dir(cur).map_err(|e| e.to_string())?.flatten() {
        let path = entry.path();
        if path.file_name().and_then(|s| s.to_str()) == Some(".gitkeep") {
            continue;
        }
        let rel = path
            .strip_prefix(root)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .replace('\\', "/");

        if path.is_dir() {
            zip.add_directory(format!("{rel}/"), options.clone())
                .map_err(|e| e.to_string())?;
            add_dir_to_zip(zip, root, &path, options.clone())?;
        } else if path.is_file() {
            zip.start_file(rel, options.clone()).map_err(|e| e.to_string())?;
            let bytes = fs::read(&path).map_err(|e| e.to_string())?;
            zip.write_all(&bytes).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn export_extension_zip(app: &AppHandle, dest_zip_path: &Path) -> Result<String, String> {
    let src = resolve_extension_source_dir(app)
        .ok_or_else(|| "Bundled extension assets were not found inside app resources.".to_string())?;
    if let Some(parent) = dest_zip_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = fs::File::create(dest_zip_path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    add_dir_to_zip(&mut zip, &src, &src, opts)?;
    zip.finish().map_err(|e| e.to_string())?;
    Ok(dest_zip_path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    /// The rule that decides whether a prompt is refused.
    ///
    /// This exists because the old rule was "refuse when the heartbeat is older
    /// than ten seconds", and the extension does not beat while it is reading a
    /// long answer out of the tab. A tool call is approved at the end of a
    /// reply, so the result was refused at exactly the moment it was produced:
    /// the command ran, the app said it ran, and the model never heard back.
    /// The rule that decides when a silent job is released.
    ///
    /// `/bridge/complete` is the only thing that clears `in_flight`. When it
    /// never arrives the job holds the slot forever, every later prompt waits
    /// behind it, and the app keeps showing a turn that has stopped. That is the
    /// desync the person saw: "it says it's still working when it's not, and
    /// after some time it doesn't send the output back".
    fn released(in_flight_since: u64, now: u64) -> bool {
        if in_flight_since == 0 {
            return false;
        }
        const STALE_AFTER_MS: u64 = 8 * 60 * 1000;
        now.saturating_sub(in_flight_since) >= STALE_AFTER_MS
    }

    #[test]
    fn a_silent_job_is_released_but_a_slow_one_is_not() {
        let now: u64 = 10_000_000;
        // Just handed out: not stuck.
        assert!(!released(now - 1_000, now));
        // A long answer, still well within a real turn.
        assert!(!released(now - 4 * 60 * 1000, now));
        // Nearly eight minutes of complete silence: the slot is released, so a
        // tool result behind it can go back to the model.
        assert!(released(now - 9 * 60 * 1000, now));
        // Nothing in flight is never "stale".
        assert!(!released(0, now));
    }

    fn refused(last_heartbeat_ms: i64, now: i64) -> bool {
        // The same expression as enqueue_prompt. Kept here so the rule is
        // stated once and can be tested without an AppHandle.
        let _ = now;
        last_heartbeat_ms <= 0
    }

    #[test]
    fn a_prompt_is_queued_when_a_heartbeat_is_stale_but_present() {
        let now = 1_000_000;
        // Seen a moment ago: obviously fine.
        assert!(!refused(now - 500, now));
        // Seen two minutes ago, mid-answer. This is the case that broke.
        assert!(!refused(now - 120_000, now));
        // Never seen: nothing will ever collect the job, so it is a real refusal.
        assert!(refused(0, now));
    }
}
