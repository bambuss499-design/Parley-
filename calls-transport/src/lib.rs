//! A bounded binary pairing protocol over an already-established WebSocket.
//! The experimental desktop and Android companion use the same protocol core.
//! The caller owns routing, LAN/relay selection, attempt serialization,
//! user-visible fingerprint comparison, and platform secure storage.
use futures_util::{Sink, SinkExt, Stream, StreamExt};
use parley_calls_crypto::{Invitation, PairedKey, Pairing, Role, Session};
use std::time::Duration;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::{Error as WebSocketError, Message};

pub trait Socket: Stream<Item = std::result::Result<Message, WebSocketError>> + Sink<Message, Error = WebSocketError> + Unpin + Send {}
impl<T> Socket for T where T: Stream<Item = std::result::Result<Message, WebSocketError>> + Sink<Message, Error = WebSocketError> + Unpin + Send {}

const IO_TIMEOUT: Duration = Duration::from_secs(30);
const APPROVAL_TIMEOUT: Duration = Duration::from_secs(120);
const MAX_FRAME: usize = 256 * 1024;

type Result<T> = std::result::Result<T, &'static str>;

async fn send<S: Socket>(socket: &mut S, data: Vec<u8>) -> Result<()> {
    if data.is_empty() || data.len() > MAX_FRAME { return Err("Invalid outgoing frame"); }
    timeout(IO_TIMEOUT, socket.send(Message::Binary(data.into()))).await.map_err(|_| "Connection timed out")?.map_err(|_| "Connection closed")
}
async fn receive<S: Socket>(socket: &mut S, duration: Duration) -> Result<Vec<u8>> {
    timeout(duration, async {
        loop {
            match socket.next().await {
                Some(Ok(Message::Binary(data))) if !data.is_empty() && data.len() <= MAX_FRAME => return Ok(data.to_vec()),
                Some(Ok(Message::Ping(_) | Message::Pong(_))) => continue,
                _ => return Err("Invalid or closed connection"),
            }
        }
    }).await.map_err(|_| "Connection timed out")?
}
fn exact<'a>(frame: &'a [u8], tag: u8, length: usize) -> Result<&'a [u8]> {
    if frame.len() != length + 1 || frame[0] != tag { return Err("Unexpected pairing frame"); }
    Ok(&frame[1..])
}
fn tagged(tag: u8, data: &[u8]) -> Vec<u8> {
    let mut frame = Vec::with_capacity(data.len() + 1); frame.push(tag); frame.extend_from_slice(data); frame
}

/// Desktop invitation must be fresh, exclusive, and invalidated after approval.
pub async fn pair_desktop<S: Socket>(mut socket: S, invite: &mut Invitation) -> Result<PendingConnection<S>> {
    let initial = receive(&mut socket, IO_TIMEOUT).await?;
    pair_desktop_with_initial(socket, invite, initial).await
}

pub async fn pair_desktop_with_initial<S: Socket>(mut socket: S, invite: &mut Invitation, initial: Vec<u8>) -> Result<PendingConnection<S>> {
    let peer_message = exact(&initial, 1, 33)?;
    let (pair, own_message) = invite.begin_attempt()?;
    let pending = pair.finish(peer_message)?;
    let mut response = own_message;
    response.extend_from_slice(&pending.confirmation()?);
    send(&mut socket, tagged(2, &response)).await?;
    let confirmation = receive(&mut socket, IO_TIMEOUT).await?;
    let paired = pending.verify_peer(exact(&confirmation, 3, 32)?)?;
    let challenge = receive(&mut socket, IO_TIMEOUT).await?;
    let challenge: [u8; 32] = exact(&challenge, 4, 32)?.try_into().map_err(|_| "Invalid challenge")?;
    let (response_state, response) = paired.answer_reconnect(challenge)?;
    send(&mut socket, tagged(5, &response)).await?;
    let proof = receive(&mut socket, IO_TIMEOUT).await?;
    let session = response_state.finish(exact(&proof, 6, 32)?)?;
    Ok(PendingConnection { socket, paired, session })
}

