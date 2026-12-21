use std::io::Write;
use std::path::{Path, PathBuf};

use crate::js::json::{self, Obj, Value};
use crate::js::{self, S, fs as jfs, s};
use crate::re;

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

pub fn root() -> PathBuf {
    if let Some(r) = std::env::var_os("UNSLOP_ANYTHING_ROOT").filter(|r| !r.is_empty()) {
        return PathBuf::from(r);
    }
    if let Ok(exe) = std::env::current_exe()
        && let Some(dir) = exe.parent().and_then(Path::parent)
        && dir.join("skills").join("unslop-anything").is_dir()
    {
        return dir.to_path_buf();
    }
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map_or_else(|| PathBuf::from("."), Path::to_path_buf)
}

struct Agent {
    id: &'static str,
    name: &'static str,
    global: Option<&'static str>,
    project: &'static str,
    seen: &'static [&'static str],
    call: &'static str,
}

const AGENTS: &[Agent] = &[
    Agent {
        id: "claude",
        name: "Claude Code",
        global: Some(".claude/skills"),
        project: ".claude/skills",
        seen: &[".claude"],
        call: "/unslop-anything",
    },
    Agent {
        id: "codex",
        name: "Codex",
        global: Some(".agents/skills"),
        project: ".agents/skills",
        seen: &[".codex"],
        call: "$unslop-anything",
    },
    Agent {
        id: "cursor",
        name: "Cursor",
        global: Some(".agents/skills"),
        project: ".cursor/skills",
        seen: &[".cursor"],
        call: "/unslop-anything",
    },
    Agent {
        id: "opencode",
        name: "OpenCode",
        global: Some(".agents/skills"),
        project: ".opencode/skills",
        seen: &[".config/opencode", ".opencode"],
        call: "/unslop-anything",
    },
    Agent {
        id: "gemini",
        name: "Gemini CLI",
        global: None,
        project: ".gemini/skills",
        seen: &[".gemini"],
        call: "/unslop-anything",
    },
    Agent {
        id: "copilot",
        name: "GitHub Copilot",
        global: None,
        project: ".github/skills",
        seen: &[],
        call: "/unslop-anything",
    },
];

fn agent_ids() -> String {
    AGENTS.iter().map(|a| a.id).collect::<Vec<_>>().join(", ")
}

fn usage() -> String {
    format!(
        "Usage:
  npx unslop-anything                      install for every agent found on this machine
  npx unslop-anything --agent codex,cursor install for these agents ({})
  npx unslop-anything --project            install into this project instead of your home folder
  npx unslop-anything --dir <folder>       install into any skills folder
  npx unslop-anything detect [paths...]    scan mobile and web source for slop
  npx unslop-anything record [--check]     record links, fields and handlers before a treatment, then check none went missing
  npx unslop-anything hook [--project]     run the detector after each edit Claude Code makes, in projects with a .unslop-anything folder (--remove takes it out)
  npx unslop-anything --version            print the package version",
        agent_ids()
    )
}

fn exit(code: i32) -> ! {
    let _ = std::io::stdout().flush();
    std::process::exit(code)
}

fn home_folder() -> String {
    match jfs::home_dir() {
        Some(h) if h.starts_with('/') => h,
        _ => {
            elog("Could not find your home folder. Set HOME (USERPROFILE on Windows) to an absolute path.");
            exit(1);
        }
    }
}

