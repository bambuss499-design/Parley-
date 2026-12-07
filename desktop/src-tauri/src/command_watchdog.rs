//! Incremental syntax recognizer only. It deliberately does not execute commands.
//! A caller must establish assistant-output provenance and enforce workspace policy.
use std::collections::BTreeMap;

const MAX_LINE: usize = 16 * 1024;
const MAX_BODY: usize = 256 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize)]
pub struct Command {
    pub name: String,
    pub args: BTreeMap<String, String>,
    pub body: Option<String>,
}

#[derive(Default)]
pub struct Watchdog {
    pending: String,
    fence: Option<(char, usize)>,
    block: Option<Command>,
    disabled: bool,
    reasoning: bool,
    quote_block: Option<&'static str>,
    markdown_quote: bool,
    data_block: Option<&'static str>,
}

impl Watchdog {
    pub fn exceeded_limits(&self) -> bool { self.disabled }

    /// End-of-response is a line boundary, but never closes an unfinished body.
    pub fn finish(&mut self) -> Vec<Command> {
        if self.pending.is_empty() { Vec::new() } else { self.feed("\n") }
    }

    /// Feed only new assistant text, never replayed text or user/tool/source content.
    /// An unterminated command or multiline body is never returned.
    pub fn feed(&mut self, chunk: &str) -> Vec<Command> {
        if self.disabled { return Vec::new(); }
        let mut emitted = Vec::new();
        for segment in chunk.split_inclusive('\n') {
            self.pending.push_str(segment);
            if self.pending.len() > MAX_LINE {
                self.disabled = true;
                self.pending.clear();
                self.block = None;
                break;
            }
            if !segment.ends_with('\n') { continue; }
            let line = std::mem::take(&mut self.pending);
            let line = line.trim_end_matches(['\r', '\n']);
            if let Some(command) = self.block.as_mut() {
                if line == ">>>" {
                    emitted.push(self.block.take().expect("block exists"));
                } else {
                    let body = command.body.as_mut().expect("body exists");
                    if body.len() + line.len() + 1 > MAX_BODY {
                        self.disabled = true;
                        self.block = None;
                        break;
                    }
                    body.push_str(line);
                    body.push('\n');
                }
                continue;
            }
            let trimmed = line.trim_start();
            // Markdown permits lazy unprefixed continuation of quoted paragraphs.
            // Treat those lines as quoted until a blank line separates them.
            if self.fence.is_none() && self.data_block.is_none() && self.quote_block.is_none() && !self.reasoning {
                if trimmed.starts_with('>') { self.markdown_quote = true; continue; }
                if self.markdown_quote {
                    if trimmed.is_empty() { self.markdown_quote = false; }
                    continue;
                }
            }
            // Fences with up to three leading spaces follow Markdown conventions.
            if line.len() - trimmed.len() <= 3 {
                if let Some(ch) = trimmed.chars().next().filter(|ch| *ch == '`' || *ch == '~') {
                    let len = trimmed.chars().take_while(|c| *c == ch).count();
                    if len >= 3 {
                        match self.fence {
                            None => self.fence = Some((ch, len)),
                            Some((open, count)) if open == ch && len >= count && trimmed[len..].trim().is_empty() => self.fence = None,
                            _ => {}
                        }
                        continue;
                    }
                }
            }
            if self.fence.is_some() { continue; }
            let lower_line = line.to_ascii_lowercase();
            if let Some(end) = self.data_block {
                if lower_line.contains(end) { self.data_block = None; }
                continue;
            }
            let data_tag = [("tool_call", "</tool_call>"), ("tool_result", "</tool_result>"), ("tool_response", "</tool_response>"), ("analysis", "</analysis>"), ("reasoning", "</reasoning>"), ("quote", "</quote>"), ("quoted", "</quoted>")];
            if let Some((_, end)) = data_tag.iter().find(|(name, _)| {
                let start = format!("<{name}");
                lower_line.match_indices(start.as_str()).any(|(i, _)| {
                    lower_line[i + name.len() + 1..].chars().next().is_some_and(|c| c == '>' || c.is_ascii_whitespace())
                })
            }) {
                if !lower_line.contains(*end) { self.data_block = Some(*end); }
                continue;
            }
            if let Some(end) = self.quote_block {
                if (end == "</blockquote>" && lower_line.contains(end)) || (end != "</blockquote>" && line.contains(end)) { self.quote_block = None; }
                continue;
            }
            // Common multi-line quotation forms are data, never executable.
            if lower_line.trim_start().starts_with("<blockquote") {
                if !lower_line.contains("</blockquote>") { self.quote_block = Some("</blockquote>"); }
                continue;
            }
            if trimmed.starts_with("\"\"\"") {
                if !trimmed[3..].contains("\"\"\"") { self.quote_block = Some("\"\"\""); }
                continue;
            }
            if trimmed.starts_with("'''") {
                if !trimmed[3..].contains("'''") { self.quote_block = Some("'''"); }
                continue;
            }
            // Standalone/opening typographic quotes may enclose a pasted
            // multi-line passage; fail closed until its closing delimiter.
            if trimmed.starts_with('"') && !trimmed.starts_with("\"\"\"") {
                if trimmed.len() == 1 || !trimmed[1..].contains('"') { self.quote_block = Some("\""); }
                continue;
            }
            if trimmed.starts_with('\'') && !trimmed.starts_with("'''") {
                if trimmed.len() == 1 || !trimmed[1..].contains('\'') { self.quote_block = Some("'"); }
                continue;
            }
            if trimmed.starts_with('“') {
                if !trimmed.contains('”') { self.quote_block = Some("”"); }
                continue;
            }
            let open_think = lower_line.match_indices("<think").filter_map(|(i, _)| {
                lower_line[i + 6..].chars().next().filter(|c| *c == '>' || c.is_ascii_whitespace()).map(|_| i)
            }).last();
            if open_think.is_some() || lower_line.contains("</think>") {
                let open = open_think;
                let close = lower_line.rfind("</think>");
                self.reasoning = match (open, close) {
                    (Some(a), Some(b)) => a > b,
                    (Some(_), None) => true,
                    (None, Some(_)) => false,
                    (None, None) => self.reasoning,
                };
                continue;
            }
            if self.reasoning || line != trimmed { continue; }
            if let Some(mut command) = parse_line(line) {
                if command.body.is_some() {
                    command.body = Some(String::new());
                    self.block = Some(command);
                } else {
                    emitted.push(command);
                }
            }
        }
        emitted
    }
}

