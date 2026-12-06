//! Android JNI boundary. All handles are process-local and single-use states.
//! No network or persistence is enabled by these functions.
use super::{Pairing, PendingPair, PairedKey, Role};
use jni::{objects::{JByteArray, JClass, JString}, sys::{jboolean, jbyteArray, jlong, jstring, JNI_FALSE, JNI_TRUE}, JNIEnv};
use std::{collections::HashMap, ptr, sync::{atomic::{AtomicI64, Ordering}, Mutex, OnceLock}};

enum State { Starting(Pairing, Vec<u8>), Pending(PendingPair), Verified(PairedKey) }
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
pub extern "system" fn Java_app_parley_calls_CryptoNative_destroy(_env: JNIEnv, _class: JClass, handle: jlong) {
    if let Ok(mut states) = states().lock() { states.remove(&handle); }
}
