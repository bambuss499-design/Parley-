use reqwest::header::USER_AGENT;
use serde_json::{json, Value};
use std::net::IpAddr;
use url::Url;

use crate::workspace::ToolExecutionRecord;

fn is_disallowed_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_broadcast()
                || v4.is_unspecified()
                || v4.is_multicast()
        }
        IpAddr::V6(v6) => {
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xfe00) == 0xfc00
                || (v6.segments()[0] & 0xffc0) == 0xfe80
        }
    }
}

fn validate_public_url(raw: &str) -> Result<Url, String> {
    let parsed = Url::parse(raw.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    match parsed.scheme() {
        "http" | "https" => {}
        other => return Err(format!("Unsupported URL scheme '{other}' (only http/https allowed)")),
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "URL has no host".to_string())?
        .to_lowercase();

    if host == "localhost" || host.ends_with(".local") || host.ends_with(".internal") {
        return Err("Refusing fetch against local/internal host".into());
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        if is_disallowed_ip(ip) {
            return Err("Refusing fetch against private/loopback IP".into());
        }
    }
    Ok(parsed)
}

fn decode_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&nbsp;", " ")
}

fn find_ascii_ci(haystack: &[u8], start: usize, needle_lower: &[u8]) -> Option<usize> {
    if haystack.len() < start + needle_lower.len() {
        return None;
    }
    let end = haystack.len() - needle_lower.len();
    for pos in start..=end {
        if haystack[pos..pos + needle_lower.len()].eq_ignore_ascii_case(needle_lower) {
            return Some(pos);
        }
    }
    None
}

fn html_to_clean_text(html: &str, max_chars: usize) -> String {
    let mut cleaned = String::with_capacity(html.len().min(max_chars * 2));
    let bytes = html.as_bytes();

    // Strip script, style, svg, noscript blocks cleanly without altering UTF-8 byte offsets
    let mut i = 0;
    while i < bytes.len() {
        let rest = &bytes[i..];
        let close_tag: Option<&[u8]> = if rest.len() >= 7 && rest[..7].eq_ignore_ascii_case(b"<script") {
            Some(b"</script>")
        } else if rest.len() >= 6 && rest[..6].eq_ignore_ascii_case(b"<style") {
            Some(b"</style>")
        } else if rest.len() >= 4 && rest[..4].eq_ignore_ascii_case(b"<svg") {
            Some(b"</svg>")
        } else if rest.len() >= 9 && rest[..9].eq_ignore_ascii_case(b"<noscript") {
            Some(b"</noscript>")
        } else {
            None
        };

        if let Some(close) = close_tag {
            if let Some(end_pos) = find_ascii_ci(bytes, i, close) {
                i = end_pos + close.len();
                continue;
            }
        }
        let ch = html[i..].chars().next().unwrap_or(' ');
        cleaned.push(ch);
        i += ch.len_utf8();
    }

    // Replace block tags with newlines and strip remaining tags
    let block_spaced = cleaned
        .replace("</p>", "\n")
        .replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("<br />", "\n")
        .replace("</li>", "\n")
        .replace("</tr>", "\n")
        .replace("</h1>", "\n\n")
        .replace("</h2>", "\n\n")
        .replace("</h3>", "\n\n");

    let mut plain = String::with_capacity(block_spaced.len().min(max_chars + 512));
    let mut in_tag = false;
    for c in block_spaced.chars() {
        if c == '<' {
            in_tag = true;
            continue;
        }
        if c == '>' {
            in_tag = false;
            plain.push(' ');
            continue;
        }
        if !in_tag {
            plain.push(c);
        }
    }

    let decoded = decode_entities(&plain);
    let mut lines_out = Vec::new();
    for line in decoded.lines() {
        let normalized = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if !normalized.is_empty() {
            lines_out.push(normalized);
        }
    }

    let joined = lines_out.join("\n");
    if joined.chars().count() > max_chars {
        let truncated: String = joined.chars().take(max_chars).collect();
        format!("{truncated}\n… (truncated to {max_chars} chars)")
    } else {
        joined
    }
}

