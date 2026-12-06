//! Cryptographic building blocks for the future ParleyCalls transport.
//!
//! This module is not yet wired to a network or UI. Callers must limit online
//! pairing attempts, expire codes, compare the fingerprint on both devices,
//! establish a fresh authenticated session ID on each reconnect, persist peer
//! keys securely, and enforce authorization before processing any messages.
//! The dependency's SPAKE2 implementation is not independently audited.
use std::time::{Duration, Instant};
use chacha20poly1305::{aead::{Aead, KeyInit, Payload}, XChaCha20Poly1305, XNonce};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use rand_core::{OsRng, RngCore};
use sha2::{Digest, Sha256};
use spake2::{Ed25519Group, Identity, Password, Spake2};
use zeroize::{Zeroize, Zeroizing};

type HmacSha256 = Hmac<Sha256>;
const CODE_ALPHABET: &[u8; 32] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TTL: Duration = Duration::from_secs(300);
const MAX_PLAINTEXT: usize = 256 * 1024 - 49;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role { Desktop, Phone }
impl Role {
    fn byte(self) -> u8 { match self { Self::Desktop => 1, Self::Phone => 2 } }
    fn other(self) -> Self { match self { Self::Desktop => Self::Phone, Self::Phone => Self::Desktop } }
}

pub fn generate_code() -> String {
    let mut bytes = [0u8; 8];
    OsRng.fill_bytes(&mut bytes);
    let code: String = bytes.iter().map(|b| CODE_ALPHABET[(b & 31) as usize] as char).collect();
    bytes.zeroize();
    code
}

pub fn generate_room() -> [u8; 32] {
    let mut room = [0u8; 32];
    OsRng.fill_bytes(&mut room);
    room
}

/// A one-use desktop invitation. Attempts must be serialized by the caller;
/// never log or persist its code. Drop it on approval, unpair, or cancellation.
pub struct Invitation { code: Zeroizing<String>, room: [u8; 32], deadline: Instant, attempts: u8 }
impl Invitation {
    pub fn new() -> Self {
        Self { code: Zeroizing::new(generate_code()), room: generate_room(), deadline: Instant::now() + TTL, attempts: 0 }
    }
    pub fn code(&self) -> Result<&str, &'static str> {
        if Instant::now() >= self.deadline { return Err("Pairing code expired"); }
        Ok(&self.code)
    }
    pub fn room(&self) -> [u8; 32] { self.room }
    pub fn remaining_seconds(&self) -> u64 { self.deadline.saturating_duration_since(Instant::now()).as_secs() }
    pub fn begin_attempt(&mut self) -> Result<(Pairing, Vec<u8>), &'static str> {
        if Instant::now() >= self.deadline { return Err("Pairing code expired"); }
        if self.attempts >= 5 { return Err("Pairing attempt limit reached. Generate a new code."); }
        self.attempts += 1;
        let (mut pairing, message) = Pairing::start(Role::Desktop, &self.code, self.room)?;
        pairing.deadline = self.deadline;
        Ok((pairing, message))
    }
}
impl Default for Invitation { fn default() -> Self { Self::new() } }

pub struct Pairing { state: Spake2<Ed25519Group>, role: Role, room: [u8; 32], deadline: Instant }
pub struct PendingPair { key: Zeroizing<[u8; 32]>, role: Role, room: [u8; 32], deadline: Instant }
#[derive(Clone)]
pub struct PairedKey { key: Zeroizing<[u8; 32]>, role: Role, room: [u8; 32] }

impl Pairing {
    pub fn start(role: Role, code: &str, room: [u8; 32]) -> Result<(Self, Vec<u8>), &'static str> {
        if code.len() != 8 || !code.bytes().all(|byte| CODE_ALPHABET.contains(&byte)) { return Err("Invalid pairing code"); }
        let mut desktop_id = b"ParleyCalls v1 desktop ".to_vec();
        desktop_id.extend_from_slice(&room);
        let mut phone_id = b"ParleyCalls v1 phone ".to_vec();
        phone_id.extend_from_slice(&room);
        let password = Password::new(code.as_bytes());
        let a = Identity::new(&desktop_id);
        let b = Identity::new(&phone_id);
        let (state, message) = match role {
            Role::Desktop => Spake2::<Ed25519Group>::start_a(&password, &a, &b),
            Role::Phone => Spake2::<Ed25519Group>::start_b(&password, &a, &b),
        };
        Ok((Self { state, role, room, deadline: Instant::now() + TTL }, message))
    }

    pub fn finish(self, peer_message: &[u8]) -> Result<PendingPair, &'static str> {
        if Instant::now() >= self.deadline { return Err("Pairing code expired"); }
        let shared = Zeroizing::new(self.state.finish(peer_message).map_err(|_| "Invalid pairing message")?);
        let hkdf = Hkdf::<Sha256>::new(Some(&self.room), &shared);
        let mut key = Zeroizing::new([0u8; 32]);
        hkdf.expand(b"ParleyCalls v1 paired key", &mut *key).map_err(|_| "Key derivation failed")?;
        Ok(PendingPair { key, role: self.role, room: self.room, deadline: self.deadline })
    }
}

