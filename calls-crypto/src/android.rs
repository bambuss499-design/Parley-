//! Android JNI boundary. All handles are process-local and single-use states.
//! No network or persistence is enabled by these functions.
use super::{Pairing, PendingPair, PairedKey, ReconnectInitiator, ReconnectResponder, Role, Session};
use jni::{objects::{JByteArray, JClass, JString}, sys::{jboolean, jbyteArray, jlong, jstring, JNI_FALSE, JNI_TRUE}, JNIEnv};
use std::{collections::HashMap, ptr, sync::{atomic::{AtomicI64, Ordering}, Mutex, OnceLock}};

enum State {
    Starting(Pairing, Vec<u8>), Pending(PendingPair), Verified(PairedKey),
    Initiating(PairedKey, ReconnectInitiator), Answering(PairedKey, ReconnectResponder),
    Active(PairedKey, Session),
}
static STATES: OnceLock<Mutex<HashMap<i64, State>>> = OnceLock::new();
static NEXT: AtomicI64 = AtomicI64::new(1);
fn states() -> &'static Mutex<HashMap<i64, State>> { STATES.get_or_init(|| Mutex::new(HashMap::new())) }
fn bytes(env: &mut JNIEnv, input: JByteArray, limit: usize) -> Option<Vec<u8>> {
    let len = env.get_array_length(&input).ok()?;
    if len < 0 || len as usize > limit { return None; }
    env.convert_byte_array(input).ok()
}
fn output(env: &mut JNIEnv, data: &[u8]) -> jbyteArray {
    env.byte_array_from_slice(data).map(|value| value.into_raw()).unwrap_or(ptr::null_mut())
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_start(mut env: JNIEnv, _class: JClass, code: JString, room: JByteArray, desktop: jboolean) -> jlong {
    let Ok(code) = env.get_string(&code) else { return 0 };
    let code: String = code.into();
    let Some(room) = bytes(&mut env, room, 32).and_then(|v| <[u8; 32]>::try_from(v).ok()) else { return 0 };
    let role = if desktop == JNI_TRUE { Role::Desktop } else { Role::Phone };
    let Ok((pairing, message)) = Pairing::start(role, &code, room) else { return 0 };
    let Ok(mut states) = states().lock() else { return 0 };
    if states.len() >= 16 { return 0; }
    let handle = NEXT.fetch_add(1, Ordering::Relaxed);
    if handle <= 0 { return 0; }
    states.insert(handle, State::Starting(pairing, message));
    handle
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_outbound(mut env: JNIEnv, _class: JClass, handle: jlong) -> jbyteArray {
    let Ok(states) = states().lock() else { return ptr::null_mut() };
    match states.get(&handle) { Some(State::Starting(_, data)) => output(&mut env, data), _ => ptr::null_mut() }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_finish(mut env: JNIEnv, _class: JClass, handle: jlong, message: JByteArray) -> jboolean {
    let Some(message) = bytes(&mut env, message, 33) else { return JNI_FALSE };
    let Ok(mut states) = states().lock() else { return JNI_FALSE };
    let Some(State::Starting(pairing, _)) = states.remove(&handle) else { return JNI_FALSE };
    match pairing.finish(&message) {
        Ok(pending) => { states.insert(handle, State::Pending(pending)); JNI_TRUE },
        Err(_) => JNI_FALSE,
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_confirmation(mut env: JNIEnv, _class: JClass, handle: jlong) -> jbyteArray {
    let Ok(states) = states().lock() else { return ptr::null_mut() };
    match states.get(&handle) {
        Some(State::Pending(pairing)) => pairing.confirmation().map(|proof| output(&mut env, &proof)).unwrap_or(ptr::null_mut()),
        _ => ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_verify(mut env: JNIEnv, _class: JClass, handle: jlong, proof: JByteArray) -> jboolean {
    let Some(proof) = bytes(&mut env, proof, 32) else { return JNI_FALSE };
    let Ok(mut states) = states().lock() else { return JNI_FALSE };
    let Some(State::Pending(pairing)) = states.remove(&handle) else { return JNI_FALSE };
    match pairing.verify_peer(&proof) {
        Ok(verified) => { states.insert(handle, State::Verified(verified)); JNI_TRUE },
        Err(_) => JNI_FALSE,
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_fingerprint(env: JNIEnv, _class: JClass, handle: jlong) -> jstring {
    let Ok(states) = states().lock() else { return ptr::null_mut() };
    match states.get(&handle) {
        Some(State::Verified(pairing)) => env.new_string(pairing.fingerprint()).map(|value| value.into_raw()).unwrap_or(ptr::null_mut()),
        _ => ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_restore(mut env: JNIEnv, _class: JClass, room: JByteArray, secret: JByteArray, desktop: jboolean) -> jlong {
    let Some(room) = bytes(&mut env, room, 32).and_then(|v| <[u8; 32]>::try_from(v).ok()) else { return 0 };
    let Some(mut secret) = bytes(&mut env, secret, 32) else { return 0 };
    if secret.len() != 32 { zeroize::Zeroize::zeroize(&mut secret); return 0; }
    let mut key = [0u8; 32]; key.copy_from_slice(&secret); zeroize::Zeroize::zeroize(&mut secret);
    let role = if desktop == JNI_TRUE { Role::Desktop } else { Role::Phone };
    let paired = PairedKey::from_secure_storage(role, room, key);
    zeroize::Zeroize::zeroize(&mut key);
    let Ok(mut states) = states().lock() else { return 0 };
    if states.len() >= 16 { return 0; }
    let handle = NEXT.fetch_add(1, Ordering::Relaxed);
    if handle <= 0 { return 0; }
    states.insert(handle, State::Verified(paired));
    handle
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_exportSecret(mut env: JNIEnv, _class: JClass, handle: jlong) -> jbyteArray {
    let Ok(states) = states().lock() else { return ptr::null_mut() };
    let key = match states.get(&handle) { Some(State::Verified(key) | State::Active(key, _)) => key, _ => return ptr::null_mut() };
    let secret = key.secret_for_secure_storage();
    output(&mut env, &*secret)
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_beginReconnect(mut env: JNIEnv, _class: JClass, handle: jlong) -> jbyteArray {
    let Ok(mut states) = states().lock() else { return ptr::null_mut() };
    let Some(State::Verified(key)) = states.remove(&handle) else { return ptr::null_mut() };
    match key.begin_reconnect() {
        Ok((pending, challenge)) => { states.insert(handle, State::Initiating(key, pending)); output(&mut env, &challenge) },
        Err(_) => ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_answerReconnect(mut env: JNIEnv, _class: JClass, handle: jlong, challenge: JByteArray) -> jbyteArray {
    let Some(challenge) = bytes(&mut env, challenge, 32).and_then(|v| <[u8; 32]>::try_from(v).ok()) else { return ptr::null_mut() };
    let Ok(mut states) = states().lock() else { return ptr::null_mut() };
    let Some(State::Verified(key)) = states.remove(&handle) else { return ptr::null_mut() };
    match key.answer_reconnect(challenge) {
        Ok((pending, response)) => { states.insert(handle, State::Answering(key, pending)); output(&mut env, &response) },
        Err(_) => ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_finishInitiator(mut env: JNIEnv, _class: JClass, handle: jlong, response: JByteArray) -> jbyteArray {
    let Some(response) = bytes(&mut env, response, 64) else { return ptr::null_mut() };
    let Ok(mut states) = states().lock() else { return ptr::null_mut() };
    let Some(State::Initiating(key, pending)) = states.remove(&handle) else { return ptr::null_mut() };
    match pending.finish(&response) {
        Ok((proof, session)) => { states.insert(handle, State::Active(key, session)); output(&mut env, &proof) },
        Err(_) => ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_finishResponder(mut env: JNIEnv, _class: JClass, handle: jlong, proof: JByteArray) -> jboolean {
    let Some(proof) = bytes(&mut env, proof, 32) else { return JNI_FALSE };
    let Ok(mut states) = states().lock() else { return JNI_FALSE };
    let Some(State::Answering(key, pending)) = states.remove(&handle) else { return JNI_FALSE };
    match pending.finish(&proof) {
        Ok(session) => { states.insert(handle, State::Active(key, session)); JNI_TRUE },
        Err(_) => JNI_FALSE,
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_encrypt(mut env: JNIEnv, _class: JClass, handle: jlong, plaintext: JByteArray) -> jbyteArray {
    let Some(mut plaintext) = bytes(&mut env, plaintext, 256 * 1024 - 49) else { return ptr::null_mut() };
    let Ok(mut states) = states().lock() else { zeroize::Zeroize::zeroize(&mut plaintext); return ptr::null_mut() };
    let result = match states.get_mut(&handle) { Some(State::Active(_, session)) => session.encrypt(&plaintext).ok(), _ => None };
    zeroize::Zeroize::zeroize(&mut plaintext);
    result.map(|data| output(&mut env, &data)).unwrap_or(ptr::null_mut())
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_decrypt(mut env: JNIEnv, _class: JClass, handle: jlong, frame: JByteArray) -> jbyteArray {
    let Some(frame) = bytes(&mut env, frame, 256 * 1024) else { return ptr::null_mut() };
    let Ok(mut states) = states().lock() else { return ptr::null_mut() };
    match states.get_mut(&handle) {
        Some(State::Active(_, session)) => match session.decrypt(&frame) {
            Ok(mut data) => { let result = output(&mut env, &data); zeroize::Zeroize::zeroize(&mut data); result },
            Err(_) => ptr::null_mut(),
        },
        _ => ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_app_parley_calls_CryptoNative_destroy(_env: JNIEnv, _class: JClass, handle: jlong) {
    if let Ok(mut states) = states().lock() { states.remove(&handle); }
}