pub async fn fetch_webpage(raw_url: &str) -> Result<String, String> {
    let url = validate_public_url(raw_url)?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(16))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(url.as_str())
        .header(
            USER_AGENT,
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36",
        )
        .send()
        .await
        .map_err(|e| format!("Network fetch failed: {e}"))?;

    let status = resp.status();
    if !status.is_success() {
        return Err(format!("HTTP {} fetching {}", status.as_u16(), url));
    }

    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    let body = resp.text().await.map_err(|e| e.to_string())?;
    let text = if content_type.contains("json") || content_type.contains("text/plain") {
        body.chars().take(10_000).collect()
    } else {
        html_to_clean_text(&body, 10_000)
    };

    if text.trim().is_empty() {
        Ok(format!("Fetched {url}, but page returned no readable text."))
    } else {
        Ok(format!("Source: {url}\n\n{text}"))
    }
}

fn safe_slice(s: &str, start: usize, end: usize) -> &str {
    let mut lo = start.min(s.len());
    while lo > 0 && !s.is_char_boundary(lo) {
        lo -= 1;
    }
    let mut hi = end.min(s.len());
    while hi < s.len() && !s.is_char_boundary(hi) {
        hi += 1;
    }
    if hi < lo {
        ""
    } else {
        &s[lo..hi]
    }
}

fn extract_between<'a>(src: &'a str, start_pat: &str, end_pat: &str) -> Option<&'a str> {
    let s = src.find(start_pat)? + start_pat.len();
    let e = src[s..].find(end_pat)? + s;
    Some(&src[s..e])
}

fn unwrap_ddg_url(href: &str) -> String {
    let decoded = decode_entities(href);
    if let Some(pos) = decoded.find("uddg=") {
        let part = &decoded[pos + 5..];
        let end = part.find('&').unwrap_or(part.len());
        if let Ok(u) = url::form_urlencoded::parse(format!("u={}", &part[..end]).as_bytes())
            .find(|(k, _)| k == "u")
            .map(|(_, v)| v.to_string())
            .ok_or(())
        {
            return u;
        }
    }
    if decoded.starts_with("//") {
        format!("https:{decoded}")
    } else {
        decoded
    }
}