impl PendingPair {
    fn confirmation_for(&self, role: Role) -> [u8; 32] {
        let mut mac = <HmacSha256 as Mac>::new_from_slice(&*self.key).expect("HMAC accepts any key size");
        mac.update(b"ParleyCalls v1 key confirmation");
        mac.update(&self.room);
        mac.update(&[role.byte()]);
        mac.finalize().into_bytes().into()
    }
    pub fn confirmation(&self) -> Result<[u8; 32], &'static str> {
        if Instant::now() >= self.deadline { return Err("Pairing code expired"); }
        Ok(self.confirmation_for(self.role))
    }
    pub fn verify_peer(self, confirmation: &[u8]) -> Result<PairedKey, &'static str> {
        if Instant::now() >= self.deadline { return Err("Pairing code expired"); }
        let mut mac = <HmacSha256 as Mac>::new_from_slice(&*self.key).expect("HMAC accepts any key size");
        mac.update(b"ParleyCalls v1 key confirmation");
        mac.update(&self.room);
        mac.update(&[self.role.other().byte()]);
        mac.verify_slice(confirmation).map_err(|_| "Pairing confirmation failed")?;
        Ok(PairedKey { key: self.key, role: self.role, room: self.room })
    }
}

impl PairedKey {
    /// Display on both devices and require explicit user confirmation before persisting.
    pub fn fingerprint(&self) -> String {
        let mut hash = Sha256::new();
        hash.update(b"ParleyCalls v1 fingerprint");
        hash.update(&*self.key);
        let digest = hash.finalize();
        digest[..6].iter().map(|byte| format!("{byte:02X}")).collect::<Vec<_>>().chunks(2).map(|part| part.join("")).collect::<Vec<_>>().join(" ")
    }
    /// Export only after the user has compared both fingerprints and approved.
    /// Callers must put the returned key immediately into platform secure storage.
    pub fn secret_for_secure_storage(&self) -> Zeroizing<[u8; 32]> { self.key.clone() }
    pub fn from_secure_storage(role: Role, room: [u8; 32], secret: [u8; 32]) -> Self {
        Self { key: Zeroizing::new(secret), role, room }
    }

    /// The phone initiates a fresh authenticated reconnect challenge.
    pub fn begin_reconnect(&self) -> Result<(ReconnectInitiator, [u8; 32]), &'static str> {
        if self.role != Role::Phone { return Err("Only the phone initiates reconnect"); }
        let mut nonce = [0u8; 32]; OsRng.fill_bytes(&mut nonce);
        Ok((ReconnectInitiator { key: self.clone(), nonce, deadline: Instant::now() + Duration::from_secs(30) }, nonce))
    }
    /// The desktop answers a phone challenge; caller must cap concurrent attempts.
    pub fn answer_reconnect(&self, challenge: [u8; 32]) -> Result<(ReconnectResponder, [u8; 64]), &'static str> {
        if self.role != Role::Desktop { return Err("Only the desktop answers reconnect"); }
        let mut nonce = [0u8; 32]; OsRng.fill_bytes(&mut nonce);
        let proof = reconnect_proof(self, b"desktop", &challenge, &nonce);
        let mut response = [0u8; 64];
        response[..32].copy_from_slice(&nonce);
        response[32..].copy_from_slice(&proof);
        Ok((ReconnectResponder { key: self.clone(), phone_nonce: challenge, desktop_nonce: nonce, deadline: Instant::now() + Duration::from_secs(30) }, response))
    }

    /// Session IDs must be fresh, authenticated, agreed by both peers, and
    /// never accepted twice for this pairing. That policy belongs to the transport.
    fn session(&self, session_id: [u8; 32]) -> Result<Session, &'static str> {
        let hkdf = Hkdf::<Sha256>::new(Some(&session_id), &*self.key);
        let mut desktop = Zeroizing::new([0u8; 32]);
        let mut phone = Zeroizing::new([0u8; 32]);
        hkdf.expand(b"ParleyCalls v1 desktop to phone", &mut *desktop).map_err(|_| "Key derivation failed")?;
        hkdf.expand(b"ParleyCalls v1 phone to desktop", &mut *phone).map_err(|_| "Key derivation failed")?;
        let (send, recv) = if self.role == Role::Desktop { (desktop, phone) } else { (phone, desktop) };
        Ok(Session { send, recv, room: self.room, id: session_id, role: self.role, send_seq: 0, recv_seq: 0 })
    }
}