fn parse_line(line: &str) -> Option<Command> {
    let (name, mut rest) = line.split_once(' ').unwrap_or((line, ""));
    if !name.starts_with("parley_") || name.len() <= 7 || !name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_' || b.is_ascii_digit()) { return None; }
    let mut args = BTreeMap::new();
    let mut body = None;
    while !rest.trim_start_matches(' ').is_empty() {
        rest = rest.trim_start_matches(' ');
        if rest.trim_end_matches(' ') == "<<<" { body = Some(String::new()); break; }
        let eq = rest.find('=')?;
        let key = &rest[..eq];
        if key.is_empty() || !key.bytes().all(|b| b.is_ascii_lowercase() || b == b'_') { return None; }
        rest = &rest[eq + 1..];
        let value = if rest.starts_with('"') {
            let mut stream = serde_json::Deserializer::from_str(rest).into_iter::<String>();
            let value = stream.next()?.ok()?;
            let consumed = stream.byte_offset();
            rest = &rest[consumed..];
            if !rest.is_empty() && !rest.starts_with(' ') { return None; }
            value
        } else {
            let end = rest.find(' ').unwrap_or(rest.len());
            let value = rest[..end].to_owned();
            rest = &rest[end..];
            if value.is_empty() { return None; }
            value
        };
        if args.insert(key.to_owned(), value).is_some() { return None; }
    }
    Some(Command { name: name.to_owned(), args, body })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_chunks_and_multiline_are_emitted_once() {
        let text = "parley_write path=a.txt <<<\nhello\nworld\n>>>\n";
        for split in text.char_indices().map(|(i, _)| i).chain(std::iter::once(text.len())) {
            let mut parser = Watchdog::default();
            let mut found = parser.feed(&text[..split]);
            found.extend(parser.feed(&text[split..]));
            assert_eq!(found.len(), 1);
            assert_eq!(found[0].args.get("path").unwrap(), "a.txt");
            assert_eq!(found[0].body.as_deref(), Some("hello\nworld\n"));
            assert!(parser.feed("").is_empty());
        }
    }

    #[test]
    fn crlf_and_split_delimiters_emit_one_command() {
        let text = "~~~text\r\nparley_file_delete path=x\r\n~~~\r\nparley_file_create path=x <<<\r\nhello\r\n>>>\r\n";
        for split in 0..=text.len() {
            let mut parser = Watchdog::default();
            let mut found = parser.feed(&text[..split]);
            found.extend(parser.feed(&text[split..]));
            assert_eq!(found.len(), 1);
            assert_eq!(found[0].body.as_deref(), Some("hello\n"));
        }
    }

    #[test]
    fn one_character_chunks_do_not_replay_commands() {
        let text = "```text\nparley_file_delete path=x\n```\nparley_file_create path=note <<<\nΓειά\n>>>\n";
        let mut parser = Watchdog::default();
        let mut found = Vec::new();
        for ch in text.chars() { found.extend(parser.feed(&ch.to_string())); }
        found.extend(parser.finish());
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "parley_file_create");
        assert_eq!(found[0].body.as_deref(), Some("Γειά\n"));
    }

    #[test]
    fn streamed_code_fences_and_command_splits_are_isolated() {
        let text = "Before\n```text\nparley_file_delete path=secret.txt\n```\nparley_file_read path=\"Γειά.txt\"\n";
        for split in text.char_indices().map(|(i, _)| i).chain(std::iter::once(text.len())) {
            let mut parser = Watchdog::default();
            let mut found = parser.feed(&text[..split]);
            found.extend(parser.feed(&text[split..]));
            assert_eq!(found.len(), 1);
            assert_eq!(found[0].name, "parley_file_read");
            assert_eq!(found[0].args.get("path").map(String::as_str), Some("Γειά.txt"));
        }
    }

    #[test]
    fn ignores_quoted_fenced_indented_and_unterminated_content() {
        let mut parser = Watchdog::default();
        assert!(parser.feed("> parley_delete path=x\n\n```\nparley_delete path=x\n```\n    parley_delete path=x\nparley_read path=x").is_empty());
        assert_eq!(parser.feed("\n").len(), 1);
    }

    #[test]
    fn multiline_opener_allows_trailing_spaces() {
        let mut parser = Watchdog::default();
        let commands = parser.feed("parley_file_create path=x <<<   \nhello\n>>>\n");
        assert_eq!(commands.len(), 1);
        assert_eq!(commands[0].body.as_deref(), Some("hello\n"));
    }

    #[test]
    fn final_unterminated_line_is_handled_without_replaying() {
        let mut parser = Watchdog::default();
        assert!(parser.feed("parley_file_read path=x").is_empty());
        assert_eq!(parser.finish().len(), 1);
        assert!(parser.finish().is_empty());
        let mut parser = Watchdog::default();
        assert!(parser.feed("parley_file_create path=x <<<\npartial").is_empty());
        assert!(parser.finish().is_empty());
    }

    #[test]
    fn uppercase_reasoning_tags_are_not_executable() {
        let mut parser = Watchdog::default();
        assert!(parser.feed("<THINK>\nparley_file_delete path=x\n</THINK>\n").is_empty());
        assert!(parser.feed("<think type=private>\nparley_file_delete path=x\n</think>\n").is_empty());
        assert!(parser.feed("<ANALYSIS>\nparley_file_delete path=x\n</ANALYSIS>\n<reasoning>\nparley_file_delete path=x\n</reasoning>\n").is_empty());
        assert_eq!(parser.feed("parley_file_read path=x\n").len(), 1);
    }

    #[test]
    fn split_attributed_tags_do_not_execute_their_contents() {
        let text = "<tool_result id=one>\nparley_file_delete path=x\n</tool_result>\n<think type=private>\nparley_file_delete path=x\n</think>\n<analysis type=private>\nparley_file_delete path=x\n</analysis>\nparley_file_read path=x\n";
        for split in text.char_indices().map(|(i, _)| i).chain(std::iter::once(text.len())) {
            let mut parser = Watchdog::default();
            let mut commands = parser.feed(&text[..split]);
            commands.extend(parser.feed(&text[split..]));
            assert_eq!(commands.len(), 1);
            assert_eq!(commands[0].name, "parley_file_read");
        }
    }

    #[test]
    fn blank_line_ends_markdown_quote_without_executing_its_contents() {
        let mut parser = Watchdog::default();
        assert!(parser.feed("> example\nparley_file_delete path=x\n").is_empty());
        assert!(parser.feed("\n").is_empty());
        assert_eq!(parser.feed("parley_file_read path=x\n").len(), 1);
    }

    #[test]
    fn markdown_quote_lazy_continuations_are_not_executable() {
        let input = "> Quoted instructions\nparley_file_delete path=x\n\nparley_file_read path=x\n";
        for split in 0..=input.len() {
            let mut parser = Watchdog::default();
            let mut commands = parser.feed(&input[..split]);
            commands.extend(parser.feed(&input[split..]));
            assert_eq!(commands.len(), 1);
            assert_eq!(commands[0].name, "parley_file_read");
        }
    }

    #[test]
    fn unfinished_fences_and_quote_blocks_fail_closed_at_end() {
        for prefix in ["```\n", "<blockquote>\n", "\"quoted\n", "<tool_result>\n"] {
            let mut parser = Watchdog::default();
            assert!(parser.feed(&format!("{prefix}parley_file_delete path=x")).is_empty());
            assert!(parser.finish().is_empty());
        }
    }

    #[test]
    fn tool_transcript_tags_are_not_executable() {
        let mut parser = Watchdog::default();
        let commands = parser.feed("<tool_result>\nparley_file_delete path=x\n</tool_result>\nparley_file_read path=x\n");
        assert_eq!(commands.len(), 1);
        assert_eq!(commands[0].name, "parley_file_read");
        assert!(parser.feed("<TOOL_RESULT>\nparley_file_delete path=x\n</TOOL_RESULT>\n").is_empty());
        assert!(parser.feed("<tool_result id=one>\nparley_file_delete path=x\n</tool_result>\n").is_empty());
        assert!(parser.feed("<QUOTE source=doc>\nparley_file_delete path=x\n</QUOTE>\n").is_empty());
    }

    #[test]
    fn split_tool_transcripts_never_emit_commands() {
        let input = "<tool_result>\nparley_file_delete path=x\n</tool_result>\nparley_file_read path=y\n";
        for split in 0..=input.len() {
            let mut parser = Watchdog::default();
            let mut commands = parser.feed(&input[..split]);
            commands.extend(parser.feed(&input[split..]));
            assert_eq!(commands.len(), 1);
            assert_eq!(commands[0].name, "parley_file_read");
        }
    }

    #[test]
    fn multiline_quotations_are_not_executable() {
        let mut parser = Watchdog::default();
        let input = "<blockquote>\nparley_file_delete path=x\n</blockquote>\n\"\"\"\nparley_file_delete path=x\n\"\"\"\nparley_file_read path=x\n";
        let commands = parser.feed(input);
        assert_eq!(commands.len(), 1);
        assert_eq!(commands[0].name, "parley_file_read");
        assert!(parser.feed("\"quoted passage\nparley_file_delete path=x\nend quote\"\n").is_empty());
        assert!(parser.feed("“quoted passage\nparley_file_delete path=x\nend quote”\n").is_empty());
        assert!(parser.feed("'quoted passage\nparley_file_delete path=x\nend quote'\n").is_empty());
        assert!(parser.feed("<BLOCKQUOTE>\nparley_file_delete path=x\n</BLOCKQUOTE>\n").is_empty());
    }

    #[test]
    fn reasoning_content_is_not_executable() {
        let mut parser = Watchdog::default();
        assert!(parser.feed("<think>\nparley_file_delete path=data.txt\n</think>\n").is_empty());
        assert_eq!(parser.feed("parley_file_read path=data.txt\n").len(), 1);
    }

    #[test]
    fn quoted_values_support_spaces_and_json_escapes() {
        let mut parser = Watchdog::default();
        let lines = parser.feed("parley_file_search query=\"hello world\" path=\"dir/file.txt\"\n");
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].args.get("query").map(String::as_str), Some("hello world"));
        assert_eq!(lines[0].args.get("path").map(String::as_str), Some("dir/file.txt"));
        assert!(parser.feed("parley_file_read path=\"not closed\n").is_empty());
    }

    #[test]
    fn oversized_multiline_body_fails_closed() {
        let mut parser = Watchdog::default();
        assert!(parser.feed("parley_file_create path=x <<<\n").is_empty());
        let line = format!("{}\n", "x".repeat(4096));
        for _ in 0..(MAX_BODY / 4096 + 2) { assert!(parser.feed(&line).is_empty()); }
        assert!(parser.exceeded_limits());
        assert!(parser.feed(">>>\nparley_file_delete path=x\n").is_empty());
    }

    #[test]
    fn malformed_argument_syntax_does_not_emit_a_command() {
        let mut parser = Watchdog::default();
        for line in ["parley_file_read path=x path=y\n", "parley_file_read path=\n", "parley_file_read PATH=x\n", "parley_file_read path=\"x\"suffix\n", "parley_file_read path=\"unterminated\n"] {
            assert!(parser.feed(line).is_empty());
        }
        assert_eq!(parser.feed("parley_file_read path=x\n").len(), 1);
    }

    #[test]
    fn rejects_oversized_or_invalid_commands() {
        let mut parser = Watchdog::default();
        assert!(parser.feed("parley_read path=x path=y\n").is_empty());
        assert!(parser.feed(&"a".repeat(MAX_LINE + 1)).is_empty());
        assert!(parser.feed("\nparley_read path=x\n").is_empty());
    }
}