fn path_s(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

fn resolve(parts: &[&str]) -> PathBuf {
    let units: Vec<S> = parts.iter().map(|p| s(p)).collect();
    let refs: Vec<&[u16]> = units.iter().map(Vec::as_slice).collect();
    PathBuf::from(js::lossy(&js::path::resolve(&refs)))
}

fn join(parts: &[&str]) -> PathBuf {
    let units: Vec<S> = parts.iter().map(|p| s(p)).collect();
    let refs: Vec<&[u16]> = units.iter().map(Vec::as_slice).collect();
    PathBuf::from(js::lossy(&js::path::join(&refs)))
}

fn front_matter(text: &str) -> Option<S> {
    let t = s(text);
    let t = js::replace(&t, &mut re!(r"^\uFEFF"), &[]);
    re!(r"^---\r?\n([\s\S]*?)\r?\n---")
        .exec(&t)
        .map(|m| m.g(1).unwrap_or_default().to_vec())
}

fn remove_old_skill(base: &Path) {
    let old = base.join("unslopovich");
    if let Ok(text) = jfs::read_utf8(&old.join("SKILL.md"))
        && let Some(front) = front_matter(&text)
        && re!(r"^name:\s*unslopovich\s*$", "m").test(&front)
    {
        jfs::rm_rf(&old);
    }
}

fn same_file(a: &Path, b: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    match (std::fs::metadata(a), std::fs::metadata(b)) {
        (Ok(x), Ok(y)) => x.dev() == y.dev() && x.ino() == y.ino(),
        _ => false,
    }
}

fn dirname(p: &str) -> String {
    js::lossy(&js::path::dirname(&s(p)))
}

fn basename(p: &str) -> String {
    js::lossy(&js::path::basename(&s(p)))
}

fn resolve_existing(p: &str) -> String {
    let mut p = p.to_string();
    let mut rest: Vec<String> = Vec::new();
    loop {
        if let Ok(real) = jfs::realpath(Path::new(&p)) {
            let mut parts = vec![path_s(&real)];
            parts.extend(rest.iter().rev().cloned());
            let refs: Vec<&str> = parts.iter().map(String::as_str).collect();
            return path_s(&join(&refs));
        }
        let parent = dirname(&p);
        if parent == p {
            let mut parts = vec![p.clone()];
            parts.extend(rest.iter().rev().cloned());
            let refs: Vec<&str> = parts.iter().map(String::as_str).collect();
            return path_s(&join(&refs));
        }
        rest.push(basename(&p));
        p = parent;
    }
}

fn overlaps_skill(lexical_dest: &str, skill: &str) -> bool {
    let dest = resolve_existing(lexical_dest);
    let mut p = dest.clone();
    loop {
        if same_file(Path::new(&p), Path::new(skill)) {
            return true;
        }
        if dirname(&p) == p {
            break;
        }
        p = dirname(&p);
    }
    let mut p = skill.to_string();
    loop {
        if same_file(Path::new(&p), Path::new(&dest)) {
            return true;
        }
        if dirname(&p) == p {
            break;
        }
        p = dirname(&p);
    }
    false
}

fn swap(stage: &str, dest: &str) -> Result<(), String> {
    let mut olds: Vec<String> = Vec::new();
    let mut attempt = 0;
    let result = loop {
        let old = format!("{stage}.old{attempt}");
        match std::fs::rename(dest, &old) {
            Ok(()) => olds.push(old),
            Err(e) if jfs::code(&e) == "ENOENT" => {}
            Err(e) => break Err(jfs::message(&e, "rename", Path::new(dest), Some(Path::new(&old)))),
        }
        match std::fs::rename(stage, dest) {
            Ok(()) => break Ok(()),
            Err(e) => {
                let code = jfs::code(&e);
                if attempt >= 4 || !["ENOTEMPTY", "EEXIST", "ENOTDIR", "EPERM"].contains(&code) {
                    break Err(jfs::message(&e, "rename", Path::new(stage), Some(Path::new(dest))));
                }
            }
        }
        attempt += 1;
    };
    if let Err(e) = result {
        for old in &olds {
            if std::fs::rename(old, dest).is_ok() {
                break;
            }
        }
        return Err(e);
    }
    for old in &olds {
        jfs::rm_rf(Path::new(old));
    }
    Ok(())
}

fn random_tag() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let mut n = (nanos ^ u128::from(std::process::id()) << 64) as u64;
    let mut out = String::new();
    for _ in 0..11 {
        let d = (n % 36) as u32;
        out.push(char::from_digit(d, 36).unwrap_or('0'));
        n /= 36;
    }
    out
}

fn copy_error(e: &std::io::Error, src: &Path) -> String {
    let code = jfs::code(e);
    if code == "EACCES" || code == "EPERM" {
        jfs::message(e, "copyfile", src, None)
    } else {
        jfs::message(e, "cp", src, None)
    }
}

