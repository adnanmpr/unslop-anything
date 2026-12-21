use std::io::{Read, Write};

use unslop_anything::detect::helpers::{STACK_BY_EXT, blank_comments, is_slop_hue, skip_file, test_dir, test_file, test_file_native};
use unslop_anything::detect::rules::{Ctx, RULES};
use unslop_anything::detect::scan::{self, ScanOpts, SourceOpts};
use unslop_anything::js::json::{self, Obj, Value};
use unslop_anything::js::{self, S};

fn text(v: &Value) -> S {
    match v {
        Value::Str(t) => t.clone(),
        Value::Undefined => js::s("undefined"),
        Value::Null => js::s("null"),
        Value::Num(n) => js::num(*n),
        Value::Bool(b) => js::s(if *b { "true" } else { "false" }),
        _ => js::s("[object Object]"),
    }
}

fn opt_text(v: &Value) -> Option<String> {
    match v {
        Value::Str(t) if !t.is_empty() => Some(js::lossy(t)),
        _ => None,
    }
}

fn list(v: &Value) -> Vec<S> {
    v.as_arr().map(|a| a.iter().map(text).collect()).unwrap_or_default()
}

fn truthy(v: &Value) -> bool {
    match v {
        Value::Undefined | Value::Null => false,
        Value::Bool(b) => *b,
        Value::Num(n) => *n != 0.0 && !n.is_nan(),
        Value::Str(t) => !t.is_empty(),
        _ => true,
    }
}

fn regex(r: js::Re) -> Value {
    let mut o = Obj::new();
    o.set("source", Value::Str(r.source().to_vec()));
    o.set("flags", Value::str(&r.flags()));
    Value::Obj(o)
}