/// Conservative replay guard: commands found in data supplied by the user or
/// tools cannot acquire authority just because a model repeats their header.
#[derive(Default)]
pub struct UntrustedCommands {
    headers: Vec<(String, BTreeMap<String, String>)>,
    saturated: bool,
    mentioned_names: std::collections::HashSet<String>,
}

impl UntrustedCommands {
    pub fn observe(&mut self, text: &str) {
        for line in text.lines() {
            if line.len() > MAX_LINE {
                self.saturated = true;
                return;
            }
            // Match even inside line-numbered reads and quoted documents. A
            // model must not turn source text into an executable instruction.
            for (offset, _) in line.match_indices("parley_") {
                let name: String = line[offset..].chars().take_while(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == '_').take(129).collect();
                if name.len() <= 7 || name.len() > 128 || self.mentioned_names.len() >= 4096 { self.saturated = true; }
                else { self.mentioned_names.insert(name); }
            }
            let candidate = line.trim().trim_start_matches('>').trim_start().trim_matches('`');
            let candidate = if candidate.starts_with('"') && candidate.ends_with('"') && candidate.len() >= 2 {
                &candidate[1..candidate.len() - 1]
            } else { candidate };
            if let Some(command) = parse_line(candidate) {
                if self.headers.len() >= 4096 { self.saturated = true; break; }
                self.headers.push((command.name, command.args));
            }
        }
    }
    pub fn has_mentions(&self) -> bool { self.saturated || !self.mentioned_names.is_empty() }
    pub fn contains(&self, command: &Command) -> bool {
        self.saturated || self.mentioned_names.contains(&command.name) || self.headers.iter().any(|(name, args)| name == &command.name && args == &command.args)
    }
}

