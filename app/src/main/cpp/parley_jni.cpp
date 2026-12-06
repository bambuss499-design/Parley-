#include <android/log.h>
#include <jni.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <mutex>
#include <sstream>
#include <string>
#include <vector>

#include "chat.h"
#include "common.h"
#include "ggml.h"
#include "llama.h"
#include "mtmd-helper.h"
#include "mtmd.h"
#include "sampling.h"

#define LOG_TAG "ParleyNative"
#define LOGi(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGw(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)
#define LOGe(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {

constexpr int BATCH_SIZE = 512;
constexpr int DEFAULT_IMAGE_MAX_TOKENS = 384;

std::mutex g_engine_mutex;
std::atomic<bool> g_cancel_requested{false};

llama_model * g_model = nullptr;
llama_context * g_context = nullptr;
mtmd_context * g_mtmd = nullptr;
common_batch g_batch;
common_chat_templates_ptr g_chat_templates;
common_sampler * g_sampler = nullptr;

std::vector<common_chat_msg> g_chat_msgs;
llama_pos g_n_past = 0;
llama_pos g_sys_pos = 0;
int g_n_ctx = 4096;
int g_n_threads = 4;

std::string g_last_error;

void parley_ggml_log_callback(enum ggml_log_level level, const char * text, void * /*user*/) {
    if (!text) return;
    int prio = ANDROID_LOG_INFO;
    switch (level) {
        case GGML_LOG_LEVEL_ERROR: prio = ANDROID_LOG_ERROR; break;
        case GGML_LOG_LEVEL_WARN:  prio = ANDROID_LOG_WARN; break;
        case GGML_LOG_LEVEL_INFO:  prio = ANDROID_LOG_INFO; break;
        case GGML_LOG_LEVEL_DEBUG: prio = ANDROID_LOG_DEBUG; break;
        default:                   prio = ANDROID_LOG_DEFAULT; break;
    }
    if (prio >= ANDROID_LOG_INFO) {
        __android_log_write(prio, LOG_TAG, text);
    }
}