fn reconnect_mac(key: &PairedKey, role: &[u8], phone_nonce: &[u8; 32], desktop_nonce: &[u8; 32]) -> HmacSha256 {
    let mut mac = <HmacSha256 as Mac>::new_from_slice(&*key.key).expect("HMAC accepts any key size");
    mac.update(b"ParleyCalls v1 reconnect"); mac.update(&key.room); mac.update(role); mac.update(phone_nonce); mac.update(desktop_nonce);
    mac
}
fn reconnect_proof(key: &PairedKey, role: &[u8], phone_nonce: &[u8; 32], desktop_nonce: &[u8; 32]) -> [u8; 32] {
    reconnect_mac(key, role, phone_nonce, desktop_nonce).finalize().into_bytes().into()
}
fn reconnect_id(key: &PairedKey, phone_nonce: &[u8; 32], desktop_nonce: &[u8; 32]) -> [u8; 32] {
    let mut hash = Sha256::new(); hash.update(b"ParleyCalls v1 session id"); hash.update(&key.room); hash.update(phone_nonce); hash.update(desktop_nonce); hash.finalize().into()
}
pub struct ReconnectInitiator { key: PairedKey, nonce: [u8; 32], deadline: Instant }
pub struct ReconnectResponder { key: PairedKey, phone_nonce: [u8; 32], desktop_nonce: [u8; 32], deadline: Instant }
impl ReconnectInitiator {
    pub fn finish(self, response: &[u8]) -> Result<([u8; 32], Session), &'static str> {
        if Instant::now() >= self.deadline || response.len() != 64 { return Err("Reconnect expired or invalid"); }
        let desktop_nonce: [u8; 32] = response[..32].try_into().map_err(|_| "Invalid reconnect response")?;
        reconnect_mac(&self.key, b"desktop", &self.nonce, &desktop_nonce).verify_slice(&response[32..]).map_err(|_| "Reconnect authentication failed")?;
        let proof = reconnect_proof(&self.key, b"phone", &self.nonce, &desktop_nonce);
        let session = self.key.session(reconnect_id(&self.key, &self.nonce, &desktop_nonce))?;
        Ok((proof, session))
    }
}
impl ReconnectResponder {
    pub fn finish(self, proof: &[u8]) -> Result<Session, &'static str> {
        if Instant::now() >= self.deadline { return Err("Reconnect expired"); }
        reconnect_mac(&self.key, b"phone", &self.phone_nonce, &self.desktop_nonce).verify_slice(proof).map_err(|_| "Reconnect authentication failed")?;
        self.key.session(reconnect_id(&self.key, &self.phone_nonce, &self.desktop_nonce))
    }
}

