use std::io::BufRead;

use unslop_anything::js::{self, json, path};

fn main() {
    let mode = std::env::args().nth(1).unwrap_or_default();
    let stdin = std::io::stdin();
    for line in stdin.lock().lines() {
        let line = line.unwrap();
        let input = match json::parse_str(&line) {
            Ok(v) => v,
            Err(e) => panic!("bad input line {line}: {e}"),
        };
        let out = match mode.as_str() {
            "json-parse" => {
                let text = input.as_str().unwrap();
                match json::parse(text) {
                    Ok(v) => json::Value::Arr(vec![
                        json::Value::str("ok"),
                        json::Value::Str(json::stringify(&v, 2).unwrap_or_else(|| js::s("undefined"))),
                    ]),
                    Err(e) => json::Value::Arr(vec![json::Value::str("err"), json::Value::str(&e)]),
                }
            }
            "path" => {
                let a = input.as_arr().unwrap();
                let f = js::lossy(a[0].as_str().unwrap());
                let args: Vec<js::S> = a[1..].iter().map(|v| v.as_str().unwrap().to_vec()).collect();
                let r: Vec<&[u16]> = args.iter().map(|v| v.as_slice()).collect();
                let res = match f.as_str() {
                    "basename" => path::basename(r[0]),
                    "extname" => path::extname(r[0]),
                    "dirname" => path::dirname(r[0]),
                    "join" => path::join(&r),
                    "resolve" => path::resolve(&r),
                    "relative" => path::relative(r[0], r[1]),
                    "normalize" => path::normalize(r[0]),
                    _ => panic!("{f}"),
                };
                json::Value::Str(res)
            }
            "re" => {
                let a = input.as_arr().unwrap();
                let src = a[0].as_str().unwrap();
                let flags = js::lossy(a[1].as_str().unwrap());
                let op = js::lossy(a[2].as_str().unwrap());
                let text = a[3].as_str().unwrap();
                let mut re = js::Re::new(src, &flags);
                let m2v = |m: &js::M| {
                    let mut caps = vec![json::Value::Num(m.index as f64)];
                    for i in 0..=m.group_count() {
                        caps.push(m.g(i).map_or(json::Value::Null, |g| json::Value::Str(g.to_vec())));
                    }
                    json::Value::Arr(caps)
                };
                match op.as_str() {
                    "exec3" => {
                        let mut out = vec![];
                        for _ in 0..3 {
                            out.push(re.exec(text).map_or(json::Value::Null, |m| m2v(&m)));
                            out.push(json::Value::Num(re.last_index as f64));
                        }
                        json::Value::Arr(out)
                    }
                    "matches" => json::Value::Arr(js::matches(&re, text).map(|m| m2v(&m)).collect()),
                    "replace" => json::Value::Str(js::replace(text, &mut re, a[4].as_str().unwrap())),
                    "split" => json::Value::Arr(
                        js::split_re_full(text, &re)
                            .into_iter()
                            .map(|p| p.map_or(json::Value::Null, json::Value::Str))
                            .collect(),
                    ),
                    "search" => json::Value::Num(js::search(text, &re) as f64),
                    "matchAll" => json::Value::Arr(js::match_all(text, &re).iter().map(m2v).collect()),
                    _ => panic!("{op}"),
                }
            }
            _ => panic!("mode {mode}"),
        };
        println!("{}", js::lossy(&json::stringify(&out, 0).unwrap()));
    }
}