pub async fn pair_phone<S: Socket>(mut socket: S, code: &str, room: [u8; 32]) -> Result<PendingConnection<S>> {
    let (pair, message) = Pairing::start(Role::Phone, code, room)?;
    send(&mut socket, tagged(1, &message)).await?;
    let response = receive(&mut socket, IO_TIMEOUT).await?;
    let payload = exact(&response, 2, 65)?;
    let pending = pair.finish(&payload[..33])?;
    let confirmation = pending.confirmation()?;
    let paired = pending.verify_peer(&payload[33..])?;
    send(&mut socket, tagged(3, &confirmation)).await?;
    let (initiator, challenge) = paired.begin_reconnect()?;
    send(&mut socket, tagged(4, &challenge)).await?;
    let response = receive(&mut socket, IO_TIMEOUT).await?;
    let (proof, session) = initiator.finish(exact(&response, 5, 64)?)?;
    send(&mut socket, tagged(6, &proof)).await?;
    Ok(PendingConnection { socket, paired, session })
}

/// Reconnect uses fresh authenticated nonces; callers must validate routing
/// and impose their own connection/attempt limits before invoking these.
pub async fn reconnect_desktop<S: Socket>(mut socket: S, paired: PairedKey) -> Result<SecureConnection<S>> {
    let initial = receive(&mut socket, IO_TIMEOUT).await?;
    reconnect_desktop_with_initial(socket, paired, initial).await
}
pub async fn reconnect_desktop_with_initial<S: Socket>(mut socket: S, paired: PairedKey, initial: Vec<u8>) -> Result<SecureConnection<S>> {
    let challenge: [u8; 32] = exact(&initial, 4, 32)?.try_into().map_err(|_| "Invalid challenge")?;
    let (state, response) = paired.answer_reconnect(challenge)?;
    send(&mut socket, tagged(5, &response)).await?;
    let proof = receive(&mut socket, IO_TIMEOUT).await?;
    let session = state.finish(exact(&proof, 6, 32)?)?;
    Ok(SecureConnection { socket, paired, session })
}
pub async fn reconnect_phone<S: Socket>(mut socket: S, paired: PairedKey) -> Result<SecureConnection<S>> {
    let (state, challenge) = paired.begin_reconnect()?;
    send(&mut socket, tagged(4, &challenge)).await?;
    let response = receive(&mut socket, IO_TIMEOUT).await?;
    let (proof, session) = state.finish(exact(&response, 5, 64)?)?;
    send(&mut socket, tagged(6, &proof)).await?;
    Ok(SecureConnection { socket, paired, session })
}

/// Show fingerprint and require explicit confirmation on both devices before
/// calling accept. No application frames or persistent keys are exposed here.
pub struct PendingConnection<S> { socket: S, paired: PairedKey, session: Session }
impl<S: Socket> PendingConnection<S> {
    pub fn fingerprint(&self) -> String { self.paired.fingerprint() }
    pub async fn accept(mut self) -> Result<SecureConnection<S>> {
        let message = self.session.encrypt(&[1])?;
        send(&mut self.socket, message).await?;
        let frame = receive(&mut self.socket, APPROVAL_TIMEOUT).await?;
        if self.session.decrypt(&frame)?.as_slice() != [1] { return Err("The other device did not approve pairing"); }
        Ok(SecureConnection { socket: self.socket, paired: self.paired, session: self.session })
    }
    pub async fn reject(mut self) {
        if let Ok(frame) = self.session.encrypt(&[0]) { let _ = send(&mut self.socket, frame).await; }
        let _ = self.socket.close().await;
    }
}

