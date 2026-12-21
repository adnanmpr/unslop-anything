use std::io::{Read, Write};

use sha2::{Digest, Sha256};

use crate::detect::helpers::{SKIP_DIRS, skip_file, stack_for_file, test_dir, test_file, test_file_native};
use crate::detect::scan::{self, Finding, ScanOpts};
use crate::js::json::{self, Obj, Value};
use crate::js::{self, S, fs as jfs, path, s};
use crate::re;

struct Done;

fn finish(output: Option<Value>) -> ! {
    if let Some(o) = output {
        let text = json::stringify(&o, 0).unwrap_or_default();
        let mut out = std::io::stdout().lock();
        let _ = out.write_all(js::lossy(&text).as_bytes());
        let _ = out.flush();
    }
    std::panic::panic_any(Done)
}

fn context(text: String) -> Option<Value> {
    let mut inner = Obj::new();
    inner.set("hookEventName", Value::str("PostToolUse"));
    inner.set("additionalContext", Value::str(&text));
    let mut o = Obj::new();
    o.set("hookSpecificOutput", Value::Obj(inner));
    Some(Value::Obj(o))
}

fn is_dir(p: &[u16]) -> bool {
    std::fs::metadata(path::to_os(p)).is_ok_and(|m| m.is_dir())
}

fn project_root_for(file: &[u16]) -> Option<S> {
    let mut dir = path::dirname(&path::resolve(&[file]));
    loop {
        for name in [".unslop-anything", ".unslopovich"] {
            if is_dir(&path::join(&[&dir, &s(name)])) {
                return Some(dir);
            }
        }
        let up = path::dirname(&dir);
        if up == dir {
            return None;
        }
        dir = up;
    }
}

fn is_skipped(file: &[u16], root: &[u16]) -> bool {
    let name = path::basename(file);
    if skip_file().test(&name) || test_file().test(&name) || test_file_native().test(&name) {
        return true;
    }
    let rel = path::relative(&path::resolve(&[root]), &path::dirname(&path::resolve(&[file])));
    if rel.is_empty() || js::starts_with(&rel, &s("..")) || path::is_absolute(&rel) {
        return false;
    }
    js::split(&rel, &s("/"))
        .iter()
        .any(|dir| SKIP_DIRS.iter().any(|d| js::eq(dir, d)) || js::starts_with(dir, &s(".")) || test_dir().test(dir))
}

fn config_problem(file: &[u16]) -> Option<String> {
    let dir = path::dirname(&path::resolve(&[file]));
    match js::try_js(|| scan::load_config(&dir)) {
        Ok(_) => None,
        Err(m) => {
            let m = js::replace(&s(&m), &mut re!(r"\s+", "g"), &s(" "));
            let m = js::replace(&m, &mut re!(r"\.$"), &[]);
            Some(js::lossy(&m))
        }
    }
}

fn finding_keys(file: &[u16], findings: &[Finding]) -> Vec<S> {
    let lines: Vec<S> = match jfs::read_u16(&path::to_os(file)) {
        Ok(text) => js::split_re(&text, &re!(r"\r?\n")),
        Err(_) => Vec::new(),
    };
    let mut seen: Vec<(S, usize)> = Vec::new();
    findings
        .iter()
        .map(|f| {
            let line = usize::try_from(f.line - 1)
                .ok()
                .and_then(|i| lines.get(i))
                .map_or(&[][..], |l| l.as_slice());
            let base = js::cat(&[&s(f.rule), &[0], js::trim(line), &[0], &s(f.message)]);
            let n = match seen.iter_mut().find(|(k, _)| *k == base) {
                Some((_, n)) => {
                    *n += 1;
                    *n
                }
                None => {
                    seen.push((base.clone(), 1));
                    1
                }
            };
            js::cat(&[&base, &[0], &s(&n.to_string())])
        })
        .collect()
}

fn tmpdir() -> String {
    let mut p = ["TMPDIR", "TMP", "TEMP"]
        .iter()
        .find_map(|k| std::env::var(k).ok().filter(|v| !v.is_empty()))
        .unwrap_or_else(|| "/tmp".to_string());
    if p.len() > 1 && p.ends_with('/') {
        p.pop();
    }
    p
}

enum Files {
    Obj(Obj),
    Null,
}

struct State {
    dir: S,
    path: S,
    files: Files,
}

impl State {
    fn before(&self, file: &[u16]) -> Vec<S> {
        match &self.files {
            Files::Null => finish(None),
            Files::Obj(o) => match o.get_u(file) {
                Some(Value::Arr(a)) => a.iter().filter_map(|v| v.as_str().map(<[u16]>::to_vec)).collect(),
                _ => Vec::new(),
            },
        }
    }

