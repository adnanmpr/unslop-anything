use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::io::Write;

use crate::detect::helpers::{
    PACKAGE_VERSION, SEVERITY_RANK, SKIP_DIRS, STACK_BY_EXT, STACK_BY_SUFFIX, VERSION, blank_comments, blank_literals,
    blank_resource_metadata, blank_template_comments, close_of, comment_stack, has_unexpected_open_angle, line_at, line_starts, skip_file,
    skip_type_arguments, stack_for_file, tag_end, test_dir, test_file, test_file_native,
};
use crate::detect::rules::{Ctx, RULES, Rule};
use crate::js::json::{self, Obj, Value};
use crate::js::{self, M, Re, S, fs as jfs, path, s, throw, w};
use crate::re;

#[derive(Clone, Debug)]
pub enum IgnorePath {
    Anchor { anchor: S, real_anchor: S },
    Segments { segments: Vec<IgnoreSegment> },
}

#[derive(Clone)]
pub enum IgnoreSegment {
    Any,
    Name(S),
    Pattern(Re),
}

impl std::fmt::Debug for IgnoreSegment {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            IgnoreSegment::Any => write!(f, "**"),
            IgnoreSegment::Name(n) => write!(f, "{}", js::lossy(n)),
            IgnoreSegment::Pattern(r) => write!(f, "/{}/", js::lossy(r.source())),
        }
    }
}

#[derive(Clone, Debug)]
pub struct Config {
    pub ignore_rules: Vec<S>,
    pub ignore_paths: Vec<IgnorePath>,
    pub dir: S,
}

#[derive(Clone, Debug, Default)]
pub struct WalkOpts {
    pub include_tests: bool,
}

#[derive(Clone, Debug, Default)]
pub struct ScanOpts {
    pub include_tests: bool,
    pub ignore_rules: Vec<S>,
    pub platform: Option<String>,
}