fn copy_tree(src: &Path, dest: &Path) -> Result<(), String> {
    let meta = std::fs::symlink_metadata(src).map_err(|e| jfs::message(&e, "lstat", src, None))?;
    if meta.file_type().is_symlink() {
        let target = std::fs::read_link(src).map_err(|e| jfs::message(&e, "readlink", src, None))?;
        std::os::unix::fs::symlink(&target, dest).map_err(|e| jfs::message(&e, "symlink", &target, Some(dest)))?;
        return Ok(());
    }
    if meta.is_dir() {
        std::fs::create_dir_all(dest).map_err(|e| jfs::message(&e, "mkdir", dest, None))?;
        let entries = jfs::read_dir_sorted(src).map_err(|e| jfs::message(&e, "opendir", src, None))?;
        for e in entries {
            copy_tree(&e.path(), &dest.join(e.file_name()))?;
        }
        std::fs::set_permissions(dest, meta.permissions()).map_err(|e| jfs::message(&e, "chmod", dest, None))?;
        return Ok(());
    }
    std::fs::copy(src, dest).map_err(|e| copy_error(&e, src))?;
    Ok(())
}

fn copy_skill(base: &str, skill: &str) -> Result<String, String> {
    let dest = path_s(&join(&[base, "unslop-anything"]));
    if overlaps_skill(&dest, skill) {
        return Err(format!(
            "{dest} is where the skill is installed from, so there is nothing to install."
        ));
    }
    let head = jfs::read_utf8(&join(&[base, "SKILL.md"])).ok().and_then(|t| front_matter(&t));
    if let Some(h) = head
        && re!(r"^name:\s*unslop-anything\s*$", "m").test(&h)
    {
        return Err(format!(
            "{base} is the skill folder itself. Pass the folder that holds it: {}",
            dirname(base)
        ));
    }
    let found = std::fs::symlink_metadata(&dest).ok();
    if let Some(f) = &found
        && f.file_type().is_symlink()
    {
        return Err(format!(
            "{dest} is a link, so it was left alone. Remove the link to install a copy there."
        ));
    }
    if let Some(f) = &found
        && !f.is_dir()
    {
        return Err(format!(
            "{dest} is a file, so it was left alone. Move it to install the skill there."
        ));
    }
    std::fs::create_dir_all(base).map_err(|e| jfs::message(&e, "mkdir", Path::new(base), None))?;
    let stage = path_s(&join(&[base, &format!(".unslop-anything-{}-{}", std::process::id(), random_tag())]));
    let copied = copy_tree(Path::new(skill), Path::new(&stage)).and_then(|()| swap(&stage, &dest));
    if let Err(e) = copied {
        jfs::rm_rf(Path::new(&stage));
        return Err(e);
    }
    remove_old_skill(Path::new(base));
    Ok(dest)
}

fn to_units(args: &[String]) -> Vec<S> {
    args.iter().map(|a| s(a)).collect()
}