fn call(name: &str, a: &[Value]) -> Value {
    let arg = |i: usize| a.get(i).unwrap_or(&Value::Undefined);
    match name {
        "scanSource" => {
            let o = arg(2);
            let opts = SourceOpts {
                stack: opt_text(o.get("stack")),
                ignore_rules: list(o.get("ignoreRules")),
                kind: opt_text(o.get("kind")),
            };
            scan::finding_values(&scan::scan_source(&text(arg(0)), &text(arg(1)), &opts))
        }
        "scan" => {
            let o = arg(1);
            let opts = ScanOpts {
                include_tests: truthy(o.get("includeTests")),
                ignore_rules: list(o.get("ignoreRules")),
                platform: opt_text(o.get("platform")),
            };
            scan::result_value(&scan::scan(&list(arg(0)), &opts))
        }
        "blankComments" => {
            let stack = js::lossy(&text(arg(1)));
            let file = match arg(2) {
                Value::Undefined | Value::Null => None,
                v => Some(text(v)),
            };
            Value::Str(blank_comments(&text(arg(0)), &stack, file.as_deref()))
        }
        "isSlopHue" => Value::Bool(is_slop_hue(&text(arg(0)))),
        "find" => {
            let id = js::lossy(&text(arg(0)));
            let rule = RULES
                .iter()
                .find(|r| r.id == id)
                .unwrap_or_else(|| js::throw(format!("no rule {id}")));
            let c = arg(1);
            let code = text(c.get("code"));
            let stack = js::lossy(&text(c.get("stack")));
            let file = text(c.get("file"));
            let _pin = js::pin(&code);
            let hits = (rule.find)(&Ctx {
                code: &code,
                stack: &stack,
                file: &file,
            });
            Value::Arr(hits.into_iter().map(|h| Value::Num(h as f64)).collect())
        }
        "timeFind" => {
            let id = js::lossy(&text(arg(0)));
            let rule = RULES
                .iter()
                .find(|r| r.id == id)
                .unwrap_or_else(|| js::throw(format!("no rule {id}")));
            let c = arg(1);
            let code = text(c.get("code"));
            let stack = js::lossy(&text(c.get("stack")));
            let file = text(c.get("file"));
            let _pin = js::pin(&code);
            let started = std::time::Instant::now();
            (rule.find)(&Ctx {
                code: &code,
                stack: &stack,
                file: &file,
            });
            Value::Num(started.elapsed().as_secs_f64() * 1000.0)
        }
        "timeRules" => {
            let mut totals: Vec<(String, f64)> = Vec::new();
            for c in arg(0).as_arr().cloned().unwrap_or_default() {
                let code = text(c.get("code"));
                let stack = js::lossy(&text(c.get("stack")));
                let file = text(c.get("file"));
                let _pin = js::pin(&code);
                for id in list(c.get("ids")) {
                    let id = js::lossy(&id);
                    let Some(rule) = RULES.iter().find(|r| r.id == id) else { continue };
                    let started = std::time::Instant::now();
                    (rule.find)(&Ctx {
                        code: &code,
                        stack: &stack,
                        file: &file,
                    });
                    let ms = started.elapsed().as_secs_f64() * 1000.0;
                    match totals.iter_mut().find(|(k, _)| *k == id) {
                        Some((_, total)) => *total += ms,
                        None => totals.push((id, ms)),
                    }
                }
            }
            let mut out = Obj::new();
            for (id, ms) in totals {
                out.set(&id, Value::Num(ms));
            }
            Value::Obj(out)
        }
        "loopFind" => {
            let id = js::lossy(&text(arg(0)));
            let rule = RULES
                .iter()
                .find(|r| r.id == id)
                .unwrap_or_else(|| js::throw(format!("no rule {id}")));
            let c = arg(1);
            let code = text(c.get("code"));
            let stack = js::lossy(&text(c.get("stack")));
            let file = text(c.get("file"));
            let times = match arg(2) {
                Value::Num(n) => *n as usize,
                _ => 1,
            };
            let started = std::time::Instant::now();
            for _ in 0..times {
                let _pin = js::pin(&code);
                (rule.find)(&Ctx {
                    code: &code,
                    stack: &stack,
                    file: &file,
                });
            }
            Value::Num(started.elapsed().as_secs_f64() * 1000.0)
        }
        "meta" => {
            let rules: Vec<Value> = RULES
                .iter()
                .map(|r| {
                    let mut o = Obj::new();
                    o.set("id", Value::str(r.id));
                    o.set("family", Value::str(r.family));
                    o.set("severity", Value::str(r.severity));
                    if let Some(st) = r.stacks {
                        o.set("stacks", Value::Arr(st.iter().map(|x| Value::str(x)).collect()));
                    }
                    if let Some(p) = r.platforms {
                        o.set("platforms", Value::Arr(p.iter().map(|x| Value::str(x)).collect()));
                    }
                    o.set("message", Value::str(r.message));
                    o.set("fix", Value::str(r.fix));
                    Value::Obj(o)
                })
                .collect();
            let mut ext = Obj::new();
            for (k, v) in STACK_BY_EXT {
                ext.set(k, Value::str(v));
            }
            let mut o = Obj::new();
            o.set("rules", Value::Arr(rules));
            o.set("STACK_BY_EXT", Value::Obj(ext));
            o.set("TEST_FILE", regex(test_file()));
            o.set("TEST_FILE_NATIVE", regex(test_file_native()));
            o.set("TEST_DIR", regex(test_dir()));
            o.set("SKIP_FILE", regex(skip_file()));
            Value::Obj(o)
        }
        "extract" => Value::Arr(
            unslop_anything::record::extract(&text(arg(0)), &text(arg(1)))
                .into_iter()
                .map(|i| {
                    let mut o = Obj::new();
                    o.set("kind", Value::str(i.kind));
                    o.set("value", Value::Str(i.value));
                    o.set("line", Value::Num(i.line as f64));
                    Value::Obj(o)
                })
                .collect(),
        ),
        other => js::throw(format!("unknown call {other}")),
    }
}

fn main() {
    js::quiet_throws();
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).unwrap_or_default();
    let req = json::parse_str(&input).unwrap_or_else(|e| js::throw(e));
    if let Some(dir) = req.get("cwd").as_str() {
        let _ = std::env::set_current_dir(js::lossy(dir));
    }
    let name = js::lossy(req.get("fn").as_str().unwrap_or_default());
    let args = req.get("args").as_arr().cloned().unwrap_or_default();
    let mut out = Obj::new();
    match js::try_js(|| call(&name, &args)) {
        Ok(v) => out.set("ok", v),
        Err(m) => out.set("throw", Value::str(&m)),
    }
    let text = json::stringify(&Value::Obj(out), 0).unwrap_or_default();
    let mut stdout = std::io::stdout().lock();
    let _ = stdout.write_all(js::lossy(&text).as_bytes());
}