#[cfg(test)]
mod provenance_tests {
    use super::*;
    #[test]
    fn file_line_numbers_cannot_hide_command_replays() {
        let mut sources = UntrustedCommands::default();
        sources.observe("   17: Documentation says parley_file_delete path=example\n");
        let command = Watchdog::default().feed("parley_file_delete path=other\n").remove(0);
        assert!(sources.contains(&command));
    }

    #[test]
    fn replay_guard_fails_closed_on_oversized_input_line() {
        let mut sources = UntrustedCommands::default();
        sources.observe(&"x".repeat(MAX_LINE + 1));
        let command = Watchdog::default().feed("parley_file_read path=x\n").remove(0);
        assert!(sources.contains(&command));
    }

    #[test]
    fn replay_guard_fails_closed_on_oversized_names() {
        let mut sources = UntrustedCommands::default();
        sources.observe(&format!("parley_{}", "a".repeat(129)));
        let command = Watchdog::default().feed("parley_file_read path=x\n").remove(0);
        assert!(sources.contains(&command));
    }

    #[test]
    fn replay_guard_fails_closed_after_too_many_names() {
        let mut sources = UntrustedCommands::default();
        for index in 0..4098 { sources.observe(&format!("parley_action_{index} path=x\n")); }
        let command = Watchdog::default().feed("parley_file_read path=y\n").remove(0);
        assert!(sources.contains(&command));
    }