pub fn install_main(argv: Vec<String>) -> i32 {
    let args: Vec<String> = argv
        .into_iter()
        .flat_map(|arg| {
            let u = s(&arg);
            match re!(r"^(--agent|--dir)=([\s\S]*)$").exec(&u) {
                Some(m) => vec![js::lossy(m.g(1).unwrap_or_default()), js::lossy(m.g(2).unwrap_or_default())],
                None => vec![arg],
            }
        })
        .collect();
    let root = root();
    let root_s = path_s(&root);
    let skill = path_s(&join(&[&root_s, "skills", "unslop-anything"]));
    let has = |f: &str| args.iter().any(|a| a == f);

    if args.first().map(String::as_str) == Some("detect") {
        return crate::detect::scan::main(&to_units(&args[1..]));
    }
    if args.first().map(String::as_str) == Some("record") {
        return crate::record::main(&to_units(&args[1..]));
    }
    if args.first().map(String::as_str) == Some("hook") {
        return hook_command(&args[1..]);
    }
    if has("--version") || has("-v") {
        let pkg = jfs::read_utf8(&join(&[&root_s, "package.json"])).unwrap_or_default();
        let version = json::parse_str(&pkg).ok().map(|v| v.get("version").clone());
        match version {
            Some(Value::Str(v)) => log(&js::lossy(&v)),
            Some(Value::Num(n)) => log(&js::lossy(&js::num(n))),
            _ => log("undefined"),
        }
        return 0;
    }
    let option = |name: &str| -> Option<Option<String>> {
        let i = args.iter().position(|a| a == name)?;
        Some(args.get(i + 1).cloned())
    };
    if has("--help") || has("-h") {
        log(&usage());
        return 0;
    }
    let with_value = ["--agent", "--dir"];
    let known = ["--agent", "--dir", "--project", "--help", "-h"];
    let mut seen: Vec<&str> = Vec::new();
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if with_value.contains(&a) {
            let next = args.get(i + 1);
            if next.is_none_or(|n| n.is_empty() || n.starts_with('-')) {
                let reason = if a == "--agent" {
                    format!("Missing value for --agent. Choose from {}.", agent_ids())
                } else {
                    "Missing value for --dir. Pass the skills folder to install into.".to_string()
                };
                elog(&format!("{reason}\n\n{}", usage()));
                exit(1);
            }
            if seen.contains(&a) {
                elog(&format!("{a} was given more than once\n\n{}", usage()));
                exit(1);
            }
            seen.push(a);
            i += 1;
        } else if a.starts_with('-') && !known.contains(&a) {
            elog(&format!("Unknown option {a}\n\n{}", usage()));
            exit(1);
        } else if !a.starts_with('-') {
            elog(&format!("Unknown command {a}\n\n{}", usage()));
            exit(1);
        }
        i += 1;
    }
    if has("--dir") && (has("--agent") || has("--project")) {
        elog(&format!("--dir cannot be combined with --agent or --project\n\n{}", usage()));
        exit(1);
    }

    if let Some(Some(dir)) = option("--dir").filter(|d| d.as_ref().is_some_and(|d| !d.is_empty())) {
        let du = s(&dir);
        let expanded = if re!(r"^~(?=$|\/)").test(&du) {
            let home = home_folder();
            js::replace_fn(&du, &mut re!(r"^~(?=$|\/)"), |_: &js::M| s(&home))
        } else {
            du
        };
        let base = path_s(&resolve(&[&js::lossy(&expanded)]));
        match copy_skill(&base, &skill) {
            Ok(dest) => {
                log(&format!(
                    "Dr. Unslopovich will see you now.\nInstalled to {dest}\nNext, ask your agent: review my app with unslop-anything"
                ));
                return 0;
            }
            Err(e) => {
                elog(&e);
                exit(1);
            }
        }
    }

    let project = has("--project");
    let requested = option("--agent");
    let agents: Vec<String> = if let Some(req) = requested {
        let req = req.unwrap_or_default();
        let mut list: Vec<String> = Vec::new();
        for a in req.split(',') {
            let t = js::lossy(&js::to_lower(js::trim(&s(a))));
            if !t.is_empty() && !list.contains(&t) {
                list.push(t);
            }
        }
        if list.is_empty() {
            elog(&format!("No agent named. Choose from {}.", agent_ids()));
            exit(1);
        }
        let unknown: Vec<&str> = list
            .iter()
            .filter(|a| !AGENTS.iter().any(|g| g.id == a.as_str()))
            .map(String::as_str)
            .collect();
        if !unknown.is_empty() {
            elog(&format!("Unknown agent: {}. Choose from {}.", unknown.join(", "), agent_ids()));
            exit(1);
        }
        list
    } else {
        let home = if project {
            jfs::home_dir().filter(|h| h.starts_with('/')).unwrap_or_default()
        } else {
            home_folder()
        };
        let mut found: Vec<String> = if home.is_empty() {
            Vec::new()
        } else {
            AGENTS
                .iter()
                .filter(|a| a.seen.iter().any(|d| jfs::exists(&join(&[&home, d]))))
                .map(|a| a.id.to_string())
                .collect()
        };
        if found.is_empty() {
            found = vec!["claude".to_string()];
        }
        found
    };

    struct Entry {
        dest: Option<String>,
        error: Option<String>,
        agents: Vec<&'static Agent>,
    }
    let mut installed: Vec<(String, Entry)> = Vec::new();
    let mut skipped: Vec<&str> = Vec::new();
    for id in &agents {
        let Some(agent) = AGENTS.iter().find(|a| a.id == id) else {
            continue;
        };
        let folder = if project { Some(agent.project) } else { agent.global };
        let Some(folder) = folder else {
            skipped.push(agent.name);
            continue;
        };
        let base = if project {
            path_s(&resolve(&[folder]))
        } else {
            path_s(&join(&[&home_folder(), folder]))
        };
        if !installed.iter().any(|(b, _)| *b == base) {
            let mut entry = Entry {
                dest: None,
                error: None,
                agents: Vec::new(),
            };
            match copy_skill(&base, &skill) {
                Ok(d) => entry.dest = Some(d),
                Err(e) => entry.error = Some(e),
            }
            installed.push((base.clone(), entry));
        }
        if let Some((_, e)) = installed.iter_mut().find(|(b, _)| *b == base) {
            e.agents.push(agent);
        }
    }
    let done = installed.iter().filter(|(_, e)| e.dest.is_some()).count();
    if done > 0 {
        log("Dr. Unslopovich will see you now.");
    }
    for (_, entry) in &installed {
        let names: Vec<&str> = entry.agents.iter().map(|a| a.name).collect();
        let names = names.join(", ");
        if let Some(error) = &entry.error {
            elog(&format!("\n{names}\n  not installed: {error}"));
            continue;
        }
        log(&format!("\n{names}\n  installed to {}", entry.dest.clone().unwrap_or_default()));
        for a in &entry.agents {
            log(&format!("  in {}: {} review my app", a.name, a.call));
        }
    }
    if !skipped.is_empty() {
        let note = format!(
            "\n{}: no global skills folder. Run again with --project inside your project.",
            skipped.join(", ")
        );
        if done > 0 {
            log(&note);
        } else {
            elog(&note);
        }
    }
    if done == 0 || done < installed.len() { 1 } else { 0 }
}