std::string jstring_to_utf8(JNIEnv * env, jstring jstr) {
    if (!jstr) return "";
    const jchar * chars = env->GetStringChars(jstr, nullptr);
    const jsize len = env->GetStringLength(jstr);
    std::string out;
    out.reserve(static_cast<size_t>(len) * 3);
    for (jsize i = 0; i < len; ++i) {
        uint32_t cp = chars[i];
        if (cp >= 0xD800 && cp <= 0xDBFF && i + 1 < len) {
            uint32_t lo = chars[i + 1];
            if (lo >= 0xDC00 && lo <= 0xDFFF) {
                cp = 0x10000 + (((cp - 0xD800) << 10) | (lo - 0xDC00));
                ++i;
            }
        }
        if (cp <= 0x7F) {
            out.push_back(static_cast<char>(cp));
        } else if (cp <= 0x7FF) {
            out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else if (cp <= 0xFFFF) {
            out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else {
            out.push_back(static_cast<char>(0xF0 | (cp >> 18)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        }
    }
    env->ReleaseStringChars(jstr, chars);
    return out;
}

jstring utf8_to_jstring(JNIEnv * env, const std::string & utf8) {
    std::vector<jchar> utf16;
    utf16.reserve(utf8.size());
    size_t i = 0;
    const size_t n = utf8.size();
    while (i < n) {
        uint8_t b0 = static_cast<uint8_t>(utf8[i]);
        uint32_t cp = 0xFFFD;
        if (b0 <= 0x7F) {
            cp = b0;
            i += 1;
        } else if ((b0 & 0xE0) == 0xC0 && i + 1 < n) {
            uint8_t b1 = static_cast<uint8_t>(utf8[i + 1]);
            if ((b1 & 0xC0) == 0x80) {
                cp = ((b0 & 0x1F) << 6) | (b1 & 0x3F);
                i += 2;
            } else {
                i += 1;
            }
        } else if ((b0 & 0xF0) == 0xE0 && i + 2 < n) {
            uint8_t b1 = static_cast<uint8_t>(utf8[i + 1]);
            uint8_t b2 = static_cast<uint8_t>(utf8[i + 2]);
            if ((b1 & 0xC0) == 0x80 && (b2 & 0xC0) == 0x80) {
                cp = ((b0 & 0x0F) << 12) | ((b1 & 0x3F) << 6) | (b2 & 0x3F);
                i += 3;
            } else {
                i += 1;
            }
        } else if ((b0 & 0xF8) == 0xF0 && i + 3 < n) {
            uint8_t b1 = static_cast<uint8_t>(utf8[i + 1]);
            uint8_t b2 = static_cast<uint8_t>(utf8[i + 2]);
            uint8_t b3 = static_cast<uint8_t>(utf8[i + 3]);
            if ((b1 & 0xC0) == 0x80 && (b2 & 0xC0) == 0x80 && (b3 & 0xC0) == 0x80) {
                cp = ((b0 & 0x07) << 18) | ((b1 & 0x3F) << 12) | ((b2 & 0x3F) << 6) | (b3 & 0x3F);
                i += 4;
            } else {
                i += 1;
            }
        } else {
            i += 1;
        }
        if (cp <= 0xFFFF) {
            utf16.push_back(static_cast<jchar>(cp));
        } else {
            cp -= 0x10000;
            utf16.push_back(static_cast<jchar>(0xD800 + (cp >> 10)));
            utf16.push_back(static_cast<jchar>(0xDC00 + (cp & 0x3FF)));
        }
    }
    return env->NewString(utf16.data(), static_cast<jsize>(utf16.size()));
}

bool is_valid_utf8(const char * str) {
    if (!str) return true;
    const auto * bytes = reinterpret_cast<const unsigned char *>(str);
    while (*bytes != 0x00) {
        unsigned int cp = 0;
        int num = 0;
        if ((*bytes & 0x80) == 0x00) {
            cp = (*bytes & 0x7F);
            num = 1;
        } else if ((*bytes & 0xE0) == 0xC0) {
            cp = (*bytes & 0x1F);
            num = 2;
        } else if ((*bytes & 0xF0) == 0xE0) {
            cp = (*bytes & 0x0F);
            num = 3;
        } else if ((*bytes & 0xF8) == 0xF0) {
            cp = (*bytes & 0x07);
            num = 4;
        } else {
            return false;
        }
        bytes += 1;
        for (int i = 1; i < num; ++i) {
            if ((*bytes & 0xC0) != 0x80) return false;
            cp = (cp << 6) | (*bytes & 0x3F);
            bytes += 1;
        }
        if ((cp > 0x10FFFF) ||
            ((cp >= 0xD800) && (cp <= 0xDFFF)) ||
            ((cp <= 0x007F) && (num != 1)) ||
            ((cp >= 0x0080) && (cp <= 0x07FF) && (num != 2)) ||
            ((cp >= 0x0800) && (cp <= 0xFFFF) && (num != 3)) ||
            ((cp >= 0x10000) && (cp <= 0x1FFFFF) && (num != 4))) {
            return false;
        }
    }
    return true;
}

void free_loaded_resources() {
    g_chat_msgs.clear();
    g_n_past = 0;
    g_sys_pos = 0;

    if (g_sampler) {
        common_sampler_free(g_sampler);
        g_sampler = nullptr;
    }
    if (g_mtmd) {
        mtmd_free(g_mtmd);
        g_mtmd = nullptr;
    }
    g_chat_templates.reset();
    g_batch = common_batch();
    if (g_context) {
        llama_free(g_context);
        g_context = nullptr;
    }
    if (g_model) {
        llama_model_free(g_model);
        g_model = nullptr;
    }
}

bool shift_context(llama_pos min_needed = 128) {
    if (!g_context) return false;
    const llama_pos available = g_n_past - g_sys_pos;
    if (available <= 32) return false;

    const llama_pos n_discard = std::max(min_needed, available / 2);
    const llama_pos actual_discard = std::min(n_discard, available - 16);
    if (actual_discard <= 0) return false;

    auto * mem = llama_get_memory(g_context);
    if (!llama_memory_seq_rm(mem, 0, g_sys_pos, g_sys_pos + actual_discard)) {
        // SWA / non-shiftable cache fallback: clear non-system history
        LOGw("shift_context: seq_rm partial failed, clearing non-system KV cache");
        llama_memory_seq_rm(mem, 0, g_sys_pos, -1);
        g_n_past = g_sys_pos;
        return true;
    }
    llama_memory_seq_add(mem, 0, g_sys_pos + actual_discard, g_n_past, -actual_discard);
    g_n_past -= actual_discard;
    LOGi("shift_context: discarded %d tokens, new g_n_past=%d", actual_discard, g_n_past);
    return true;
}

int decode_tokens(const std::vector<llama_token> & tokens, bool compute_last_logit) {
    if (tokens.empty()) return 0;
    const int total = static_cast<int>(tokens.size());
    for (int i = 0; i < total; i += BATCH_SIZE) {
        if (g_cancel_requested.load()) {
            return -10;
        }
        const int cur_batch = std::min(BATCH_SIZE, total - i);
        if (g_n_past + cur_batch >= g_n_ctx - 4) {
            if (!shift_context(cur_batch + 128)) {
                g_last_error = "Context window full";
                return -3;
            }
        }
        g_batch.clear();
        for (int j = 0; j < cur_batch; ++j) {
            const bool want_logit = compute_last_logit && (i + j == total - 1);
            g_batch.add(tokens[i + j], g_n_past + j, 0, want_logit);
        }
        if (llama_process(g_context, LLAMA_PROCESS_TYPE_DECODE, g_batch.get()) != 0) {
            g_last_error = "llama_process failed during prefill";
            return -4;
        }
        g_n_past += cur_batch;
    }
    return 0;
}

std::string parley_format_diff(
    const struct common_chat_templates * tmpls,
    const std::vector<common_chat_msg> & past_msgs,
    const common_chat_msg & new_msg,
    bool add_ass,
    bool enable_thinking
) {
    try {
        const auto * vocab = llama_model_get_vocab(g_model);
        common_chat_templates_inputs inputs;
        inputs.use_jinja = true;
        inputs.enable_thinking = enable_thinking;
        inputs.add_bos = llama_vocab_get_add_bos(vocab);
        inputs.add_eos = llama_vocab_get_add_eos(vocab);

        std::string fmt_past;
        if (!past_msgs.empty()) {
            inputs.messages = past_msgs;
            inputs.add_generation_prompt = false;
            fmt_past = common_chat_templates_apply(tmpls, inputs).prompt.str();
        }
        std::ostringstream ss;
        if (add_ass && !fmt_past.empty() && fmt_past.back() == '\n') {
            ss << "\n";
        }
        inputs.messages = past_msgs;
        inputs.messages.push_back(new_msg);
        inputs.add_generation_prompt = add_ass;
        std::string fmt_new = common_chat_templates_apply(tmpls, inputs).prompt.str();
        if (fmt_new.size() >= fmt_past.size()) {
            ss << fmt_new.substr(fmt_past.size());
            return ss.str();
        }
        return fmt_new;
    } catch (const std::exception & e) {
        LOGw("parley_format_diff fallback: %s", e.what());
        return common_chat_format_single(tmpls, past_msgs, new_msg, add_ass, false);
    }
}

void rebuild_sampler(float temp, float top_p, int top_k, float repeat_penalty) {
    if (g_sampler) {
        common_sampler_free(g_sampler);
        g_sampler = nullptr;
    }
    if (!g_model) return;
    common_params_sampling sparams;
    sparams.temp = temp;
    sparams.top_p = top_p;
    sparams.top_k = top_k;
    sparams.penalty_repeat = repeat_penalty;
    g_sampler = common_sampler_init(g_model, sparams);
}

} // namespace

extern "C"
JNIEXPORT void JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeInit(
    JNIEnv * env,
    jobject /*unused*/,
    jstring nativeLibDir
) {
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    llama_log_set(parley_ggml_log_callback, nullptr);
    mtmd_helper_log_set(parley_ggml_log_callback, nullptr);

    const std::string lib_dir = jstring_to_utf8(env, nativeLibDir);
    LOGi("Loading ggml backends from %s", lib_dir.c_str());
    ggml_backend_load_all_from_path(lib_dir.c_str());
    llama_backend_init();
}

extern "C"
JNIEXPORT jstring JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeGetSystemInfo(
    JNIEnv * env,
    jobject /*unused*/
) {
    const char * info = llama_print_system_info();
    return utf8_to_jstring(env, info ? info : "");
}

extern "C"
JNIEXPORT jstring JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeGetLastError(
    JNIEnv * env,
    jobject /*unused*/
) {
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    return utf8_to_jstring(env, g_last_error);
}

extern "C"
JNIEXPORT jint JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeLoadModel(
    JNIEnv * env,
    jobject /*unused*/,
    jstring jModelPath,
    jstring jMmprojPath,
    jint nCtx,
    jint nThreads
) {
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    g_last_error.clear();
    free_loaded_resources();

    const std::string model_path = jstring_to_utf8(env, jModelPath);
    const std::string mmproj_path = jstring_to_utf8(env, jMmprojPath);

    LOGi("Loading model: %s", model_path.c_str());
    llama_model_params mparams = llama_model_default_params();
    mparams.load_mode = LLAMA_LOAD_MODE_MMAP;
    mparams.n_gpu_layers = 0;

    g_model = llama_model_load_from_file(model_path.c_str(), mparams);
    if (!g_model) {
        g_last_error = "Failed to load GGUF model from disk";
        LOGe("%s", g_last_error.c_str());
        return -1;
    }

    const int online_cpus = std::max(2, static_cast<int>(sysconf(_SC_NPROCESSORS_ONLN)));
    g_n_threads = nThreads > 0 ? std::min(nThreads, online_cpus) : std::clamp(online_cpus - 2, 2, 6);

    const int trained_ctx = llama_model_n_ctx_train(g_model);
    g_n_ctx = std::max(1024, static_cast<int>(nCtx));
    if (trained_ctx > 0 && g_n_ctx > trained_ctx) {
        LOGw("Clamping nCtx %d to trained ctx %d", g_n_ctx, trained_ctx);
        g_n_ctx = trained_ctx;
    }

    llama_context_params cparams = llama_context_default_params();
    cparams.n_ctx = g_n_ctx;
    cparams.n_batch = BATCH_SIZE;
    cparams.n_ubatch = BATCH_SIZE;
    cparams.n_threads = g_n_threads;
    cparams.n_threads_batch = g_n_threads;

    g_context = llama_init_from_model(g_model, cparams);
    if (!g_context) {
        g_last_error = "Failed to allocate llama_context (not enough RAM for context size)";
        free_loaded_resources();
        return -2;
    }

    g_batch = common_batch(g_context);
    try {
        g_chat_templates = common_chat_templates_init(g_model, "");
    } catch (const std::exception & e) {
        LOGw("Chat template fallback to chatml: %s", e.what());
        g_chat_templates = common_chat_templates_init(g_model, "chatml");
    }

    rebuild_sampler(0.7f, 0.9f, 40, 1.08f);
    if (!g_sampler) {
        g_last_error = "Failed to initialize sampler";
        free_loaded_resources();
        return -3;
    }

    if (!mmproj_path.empty()) {
        LOGi("Loading mmproj projector: %s", mmproj_path.c_str());
        mtmd_context_params vparams = mtmd_context_params_default();
        vparams.use_gpu = false;
        vparams.n_threads = g_n_threads;
        vparams.warmup = false;
        vparams.print_timings = false;
        vparams.image_max_tokens = DEFAULT_IMAGE_MAX_TOKENS;

        g_mtmd = mtmd_init_from_file(mmproj_path.c_str(), g_model, vparams);
        if (!g_mtmd) {
            LOGw("Failed to load mmproj projector; continuing in text-only mode");
        } else if (!mtmd_support_vision(g_mtmd)) {
            LOGw("Loaded mmproj does not report vision support; freeing mmproj");
            mtmd_free(g_mtmd);
            g_mtmd = nullptr;
        }
    }

    LOGi("Model ready: ctx=%d, threads=%d, vision=%s",
         g_n_ctx, g_n_threads, (g_mtmd != nullptr) ? "yes" : "no");
    return 0;
}

extern "C"
JNIEXPORT void JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeConfigureSampler(
    JNIEnv * /*env*/,
    jobject /*unused*/,
    jfloat temp,
    jfloat topP,
    jint topK,
    jfloat repeatPenalty
) {
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    rebuild_sampler(temp, topP, topK, repeatPenalty);
}

extern "C"
JNIEXPORT jboolean JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeHasVision(
    JNIEnv * /*env*/,
    jobject /*unused*/
) {
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    return (g_mtmd != nullptr && mtmd_support_vision(g_mtmd)) ? JNI_TRUE : JNI_FALSE;
}

extern "C"
JNIEXPORT jint JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeResetConversation(
    JNIEnv * env,
    jobject /*unused*/,
    jstring jSystemPrompt,
    jobjectArray jRoles,
    jobjectArray jContents,
    jboolean jEnableThinking
) {
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    g_last_error.clear();
    if (!g_context || !g_model) {
        g_last_error = "No model loaded";
        return -1;
    }

    g_cancel_requested.store(false);
    llama_memory_clear(llama_get_memory(g_context), true);
    g_chat_msgs.clear();
    g_n_past = 0;
    g_sys_pos = 0;

    const bool enable_thinking = (jEnableThinking == JNI_TRUE);
    const std::string sys_prompt = jstring_to_utf8(env, jSystemPrompt);

    if (!sys_prompt.empty()) {
        common_chat_msg sys_msg;
        sys_msg.role = "system";
        sys_msg.content = sys_prompt;
        std::string fmt = parley_format_diff(g_chat_templates.get(), g_chat_msgs, sys_msg, false, enable_thinking);
        auto tokens = common_tokenize(g_context, fmt, /*add_special=*/true, /*parse_special=*/true);
        const int max_sys_tokens = std::max(128, g_n_ctx / 3);
        if (static_cast<int>(tokens.size()) > max_sys_tokens) {
            tokens.resize(max_sys_tokens);
        }
        int rc = decode_tokens(tokens, false);
        if (rc != 0) return rc;
        g_sys_pos = g_n_past;
        g_chat_msgs.push_back(std::move(sys_msg));
    }

    if (jRoles != nullptr && jContents != nullptr) {
        const jsize count = std::min(env->GetArrayLength(jRoles), env->GetArrayLength(jContents));
        std::vector<common_chat_msg> replay;
        replay.reserve(count);
        for (jsize i = 0; i < count; ++i) {
            auto jRole = static_cast<jstring>(env->GetObjectArrayElement(jRoles, i));
            auto jContent = static_cast<jstring>(env->GetObjectArrayElement(jContents, i));
            common_chat_msg m;
            m.role = jstring_to_utf8(env, jRole);
            m.content = jstring_to_utf8(env, jContent);
            if (jRole) env->DeleteLocalRef(jRole);
            if (jContent) env->DeleteLocalRef(jContent);
            if (!m.role.empty() && !m.content.empty()) {
                replay.push_back(std::move(m));
            }
        }

        // Keep trailing turns within approximate token budget to keep Galaxy A56 switch instant
        const size_t approx_char_budget = static_cast<size_t>(std::max(512, g_n_ctx - g_sys_pos - 768)) * 3;
        size_t running_chars = 0;
        size_t start_idx = replay.size();
        while (start_idx > 0) {
            const size_t next_chars = replay[start_idx - 1].content.size() + 32;
            if (running_chars + next_chars > approx_char_budget && start_idx < replay.size()) {
                break;
            }
            running_chars += next_chars;
            --start_idx;
        }
        if (start_idx < replay.size() && replay[start_idx].role == "assistant") {
            ++start_idx;
        }

        for (size_t i = start_idx; i < replay.size(); ++i) {
            if (g_cancel_requested.load()) return -10;
            std::string fmt = parley_format_diff(g_chat_templates.get(), g_chat_msgs, replay[i], false, enable_thinking);
            auto tokens = common_tokenize(g_context, fmt, /*add_special=*/(g_n_past == 0), /*parse_special=*/true);
            int rc = decode_tokens(tokens, false);
            if (rc != 0) return rc;
            g_chat_msgs.push_back(replay[i]);
        }
    }

    LOGi("Conversation reset: g_sys_pos=%d, g_n_past=%d, msgs=%zu", g_sys_pos, g_n_past, g_chat_msgs.size());
    return 0;
}

extern "C"
JNIEXPORT jint JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeGenerateResponse(
    JNIEnv * env,
    jobject /*unused*/,
    jstring jUserText,
    jobjectArray jImagePaths,
    jint maxTokens,
    jboolean jEnableThinking,
    jobject callback
) {
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    g_last_error.clear();

    if (!g_context || !g_model || !g_sampler) {
        g_last_error = "Model is not loaded";
        return -1;
    }

    g_cancel_requested.store(false);
    common_sampler_reset(g_sampler);

    const bool enable_thinking = (jEnableThinking == JNI_TRUE);
    const std::string raw_user_text = jstring_to_utf8(env, jUserText);

    std::vector<std::string> image_paths;
    if (jImagePaths != nullptr) {
        const jsize n_imgs = env->GetArrayLength(jImagePaths);
        for (jsize i = 0; i < n_imgs; ++i) {
            auto jPath = static_cast<jstring>(env->GetObjectArrayElement(jImagePaths, i));
            std::string p = jstring_to_utf8(env, jPath);
            if (jPath) env->DeleteLocalRef(jPath);
            if (!p.empty()) image_paths.push_back(std::move(p));
        }
    }

    const std::string effective_text = raw_user_text.empty() && !image_paths.empty()
        ? "Describe what you see in this image in detail."
        : raw_user_text;

    if (!image_paths.empty() && g_mtmd != nullptr) {
        mtmd::bitmaps bitmaps;
        for (const auto & path : image_paths) {
            auto bmp_res = mtmd_helper_bitmap_init_from_file(
                g_mtmd, path.c_str(), false, mtmd_helper_init_opt_default()
            );
            if (!bmp_res.bitmap) {
                g_last_error = "Failed to decode attached image for vision encoder";
                return -2;
            }
            bitmaps.entries.emplace_back(bmp_res.bitmap);
        }

        const std::string marker = mtmd_default_marker();
        std::ostringstream content_ss;
        for (size_t i = 0; i < bitmaps.entries.size(); ++i) {
            content_ss << marker;
        }
        if (!effective_text.empty()) {
            content_ss << "\n" << effective_text;
        }

        common_chat_msg media_msg;
        media_msg.role = "user";
        media_msg.content = content_ss.str();

        std::string formatted = parley_format_diff(g_chat_templates.get(), g_chat_msgs, media_msg, true, enable_thinking);

        std::vector<std::string> segments;
        size_t start = 0;
        size_t pos = 0;
        while ((pos = formatted.find(marker, start)) != std::string::npos) {
            segments.push_back(formatted.substr(start, pos - start));
            start = pos + marker.size();
        }
        segments.push_back(formatted.substr(start));

        auto bitmaps_c_ptr = bitmaps.c_ptr();
        if (segments.size() - 1 != bitmaps_c_ptr.size()) {
            g_last_error = "Media marker alignment mismatch in chat template";
            return -2;
        }

        std::vector<mtmd_input_text> texts(segments.size());
        std::vector<mtmd_input_part> parts;
        parts.reserve(segments.size() + bitmaps_c_ptr.size());
        for (size_t i = 0; i < segments.size(); ++i) {
            texts[i] = {segments[i].data(), segments[i].size(), false, true};
            parts.push_back({&texts[i], nullptr});
            if (i < bitmaps_c_ptr.size()) {
                parts.push_back({nullptr, bitmaps_c_ptr[i]});
            }
        }
        std::vector<const mtmd_input_part *> parts_ptr;
        parts_ptr.reserve(parts.size());
        for (const auto & p : parts) {
            parts_ptr.push_back(&p);
        }

        mtmd::input_chunks chunks(mtmd_input_chunks_init());
        const bool add_bos = (g_n_past == 0);
        const int32_t tok_rc = mtmd_tokenize_from_parts(
            g_mtmd, chunks.ptr.get(), parts_ptr.data(), parts_ptr.size(), add_bos
        );
        if (tok_rc != 0) {
            g_last_error = "mtmd_tokenize_from_parts failed";
            return -2;
        }

        const llama_pos n_pos_needed = mtmd_helper_get_n_pos(chunks.ptr.get());
        if (g_n_past + n_pos_needed + 128 >= g_n_ctx) {
            shift_context(n_pos_needed + 256);
        }

        llama_pos new_n_past = g_n_past;
        const int32_t eval_rc = mtmd_helper_eval_chunks(
            g_mtmd, g_context, chunks.ptr.get(), g_n_past, 0, BATCH_SIZE, true, &new_n_past
        );
        if (eval_rc != 0) {
            g_last_error = "Vision encoding or KV decode failed";
            return -4;
        }
        g_n_past = new_n_past;

        common_chat_msg history_msg;
        history_msg.role = "user";
        history_msg.content = effective_text;
        g_chat_msgs.push_back(std::move(history_msg));
    } else {
        common_chat_msg user_msg;
        user_msg.role = "user";
        user_msg.content = effective_text;

        std::string formatted = parley_format_diff(g_chat_templates.get(), g_chat_msgs, user_msg, true, enable_thinking);
        auto tokens = common_tokenize(g_context, formatted, /*add_special=*/(g_n_past == 0), /*parse_special=*/true);
        const int max_input_tokens = std::max(256, g_n_ctx - 256);
        if (static_cast<int>(tokens.size()) > max_input_tokens) {
            tokens.erase(tokens.begin(), tokens.end() - max_input_tokens);
        }
        int rc = decode_tokens(tokens, true);
        if (rc != 0) return rc;
        g_chat_msgs.push_back(std::move(user_msg));
    }

    jclass cb_cls = env->GetObjectClass(callback);
    jmethodID on_token_mid = env->GetMethodID(cb_cls, "onToken", "(Ljava/lang/String;)V");

    const auto * vocab = llama_model_get_vocab(g_model);
    const int gen_limit = std::max(1, static_cast<int>(maxTokens));

    std::string cached_utf8;
    std::ostringstream assistant_ss;

    for (int step = 0; step < gen_limit; ++step) {
        if (g_cancel_requested.load()) {
            LOGi("Generation cancelled at step %d", step);
            break;
        }
        if (g_n_past >= g_n_ctx - 4) {
            if (!shift_context(128)) {
                LOGw("Context limit reached during generation");
                break;
            }
        }

        const llama_token tok = common_sampler_sample(g_sampler, g_context, -1);
        common_sampler_accept(g_sampler, tok, true);

        if (llama_vocab_is_eog(vocab, tok)) {
            break;
        }

        const std::string piece = common_token_to_piece(g_context, tok);
        cached_utf8 += piece;
        if (is_valid_utf8(cached_utf8.c_str()) && !cached_utf8.empty()) {
            jstring jTok = utf8_to_jstring(env, cached_utf8);
            env->CallVoidMethod(callback, on_token_mid, jTok);
            env->DeleteLocalRef(jTok);
            assistant_ss << cached_utf8;
            cached_utf8.clear();
            if (env->ExceptionCheck()) {
                env->ExceptionClear();
                break;
            }
        }

        g_batch.clear();
        g_batch.add(tok, g_n_past, 0, true);
        if (llama_process(g_context, LLAMA_PROCESS_TYPE_DECODE, g_batch.get()) != 0) {
            g_last_error = "llama_process failed during generation";
            env->DeleteLocalRef(cb_cls);
            return -5;
        }
        ++g_n_past;
    }

    env->DeleteLocalRef(cb_cls);

    const std::string final_assistant = assistant_ss.str();
    if (!final_assistant.empty()) {
        common_chat_msg ass_msg;
        ass_msg.role = "assistant";
        ass_msg.content = final_assistant;
        g_chat_msgs.push_back(std::move(ass_msg));
    }

    return g_cancel_requested.load() ? 1 : 0;
}

extern "C"
JNIEXPORT void JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeCancelGeneration(
    JNIEnv * /*env*/,
    jobject /*unused*/
) {
    g_cancel_requested.store(true);
}

extern "C"
JNIEXPORT void JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeUnloadModel(
    JNIEnv * /*env*/,
    jobject /*unused*/
) {
    g_cancel_requested.store(true);
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    free_loaded_resources();
}

extern "C"
JNIEXPORT void JNICALL
Java_app_parley_mobile_engine_LlamaNative_nativeShutdown(
    JNIEnv * /*env*/,
    jobject /*unused*/
) {
    g_cancel_requested.store(true);
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    free_loaded_resources();
    llama_backend_free();
}