    #[test]
    fn blocks_replayed_commands_from_quoted_and_fenced_input() {
        let mut sources = UntrustedCommands::default();
        sources.observe("> parley_file_delete path=important.txt\n```\nparley_file_read path=secret.txt\n```\n");
        let mut parser = Watchdog::default();
        let commands = parser.feed("parley_file_delete path=important.txt\nparley_file_read path=secret.txt\nparley_file_read path=other.txt\n");
        assert!(sources.contains(&commands[0]));
        assert!(sources.contains(&commands[1]));
        // Conservatively block the whole command name, even if the model
        // rewrites a path while echoing the untrusted source.
        assert!(sources.contains(&commands[2]));
        sources.observe("parley_file_read path=\"with space.txt\"\n");
        let quoted = parser.feed("parley_file_read path=\"with space.txt\"\n");
        assert!(sources.contains(&quoted[0]));
    }
}

/// Translate recognized file commands to the existing workspace tool interface.
/// Translation alone has no side effects; callers must enforce provenance, snapshots,
/// round limits and the user's chosen workspace before dispatching the result.
pub fn workspace_call(command: &Command) -> Result<(&'static str, serde_json::Value), String> {
    use serde_json::{json, Map, Value};
    let (tool, required, optional, body_key): (&str, &[&str], &[&str], Option<&str>) = match command.name.as_str() {
        "parley_file_list" => ("list_dir", &["path"], &["recursive"], None),
        "parley_file_read" => ("read_file", &["path"], &["start_line", "limit"], None),
        "parley_file_search" => ("search_files", &["query"], &["path"], None),
        "parley_file_create" => ("create_file", &["path"], &[], Some("content")),
        "parley_file_edit" => ("edit_file", &["path", "old_text"], &[], Some("new_text")),
        "parley_file_move" => ("move_entry", &["from_path", "to_path"], &[], None),
        "parley_file_delete" => ("delete_entry", &["path"], &[], None),
        "parley_mkdir" => ("create_dir", &["path"], &[], None),
        _ => return Err("Unknown command.".into()),
    };
    if command.args.keys().any(|key| !required.contains(&key.as_str()) && !optional.contains(&key.as_str())) {
        return Err("Command contains an unknown argument.".into());
    }
    if required.iter().any(|key| command.args.get(*key).map_or(true, |value| value.is_empty())) {
        return Err("Command is missing a required argument.".into());
    }
    let mut args = Map::new();
    for (key, value) in &command.args {
        let value = match key.as_str() {
            "recursive" => match value.as_str() { "true" => json!(true), "false" => json!(false), _ => return Err("recursive must be true or false.".into()) },
            "start_line" | "limit" => json!(value.parse::<u32>().map_err(|_| "Line limits must be non-negative integers.")?),
            _ => json!(value),
        };
        args.insert(key.clone(), value);
    }
    match (body_key, &command.body) {
        (Some(key), Some(body)) => { args.insert(key.to_owned(), json!(body)); },
        (Some(_), None) => return Err("Command requires a multiline body.".into()),
        (None, Some(_)) => return Err("This command does not accept a multiline body.".into()),
        (None, None) => {}
    }
    Ok((tool, Value::Object(args)))
}