const MATCHER: &str = "Write|Edit|MultiEdit";

fn hook_usage() -> &'static str {
    "Usage:
  npx unslop-anything hook             run the detector after each edit Claude Code makes, in projects with a .unslop-anything folder
  npx unslop-anything hook --project   the same for this project only, on every UI file
  npx unslop-anything hook --remove    take the hook out again (add --project for this project)"
}

fn ours(hook: &Value) -> bool {
    match hook.get("command") {
        Value::Str(c) => re!("unslop-anything").test(c) && re!(r"hook\.js").test(c),
        _ => false,
    }
}

pub fn hook_command(args: &[String]) -> i32 {
    if args.iter().any(|a| a == "--help" || a == "-h") {
        log(hook_usage());
        return 0;
    }
    if let Some(unknown) = args
        .iter()
        .find(|a| a.as_str() != "--project" && a.as_str() != "--remove")
        .filter(|a| !a.is_empty())
    {
        let what = if unknown.starts_with('-') {
            "Unknown option"
        } else {
            "Unknown command"
        };
        elog(&format!("{what} {unknown}\n\n{}", hook_usage()));
        return 1;
    }
    let project = args.iter().any(|a| a == "--project");
    let remove = args.iter().any(|a| a == "--remove");
    let mut home = String::new();
    if !project {
        home = jfs::home_dir().unwrap_or_default();
    }
    if !project && (home.is_empty() || !home.starts_with('/')) {
        elog("Could not find your home folder. Set HOME (USERPROFILE on Windows) to an absolute path.");
        return 1;
    }
    let base = if project {
        path_s(&js::path::to_os(&js::path::cwd()))
    } else {
        home
    };
    let settings_path = path_s(&join(&[&base, ".claude", "settings.json"]));
    let script = path_s(&join(&[&base, ".claude", "skills", "unslop-anything", "scripts", "hook.js"]));

    let mut settings = Value::Obj(Obj::new());
    if jfs::exists(Path::new(&settings_path)) {
        let text = jfs::read_utf8(Path::new(&settings_path)).unwrap_or_default();
        let t = js::replace(&s(&text), &mut re!(r"^\uFEFF"), &[]);
        match json::parse(&t) {
            Ok(v) => settings = v,
            Err(_) => {
                elog(&format!(
                    "{settings_path} is not valid JSON, so it was left alone. Fix it, then run this again."
                ));
                return 1;
            }
        }
        if !matches!(settings, Value::Obj(_)) {
            elog(&format!("{settings_path} does not hold a settings object, so it was left alone."));
            return 1;
        }
    }
    let Value::Obj(settings_obj) = &mut settings else { return 1 };
    let hooks_val = settings_obj.get("hooks").cloned().unwrap_or(Value::Undefined);
    if !matches!(hooks_val, Value::Undefined | Value::Obj(_)) {
        elog(&format!("hooks in {settings_path} is not an object, so the file was left alone."));
        return 1;
    }
    let mut hooks = match hooks_val {
        Value::Obj(o) => o,
        _ => Obj::new(),
    };
    let post = hooks.get("PostToolUse").cloned().unwrap_or(Value::Undefined);
    if !matches!(post, Value::Undefined | Value::Arr(_)) {
        elog(&format!(
            "hooks.PostToolUse in {settings_path} is not a list, so the file was left alone."
        ));
        return 1;
    }
    let list = match post {
        Value::Arr(a) => a,
        _ => Vec::new(),
    };
    let mut removed = false;
    let mut others: Vec<Value> = Vec::new();
    for entry in list {
        let Value::Arr(inner) = entry.get("hooks").clone() else {
            others.push(entry);
            continue;
        };
        let remaining: Vec<Value> = inner.iter().filter(|h| !ours(h)).cloned().collect();
        if remaining.len() == inner.len() {
            others.push(entry);
            continue;
        }
        removed = true;
        if !remaining.is_empty() {
            let mut e = entry.as_obj().cloned().unwrap_or_default();
            e.set("hooks", Value::Arr(remaining));
            others.push(Value::Obj(e));
        }
    }

    if remove {
        if !removed {
            log(&format!("No unslop-anything hook in {settings_path}."));
            return 0;
        }
        if !others.is_empty() {
            hooks.set("PostToolUse", Value::Arr(others));
        } else {
            hooks.remove("PostToolUse");
        }
        if !hooks.is_empty() {
            settings_obj.set("hooks", Value::Obj(hooks));
        } else {
            settings_obj.remove("hooks");
        }
    } else {
        if !jfs::exists(Path::new(&script)) {
            elog(&format!(
                "The skill is not installed at {}.\nInstall it for Claude Code first: npx unslop-anything --agent claude{}",
                dirname(&dirname(&script)),
                if project { " --project" } else { "" }
            ));
            return 1;
        }
        let command = if project {
            "node \"$CLAUDE_PROJECT_DIR/.claude/skills/unslop-anything/scripts/hook.js\" --always".to_string()
        } else {
            format!("node \"{script}\"")
        };
        let mut h = Obj::new();
        h.set("type", Value::str("command"));
        h.set("command", Value::str(&command));
        h.set("timeout", Value::Num(10.0));
        let mut entry = Obj::new();
        entry.set("matcher", Value::str(MATCHER));
        entry.set("hooks", Value::Arr(vec![Value::Obj(h)]));
        others.push(Value::Obj(entry));
        hooks.set("PostToolUse", Value::Arr(others));
        settings_obj.set("hooks", Value::Obj(hooks));
    }

    let dir = dirname(&settings_path);
    if let Err(e) = std::fs::create_dir_all(&dir) {
        crate::js::throw(jfs::message(&e, "mkdir", Path::new(&dir), None));
    }
    let target = if jfs::exists(Path::new(&settings_path)) {
        jfs::realpath(Path::new(&settings_path)).map_or_else(|_| settings_path.clone(), |p| path_s(&p))
    } else {
        settings_path.clone()
    };
    let temp = format!("{target}.unslop-{}", std::process::id());
    let text = js::lossy(&json::stringify(&settings, 2).unwrap_or_default());
    if let Err(e) = std::fs::write(&temp, format!("{text}\n")) {
        crate::js::throw(jfs::message(&e, "open", Path::new(&temp), None));
    }
    if let Err(e) = std::fs::rename(&temp, &target) {
        crate::js::throw(jfs::message(&e, "rename", Path::new(&temp), Some(Path::new(&target))));
    }

    if remove {
        log(&format!("Removed the unslop-anything hook from {settings_path}."));
    } else {
        let where_ = if project {
            "every UI file in this project"
        } else {
            "UI files in projects that have a .unslop-anything folder"
        };
        log(&format!(
            "Added the unslop-anything hook to {settings_path}.\nAfter each edit, Claude Code now runs the detector on {where_} and sees what it finds.\nStart a new Claude Code session to load it. Remove it with: npx unslop-anything hook --remove{}",
            if project { " --project" } else { "" }
        ));
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_swap_puts_the_installed_copy_back() {
        let base = std::env::temp_dir().join(format!("unslop-swap-{}", std::process::id()));
        let dest = base.join("unslop-anything");
        std::fs::create_dir_all(&dest).unwrap();
        std::fs::write(dest.join("my-notes.md"), "mine").unwrap();
        let stage = base.join(".unslop-anything-missing");
        let err = swap(&path_s(&stage), &path_s(&dest)).unwrap_err();
        assert!(err.starts_with("ENOENT: no such file or directory, rename"), "{err}");
        assert_eq!(std::fs::read_to_string(dest.join("my-notes.md")).unwrap(), "mine");
        let left: Vec<_> = std::fs::read_dir(&base).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(left, vec![std::ffi::OsString::from("unslop-anything")]);
        std::fs::remove_dir_all(&base).unwrap();
    }
}
