use std::collections::BTreeMap;
use std::io::BufRead;

use unslop_anything::detect::rules::{Ctx, RULES};
use unslop_anything::js::{
    self,
    json::{self, Value},
};

fn main() {
    js::quiet_throws();
    let mut args = std::env::args().skip(1);
    let file = args.next().expect("usage: finds <cases.jsonl> [rule-id,...] [--show N]");
    let mut only: Vec<String> = Vec::new();
    let mut show = 3usize;
    while let Some(a) = args.next() {
        if a == "--show" {
            show = args.next().and_then(|n| n.parse().ok()).unwrap_or(3);
        } else {
            only.extend(a.split(',').map(str::to_string));
        }
    }
    let hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let mut stats: BTreeMap<&str, (usize, usize, usize)> = BTreeMap::new();
    let mut shown: BTreeMap<&str, usize> = BTreeMap::new();
    let reader = std::io::BufReader::new(std::fs::File::open(&file).unwrap());
    for line in reader.lines() {
        let line = line.unwrap();
        if line.is_empty() {
            continue;
        }
        let e = json::parse_str(&line).unwrap();
        let code = e.get("code").as_str().unwrap().to_vec();
        let stack = js::lossy(e.get("stack").as_str().unwrap());
        let fname = e.get("file").as_str().unwrap().to_vec();
        let Some(hits) = e.get("hits").as_obj() else { continue };
        for (rid, want) in hits.entries() {
            let rid = js::lossy(&rid);
            if !only.is_empty() && !only.contains(&rid) {
                continue;
            }
            let Some(rule) = RULES.iter().find(|r| r.id == rid) else { continue };
            let want: Vec<i64> = want
                .as_arr()
                .unwrap()
                .iter()
                .map(|v| match v {
                    Value::Num(n) => *n as i64,
                    _ => i64::MIN,
                })
                .collect();
            let ctx = Ctx {
                code: &code,
                stack: &stack,
                file: &fname,
            };
            let got = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let _pin = js::pin(&code);
                (rule.find)(&ctx)
            }));
            let st = stats.entry(rule.id).or_default();
            match got {
                Ok(g) if g == want => st.0 += 1,
                Ok(g) => {
                    st.1 += 1;
                    let n = shown.entry(rule.id).or_default();
                    if *n < show {
                        *n += 1;
                        let snippet: String = js::lossy(&code).chars().take(300).collect();
                        println!(
                            "MISMATCH {} stack={} file={}\n  want {:?}\n  got  {:?}\n  code {:?}",
                            rule.id,
                            stack,
                            js::lossy(&fname),
                            want,
                            g,
                            snippet
                        );
                    }
                }
                Err(p) => {
                    st.2 += 1;
                    let n = shown.entry(rule.id).or_default();
                    if *n < show {
                        *n += 1;
                        let msg = p
                            .downcast_ref::<String>()
                            .cloned()
                            .or_else(|| p.downcast_ref::<&str>().map(|s| s.to_string()))
                            .or_else(|| p.downcast_ref::<js::JsThrow>().map(|t| format!("JS throw: {}", t.0)))
                            .unwrap_or_default();
                        println!(
                            "PANIC {} stack={} file={}: {}",
                            rule.id,
                            stack,
                            js::lossy(&fname),
                            msg.lines().next().unwrap_or("")
                        );
                    }
                }
            }
        }
    }
    std::panic::set_hook(hook);
    let (mut a, mut b, mut c) = (0, 0, 0);
    for (id, (ok, bad, panic)) in &stats {
        println!("{id:28} match {ok:6}  differ {bad:5}  panic {panic:5}");
        a += ok;
        b += bad;
        c += panic;
    }
    println!("TOTAL match {a}  differ {b}  panic {c}  (cases {})", a + b + c);
}