pub struct SecureConnection<S> { socket: S, paired: PairedKey, session: Session }
impl<S: Socket> SecureConnection<S> {
    /// Invoke only after both users have approved, and immediately protect the
    /// returned material with the OS secure storage facility.
    pub fn paired_key(&self) -> &PairedKey { &self.paired }
    pub async fn send(&mut self, plaintext: &[u8]) -> Result<()> {
        let frame = self.session.encrypt(plaintext)?;
        send(&mut self.socket, frame).await
    }
    pub async fn receive(&mut self) -> Result<Vec<u8>> {
        let frame = receive(&mut self.socket, Duration::from_secs(300)).await?;
        self.session.decrypt(&frame)
    }
    pub async fn close(mut self) { let _ = self.socket.close().await; }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::duplex;
    use tokio_tungstenite::{WebSocketStream, tungstenite::protocol::Role as WsRole};
    async fn sockets() -> (WebSocketStream<tokio::io::DuplexStream>, WebSocketStream<tokio::io::DuplexStream>) {
        let (a,b) = duplex(1024 * 1024);
        (WebSocketStream::from_raw_socket(a, WsRole::Server, None).await, WebSocketStream::from_raw_socket(b, WsRole::Client, None).await)
    }
    #[tokio::test]
    async fn both_people_must_confirm_before_encrypted_chat() {
        let (server, client) = sockets().await;
        let mut invite = Invitation::new(); let code = invite.code().unwrap().to_string(); let room = invite.room();
        let (a,b) = tokio::join!(pair_desktop(server, &mut invite), pair_phone(client, &code, room));
        let a = a.unwrap(); let b = b.unwrap(); assert_eq!(a.fingerprint(), b.fingerprint());
        let (a,b) = tokio::join!(a.accept(), b.accept()); let mut a = a.unwrap(); let mut b = b.unwrap();
        let (sent, received) = tokio::join!(a.send(b"private message"), b.receive());
        sent.unwrap(); assert_eq!(received.unwrap(), b"private message");
    }
    #[tokio::test]
    async fn previously_paired_peers_reconnect_with_fresh_keys() {
        let (server, client) = sockets().await;
        let mut invite = Invitation::new(); let code = invite.code().unwrap().to_string(); let room = invite.room();
        let (a,b) = tokio::join!(pair_desktop(server, &mut invite), pair_phone(client, &code, room));
        let (a,b) = tokio::join!(a.unwrap().accept(), b.unwrap().accept());
        let desktop = a.unwrap().paired_key().clone(); let phone = b.unwrap().paired_key().clone();
        let (server, client) = sockets().await;
        let (a,b) = tokio::join!(reconnect_desktop(server, desktop), reconnect_phone(client, phone));
        let mut a = a.unwrap(); let mut b = b.unwrap();
        let (sent, message) = tokio::join!(b.send(b"reconnected"), a.receive());
        sent.unwrap(); assert_eq!(message.unwrap(), b"reconnected");
    }

    #[tokio::test]
    async fn relay_entry_points_accept_already_received_frames() {
        let (mut server, client) = sockets().await;
        let mut invite = Invitation::new(); let code = invite.code().unwrap().to_string(); let room = invite.room();
        let desktop = async {
            let first = receive(&mut server, IO_TIMEOUT).await.unwrap();
            pair_desktop_with_initial(server, &mut invite, first).await
        };
        let (a,b) = tokio::join!(desktop, pair_phone(client, &code, room));
        let (a,b) = tokio::join!(a.unwrap().accept(), b.unwrap().accept());
        let desktop_key = a.unwrap().paired_key().clone(); let phone_key = b.unwrap().paired_key().clone();
        let (mut server, client) = sockets().await;
        let desktop = async {
            let first = receive(&mut server, IO_TIMEOUT).await.unwrap();
            reconnect_desktop_with_initial(server, desktop_key, first).await
        };
        let (a,b) = tokio::join!(desktop, reconnect_phone(client, phone_key));
        let mut a = a.unwrap(); let mut b = b.unwrap();
        let (sent, received) = tokio::join!(b.send(b"relay test"), a.receive());
        sent.unwrap(); assert_eq!(received.unwrap(), b"relay test");
    }

    #[tokio::test]
    async fn wrong_code_is_rejected() {
        let (server, client) = sockets().await; let mut invite = Invitation::new(); let room = invite.room();
        let wrong = if invite.code().unwrap() == "ABCDEFGH" { "ABCDEFGJ" } else { "ABCDEFGH" };
        let (a,b) = tokio::join!(pair_desktop(server, &mut invite), pair_phone(client, wrong, room));
        assert!(a.is_err() && b.is_err());
    }
    #[tokio::test]
    async fn rejected_pairing_never_becomes_a_secure_connection() {
        let (server, client) = sockets().await; let mut invite = Invitation::new(); let code = invite.code().unwrap().to_string(); let room = invite.room();
        let (a,b) = tokio::join!(pair_desktop(server, &mut invite), pair_phone(client, &code, room));
        let (result, _) = tokio::join!(a.unwrap().accept(), b.unwrap().reject());
        assert!(result.is_err());
    }
}