    fn save(&mut self, file: &[u16], keys: &[S]) {
        let Files::Obj(o) = &mut self.files else { finish(None) };
        o.set_u(file.to_vec(), Value::Arr(keys.iter().cloned().map(Value::Str).collect()));
        let mut wrap = Obj::new();
        wrap.set("files", Value::Obj(o.clone()));
        if std::fs::create_dir_all(path::to_os(&self.dir)).is_ok() {
            let text = json::stringify(&Value::Obj(wrap), 0).unwrap_or_default();
            let _ = std::fs::write(path::to_os(&self.path), js::lossy(&text));
        }
    }
}

fn session_state(session_id: &Value) -> Option<State> {
    let Value::Str(id) = session_id else { return None };
    if id.is_empty() {
        return None;
    }
    let dir = path::join(&[&s(&tmpdir()), &s("unslop-anything-hook")]);
    let digest = Sha256::digest(js::lossy(id).as_bytes());
    let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    let state_path = path::join(&[&dir, &s(&format!("{}.json", &hex[..32]))]);
    let mut files = Files::Obj(Obj::new());
    if let Ok(text) = jfs::read_u16(&path::to_os(&state_path)) {
        let text = js::replace(&text, &mut re!(r"^\uFEFF"), &[]);
        if let Ok(parsed) = json::parse(&text) {
            match parsed.get("files") {
                Value::Null => files = Files::Null,
                Value::Obj(o) => files = Files::Obj(o.clone()),
                _ => {}
            }
        }
    }
    Some(State {
        dir,
        path: state_path,
        files,
    })
}

fn run(argv: &[String], input: &[u8]) {
    let text = s(&String::from_utf8_lossy(input));
    let text = js::replace(&text, &mut re!(r"^\uFEFF"), &[]);
    let Ok(payload) = json::parse(&text) else { finish(None) };
    let Value::Str(file) = payload.get("tool_input").get("file_path").clone() else {
        finish(None)
    };
    if file.is_empty() {
        finish(None);
    }
    if stack_for_file(&file).is_none() || !jfs::exists(&path::to_os(&file)) {
        finish(None);
    }
    let always = argv.iter().any(|a| a == "--always");
    let project_root = project_root_for(&file);
    if !always && project_root.is_none() {
        finish(None);
    }
    if is_skipped(&file, &project_root.unwrap_or_else(path::cwd)) {
        finish(None);
    }
    let name = js::lossy(&path::basename(&file));
    let findings = match js::try_js(|| scan::scan(std::slice::from_ref(&file), &ScanOpts::default())) {
        Ok(r) => r.findings,
        Err(_) => {
            let Some(problem) = config_problem(&file) else { finish(None) };
            finish(context(format!(
                "unslop-anything could not check {name}: {problem}. Fix the file to turn the check back on."
            )));
        }
    };
    let mut state = session_state(payload.get("session_id"));
    let absolute = path::resolve(&[&file]);
    let keys = finding_keys(&file, &findings);
    let before = state.as_ref().map(|st| st.before(&absolute)).unwrap_or_default();
    if let Some(st) = &mut state {
        st.save(&absolute, &keys);
    }
    if findings.is_empty() {
        finish(None);
    }
    let fresh: Vec<&Finding> = findings
        .iter()
        .enumerate()
        .filter(|(i, _)| !before.contains(&keys[*i]))
        .map(|(_, f)| f)
        .collect();
    let repeated = findings.len() - fresh.len();
    let total = format!("{} finding{}", findings.len(), if findings.len() == 1 { "" } else { "s" });
    if fresh.is_empty() {
        finish(context(format!(
            "unslop-anything checked {name} after the edit: {total}, all reported earlier in this session."
        )));
    }
    let shown: Vec<String> = fresh
        .iter()
        .take(10)
        .map(|f| format!("- line {}, {} ({}): {} Fix: {}", f.line, f.rule, f.severity, f.message, f.fix))
        .collect();
    let more = if fresh.len() > 10 {
        format!("\n({} more: run the detector on the file to see them.)", fresh.len() - 10)
    } else {
        String::new()
    };
    let left = if repeated > 0 {
        format!(
            "\n({repeated} reported earlier in this session {} left out.)",
            if repeated == 1 { "is" } else { "are" }
        )
    } else {
        String::new()
    };
    let new_part = if repeated > 0 {
        format!(", {} new", fresh.len())
    } else {
        String::new()
    };
    finish(context(format!(
        "unslop-anything checked {name} after the edit: {total}{new_part}.\n{}{more}{left}\nEach is a lead, not a verdict: confirm it in context, fix it now, or silence a false positive with an unslop-anything-ignore comment naming the rule.",
        shown.join("\n")
    )));
}

pub fn main(argv: &[String]) -> i32 {
    let mut input = Vec::new();
    let _ = std::io::stdin().read_to_end(&mut input);
    let hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| run(argv, &input)));
    std::panic::set_hook(hook);
    if let Err(payload) = outcome
        && payload.downcast_ref::<Done>().is_none()
    {
        let _ = std::io::stdout().flush();
    }
    0
}