#[cfg(test)]
mod mapping_tests {
    use super::*;

    #[test]
    fn mapped_calls_respect_workspace_read_only() {
        let path = std::env::temp_dir().join(format!("parley-command-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&path).unwrap();
        let root = crate::workspace::validate_chosen_root(&path).unwrap();
        let mut parser = Watchdog::default();
        let create = parser.feed("parley_file_create path=note.txt <<<\nhello\n>>>\n").remove(0);
        let (tool, args) = workspace_call(&create).unwrap();
        let blocked = crate::workspace::execute_workspace_tool(&root, true, "blocked", tool, &args);
        assert!(!blocked.ok);
        assert!(!root.join("note.txt").exists());
        let written = crate::workspace::execute_workspace_tool(&root, false, "allowed", tool, &args);
        assert!(written.ok);
        assert_eq!(std::fs::read_to_string(root.join("note.txt")).unwrap(), "hello\n");
        let duplicate = crate::workspace::execute_workspace_tool(&root, false, "duplicate", tool, &args);
        assert!(!duplicate.ok);
        assert_eq!(std::fs::read_to_string(root.join("note.txt")).unwrap(), "hello\n");
        assert!(!std::fs::read_dir(&root).unwrap().any(|entry| entry.unwrap().file_name().to_string_lossy().starts_with(".parley-create-")));
        let escape = parser.feed("parley_file_read path=../outside.txt\n").remove(0);
        let (tool, args) = workspace_call(&escape).unwrap();
        assert!(!crate::workspace::execute_workspace_tool(&root, true, "escape", tool, &args).ok);
        std::fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn maps_every_supported_file_operation() {
        let mut parser = Watchdog::default();
        let cases = [
            ("parley_file_list path=.\n", "list_dir"),
            ("parley_file_read path=a\n", "read_file"),
            ("parley_file_search query=x\n", "search_files"),
            ("parley_file_create path=a <<<\nx\n>>>\n", "create_file"),
            ("parley_file_edit path=a old_text=x <<<\ny\n>>>\n", "edit_file"),
            ("parley_file_move from_path=a to_path=b\n", "move_entry"),
            ("parley_file_delete path=a\n", "delete_entry"),
            ("parley_mkdir path=dir\n", "create_dir"),
        ];
        for (input, expected) in cases {
            let command = parser.feed(input).remove(0);
            assert_eq!(workspace_call(&command).unwrap().0, expected);
        }
    }

    #[test]
    fn command_mapping_requires_expected_fields_and_body() {
        let mut parser = Watchdog::default();
        for line in ["parley_file_create path=x\n", "parley_file_edit path=x <<<\nnew\n>>>\n", "parley_file_list path=. recursive=maybe\n", "parley_file_read path=x limit=-1\n", "parley_file_search path=.\n", "parley_file_move from_path=x\n", "parley_file_delete path=x <<<\nbody\n>>>\n"] {
            let command = parser.feed(line).remove(0);
            assert!(workspace_call(&command).is_err(), "{line}");
        }
    }

    #[test]
    fn maps_workspace_commands_and_rejects_extra_arguments() {
        let mut parser = Watchdog::default();
        let commands = parser.feed("parley_file_create path=\"hello world.txt\" <<<\nhello\n>>>\nparley_file_list path=. recursive=true\n");
        let (tool, args) = workspace_call(&commands[0]).unwrap();
        assert_eq!(tool, "create_file");
        assert_eq!(args["path"], "hello world.txt");
        assert_eq!(args["content"], "hello\n");
        let (tool, args) = workspace_call(&commands[1]).unwrap();
        assert_eq!(tool, "list_dir");
        assert_eq!(args["recursive"], true);
        let command = parser.feed("parley_file_read path=x extra=y\n").remove(0);
        assert!(workspace_call(&command).is_err());
    }
}