pub struct Session {
    send: Zeroizing<[u8; 32]>, recv: Zeroizing<[u8; 32]>, room: [u8; 32], id: [u8; 32], role: Role, send_seq: u64, recv_seq: u64,
}
impl Session {
    fn aad(&self, header: &[u8]) -> Vec<u8> {
        let mut aad = b"ParleyCalls v1 frame".to_vec();
        aad.extend_from_slice(&self.room);
        aad.extend_from_slice(&self.id);
        aad.extend_from_slice(header);
        aad
    }
    pub fn encrypt(&mut self, plaintext: &[u8]) -> Result<Vec<u8>, &'static str> {
        if plaintext.len() > MAX_PLAINTEXT { return Err("Message too large"); }
        let next = self.send_seq.checked_add(1).ok_or("Sequence exhausted")?;
        let mut nonce = [0u8; 24];
        OsRng.fill_bytes(&mut nonce);
        let mut header = Vec::with_capacity(33);
        header.push(self.role.byte());
        header.extend_from_slice(&next.to_be_bytes());
        header.extend_from_slice(&nonce);
        let cipher = XChaCha20Poly1305::new_from_slice(&*self.send).map_err(|_| "Invalid key")?;
        let encrypted = cipher.encrypt(XNonce::from_slice(&nonce), Payload { msg: plaintext, aad: &self.aad(&header) }).map_err(|_| "Encryption failed")?;
        header.extend_from_slice(&encrypted);
        self.send_seq = next;
        Ok(header)
    }
    pub fn decrypt(&mut self, frame: &[u8]) -> Result<Vec<u8>, &'static str> {
        if frame.len() < 49 || frame.len() > MAX_PLAINTEXT + 49 || frame[0] != self.role.other().byte() { return Err("Invalid frame"); }
        let sequence = u64::from_be_bytes(frame[1..9].try_into().map_err(|_| "Invalid frame")?);
        if Some(sequence) != self.recv_seq.checked_add(1) { return Err("Unexpected message sequence"); }
        let cipher = XChaCha20Poly1305::new_from_slice(&*self.recv).map_err(|_| "Invalid key")?;
        let plain = cipher.decrypt(XNonce::from_slice(&frame[9..33]), Payload { msg: &frame[33..], aad: &self.aad(&frame[..33]) }).map_err(|_| "Message authentication failed")?;
        self.recv_seq = sequence;
        Ok(plain)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn pending(code_a: &str, code_b: &str) -> (PendingPair, PendingPair) {
        let room = [9; 32];
        let (a, am) = Pairing::start(Role::Desktop, code_a, room).unwrap();
        let (b, bm) = Pairing::start(Role::Phone, code_b, room).unwrap();
        (a.finish(&bm).unwrap(), b.finish(&am).unwrap())
    }
    #[test]
    fn codes_are_eight_allowed_symbols_and_fresh() {
        let code = generate_code();
        assert_eq!(code.len(), 8);
        assert!(code.bytes().all(|c| CODE_ALPHABET.contains(&c)));
        assert_ne!(generate_room(), generate_room());
        assert!(Pairing::start(Role::Desktop, "bad code", [0; 32]).is_err());
    }
    #[test]
    fn wrong_code_or_wrong_role_cannot_confirm() {
        let (a, b) = pending("ABCDEFGH", "ABCDEFGJ");
        let proof = b.confirmation().unwrap();
        assert!(a.verify_peer(&proof).is_err());
        let (a, b) = pending("ABCDEFGH", "ABCDEFGH");
        let own_proof = a.confirmation().unwrap();
        assert!(a.verify_peer(&own_proof).is_err());
        assert!(b.verify_peer(&own_proof).is_ok());
    }
    #[test]
    fn reconnect_binds_new_nonces_and_confirms_both_peers() {
        let (a, b) = pending("ABCDEFGH", "ABCDEFGH");
        let ac = a.confirmation().unwrap(); let bc = b.confirmation().unwrap();
        let desktop = a.verify_peer(&bc).unwrap(); let phone = b.verify_peer(&ac).unwrap();
        assert!(desktop.begin_reconnect().is_err());
        let (client, challenge) = phone.begin_reconnect().unwrap();
        let (server, reply) = desktop.answer_reconnect(challenge).unwrap();
        let (proof, mut phone_session) = client.finish(&reply).unwrap();
        let mut desktop_session = server.finish(&proof).unwrap();
        let frame = phone_session.encrypt(b"hello").unwrap();
        assert_eq!(desktop_session.decrypt(&frame).unwrap(), b"hello");
        let (other_client, other_challenge) = phone.begin_reconnect().unwrap();
        let (_, other_reply) = desktop.answer_reconnect(other_challenge).unwrap();
        assert!(other_client.finish(&reply).is_err());
        let (client, _) = phone.begin_reconnect().unwrap();
        let mut tampered = other_reply; tampered[63] ^= 1;
        assert!(client.finish(&tampered).is_err());
    }
    #[test]
    fn invitation_limits_attempts_and_shares_original_expiration() {
        let mut invite = Invitation::new();
        assert_eq!(invite.code().unwrap().len(), 8);
        for _ in 0..5 { assert!(invite.begin_attempt().is_ok()); }
        assert!(invite.begin_attempt().is_err());
        let mut expired = Invitation::new();
        expired.deadline = Instant::now() - Duration::from_secs(1);
        assert!(expired.code().is_err());
        assert!(expired.begin_attempt().is_err());
    }
    #[test]
    fn pairing_expiration_is_enforced_before_confirmation() {
        let (mut a, b) = pending("ABCDEFGH", "ABCDEFGH");
        a.deadline = Instant::now() - Duration::from_secs(1);
        assert!(a.confirmation().is_err());
        assert!(a.verify_peer(&b.confirmation().unwrap()).is_err());
    }
    #[test]
    fn paired_sessions_authenticate_and_reject_replay_and_tamper() {
        let (a, b) = pending("ABCDEFGH", "ABCDEFGH");
        let ac = a.confirmation().unwrap(); let bc = b.confirmation().unwrap();
        let a = a.verify_peer(&bc).unwrap(); let b = b.verify_peer(&ac).unwrap();
        assert_eq!(a.fingerprint(), b.fingerprint());
        let mut sender = a.session([7;32]).unwrap(); let mut receiver = b.session([7;32]).unwrap();
        let frame = sender.encrypt(b"hello").unwrap();
        let mut tampered = frame.clone(); *tampered.last_mut().unwrap() ^= 1;
        assert!(receiver.decrypt(&tampered).is_err());
        assert_eq!(receiver.decrypt(&frame).unwrap(), b"hello");
        assert!(receiver.decrypt(&frame).is_err());
        let mut wrong_session = b.session([8;32]).unwrap();
        assert!(wrong_session.decrypt(&frame).is_err());
        assert_eq!(sender.decrypt(&receiver.encrypt(b"reply").unwrap()).unwrap(), b"reply");
    }
}

#[cfg(target_os = "android")]
mod android;