pub async fn web_search(query: &str, max_results: usize) -> Result<String, String> {
    let q = query.trim();
    if q.is_empty() {
        return Err("Search query cannot be empty".into());
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    let search_url = Url::parse_with_params("https://html.duckduckgo.com/html/", &[("q", q)])
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(search_url)
        .header(
            USER_AGENT,
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36",
        )
        .send()
        .await
        .map_err(|e| format!("Web search request failed: {e}"))?;

    let html = resp.text().await.map_err(|e| e.to_string())?;
    let mut results = Vec::new();
    let limit = max_results.clamp(1, 8);

    // Parse DuckDuckGo HTML result blocks
    let mut cursor = 0usize;
    while results.len() < limit {
        let Some(pos) = html[cursor..].find("result__a") else {
            break;
        };
        let block_start = cursor + pos;
        let window = safe_slice(&html, block_start, block_start + 3500);
        let pre_window = safe_slice(&html, block_start.saturating_sub(200), block_start + 300);

        let href = extract_between(window, "href=\"", "\"")
            .or_else(|| extract_between(pre_window, "href=\"", "\""))
            .unwrap_or("");
        let title_raw = extract_between(window, ">", "</a>").unwrap_or("");
        let title = html_to_clean_text(title_raw, 200);

        let snippet_raw = extract_between(window, "result__snippet", "</a>")
            .or_else(|| extract_between(window, "result__snippet", "</div>"))
            .and_then(|s| s.find('>').map(|idx| &s[idx + 1..]))
            .unwrap_or("");
        let snippet = html_to_clean_text(snippet_raw, 360);

        let clean_url = unwrap_ddg_url(href);
        if !title.is_empty() && clean_url.starts_with("http") {
            results.push(format!(
                "[{}] {}\nURL: {}\n{}",
                results.len() + 1,
                title,
                clean_url,
                if snippet.is_empty() {
                    "(no snippet)".into()
                } else {
                    snippet
                }
            ));
        }

        cursor = block_start + 12;
    }

    // Fallback to Wikipedia OpenSearch if DuckDuckGo served a captcha challenge
    if results.is_empty() {
        let wiki_url = Url::parse_with_params(
            "https://en.wikipedia.org/w/api.php",
            &[
                ("action", "opensearch"),
                ("search", q),
                ("limit", "5"),
                ("format", "json"),
            ],
        )
        .map_err(|e| e.to_string())?;

        if let Ok(wresp) = client
            .get(wiki_url)
            .header(USER_AGENT, "ParleyDesktop/1.0")
            .send()
            .await
        {
            if let Ok(val) = wresp.json::<Value>().await {
                if let (Some(titles), Some(descs), Some(urls)) = (
                    val.get(1).and_then(|v| v.as_array()),
                    val.get(2).and_then(|v| v.as_array()),
                    val.get(3).and_then(|v| v.as_array()),
                ) {
                    for i in 0..titles.len().min(limit) {
                        let t = titles[i].as_str().unwrap_or("");
                        let d = descs.get(i).and_then(|v| v.as_str()).unwrap_or("");
                        let u = urls.get(i).and_then(|v| v.as_str()).unwrap_or("");
                        if !t.is_empty() && !u.is_empty() {
                            results.push(format!("[{}] {}\nURL: {}\n{}", results.len() + 1, t, u, d));
                        }
                    }
                }
            }
        }
    }

    if results.is_empty() {
        Ok(format!("No web search results found for '{q}'."))
    } else {
        Ok(results.join("\n\n"))
    }
}

pub fn openai_web_tool_definitions() -> Vec<Value> {
    vec![
        json!({
            "type": "function",
            "function": {
                "name": "web_search",
                "description": "Search the live public internet for current facts, documentation, news, or URLs.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": { "type": "string", "description": "Search query" },
                        "max_results": { "type": "integer", "description": "Max results (1-8, default 5)" }
                    },
                    "required": ["query"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "fetch_webpage",
                "description": "Fetch and read readable text content from a public http/https URL.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "url": { "type": "string", "description": "Full https:// or http:// URL to read" }
                    },
                    "required": ["url"]
                }
            }
        }),
    ]
}

pub async fn execute_web_tool(
    call_id: &str,
    tool_name: &str,
    args: &Value,
) -> ToolExecutionRecord {
    match tool_name {
        "web_search" => {
            let query = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
            let max_results = args.get("max_results").and_then(|v| v.as_u64()).unwrap_or(5) as usize;
            match web_search(query, max_results).await {
                Ok(out) => ToolExecutionRecord {
                    id: call_id.to_string(),
                    tool_name: "web_search".into(),
                    target_path: query.to_string(),
                    summary: format!("Searched web: {query}"),
                    ok: true,
                    output_preview: out,
                },
                Err(err) => ToolExecutionRecord {
                    id: call_id.to_string(),
                    tool_name: "web_search".into(),
                    target_path: query.to_string(),
                    summary: format!("Web search failed: {query}"),
                    ok: false,
                    output_preview: err,
                },
            }
        }
        "fetch_webpage" => {
            let url = args.get("url").and_then(|v| v.as_str()).unwrap_or("");
            match fetch_webpage(url).await {
                Ok(out) => ToolExecutionRecord {
                    id: call_id.to_string(),
                    tool_name: "fetch_webpage".into(),
                    target_path: url.to_string(),
                    summary: format!("Fetched {url}"),
                    ok: true,
                    output_preview: out,
                },
                Err(err) => ToolExecutionRecord {
                    id: call_id.to_string(),
                    tool_name: "fetch_webpage".into(),
                    target_path: url.to_string(),
                    summary: format!("Fetch failed: {url}"),
                    ok: false,
                    output_preview: err,
                },
            }
        }
        _ => ToolExecutionRecord {
            id: call_id.to_string(),
            tool_name: tool_name.to_string(),
            target_path: String::new(),
            summary: format!("Unknown web tool {tool_name}"),
            ok: false,
            output_preview: "Unsupported web tool".into(),
        },
    }
}