#[derive(Clone, Debug, Default)]
pub struct SourceOpts {
    pub stack: Option<String>,
    pub ignore_rules: Vec<S>,
    pub kind: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Finding {
    pub rule: &'static str,
    pub family: &'static str,
    pub severity: &'static str,
    pub file: S,
    pub line: i64,
    pub snippet: S,
    pub message: &'static str,
    pub fix: &'static str,
}

#[derive(Clone, Debug)]
pub struct ScanResult {
    pub version: i64,
    pub files_scanned: i64,
    pub unreadable: Vec<S>,
    pub skipped: Vec<S>,
    pub findings: Vec<Finding>,
    pub message: Option<S>,
}

pub fn unknown_rule_ids(ids: &[S]) -> Vec<S> {
    ids.iter().filter(|id| !RULES.iter().any(|r| js::eq(id, r.id))).cloned().collect()
}

pub const MAX_FILE_CHARS: usize = 1_000_000;

pub fn strip_bom(text: &[u16]) -> &[u16] {
    if text.first() == Some(&0xfeff) { &text[1..] } else { text }
}

fn severity_rank(severity: &str) -> i64 {
    SEVERITY_RANK.iter().find(|(k, _)| *k == severity).map_or(0, |(_, v)| *v)
}

pub fn real_path(p: &[u16]) -> S {
    match jfs::realpath(&path::to_os(p)) {
        Ok(r) => path::from_os(&r),
        Err(_) => p.to_vec(),
    }
}

pub fn relative_within(dir: &[u16], file: &[u16]) -> Option<S> {
    let rel = path::relative(dir, file);
    if js::eq(&rel, "..") || js::starts_with(&rel, w!("../")) || path::is_absolute(&rel) {
        None
    } else {
        Some(rel)
    }
}

pub fn compile_ignore_path(entry: &[u16], base: &[u16]) -> Option<IgnorePath> {
    let normal = js::replace(entry, &mut re!(r"\\", "g"), w!("/"));
    let segments: Vec<S> = js::split(&normal, w!("/"))
        .into_iter()
        .filter(|seg| !seg.is_empty() && !js::eq(seg, "."))
        .collect();
    if path::is_absolute(entry) || segments.iter().any(|seg| js::eq(seg, "..")) {
        let anchor = path::resolve(&[base, entry]);
        let real_anchor = real_path(&anchor);
        return Some(IgnorePath::Anchor { anchor, real_anchor });
    }
    if segments.is_empty() {
        return None;
    }
    Some(IgnorePath::Segments {
        segments: segments
            .into_iter()
            .map(|seg| {
                if js::eq(&seg, "**") {
                    IgnoreSegment::Any
                } else if re!(r"[*?]").test(&seg) {
                    let escaped = js::replace(&seg, &mut re!(r"[.+^${}()|[\]\\]", "g"), w!("\\$&"));
                    let star = js::replace(&escaped, &mut re!(r"\*", "g"), w!("[^/]*"));
                    let q = js::replace(&star, &mut re!(r"\?", "g"), w!("[^/]"));
                    IgnoreSegment::Pattern(Re::new(&js::cat(&[w!("^"), &q, w!("$")]), ""))
                } else {
                    IgnoreSegment::Name(seg)
                }
            })
            .collect(),
    })
}

pub fn segments_match(pattern: &[IgnoreSegment], segments: &[S], p: usize, s_: usize) -> bool {
    if p == pattern.len() {
        return true;
    }
    if let IgnoreSegment::Any = pattern[p] {
        for k in s_..=segments.len() {
            if segments_match(pattern, segments, p + 1, k) {
                return true;
            }
        }
        return false;
    }
    if s_ == segments.len() {
        return false;
    }
    let ok = match &pattern[p] {
        IgnoreSegment::Name(want) => segments[s_] == *want,
        IgnoreSegment::Pattern(want) => want.clone().test(&segments[s_]),
        IgnoreSegment::Any => false,
    };
    ok && segments_match(pattern, segments, p + 1, s_ + 1)
}

pub fn ignored_path(file: &[u16], config: &Config, real: Option<&[u16]>) -> bool {
    let real = real.unwrap_or(file);
    let rel = relative_within(&config.dir, file);
    let base = rel.as_deref().unwrap_or(file);
    let segments: Vec<S> = js::split_re(base, &re!(r"[\\/]"))
        .into_iter()
        .filter(|seg| !seg.is_empty())
        .collect();
    config.ignore_paths.iter().any(|p| match p {
        IgnorePath::Anchor { anchor, real_anchor } => {
            relative_within(anchor, file).is_some() || relative_within(real_anchor, real).is_some()
        }
        IgnorePath::Segments { segments: pattern } => (0..segments.len()).any(|i| segments_match(pattern, &segments, 0, i)),
    })
}

fn read_error_message(e: &std::io::Error, file: &std::path::Path) -> String {
    if jfs::code(e) == "EISDIR" {
        "EISDIR: illegal operation on a directory, read".to_string()
    } else {
        jfs::message(e, "open", file, None)
    }
}

pub fn load_config(root: &[u16]) -> Config {
    let mut candidates: Vec<S> = Vec::new();
    let mut dir = path::resolve(&[root]);
    loop {
        candidates.push(path::join(&[&dir, w!(".unslop-anything"), w!("config.json")]));
        candidates.push(path::join(&[&dir, w!(".unslopovich"), w!("config.json")]));
        let up = path::dirname(&dir);
        if up == dir {
            break;
        }
        dir = up;
    }
    let cwd = path::cwd();
    candidates.push(path::join(&[&cwd, w!(".unslop-anything"), w!("config.json")]));
    candidates.push(path::join(&[&cwd, w!(".unslopovich"), w!("config.json")]));
    for file in &candidates {
        let os = path::to_os(file);
        let shown = js::lossy(file);
        let source = match jfs::read_u16(&os) {
            Ok(t) => t,
            Err(e) => {
                let code = jfs::code(&e);
                if code == "ENOENT" || code == "ENOTDIR" {
                    continue;
                }
                throw(format!("Could not read config {shown}: {}", read_error_message(&e, &os)));
            }
        };
        let raw = match json::parse(strip_bom(&source)) {
            Ok(v) => v,
            Err(m) => throw(format!("Could not parse config {shown}: {m}")),
        };
        let Value::Obj(obj) = &raw else {
            throw(format!("Config {shown}: expected a JSON object with ignoreRules and ignorePaths."));
        };
        let bad_key = obj
            .keys()
            .into_iter()
            .find(|k| !["ignoreRules", "ignorePaths", "$schema"].iter().any(|a| js::eq(k, a)));
        if let Some(k) = bad_key {
            throw(format!(
                "Config {shown}: unknown key {}. Use ignoreRules and ignorePaths.",
                js::lossy(&json::quote_str(&k))
            ));
        }
        let list = |key: &str| -> Option<Vec<Value>> {
            match obj.get(key) {
                None | Some(Value::Null) | Some(Value::Undefined) => Some(Vec::new()),
                Some(Value::Arr(a)) => Some(a.clone()),
                Some(_) => None,
            }
        };
        let strings = |v: Option<Vec<Value>>| -> Option<Vec<S>> {
            v?.into_iter()
                .map(|x| match x {
                    Value::Str(t) => Some(t),
                    _ => None,
                })
                .collect()
        };
        let Some(ignore_rules) = strings(list("ignoreRules")) else {
            throw(format!("Config {shown}: ignoreRules must be a list of rule ids."));
        };
        let Some(ignore_paths) = strings(list("ignorePaths")) else {
            throw(format!("Config {shown}: ignorePaths must be a list of paths."));
        };
        let unknown = unknown_rule_ids(&ignore_rules);
        if !unknown.is_empty() {
            let names: Vec<String> = unknown.iter().map(|u| js::lossy(u)).collect();
            throw(format!("Config {shown}: Unknown rule: {}. See --list-rules.", names.join(", ")));
        }
        let dir = path::dirname(&path::dirname(file));
        let compiled: Vec<Option<IgnorePath>> = ignore_paths.iter().map(|p| compile_ignore_path(p, &dir)).collect();
        if let Some(bad) = compiled.iter().position(Option::is_none) {
            throw(format!(
                "Config {shown}: ignorePaths entry {} does not name a path.",
                js::lossy(&json::quote_str(&ignore_paths[bad]))
            ));
        }
        return Config {
            ignore_rules,
            ignore_paths: compiled.into_iter().flatten().collect(),
            dir,
        };
    }
    Config {
        ignore_rules: Vec::new(),
        ignore_paths: Vec::new(),
        dir: path::cwd(),
    }
}

fn spread_keys(v: &Value, out: &mut Vec<S>) {
    match v {
        Value::Obj(o) => out.extend(o.keys()),
        Value::Arr(a) => out.extend((0..a.len()).map(|i| js::int(i as i64))),
        Value::Str(t) => out.extend((0..t.len()).map(|i| js::int(i as i64))),
        _ => {}
    }
}

pub fn project_kind(dir: &[u16], kind_cache: &mut HashMap<S, &'static str>) -> &'static str {
    if let Some(k) = kind_cache.get(dir) {
        return k;
    }
    let mut kind = "unknown";
    let pkg = jfs::read_u16(&path::to_os(&path::join(&[dir, w!("package.json")]))).ok();
    if let Some(pkg) = pkg {
        let deps: Vec<S> = match json::parse(strip_bom(&pkg)) {
            Ok(Value::Null) | Err(_) => Vec::new(),
            Ok(j) => {
                let mut keys = Vec::new();
                spread_keys(j.get("dependencies"), &mut keys);
                spread_keys(j.get("devDependencies"), &mut keys);
                spread_keys(j.get("peerDependencies"), &mut keys);
                keys
            }
        };
        let has = |r: Re| deps.iter().any(|d| r.is_match(d));
        let mobile = has(re!(
            r"^(?:react-native(?:-|$)|expo(?:-|$)|@capacitor\/|@ionic\/|nativescript|@nativescript\/)"
        ));
        let universal = has(re!(r"^(?:react-native-web|@expo\/metro-runtime)$"));
        let web = has(re!(
            r"^(?:react-dom|next|vue|nuxt|svelte|@sveltejs\/kit|astro|@angular\/core|solid-js|@remix-run\/.+|vite|preact|gatsby)$"
        ));
        kind = if mobile {
            if universal { "universal" } else { "mobile" }
        } else if web {
            "web"
        } else {
            "unknown"
        };
    }
    let up = path::dirname(dir);
    if kind == "unknown" && up != dir {
        kind = project_kind(&up, kind_cache);
    }
    kind_cache.insert(dir.to_vec(), kind);
    kind
}

pub fn walk(target: &[u16], opts: &WalkOpts, out: &mut Vec<S>, unreadable_dirs: &mut Vec<S>) {
    let os = path::to_os(target);
    let Ok(stat) = std::fs::metadata(&os) else {
        throw(format!("Cannot read {}", js::lossy(target)));
    };
    if stat.is_file() {
        if stack_for_file(target).is_some() {
            out.push(target.to_vec());
        }
        return;
    }
    let Ok(entries) = jfs::read_dir_sorted(&os) else {
        unreadable_dirs.push(target.to_vec());
        return;
    };
    for entry in entries {
        let name = s(&entry.file_name().to_string_lossy());
        let full = path::join(&[target, &name]);
        let Ok(ft) = entry.file_type() else { continue };
        if ft.is_dir() {
            if SKIP_DIRS.iter().any(|d| js::eq(&name, d)) || js::starts_with(&name, w!(".")) {
                continue;
            }
            if !opts.include_tests && test_dir().test(&name) {
                continue;
            }
            walk(&full, opts, out, unreadable_dirs);
        } else if ft.is_file() {
            if stack_for_file(&name).is_none() {
                continue;
            }
            if !opts.include_tests && (test_file().test(&name) || test_file_native().test(&name)) {
                continue;
            }
            if skip_file().test(&name) {
                continue;
            }
            out.push(full);
        }
    }
}

fn ignore_directive_re() -> Re {
    re!(r"(?:unslop-anything|unslopovich)-ignore(?:\s+([A-Za-z](?:[\w-]*\w)?(?:(?:\s*,\s*|\s+)[A-Za-z](?:[\w-]*\w)?)*))?")
}

fn own_comment_only_line_re() -> Re {
    re!(
        r"^\s*(?:\/\/.*|\/\*.*\*\/|\{\s*\/\*.*\*\/\s*\}|\{\{--.*--\}\}|\{\{!.*\}\}|\{#.*#\}|<%#.*%>|\{%-?\s*comment\s*-?%\}.*\{%-?\s*endcomment\s*-?%\}|\{%-?\s*#.*%\}|\*.*|<!--.*-->|#.*)\s*$"
    )
}

fn opening_tag_line_re() -> Re {
    re!(r"^\s*<([A-Za-z][\w:.-]*)(?=[\s/<>]|$)")
}

fn inside_template_comment(before: &[u16], opener: &[u16], closer: &[u16]) -> bool {
    let open_at = js::last_index_of(before, opener);
    open_at != -1 && !js::includes(js::sub_from(before, open_at + opener.len() as i64), closer)
}

pub fn line_matches_ignore_directive(line_text: Option<&[u16]>, rule_id: &str) -> bool {
    let Some(line_text) = line_text else { return false };
    if line_text.is_empty() {
        return false;
    }
    let Some(m) = ignore_directive_re().exec(line_text) else {
        return false;
    };
    if let Some(ids) = m.g(1).filter(|g| !g.is_empty()) {
        return js::split_re(ids, &re!(r"\s*,\s*|\s+")).iter().any(|id| js::eq(id, rule_id));
    }
    let rest = js::sub_from(line_text, (m.index + m.len()) as i64);
    if re!(r"^\s*(?:$|-->|\*\/|--?(?=\s|$)|:)").test(rest) {
        return true;
    }
    let before = js::sub(line_text, 0, m.idx());
    if re!(r"^\s*(?:--}}|}})").test(rest)
        && (inside_template_comment(before, w!("{{!"), w!("}}"))
            || inside_template_comment(before, w!("{{!--"), w!("--}}"))
            || inside_template_comment(before, w!("{{--"), w!("--}}")))
    {
        return true;
    }
    if re!(r"^\s*#\}").test(rest) && inside_template_comment(before, w!("{#"), w!("#}")) {
        return true;
    }
    if re!(r"^\s*%>").test(rest) && inside_template_comment(before, w!("<%#"), w!("%>")) {
        return true;
    }
    let liquid_tag = js::sub_from(before, js::last_index_of(before, w!("{%")));
    if re!(r"^\s*\{%-?\s*endcomment\s*-?%\}").test(rest) && re!(r"^\{%-?\s*comment\s*-?%\}").test(liquid_tag) {
        return true;
    }
    if re!(r"^\s*-?%\}").test(rest) && re!(r"^\{%-?\s*#").test(liquid_tag) && !js::includes(liquid_tag, w!("%}")) {
        return true;
    }
    false
}

#[derive(Clone, Debug)]
pub struct TagRange {
    pub start: i64,
    pub end: i64,
    pub comment_line: S,
}

pub fn collect_ignored_tag_ranges(code: &[u16], lines: &[S], starts: &[i64]) -> Vec<TagRange> {
    let mut ranges = Vec::new();
    for i in 1..lines.len() {
        let comment_line = &lines[i - 1];
        if !own_comment_only_line_re().test(comment_line) || !ignore_directive_re().test(comment_line) {
            continue;
        }
        let code_line = js::slice(code, starts[i], starts[i] + lines[i].len() as i64);
        let Some(tag_match) = opening_tag_line_re().exec(&code_line) else {
            continue;
        };
        let open_idx = starts[i] + js::index_of(tag_match.s(), w!("<"));
        let after_name = starts[i] + tag_match.len() as i64;
        let after_type_args = skip_type_arguments(code, after_name);
        if after_type_args == -1 || (after_type_args > after_name && !re!(r"^[\s/>]").test(js::sub_from(code, after_type_args))) {
            continue;
        }
        let mut expressions: Vec<(i64, i64)> = Vec::new();
        let mut on = |open: i64, close: i64| expressions.push((open, close));
        let close_idx = tag_end(code, after_type_args, Some(&mut on));
        if close_idx != -1 && !has_unexpected_open_angle(code, after_type_args, close_idx, &expressions) {
            ranges.push(TagRange {
                start: open_idx,
                end: close_idx,
                comment_line: comment_line.clone(),
            });
        }
    }
    ranges
}

pub fn ignored_by_comment(lines: &[S], line: i64, rule_id: &str, index: i64, tag_ranges: Option<&[TagRange]>) -> bool {
    let at = |n: i64| -> Option<&[u16]> { if n < 0 { None } else { lines.get(n as usize).map(|l| l.as_slice()) } };
    if line_matches_ignore_directive(at(line - 1), rule_id) {
        return true;
    }
    let previous = at(line - 2);
    if own_comment_only_line_re().test(previous.unwrap_or_default()) && line_matches_ignore_directive(previous, rule_id) {
        return true;
    }
    if index >= 0
        && let Some(ranges) = tag_ranges
    {
        for range in ranges {
            if index >= range.start && index < range.end && line_matches_ignore_directive(Some(&range.comment_line), rule_id) {
                return true;
            }
        }
    }
    false
}

pub fn clip_snippet(text: &[u16]) -> S {
    let head = js::slice(text, 0, 120);
    if text.len() > 120 && re!(r"[\ud800-\udbff]$").test(&head) {
        js::slice(&head, 0, -1)
    } else {
        head
    }
}

fn rule_applies(rule: &Rule, stack: &str, kind: &str, ignore: &HashSet<S>) -> bool {
    if ignore.contains(&s(rule.id)) {
        return false;
    }
    if let Some(stacks) = rule.stacks
        && !stacks.contains(&stack)
    {
        return false;
    }
    if let Some(platforms) = rule.platforms
        && kind != "unknown"
        && !platforms.contains(&kind)
    {
        return false;
    }
    true
}

pub fn scan_source(text: &[u16], file: &[u16], options: &SourceOpts) -> Vec<Finding> {
    let stack: &str = match options.stack.as_deref().filter(|s| !s.is_empty()) {
        Some(st) => st,
        None => match stack_for_file(file) {
            Some(st) => st,
            None => return Vec::new(),
        },
    };
    let mut code = blank_comments(&blank_template_comments(text, file), comment_stack(file, stack), Some(file));
    if stack == "xml" {
        code = js::replace_fn(&code, &mut re!(r#"(\s)tools:[\w-]+\s*=\s*(?:"[^"]*"|'[^']*')"#, "g"), |m: &M| {
            js::replace(m.s(), &mut re!(r"[^\n]", "g"), w!(" "))
        });
    }
    if stack == "localized" {
        code = blank_resource_metadata(&code);
    }
    if stack == "xml"
        && !re!(r"<(?:LinearLayout|ConstraintLayout|TextView|FrameLayout|RelativeLayout|MaterialCardView|CardView|manifest|application|shape|gradient|resources|androidx\.|android\.support\.|com\.google\.android\.material\.)").test(text)
        && !re!(r#"xmlns:android\s*=\s*["']http:\/\/schemas\.android\.com\/apk\/res\/android["']"#).test(&code)
    {
        return Vec::new();
    }
    let _pin = js::pin(&code);
    let starts = line_starts(text);
    let lines = js::split(text, w!("\n"));
    let ignore: HashSet<S> = options.ignore_rules.iter().cloned().collect();
    let kind = options.kind.as_deref().filter(|k| !k.is_empty()).unwrap_or("unknown");
    let tag_ranges: RefCell<Option<Option<Vec<TagRange>>>> = RefCell::new(None);
    let get_tag_ranges = || {
        if tag_ranges.borrow().is_none() {
            let made = if ignore_directive_re().test(text) {
                Some(collect_ignored_tag_ranges(&code, &lines, &starts))
            } else {
                None
            };
            *tag_ranges.borrow_mut() = Some(made);
        }
    };
    let mut findings = Vec::new();
    for rule in RULES.iter() {
        if !rule_applies(rule, stack, kind, &ignore) {
            continue;
        }
        let mut seen: HashSet<i64> = HashSet::new();
        let ctx = Ctx { code: &code, stack, file };
        for index in (rule.find)(&ctx) {
            let line = line_at(&starts, index);
            if seen.contains(&line) {
                continue;
            }
            get_tag_ranges();
            let ranges = tag_ranges.borrow();
            let r = ranges.as_ref().and_then(|o| o.as_deref());
            if ignored_by_comment(&lines, line, rule.id, index, r) {
                continue;
            }
            seen.insert(line);
            let line_text = usize::try_from(line - 1)
                .ok()
                .and_then(|i| lines.get(i))
                .unwrap_or_else(|| throw("Cannot read properties of undefined (reading 'trim')"));
            findings.push(Finding {
                rule: rule.id,
                family: rule.family,
                severity: rule.severity,
                file: file.to_vec(),
                line,
                snippet: clip_snippet(js::trim(line_text)),
                message: rule.message,
                fix: rule.fix,
            });
        }
    }
    findings
}

fn css_space() -> Re {
    re!(r"^[ \t\n\r\f]+|[ \t\n\r\f]+$", "g")
}

struct Block {
    prelude: S,
    open: i64,
    close: i64,
}

fn top_level_blocks(code: &[u16], from: i64, to: i64) -> Vec<Block> {
    let mut blocks = Vec::new();
    let mut start = from;
    let mut i = from;
    while i < to {
        if js::is(code, i, '}') || js::is(code, i, ';') {
            start = i + 1;
        } else if js::is(code, i, '{') {
            let close = close_of(code, i);
            blocks.push(Block {
                prelude: js::slice(code, start, i),
                open: i,
                close,
            });
            i = close - 1;
            start = close;
        }
        i += 1;
    }
    blocks
}

pub fn global_reduced_motion_reset(text: &[u16]) -> bool {
    let code = blank_literals(&blank_comments(text, "css", None), "css", false);
    let condition = re!(
        r"^@media[ \t\n\r\f]+(?:(?:only[ \t\n\r\f]+)?(?:all|screen)[ \t\n\r\f]+and[ \t\n\r\f]+)?\([ \t\n\r\f]*prefers-reduced-motion[ \t\n\r\f]*:[ \t\n\r\f]*reduce[ \t\n\r\f]*\)$",
        "i"
    );
    for media in top_level_blocks(&code, 0, code.len() as i64) {
        if !condition.is_match(&js::replace(&media.prelude, &mut css_space(), w!(""))) {
            continue;
        }
        for rule in top_level_blocks(&code, media.open + 1, media.close - 1) {
            let selectors: HashSet<S> = js::split(&rule.prelude, w!(","))
                .iter()
                .map(|selector| {
                    let a = js::replace(selector, &mut css_space(), w!(""));
                    let b = js::replace(&a, &mut re!(r"^\*(?=:)"), w!(""));
                    let c = js::replace(&b, &mut re!(r"^:(?=(?:before|after)$)", "i"), w!("::"));
                    js::to_lower(&c)
                })
                .collect();
            if !selectors.contains(&s("*")) || !selectors.contains(&s("::before")) || !selectors.contains(&s("::after")) {
                continue;
            }
            let body = js::slice(&code, rule.open + 1, rule.close - 1);
            if js::includes(&body, w!("{")) {
                continue;
            }
            let last = js::matches(
                &re!(r"(?<![\w-])animation(-duration)?[ \t\n\r\f]*:([^;]*)!\s*important\b", "i"),
                &body,
            )
            .last();
            let duration = last.as_ref().and_then(|l| {
                l.g(1)?;
                re!(r"^[ \t\n\r\f]*(\d*\.?\d+)(ms|s)[ \t\n\r\f]*$", "i").exec(l.g(2).unwrap_or_default())
            });
            let Some(duration) = duration else { continue };
            let unit = js::to_lower(duration.g(2).unwrap_or_default());
            let ms = js::to_number(duration.g(1).unwrap_or_default()) * if js::eq(&unit, "s") { 1000.0 } else { 1.0 };
            if ms > 1.0 {
                continue;
            }
            if ms == 0.0 {
                return true;
            }
            let count = js::matches(
                &re!(r"(?<![\w-])animation-iteration-count[ \t\n\r\f]*:([^;]*)!\s*important\b", "i"),
                &body,
            )
            .last();
            if let Some(c) = count
                && re!(r"^[ \t\n\r\f]*1[ \t\n\r\f]*$").test(c.g(1).unwrap_or(w!("undefined")))
            {
                return true;
            }
        }
    }
    false
}

pub fn scan(targets: &[S], opts: &ScanOpts) -> ScanResult {
    let mut findings: Vec<Finding> = Vec::new();
    let mut unreadable: Vec<S> = Vec::new();
    let mut skipped: Vec<S> = Vec::new();
    let mut kind_cache: HashMap<S, &'static str> = HashMap::new();
    let mut counted: HashSet<S> = HashSet::new();
    let mut reported: HashSet<(S, &'static str, i64, &'static str)> = HashSet::new();
    let cwd = path::cwd();
    let real_cwd = real_path(&cwd);
    let display = |file: &[u16], real: &[u16]| -> S {
        let d = relative_within(&cwd, file)
            .or_else(|| relative_within(&real_cwd, real))
            .unwrap_or_else(|| path::relative(&cwd, file));
        if d.is_empty() { file.to_vec() } else { d }
    };
    let mut files_scanned: i64 = 0;
    for target in targets {
        let root = path::resolve(&[target]);
        let real_root = real_path(&root);
        let resolved = |file: &[u16]| js::cat(&[&real_root, js::sub_from(file, root.len() as i64)]);
        let is_directory = match std::fs::metadata(path::to_os(&root)) {
            Ok(m) => m.is_dir(),
            Err(_) => throw(format!("Cannot read {}", js::lossy(target))),
        };
        let config = load_config(&if is_directory { root.clone() } else { path::dirname(&root) });
        let mut ignore_rules: Vec<S> = config.ignore_rules.clone();
        ignore_rules.extend(opts.ignore_rules.iter().cloned());
        let mut unreadable_dirs = Vec::new();
        let mut all = Vec::new();
        walk(
            &root,
            &WalkOpts {
                include_tests: opts.include_tests,
            },
            &mut all,
            &mut unreadable_dirs,
        );
        let files: Vec<S> = all
            .into_iter()
            .filter(|file| !ignored_path(file, &config, Some(&resolved(file))))
            .collect();
        if !ignore_rules.iter().any(|r| js::eq(r, "reduced-motion"))
            && files.iter().any(|file| {
                if stack_for_file(file) != Some("css") {
                    return false;
                }
                match jfs::read_u16(&path::to_os(file)) {
                    Ok(text) => text.len() <= MAX_FILE_CHARS && global_reduced_motion_reset(&text),
                    Err(_) => false,
                }
            })
        {
            ignore_rules.push(s("reduced-motion"));
        }
        for file in &files {
            let real = resolved(file);
            let rel = display(file, &real);
            let text = match jfs::read_u16(&path::to_os(file)) {
                Ok(t) => t,
                Err(_) => {
                    if !unreadable.contains(&rel) {
                        unreadable.push(rel);
                    }
                    continue;
                }
            };
            if text.len() > MAX_FILE_CHARS {
                if !skipped.contains(&rel) {
                    skipped.push(rel);
                }
                continue;
            }
            if !counted.contains(&rel) {
                counted.insert(rel.clone());
                files_scanned += 1;
            }
            let mut kind: &str = match &opts.platform {
                Some(p) if !p.is_empty() => p,
                _ => project_kind(&path::dirname(file), &mut kind_cache),
            };
            if opts.platform.as_deref().is_none_or(str::is_empty)
                && kind == "web"
                && matches!(stack_for_file(file), Some("swift" | "kotlin" | "dart" | "xml"))
            {
                kind = "unknown";
            }
            let source_opts = SourceOpts {
                stack: None,
                ignore_rules: ignore_rules.clone(),
                kind: Some(kind.to_string()),
            };
            for finding in scan_source(&text, &rel, &source_opts) {
                let key = (finding.file.clone(), finding.rule, finding.line, finding.message);
                if reported.contains(&key) {
                    continue;
                }
                reported.insert(key);
                findings.push(finding);
            }
        }
        for dir in &unreadable_dirs {
            let rel = display(dir, &resolved(dir));
            if !unreadable.contains(&rel) {
                unreadable.push(rel);
            }
        }
    }
    findings.sort_by(|a, b| {
        severity_rank(a.severity)
            .cmp(&severity_rank(b.severity))
            .then_with(|| a.file.cmp(&b.file))
            .then_with(|| a.line.cmp(&b.line))
    });
    let where_ = if targets.is_empty() {
        ".".to_string()
    } else {
        targets.iter().map(|t| js::lossy(t)).collect::<Vec<_>>().join(", ")
    };
    let message = if files_scanned == 0 {
        Some(s(&if !skipped.is_empty() {
            format!(
                "No source files under {where_} could be scanned: {}. The scan checked nothing.",
                skipped_text(&skipped)
            )
        } else {
            let exts: Vec<&str> = STACK_BY_EXT.iter().chain(STACK_BY_SUFFIX.iter()).map(|(k, _)| *k).collect();
            format!(
                "No supported source files under {where_} ({}). The scan checked nothing.",
                exts.join(", ")
            )
        }))
    } else {
        None
    };
    ScanResult {
        version: VERSION,
        files_scanned,
        unreadable,
        skipped,
        findings,
        message,
    }
}

const MAX_FILE_CHARS_TEXT: &str = "1,000,000";

fn skipped_text(skipped: &[S]) -> String {
    let names: Vec<String> = skipped.iter().map(|f| js::lossy(f)).collect();
    if skipped.len() == 1 {
        format!("1 file over {MAX_FILE_CHARS_TEXT} characters was skipped ({})", names[0])
    } else {
        format!(
            "{} files over {MAX_FILE_CHARS_TEXT} characters were skipped ({})",
            skipped.len(),
            names.join(", ")
        )
    }
}

fn counted(n: usize, noun: &str) -> String {
    if n == 1 { format!("{n} {noun}") } else { format!("{n} {noun}s") }
}

fn pad_end(text: &str, width: usize) -> String {
    let len = text.encode_utf16().count();
    if len >= width {
        text.to_string()
    } else {
        format!("{text}{}", " ".repeat(width - len))
    }
}

pub fn rule_id_width() -> usize {
    RULES.iter().map(|r| r.id.len()).max().unwrap_or(0)
}

pub fn format_text(result: &ScanResult) -> String {
    let findings = &result.findings;
    let files_scanned = result.files_scanned as usize;
    let mut out: Vec<String> = Vec::new();
    if findings.is_empty() {
        match (&result.message, files_scanned) {
            (Some(m), 0) => out.push(js::lossy(m)),
            _ => out.push(format!(
                "Dr. Unslopovich found nothing in {}. Suspicious, but fine.",
                counted(files_scanned, "file")
            )),
        }
    } else {
        let count = |sev: &str| findings.iter().filter(|f| f.severity == sev).count();
        let files: HashSet<&S> = findings.iter().map(|f| &f.file).collect();
        let parts: Vec<String> = ["critical", "noticeable", "minor"]
            .iter()
            .filter(|sev| count(sev) > 0)
            .map(|sev| format!("{} {sev}", count(sev)))
            .collect();
        out.push(format!(
            "{} in {} of {} ({})",
            counted(findings.len(), "finding"),
            files.len(),
            counted(files_scanned, "file"),
            parts.join(", ")
        ));
        let mut sorted: Vec<&Finding> = findings.iter().collect();
        sorted.sort_by(|a, b| a.file.cmp(&b.file).then_with(|| a.line.cmp(&b.line)));
        let mut longest: HashMap<&S, usize> = HashMap::new();
        for f in &sorted {
            let w = f.line.to_string().len();
            let e = longest.entry(&f.file).or_insert(0);
            *e = (*e).max(w);
        }
        let mut current: Option<&S> = None;
        let width = rule_id_width();
        for f in &sorted {
            if current != Some(&f.file) {
                current = Some(&f.file);
                out.push(String::new());
            }
            let file = js::lossy(&f.file);
            let where_ = format!("{file}:{}", f.line);
            let where_ = pad_end(&where_, f.file.len() + 1 + longest[&f.file]);
            out.push(format!(
                "{where_}  {}  {}  {}",
                pad_end(f.severity, 10),
                pad_end(f.rule, width),
                f.message
            ));
        }
        out.push(String::new());
        out.push("Fixes: npx unslop-anything detect --list-rules".to_string());
    }
    if !result.skipped.is_empty() && files_scanned > 0 {
        let names: Vec<String> = result.skipped.iter().map(|f| js::lossy(f)).collect();
        out.push(format!(
            "Skipped {} over {MAX_FILE_CHARS_TEXT} characters: {}",
            counted(result.skipped.len(), "file"),
            names.join(", ")
        ));
    }
    out.push("Static checks only. Nothing was run, profiled, or tapped. A clean scan is not a clean bill of health.".to_string());
    out.join("\n")
}

fn show_list(v: Option<&[&str]>) -> String {
    match v {
        Some(items) => items.join(", "),
        None => "all".to_string(),
    }
}

pub fn list_rules() -> String {
    let width = rule_id_width();
    let indent = " ".repeat(width + 2);
    RULES
        .iter()
        .map(|r| {
            format!(
                "{}  {}  {}  {}\n{indent}Fix: {}\n{indent}Stacks: {} | Platforms: {}",
                pad_end(r.id, width),
                pad_end(r.severity, 10),
                pad_end(r.family, 15),
                r.message,
                r.fix,
                show_list(r.stacks),
                show_list(r.platforms)
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn str_list(v: Option<&[&str]>) -> Value {
    match v {
        Some(items) => Value::Arr(items.iter().map(|x| Value::str(x)).collect()),
        None => Value::str("all"),
    }
}

pub fn list_rules_json() -> String {
    let arr = RULES
        .iter()
        .map(|r| {
            let mut o = Obj::new();
            o.set("id", Value::str(r.id));
            o.set("severity", Value::str(r.severity));
            o.set("family", Value::str(r.family));
            o.set("message", Value::str(r.message));
            o.set("fix", Value::str(r.fix));
            o.set("stacks", str_list(r.stacks));
            o.set("platforms", str_list(r.platforms));
            Value::Obj(o)
        })
        .collect();
    js::lossy(&json::stringify(&Value::Arr(arr), 2).unwrap_or_default())
}

fn finding_value(f: &Finding) -> Value {
    let mut o = Obj::new();
    o.set("rule", Value::str(f.rule));
    o.set("family", Value::str(f.family));
    o.set("severity", Value::str(f.severity));
    o.set("file", Value::Str(f.file.clone()));
    o.set("line", Value::Num(f.line as f64));
    o.set("snippet", Value::Str(f.snippet.clone()));
    o.set("message", Value::str(f.message));
    o.set("fix", Value::str(f.fix));
    Value::Obj(o)
}

pub fn result_value(r: &ScanResult) -> Value {
    let mut o = Obj::new();
    o.set("version", Value::Num(r.version as f64));
    o.set("filesScanned", Value::Num(r.files_scanned as f64));
    o.set("unreadable", Value::Arr(r.unreadable.iter().cloned().map(Value::Str).collect()));
    o.set("skipped", Value::Arr(r.skipped.iter().cloned().map(Value::Str).collect()));
    o.set("findings", Value::Arr(r.findings.iter().map(finding_value).collect()));
    if let Some(m) = &r.message {
        o.set("message", Value::Str(m.clone()));
    }
    Value::Obj(o)
}

pub fn finding_values(findings: &[Finding]) -> Value {
    Value::Arr(findings.iter().map(finding_value).collect())
}

fn sarif_level(severity: &str) -> &'static str {
    match severity {
        "critical" => "error",
        "noticeable" => "warning",
        _ => "note",
    }
}

fn encode_uri_component(text: &[u16]) -> S {
    let mut out = String::new();
    for r in char::decode_utf16(text.iter().copied()) {
        let c = r.unwrap_or_else(|_| throw("URI malformed"));
        if c.is_ascii_alphanumeric() || "-_.!~*'()".contains(c) {
            out.push(c);
        } else {
            let mut buf = [0u8; 4];
            for b in c.encode_utf8(&mut buf).bytes() {
                out.push_str(&format!("%{b:02X}"));
            }
        }
    }
    s(&out)
}

fn path_to_file_url(file: &[u16]) -> S {
    let resolved = path::resolve(&[file]);
    let keep_slash = file.last() == Some(&u16::from(b'/')) && resolved.last() != Some(&u16::from(b'/'));
    let mut p = js::lossy(&resolved);
    if keep_slash {
        p.push('/');
    }
    let mut out = String::from("file://");
    for c in p.chars() {
        match c {
            '%' => out.push_str("%25"),
            '\\' => out.push_str("%5C"),
            '\n' => out.push_str("%0A"),
            '\r' => out.push_str("%0D"),
            '\t' => out.push_str("%09"),
            c if (c as u32) < 0x20 || c as u32 == 0x7f || " \"#<>?`{}".contains(c) || !c.is_ascii() => {
                let mut buf = [0u8; 4];
                for b in c.encode_utf8(&mut buf).bytes() {
                    out.push_str(&format!("%{b:02X}"));
                }
            }
            c => out.push(c),
        }
    }
    s(&out)
}

fn sarif_uri(file: &[u16]) -> S {
    if path::is_absolute(file) {
        return path_to_file_url(file);
    }
    let parts: Vec<S> = js::split(file, w!("/")).iter().map(|p| encode_uri_component(p)).collect();
    js::join(&parts, w!("/"))
}

fn obj(pairs: Vec<(&str, Value)>) -> Value {
    let mut o = Obj::new();
    for (k, v) in pairs {
        o.set(k, v);
    }
    Value::Obj(o)
}

fn location(uri: S) -> Value {
    Value::Arr(vec![obj(vec![(
        "physicalLocation",
        obj(vec![("artifactLocation", obj(vec![("uri", Value::Str(uri))]))]),
    )])])
}

pub fn to_sarif(result: &ScanResult) -> String {
    let mut notifications: Vec<Value> = result
        .unreadable
        .iter()
        .map(|file| {
            obj(vec![
                ("level", Value::str("error")),
                (
                    "message",
                    obj(vec![("text", Value::str("Could not read this file. The scan is incomplete."))]),
                ),
                ("locations", location(sarif_uri(file))),
            ])
        })
        .collect();
    if result.files_scanned == 0 && result.unreadable.is_empty() {
        let text = result.message.clone().map_or(Value::Undefined, Value::Str);
        notifications.push(obj(vec![("level", Value::str("error")), ("message", obj(vec![("text", text)]))]));
    }
    let mut invocation = Obj::new();
    invocation.set("executionSuccessful", Value::Bool(notifications.is_empty()));
    let skipped_notes: Vec<Value> = result
        .skipped
        .iter()
        .map(|file| {
            obj(vec![
                ("level", Value::str("warning")),
                (
                    "message",
                    obj(vec![(
                        "text",
                        Value::str(&format!("Skipped: over {MAX_FILE_CHARS_TEXT} characters.")),
                    )]),
                ),
                ("locations", location(sarif_uri(file))),
            ])
        })
        .collect();
    if !notifications.is_empty() || !skipped_notes.is_empty() {
        let mut all = notifications.clone();
        all.extend(skipped_notes);
        invocation.set("toolExecutionNotifications", Value::Arr(all));
    }
    let rules: Vec<Value> = RULES
        .iter()
        .map(|r| {
            obj(vec![
                ("id", Value::str(r.id)),
                ("shortDescription", obj(vec![("text", Value::str(r.message))])),
                (
                    "fullDescription",
                    obj(vec![("text", Value::str(&format!("{} {}", r.message, r.fix)))]),
                ),
                ("help", obj(vec![("text", Value::str(r.fix))])),
                ("defaultConfiguration", obj(vec![("level", Value::str(sarif_level(r.severity)))])),
                (
                    "properties",
                    obj(vec![("family", Value::str(r.family)), ("severity", Value::str(r.severity))]),
                ),
            ])
        })
        .collect();
    let results: Vec<Value> = result
        .findings
        .iter()
        .map(|f| {
            let index = RULES
                .iter()
                .position(|r| r.id == f.rule)
                .map_or(Value::Undefined, |i| Value::Num(i as f64));
            obj(vec![
                ("ruleId", Value::str(f.rule)),
                ("ruleIndex", index),
                ("level", Value::str(sarif_level(f.severity))),
                ("message", obj(vec![("text", Value::str(f.message))])),
                (
                    "locations",
                    Value::Arr(vec![obj(vec![(
                        "physicalLocation",
                        obj(vec![
                            ("artifactLocation", obj(vec![("uri", Value::Str(sarif_uri(&f.file)))])),
                            (
                                "region",
                                obj(vec![
                                    ("startLine", Value::Num(f.line as f64)),
                                    ("snippet", obj(vec![("text", Value::Str(f.snippet.clone()))])),
                                ]),
                            ),
                        ]),
                    )])]),
                ),
            ])
        })
        .collect();
    let doc = obj(vec![
        ("$schema", Value::str("https://json.schemastore.org/sarif-2.1.0.json")),
        ("version", Value::str("2.1.0")),
        (
            "runs",
            Value::Arr(vec![obj(vec![
                (
                    "tool",
                    obj(vec![(
                        "driver",
                        obj(vec![
                            ("name", Value::str("unslop-anything")),
                            ("informationUri", Value::str("https://github.com/erkamyaman/unslop-anything")),
                            ("rules", Value::Arr(rules)),
                        ]),
                    )]),
                ),
                ("invocations", Value::Arr(vec![Value::Obj(invocation)])),
                ("results", Value::Arr(results)),
            ])]),
        ),
    ]);
    js::lossy(&json::stringify(&doc, 2).unwrap_or_default())
}

const USAGE: &str = "Usage: unslop-anything detect [paths...] [--json | --sarif [file.sarif]] [--platform mobile|web|universal] [--fail-on critical|noticeable|minor] [--ignore rule,rule] [--include-tests] [--list-rules] [-v | --version]

Scans mobile and web source for generated-looking UI, website-in-a-phone patterns,
and accessibility and motion defaults. The platform comes from the nearest
package.json; --platform overrides it.
--sarif prints SARIF 2.1.0 for GitHub code scanning, or writes it to the .sarif or .json file named after it.
Exit code: 0 clean, 2 findings at or above --fail-on (default minor), 1 error.
Silence one line with a comment: unslop-anything-ignore <rule-id>
Project config: .unslop-anything/config.json  { \"ignoreRules\": [], \"ignorePaths\": [] }";

pub fn split_flag_value(arg: &[u16]) -> Vec<S> {
    match re!(r"^(--(?:platform|fail-on|ignore|sarif))=([\s\S]*)$").exec(arg) {
        None => vec![arg.to_vec()],
        Some(m) => vec![m.g(1).unwrap_or_default().to_vec(), m.g(2).unwrap_or_default().to_vec()],
    }
}

fn log(text: &str) {
    let mut out = std::io::stdout().lock();
    let _ = out.write_all(text.as_bytes());
    let _ = out.write_all(b"\n");
    let _ = out.flush();
}

fn elog(text: &str) {
    let mut err = std::io::stderr().lock();
    let _ = err.write_all(text.as_bytes());
    let _ = err.write_all(b"\n");
}

pub fn main(argv: &[S]) -> i32 {
    let args: Vec<S> = argv.iter().flat_map(|a| split_flag_value(a)).collect();
    let has = |flag: &str| args.iter().any(|a| js::eq(a, flag));
    if has("--help") || has("-h") {
        log(USAGE);
        return 0;
    }
    let version_flag = args.iter().enumerate().any(|(i, a)| {
        (js::eq(a, "--version") || js::eq(a, "-v"))
            && !(i > 0 && ["--platform", "--fail-on", "--ignore"].iter().any(|f| js::eq(&args[i - 1], f)))
    });
    if version_flag {
        log(PACKAGE_VERSION);
        return 0;
    }
    if has("--list-rules") {
        log(&if has("--json") { list_rules_json() } else { list_rules() });
        return 0;
    }
    let json_out = has("--json");
    let sarif = has("--sarif");
    let mut sarif_file: Option<S> = None;
    let mut sarif_seen = false;
    if json_out && sarif {
        elog("Choose one of --json and --sarif.");
        return 1;
    }
    let include_tests = has("--include-tests");
    let mut platform: Option<String> = None;
    let mut fail_on = "minor".to_string();
    let mut ignore_rules: Vec<S> = Vec::new();
    let mut targets: Vec<S> = Vec::new();
    let mut i = 0;
    while i < args.len() {
        let a = &args[i];
        if js::eq(a, "--platform") {
            i += 1;
            let v = args.get(i);
            match v {
                Some(p) if !p.is_empty() && !js::starts_with(p, w!("--")) => {
                    let p = js::lossy(p);
                    if !["mobile", "web", "universal"].contains(&p.as_str()) {
                        elog(&format!("Unknown platform: {p}. Choose from mobile, web, universal."));
                        return 1;
                    }
                    platform = Some(p);
                }
                _ => {
                    elog("Missing value for --platform. Choose from mobile, web, universal.");
                    return 1;
                }
            }
        } else if js::eq(a, "--fail-on") {
            i += 1;
            match args.get(i) {
                Some(f) if !f.is_empty() && !js::starts_with(f, w!("--")) => {
                    let f = js::lossy(f);
                    if !SEVERITY_RANK.iter().any(|(k, _)| *k == f) {
                        elog(&format!("Unknown severity: {f}. Choose from critical, noticeable, minor."));
                        return 1;
                    }
                    fail_on = f;
                }
                _ => {
                    elog("Missing value for --fail-on. Choose from critical, noticeable, minor.");
                    return 1;
                }
            }
        } else if js::eq(a, "--ignore") {
            let value = args.get(i + 1);
            let Some(value) = value.filter(|v| !v.is_empty() && !js::starts_with(v, w!("--"))) else {
                elog("Missing value for --ignore. Pass rule ids separated by commas; see --list-rules.");
                return 1;
            };
            i += 1;
            let ids: Vec<S> = js::split(value, w!(","))
                .iter()
                .map(|id| js::trim(id).to_vec())
                .filter(|id| !id.is_empty())
                .collect();
            if ids.is_empty() {
                elog("Missing value for --ignore. Pass rule ids separated by commas; see --list-rules.");
                return 1;
            }
            ignore_rules.extend(ids);
        } else if js::eq(a, "--sarif") {
            if sarif_seen {
                elog("--sarif takes at most one file and can be given only once.");
                return 1;
            }
            sarif_seen = true;
            let value = args.get(i + 1);
            if value.is_some_and(|v| v.is_empty()) {
                elog("Missing value for --sarif. Pass a .sarif or .json file.");
                return 1;
            }
            if let Some(v) = value
                && !js::starts_with(v, w!("--"))
                && re!(r"\.(sarif|json)$", "i").test(v)
            {
                i += 1;
                sarif_file = Some(v.clone());
            }
        } else if !js::starts_with(a, w!("-")) {
            targets.push(a.clone());
        } else if !(js::eq(a, "--json") || js::eq(a, "--include-tests")) {
            elog(&format!("Unknown option {}\n\n{USAGE}", js::lossy(a)));
            return 1;
        }
        i += 1;
    }
    let unknown = unknown_rule_ids(&ignore_rules);
    if !unknown.is_empty() {
        let names: Vec<String> = unknown.iter().map(|u| js::lossy(u)).collect();
        elog(&format!("Unknown rule: {}. See --list-rules.", names.join(", ")));
        return 1;
    }
    let scan_targets = if targets.is_empty() { vec![s(".")] } else { targets };
    let opts = ScanOpts {
        include_tests,
        ignore_rules,
        platform,
    };
    let result = match js::try_js(|| scan(&scan_targets, &opts)) {
        Ok(r) => r,
        Err(m) => {
            elog(&m);
            return 1;
        }
    };
    let message = result.message.as_ref().map_or_else(|| "undefined".to_string(), |m| js::lossy(m));
    if result.files_scanned == 0 && !json_out && !sarif && result.unreadable.is_empty() {
        elog(&message);
        return 1;
    }
    if sarif {
        let text = to_sarif(&result);
        if let Some(file) = &sarif_file {
            let file_s = js::lossy(file);
            let temp = format!("{file_s}.{}.tmp", std::process::id());
            let temp_path = std::path::PathBuf::from(&temp);
            let target = std::path::PathBuf::from(&file_s);
            let written = std::fs::write(&temp_path, format!("{text}\n"))
                .map_err(|e| jfs::message(&e, "open", &temp_path, None))
                .and_then(|()| std::fs::rename(&temp_path, &target).map_err(|e| jfs::message(&e, "rename", &temp_path, Some(&target))));
            if let Err(m) = written {
                jfs::rm_rf(&temp_path);
                elog(&format!(
                    "Could not write {file_s}: {}",
                    m.split(&temp).collect::<Vec<_>>().join(&file_s)
                ));
                return 1;
            }
        } else {
            log(&text);
        }
    } else if json_out {
        log(&js::lossy(&json::stringify(&result_value(&result), 2).unwrap_or_default()));
    } else {
        log(&format_text(&result));
    }
    if !result.unreadable.is_empty() {
        let names: Vec<String> = result.unreadable.iter().map(|u| js::lossy(u)).collect();
        elog(&format!(
            "Could not read {} file(s): {}. The scan is incomplete.",
            result.unreadable.len(),
            names.join(", ")
        ));
        return 1;
    }
    if result.files_scanned == 0 {
        elog(&message);
        return 1;
    }
    let threshold = severity_rank(&fail_on);
    if result.findings.iter().any(|f| severity_rank(f.severity) <= threshold) {
        2
    } else {
        0
    }
}
