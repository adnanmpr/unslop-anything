use std::collections::HashMap;

use super::types::*;
use super::{
    SCAN_BUDGET, budgeted_tag_end, close_index, close_of, has_unexpected_open_angle, jsx_can_start, regex_in_expression,
    skip_expression_literal, stylesheets, tag_attribute, walk_tag,
};
use crate::js::*;
use crate::re;

pub const VERSION: i64 = 1;

pub const PACKAGE_VERSION: &str = "4.0.0";

pub const STACK_BY_EXT: &[(&str, &str)] = &[
    (".swift", "swift"),
    (".strings", "localized"),
    (".xcstrings", "localized"),
    (".kt", "kotlin"),
    (".kts", "kotlin"),
    (".dart", "dart"),
    (".arb", "localized"),
    (".tsx", "js"),
    (".jsx", "js"),
    (".ts", "js"),
    (".js", "js"),
    (".mjs", "js"),
    (".mts", "js"),
    (".cts", "js"),
    (".cjs", "js"),
    (".vue", "web"),
    (".svelte", "web"),
    (".astro", "web"),
    (".html", "web"),
    (".twig", "web"),
    (".njk", "web"),
    (".liquid", "web"),
    (".hbs", "web"),
    (".handlebars", "web"),
    (".ejs", "web"),
    (".heex", "web"),
    (".htm", "web"),
    (".xml", "xml"),
    (".css", "css"),
    (".scss", "css"),
    (".less", "css"),
    (".pcss", "css"),
    (".postcss", "css"),
];

pub const STACK_BY_SUFFIX: &[(&str, &str)] = &[(".blade.php", "web"), (".html.erb", "web")];

const NL: u16 = b'\n' as u16;
const BACKSLASH: u16 = b'\\' as u16;
const DQ: u16 = b'"' as u16;
const SQ: u16 = b'\'' as u16;
const BT: u16 = b'`' as u16;
const SPACE: u16 = b' ' as u16;

fn cu(c: char) -> u16 {
    c as u16
}

fn is_word(c: Option<u16>) -> bool {
    c.is_some_and(|c| c < 0x80 && ((c as u8).is_ascii_alphanumeric() || c == u16::from(b'_')))
}

fn is_alpha(c: Option<u16>) -> bool {
    c.is_some_and(|c| c < 0x80 && (c as u8).is_ascii_alphabetic())
}

fn is_ws(c: Option<u16>) -> bool {
    c.is_some_and(is_space)
}

fn spaces(n: i64) -> S {
    if n < 0 {
        throw(format!("Invalid count value: {n}"));
    }
    vec![SPACE; n as usize]
}

fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.max(b) }
}

fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) }
}

fn to_int32(n: f64) -> i32 {
    if !n.is_finite() {
        return 0;
    }
    n.trunc().rem_euclid(4_294_967_296.0) as u64 as u32 as i32
}

fn hex_of(n: f64) -> S {
    if n.is_nan() {
        s("NaN")
    } else if n == f64::INFINITY {
        s("Infinity")
    } else {
        to_hex_string(n as u32)
    }
}

fn pad2(text: &[u16]) -> S {
    pad_start(text, 2, w!("0"))
}

fn unit_lookup(unit: Option<&[u16]>) -> f64 {
    let key = to_lower(unit.unwrap_or_default());
    if eq(&key, "turn") {
        360.0
    } else if eq(&key, "rad") {
        180.0 / std::f64::consts::PI
    } else if eq(&key, "grad") {
        0.9
    } else {
        1.0
    }
}

pub fn stack_for_file(file: &[u16]) -> Option<&'static str> {
    let name = to_lower(&crate::js::path::basename(file));
    for (suffix, stack) in STACK_BY_SUFFIX {
        let suffix = s(suffix);
        if ends_with(&name, &suffix) && name.len() > suffix.len() {
            return Some(stack);
        }
    }
    let ext = crate::js::path::extname(&name);
    STACK_BY_EXT.iter().find(|(e, _)| eq(&ext, e)).map(|(_, stack)| *stack)
}

pub const SKIP_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    "Pods",
    "build",
    "dist",
    ".expo",
    ".dart_tool",
    "DerivedData",
    ".gradle",
    ".idea",
    ".vscode",
    "coverage",
    "vendor",
    ".next",
    "www",
    ".unslop-anything",
    ".unslopovich",
    "Carthage",
    ".build",
    "generated",
    "__generated__",
];

pub fn skip_file() -> Re {
    re!(r"\.(?:min|d)\.[cm]?[jt]s$|\.min\.css$", "i")
}

pub fn test_file() -> Re {
    re!(
        r"[./_-](test|tests|spec)\.[a-z]+$|\.(stories|story|preview|previews|fixture|fixtures|mock|mocks)\.[a-z]+$|\.cy\.[a-z]+$|_test\.dart$|PreviewParameterProvider\.kt$",
        "i"
    )
}

pub fn test_file_native() -> Re {
    re!(r"(?:Tests?|Previews)\.(?:swift|kt)$", "")
}

pub fn test_dir() -> Re {
    re!(
        r"^(?:__tests__|__mocks__|__fixtures__|test|tests|testing|fixtures|mocks|androidTest|testDebug|UITests|e2e|[A-Za-z]*Tests?|[A-Za-z]*UITests)$",
        ""
    )
}

pub const SEVERITY_RANK: &[(&str, i64)] = &[("critical", 0), ("noticeable", 1), ("minor", 2)];

pub fn hex_to_hsl(hex: &[u16]) -> Hsl {
    let n = to_int32(parse_int(hex, 16));
    let r = f64::from((n >> 16) & 255) / 255.0;
    let g = f64::from((n >> 8) & 255) / 255.0;
    let b = f64::from(n & 255) / 255.0;
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    if max == min {
        return Hsl { h: 0.0, s: 0.0, l };
    }
    let d = max - min;
    let s = if l > 0.5 { d / (2.0 - max - min) } else { d / (max + min) };
    let h = if max == r {
        ((g - b) / d + if g < b { 6.0 } else { 0.0 }) * 60.0
    } else if max == g {
        ((b - r) / d + 2.0) * 60.0
    } else {
        ((r - g) / d + 4.0) * 60.0
    };
    Hsl { h, s, l }
}

pub fn hex_colors(snippet: &[u16], stack: &str) -> Vec<S> {
    let mut out = Vec::new();
    let mut re = if stack == "xml" {
        re!(
            r"#(?:[0-9a-fA-F]{2})?([0-9a-fA-F]{6})\b|0x[fF]{2}([0-9a-fA-F]{6})\b|0x([0-9a-fA-F]{6})\b",
            "g"
        )
    } else {
        re!(
            r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b|0x[fF]{2}([0-9a-fA-F]{6})\b|0x([0-9a-fA-F]{6})\b",
            "g"
        )
    };
    while let Some(m) = re.exec(snippet) {
        let pick = |i: usize| m.g(i).filter(|g| !g.is_empty());
        let mut hex: S = pick(1).or_else(|| pick(2)).or_else(|| pick(3)).unwrap_or_default().to_vec();
        if hex.len() == 8 {
            hex = slice(&hex, 0, 6);
        } else if hex.len() == 4 {
            hex = sub(&hex, 0, 3).iter().flat_map(|&c| [c, c]).collect();
        } else if hex.len() == 3 {
            hex = hex.iter().flat_map(|&c| [c, c]).collect();
        }
        out.push(to_upper(&hex));
    }
    out
}

pub fn css_function_colors(snippet: &[u16]) -> Vec<S> {
    let mut out = Vec::new();
    let num = r"([+-]?(?:\d+\.?\d*|\.\d+))";
    let sep = r"(?:\s+|\s*[,_]\s*)";
    let mut re = Re::new(
        &s(&format!(
            r"\b(rgba?|hsla?)\(\s*{num}(%|deg|grad|rad|turn)?{sep}{num}(%)?{sep}{num}(%)?"
        )),
        "gi",
    );
    let hex2 = |v: f64| pad2(&hex_of(math_round(js_min(255.0, js_max(0.0, v)))));
    while let Some(m) = re.exec(snippet) {
        let (fun, a, a_unit, b, b_pct, c, c_pct) = (
            m.g(1).unwrap_or_default(),
            m.g(2).unwrap_or_default(),
            m.g(3),
            m.g(4).unwrap_or_default(),
            m.g(5),
            m.g(6).unwrap_or_default(),
            m.g(7),
        );
        let (r, g, bl);
        if to_lower(&fun[..1]) == w!("r") {
            let channel = |v: &[u16], pct: bool| if pct { (parse_float(v) * 255.0) / 100.0 } else { parse_float(v) };
            r = channel(a, a_unit.is_some_and(|x| x == w!("%")));
            g = channel(b, b_pct.is_some_and(|x| !x.is_empty()));
            bl = channel(c, c_pct.is_some_and(|x| !x.is_empty()));
        } else {
            let to_deg = unit_lookup(a_unit);
            let h = ((((parse_float(a) * to_deg) % 360.0) + 360.0) % 360.0) / 360.0;
            let sat = js_min(1.0, js_max(0.0, parse_float(b) / 100.0));
            let lig = js_min(1.0, js_max(0.0, parse_float(c) / 100.0));
            let q = if lig < 0.5 { lig * (1.0 + sat) } else { lig + sat - lig * sat };
            let p = 2.0 * lig - q;
            let hue = |t: f64| {
                let t = (t + 1.0) % 1.0;
                if t < 1.0 / 6.0 {
                    return p + (q - p) * 6.0 * t;
                }
                if t < 1.0 / 2.0 {
                    return q;
                }
                if t < 2.0 / 3.0 {
                    return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
                }
                p
            };
            r = hue(h + 1.0 / 3.0) * 255.0;
            g = hue(h) * 255.0;
            bl = hue(h - 1.0 / 3.0) * 255.0;
        }
        out.push(to_upper(&cat(&[&hex2(r), &hex2(g), &hex2(bl)])));
    }
    let ok_num = r"([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|none)";
    let ok_sep = r"(?:\s+|\s*_\s*)";
    let mut ok_re = Re::new(
        &s(&format!(
            r"\b(oklch|oklab)\(\s*{ok_num}(%)?{ok_sep}{ok_num}(%)?{ok_sep}{ok_num}(%|deg|grad|rad|turn)?"
        )),
        "gi",
    );
    let value = |v: &[u16]| if eq(&to_lower(v), "none") { 0.0 } else { parse_float(v) };
    let gamma = |v: f64| {
        (if v <= 0.0031308 {
            12.92 * v
        } else {
            1.055 * v.powf(1.0 / 2.4) - 0.055
        }) * 255.0
    };
    while let Some(m) = ok_re.exec(snippet) {
        let (fun, l, l_pct, x, x_pct, y, y_unit) = (
            m.g(1).unwrap_or_default(),
            m.g(2).unwrap_or_default(),
            m.g(3).is_some_and(|v| !v.is_empty()),
            m.g(4).unwrap_or_default(),
            m.g(5).is_some_and(|v| !v.is_empty()),
            m.g(6).unwrap_or_default(),
            m.g(7),
        );
        let big_l = js_min(1.0, js_max(0.0, if l_pct { value(l) / 100.0 } else { value(l) }));
        if big_l == 0.0 || big_l == 1.0 {
            out.push(s(if big_l != 0.0 { "FFFFFF" } else { "000000" }));
            continue;
        }
        let (a, b);
        if eq(&to_lower(fun), "oklch") {
            let chroma = js_max(0.0, if x_pct { (value(x) * 0.4) / 100.0 } else { value(x) });
            if y_unit.is_some_and(|u| u == w!("%")) {
                continue;
            }
            let to_rad = unit_lookup(y_unit) * (std::f64::consts::PI / 180.0);
            a = chroma * (value(y) * to_rad).cos();
            b = chroma * (value(y) * to_rad).sin();
        } else {
            if y_unit.is_some_and(|u| !u.is_empty() && u != w!("%")) {
                continue;
            }
            a = if x_pct { (value(x) * 0.4) / 100.0 } else { value(x) };
            b = if y_unit.is_some_and(|u| !u.is_empty()) {
                (value(y) * 0.4) / 100.0
            } else {
                value(y)
            };
        }
        if a.hypot(b) < 0.04 {
            continue;
        }
        let lc = (big_l + 0.3963377774 * a + 0.2158037573 * b).powf(3.0);
        let mc = (big_l - 0.1055613458 * a - 0.0638541728 * b).powf(3.0);
        let sc = (big_l - 0.0894841775 * a - 1.291485548 * b).powf(3.0);
        let rgb: Vec<S> = [
            4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
            -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
            -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc,
        ]
        .iter()
        .map(|&v| hex2(gamma(js_min(1.0, js_max(0.0, v)))))
        .collect();
        out.push(to_upper(&join(&rgb, w!(""))));
    }
    out
}

pub fn flutter_colors(snippet: &[u16]) -> Vec<S> {
    let mut out = Vec::new();
    let mut re = re!(r"\bColor\.from(ARGB|RGBO)\(", "g");
    while let Some(m) = re.exec(snippet) {
        let open = m.idx() + m.s().len() as i64 - 1;
        let end = close_index(&slice(snippet, 0, open + 500), open, false);
        if end < 0 {
            continue;
        }
        let close = end - 1;
        let mut args: Vec<S> = Vec::new();
        let mut depth = 0;
        let mut start = open + 1;
        let mut i = start;
        while i <= close {
            let c = ch(snippet, i);
            if c.is_some_and(|c| w!("([{").contains(&c)) {
                depth += 1;
            } else if i == close || (c == Some(cu(',')) && depth == 0) {
                args.push(trim(sub(snippet, start, i)).to_vec());
                start = i + 1;
            } else if c.is_some_and(|c| w!(")]}").contains(&c)) {
                depth -= 1;
            }
            i += 1;
        }
        let rgb: &[S] = if m.g(1) == Some(w!("ARGB")) {
            &args[args.len().min(1)..args.len().min(4)]
        } else {
            &args[..args.len().min(3)]
        };
        let mut lit = re!(r"^(?:0x[0-9a-fA-F]+|\d+)$");
        if args.len() < 4 || !rgb.iter().all(|c| lit.test(c)) {
            continue;
        }
        let parts: Vec<S> = rgb
            .iter()
            .map(|c| pad2(&to_hex_string((to_int32(to_number(c)) & 0xff) as u32)))
            .collect();
        out.push(to_upper(&join(&parts, w!(""))));
    }
    out
}

pub fn swift_rgb_colors(snippet: &[u16]) -> Vec<S> {
    let mut out = Vec::new();
    let number = r"\d+(?:\.\d+)?(?:[eE][+-]?\d+)?";
    let component = format!(r"({number})(?:\s*\/\s*({number}))?");
    let mut re = Re::new(
        &s(&format!(
            r"\bColor\(\s*(?:\.\w+\s*,\s*)?red\s*:\s*{component}\s*,\s*green\s*:\s*{component}\s*,\s*blue\s*:\s*{component}\s*[,)]"
        )),
        "g",
    );
    let hex2 = |value: Option<&[u16]>, divisor: Option<&[u16]>| {
        let value = value.map_or(f64::NAN, to_number);
        let unit = match divisor {
            None => value,
            Some(d) => value / to_number(d),
        };
        pad2(&hex_of(math_round(js_min(1.0, js_max(0.0, unit)) * 255.0)))
    };
    while let Some(m) = re.exec(snippet) {
        if [m.g(2), m.g(4), m.g(6)].iter().any(|d| d.is_some_and(|d| to_number(d) == 0.0)) {
            continue;
        }
        out.push(to_upper(&cat(&[
            &hex2(m.g(1), m.g(2)),
            &hex2(m.g(3), m.g(4)),
            &hex2(m.g(5), m.g(6)),
        ])));
    }
    out
}

pub fn compose_colors(snippet: &[u16]) -> Vec<S> {
    let mut out = Vec::new();
    let number = r"(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?[fF]?";
    let mut re = Re::new(
        &s(&format!(
            r"\bColor\(\s*red\s*=\s*({number})\s*,\s*green\s*=\s*({number})\s*,\s*blue\s*=\s*({number})\s*[,)]"
        )),
        "g",
    );
    while let Some(m) = re.exec(snippet) {
        let raw = [m.g(1).unwrap_or_default(), m.g(2).unwrap_or_default(), m.g(3).unwrap_or_default()];
        let is_float = raw.iter().any(|c| c.iter().any(|&x| x == cu('.') || x == cu('f') || x == cu('F')));
        let hex: Vec<Option<S>> = raw
            .iter()
            .map(|c| {
                let num = parse_float(c);
                if num.is_nan() {
                    return None;
                }
                if is_float {
                    return Some(pad2(&hex_of(math_round(js_min(1.0, js_max(0.0, num)) * 255.0))));
                }
                Some(pad2(&hex_of(math_round(js_min(255.0, js_max(0.0, num))))))
            })
            .collect();
        if hex.iter().all(|h| h.as_ref().is_some_and(|h| !h.is_empty())) {
            let parts: Vec<S> = hex.into_iter().flatten().collect();
            out.push(to_upper(&join(&parts, w!(""))));
        }
    }
    out
}

pub fn is_slop_hue(hex: &[u16]) -> bool {
    let Hsl { h, s, l } = hex_to_hsl(hex);
    s >= 0.35 && (0.2..=0.85).contains(&l) && (235.0..=340.0).contains(&h)
}

pub fn is_saturated(hex: &[u16]) -> bool {
    let Hsl { s, l, .. } = hex_to_hsl(hex);
    s >= 0.35 && (0.15..=0.9).contains(&l)
}

pub fn slop_color_name() -> Re {
    re!(
        r"(?:\.|Colors\.|Color\.|\b)(?:system)?(purple|deepPurple|indigo|violet|pink|magenta|fuchsia|rebeccapurple|mediumpurple|blueviolet|darkviolet|darkorchid|mediumorchid|hotpink|deeppink|mediumvioletred)(?:Accent)?\b",
        "i"
    )
}

pub fn follows_url_open(text: &[u16], i: i64) -> bool {
    let mut i = i;
    while i > 0 && is_ws(ch(text, i - 1)) {
        i -= 1;
    }
    re!(r"\burl\($", "i").is_match(sub(text, 0.max(i - 5), i))
}

pub fn inside_unquoted_url(text: &[u16], i: i64) -> bool {
    let from = (last_index_of_from(text, w!("\n"), i - 1) + 1).max(i - 4096);
    re!(r#"\burl\(\s*[^)"'\s][^)\s]*$"#, "i").is_match(sub(text, from, i))
}

pub const NESTED_COMMENT_STACKS: &[&str] = &["swift", "kotlin", "dart"];

fn blank_range(out: &mut [u16], from: i64, to: i64) {
    let mut i = from;
    while i < to {
        let k = i as usize;
        if out[k] != NL {
            out[k] = SPACE;
        }
        i += 1;
    }
}

pub fn blank_comments(text: &[u16], stack: &str, file: Option<&[u16]>) -> S {
    let file = file.unwrap_or_default();
    let mut out = text.to_vec();
    if stack == "xml" {
        return blank_pairs(text, w!("<!--"), w!("-->"));
    }
    let len = text.len() as i64;
    let mut html_comment_open = stack == "web";
    let web = html_comment_open;
    let frontmatter = if web {
        re!(r"^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)").exec(text)
    } else {
        None
    };
    let frontmatter_end = frontmatter.as_ref().map_or(0, |m| m.s().len() as i64);
    let mut raw_tag = false;
    let mut in_raw = false;
    let mut in_tag = false;
    let mut braces = 0i64;
    let mut i = 0i64;
    let mut quote: Option<u16> = None;
    let mut prose_quote = false;
    let mut dropped_quote: Option<u16> = None;
    let mut code_end = 0i64;
    let name = to_lower(&crate::js::path::basename(file));
    let mut code_open = if ends_with(&name, w!(".blade.php")) {
        Some(re!(r"<\?|@php\b(?![ \t]*\()", "y"))
    } else if re!(r"\.(?:ejs|erb)$").is_match(&name) {
        Some(re!(r"<%", "y"))
    } else {
        None
    };
    let nested = NESTED_COMMENT_STACKS.contains(&stack);
    let triple_stack = TRIPLE_QUOTE_STACKS.contains(&stack);
    while i < len {
        let c = text[i as usize];
        let next = ch(text, i + 1);
        if quote.is_some() && prose_quote && c == cu('<') && is_alpha(next) {
            dropped_quote = quote;
            quote = None;
        }
        if c == NL {
            dropped_quote = None;
        }
        if let Some(q) = quote {
            if c == BACKSLASH {
                i += 2;
                continue;
            }
            if c == q || (c == NL && q != BT) {
                quote = None;
            }
            i += 1;
            continue;
        }
        if html_comment_open && c == cu('<') && starts_with_at(text, w!("<!--"), i) {
            let close = index_of_from(text, w!("-->"), i + 4);
            if close == -1 {
                html_comment_open = false;
            } else {
                blank_range(&mut out, i, close + 3);
                i = close + 3;
                continue;
            }
        }
        if let Some(re) = code_open.as_mut()
            && i >= code_end
            && !in_raw
            && !in_tag
            && !is_word(ch(text, i - 1))
        {
            re.last_index = i as usize;
            if let Some(code) = re.exec(text) {
                let close = if code.s() == w!("<%") {
                    w!("%>")
                } else if code.s() == w!("<?") {
                    w!("?>")
                } else {
                    w!("@endphp")
                };
                let end = index_of_from(text, close, i + code.s().len() as i64);
                code_end = if end == -1 { len } else { end + close.len() as i64 };
            }
        }
        if c == cu('/')
            && (next == Some(cu('/')) || next == Some(cu('*')))
            && web
            && i >= frontmatter_end
            && i >= code_end
            && !in_raw
            && braces == 0
        {
            i += 2;
            continue;
        }
        if c == cu('/') && next == Some(cu('/')) {
            if ch(text, i - 1) == Some(cu(':')) {
                i += 2;
                continue;
            }
            if (stack == "css" || stack == "web") && (follows_url_open(text, i) || inside_unquoted_url(text, i)) {
                let end = index_of_from(text, w!(")"), i + 2);
                i = if end == -1 { len } else { end + 1 };
                continue;
            }
            let end = index_of_from(text, w!("\n"), i);
            let stop = if end == -1 { len } else { end };
            blank_range(&mut out, i, stop);
            i = stop;
            continue;
        }
        if c == cu('/') && next == Some(cu('*')) {
            let mut end = index_of_from(text, w!("*/"), i + 2);
            if nested {
                let mut depth = 1;
                let mut k = i + 2;
                end = -1;
                while k < len {
                    if starts_with_at(text, w!("/*"), k) {
                        depth += 1;
                        k += 2;
                    } else if starts_with_at(text, w!("*/"), k) {
                        depth -= 1;
                        if depth == 0 {
                            end = k;
                            break;
                        }
                        k += 2;
                    } else {
                        k += 1;
                    }
                }
            }
            let stop = if end == -1 { len } else { end + 2 };
            blank_range(&mut out, i, stop);
            i = stop;
            continue;
        }
        if c == cu('/') && stack == "js" && is_regex_start(text, i, false) {
            i = skip_regex(text, i);
            continue;
        }
        if stack == "swift" && c == DQ && ch(text, i - 1) == Some(cu('#')) {
            i = skip_swift_raw_string(text, i);
            continue;
        }
        if (c == DQ && triple_stack && starts_with_at(text, w!("\"\"\""), i))
            || (c == SQ && stack == "dart" && starts_with_at(text, w!("'''"), i))
        {
            i = skip_triple_quoted(text, i, stack == "kotlin" || (stack == "dart" && dart_raw_quote(text, i)));
            continue;
        }
        if web && i >= frontmatter_end && i >= code_end {
            if in_raw {
                if c == cu('<') && re!(r"^<\/(?:script|style)\b", "i").is_match(sub(text, i, i + 9)) {
                    in_raw = false;
                }
            } else if c == cu('{') {
                braces += 1;
            } else if c == cu('}') && braces > 0 {
                braces -= 1;
            } else if braces == 0 {
                if !in_tag && c == cu('<') && is_alpha(next) {
                    in_tag = true;
                    raw_tag = re!(r"^<(?:script|style)\b", "i").is_match(sub(text, i, i + 8));
                } else if in_tag && c == cu('>') {
                    in_tag = false;
                    in_raw = raw_tag && ch(text, i - 1) != Some(cu('/'));
                }
            }
            if c == BT && !in_raw && !in_tag && braces == 0 {
                i += 1;
                continue;
            }
            if Some(c) == dropped_quote && !in_raw && !in_tag && braces == 0 {
                dropped_quote = None;
                i += 1;
                continue;
            }
        }
        if stack == "dart" && dart_raw_quote(text, i) {
            let mut k = i + 1;
            while k < len && text[k as usize] != c && text[k as usize] != NL {
                k += 1;
            }
            i = if ch(text, k) == Some(c) { k + 1 } else { k };
            continue;
        }
        if c == DQ || c == BT || (c == SQ && stack != "swift") {
            if prose_apostrophe(text, i) {
                i += 1;
                continue;
            }
            quote = Some(c);
            prose_quote = web && i >= frontmatter_end && i >= code_end && !in_raw && !in_tag && braces == 0;
        }
        i += 1;
    }
    out
}

pub type CommentPairs = &'static [(&'static str, &'static str)];

pub const TEMPLATE_COMMENTS: &[(&[&str], CommentPairs)] = &[
    (&[".blade.php"], &[("{{--", "--}}")]),
    (&[".twig", ".njk"], &[("{#", "#}")]),
    (&[".hbs", ".handlebars"], &[("{{!--", "--}}"), ("{{!", "}}")]),
    (&[".ejs", ".html.erb"], &[("<%#", "%>")]),
    (&[".heex"], &[("<%!--", "--%>")]),
];

pub fn comment_stack<'a>(file: &[u16], stack: &'a str) -> &'a str {
    if stack != "web" {
        return stack;
    }
    let base = crate::js::path::basename(file);
    let Some(asset) = re!(r"^(.+)\.(?:liquid|njk|twig|hbs|handlebars|ejs)$", "i").exec(&base) else {
        return stack;
    };
    let first = asset.g(1).unwrap_or_default();
    let inner = if re!(r"\.sass$", "i").is_match(first) {
        Some("css")
    } else {
        stack_for_file(first)
    };
    match inner {
        Some("js") => "js",
        Some("css") => "css",
        _ => stack,
    }
}

pub fn blank_template_comments(text: &[u16], file: &[u16]) -> S {
    let name = to_lower(&crate::js::path::basename(file));
    if ends_with(&name, w!(".liquid")) {
        return blank_liquid_comments(text);
    }
    let Some(entry) = TEMPLATE_COMMENTS
        .iter()
        .find(|(suffixes, _)| suffixes.iter().any(|suffix| ends_with(&name, &s(suffix))))
    else {
        return text.to_vec();
    };
    let mut out = text.to_vec();
    for (open, close) in entry.1 {
        out = blank_pairs(&out, &s(open), &s(close));
    }
    out
}

pub fn blank_liquid_comments(text: &[u16]) -> S {
    let mut out = text.to_vec();
    let mut open = re!(r"\{%-?\s*(?:(comment)\s*-?%\}|#)", "g");
    let mut end_block = re!(r"\{%-?\s*endcomment\s*-?%\}", "g");
    let mut found = open.exec(text);
    while let Some(m) = found {
        let stop = if m.g(1).is_some_and(|g| !g.is_empty()) {
            end_block.last_index = open.last_index;
            if end_block.exec(text).is_none() {
                break;
            }
            end_block.last_index as i64
        } else {
            let end = index_of_from(text, w!("%}"), open.last_index as i64);
            if end == -1 {
                break;
            }
            end + 2
        };
        blank_range(&mut out, m.idx(), stop);
        open.last_index = stop as usize;
        found = open.exec(text);
    }
    out
}

pub fn blank_pairs(text: &[u16], open: &[u16], close: &[u16]) -> S {
    let mut out = text.to_vec();
    let mut i = index_of(text, open);
    while i != -1 {
        let end = index_of_from(text, close, i + open.len() as i64);
        if end == -1 {
            break;
        }
        let stop = end + close.len() as i64;
        blank_range(&mut out, i, stop);
        i = index_of_from(text, open, stop);
    }
    out
}

pub const TRIPLE_QUOTE_STACKS: &[&str] = &["swift", "kotlin", "dart"];

pub fn dart_raw_quote(text: &[u16], i: i64) -> bool {
    let c = ch(text, i);
    (c == Some(SQ) || c == Some(DQ))
        && ch(text, i - 1) == Some(cu('r'))
        && !ch(text, i - 2).is_some_and(|p| is_word(Some(p)) || p == cu('$'))
}

pub fn skip_triple_quoted(text: &[u16], i: i64, raw: bool) -> i64 {
    let len = text.len() as i64;
    let closer = slice(text, i, i + 3);
    let mut k = i + 3;
    while k < len {
        if !raw && text[k as usize] == BACKSLASH {
            k += 1;
        } else if starts_with_at(text, &closer, k) {
            return k + 3;
        }
        k += 1;
    }
    len
}

pub fn skip_swift_raw_string(text: &[u16], i: i64) -> i64 {
    let len = text.len() as i64;
    let mut hashes = 1;
    while ch(text, i - 1 - hashes) == Some(cu('#')) {
        hashes += 1;
    }
    let quote: &[u16] = if starts_with_at(text, w!("\"\"\""), i) {
        w!("\"\"\"")
    } else {
        w!("\"")
    };
    let marker = repeat(w!("#"), hashes as usize);
    let closing = cat(&[quote, &marker]);
    let mut k = i + quote.len() as i64;
    while k < len {
        if starts_with_at(text, &closing, k) {
            return k + closing.len() as i64;
        }
        if text[k as usize] == BACKSLASH && starts_with_at(text, &marker, k + 1) {
            k += marker.len() as i64 + 1;
        }
        k += 1;
    }
    len
}

enum LitFrame {
    Lit {
        start: i64,
        from: i64,
        closer: S,
        escapes: bool,
        interpolates: bool,
        line_bound: bool,
    },
    Interp {
        depth: i64,
    },
}

pub fn string_literals(code: &[u16], stack: &str, opts: StringLiteralsOpts<'_>) -> Vec<StrLit> {
    let StringLiteralsOpts {
        skip_js_regex,
        mut regex_spans,
    } = opts;
    let mut literals = Vec::new();
    let mut swift_identifier = false;
    let len = code.len() as i64;
    let quote_start = |i: i64| {
        (stack == "dart" && dart_raw_quote(code, i))
            || (!prose_apostrophe(code, i) && {
                let c = ch(code, i);
                c == Some(DQ) || c == Some(SQ) || (c == Some(BT) && stack != "swift")
            })
    };
    let raw_hashes = |i: i64| {
        if stack != "swift" || ch(code, i) != Some(DQ) {
            return 0;
        }
        let mut count = 0;
        while ch(code, i - 1 - count) == Some(cu('#')) {
            count += 1;
        }
        count
    };
    let is_triple = |i: i64| {
        let c = ch(code, i);
        TRIPLE_QUOTE_STACKS.contains(&stack)
            && (c == Some(DQ) || (c == Some(SQ) && stack == "dart"))
            && starts_with_at(code, &[c.unwrap(); 3], i)
    };
    let open_literal = |i: i64, xml_attribute_value: bool| {
        let quote = code[i as usize];
        let hashes = raw_hashes(i);
        let triple = is_triple(i);
        let delimiter: S = if triple { vec![quote; 3] } else { vec![quote] };
        LitFrame::Lit {
            start: i,
            from: i + delimiter.len() as i64,
            closer: cat(&[&delimiter, &repeat(w!("#"), hashes as usize)]),
            escapes: stack != "xml" && hashes == 0 && !(triple && stack == "kotlin") && !(stack == "dart" && dart_raw_quote(code, i)),
            interpolates: stack == "swift" && quote == DQ && hashes == 0,
            line_bound: !triple && hashes == 0 && quote != BT && !xml_attribute_value,
        }
    };
    let frame_from = |f: &LitFrame| match f {
        LitFrame::Lit { from, .. } => *from,
        LitFrame::Interp { .. } => unreachable!(),
    };
    let mut frames: Vec<LitFrame> = Vec::new();
    let mut xml_in_tag = false;
    let mut xml_awaiting_attribute_value = false;
    let mut i = 0i64;
    while i < len {
        let c = code[i as usize];
        let top_is_lit = matches!(frames.last(), Some(LitFrame::Lit { .. }));
        if stack == "swift" && !top_is_lit {
            if c == BT {
                swift_identifier = !swift_identifier;
                i += 1;
                continue;
            }
            if swift_identifier {
                i += 1;
                continue;
            }
        }
        match frames.last_mut() {
            None => {
                if skip_js_regex && stack == "js" && c == cu('/') && is_regex_start(code, i, true) {
                    let end = skip_regex(code, i);
                    if let Some(spans) = regex_spans.as_deref_mut() {
                        spans.insert(i, end);
                    }
                    i = end;
                    continue;
                }
                if stack == "xml" && c == cu('<') {
                    xml_in_tag = true;
                    xml_awaiting_attribute_value = false;
                } else if stack == "xml" && xml_in_tag && c == cu('>') {
                    xml_in_tag = false;
                    xml_awaiting_attribute_value = false;
                } else if stack == "xml" && xml_in_tag && c == cu('=') {
                    xml_awaiting_attribute_value = true;
                } else if stack == "xml" && xml_awaiting_attribute_value && !is_space(c) && c != DQ && c != SQ {
                    xml_awaiting_attribute_value = false;
                }
                if quote_start(i) {
                    let xml_attribute_value = stack == "xml" && xml_in_tag && xml_awaiting_attribute_value;
                    frames.push(open_literal(i, xml_attribute_value));
                    if xml_attribute_value {
                        xml_awaiting_attribute_value = false;
                    }
                    i = frame_from(frames.last().unwrap());
                } else {
                    i += 1;
                }
            }
            Some(LitFrame::Interp { depth }) => {
                if c == BACKSLASH && ch(code, i + 1) == Some(cu('(')) {
                    frames.push(LitFrame::Interp { depth: 0 });
                    i += 2;
                } else if quote_start(i) {
                    frames.push(open_literal(i, false));
                    i = frame_from(frames.last().unwrap());
                } else {
                    if c == cu('(') {
                        *depth += 1;
                    } else if c == cu(')') {
                        if *depth == 0 {
                            frames.pop();
                        } else {
                            *depth -= 1;
                        }
                    }
                    i += 1;
                }
            }
            Some(LitFrame::Lit {
                start,
                from,
                closer,
                escapes,
                interpolates,
                line_bound,
            }) => {
                if *escapes && c == BACKSLASH {
                    if *interpolates && ch(code, i + 1) == Some(cu('(')) {
                        frames.push(LitFrame::Interp { depth: 0 });
                        i += 2;
                    } else {
                        i += 2;
                    }
                } else if starts_with_at(code, closer, i) {
                    let step = closer.len() as i64;
                    literals.push(StrLit {
                        start: *start,
                        from: *from,
                        contents: slice(code, *from, i),
                        closed: true,
                    });
                    frames.pop();
                    i += step;
                } else if *line_bound && c == NL {
                    literals.push(StrLit {
                        start: *start,
                        from: *from,
                        contents: slice(code, *from, i),
                        closed: false,
                    });
                    frames.pop();
                } else {
                    i += 1;
                }
            }
        }
    }
    while let Some(frame) = frames.pop() {
        if let LitFrame::Lit { start, from, .. } = frame {
            literals.push(StrLit {
                start,
                from,
                contents: slice_from(code, from),
                closed: false,
            });
        }
    }
    literals
}

pub fn is_regex_start(text: &[u16], i: i64, continued_expression: bool) -> bool {
    let mut j = i - 1;
    while j >= 0 && (ch(text, j) == Some(SPACE) || ch(text, j) == Some(cu('\t'))) {
        j -= 1;
    }
    if continued_expression && ch(text, j) == Some(NL) {
        let mut before = j - 1;
        while before >= 0 && is_ws(ch(text, before)) {
            before -= 1;
        }
        if ch(text, before) != Some(cu('}')) {
            j = before;
        }
    }
    if j < 0 || ch(text, j) == Some(NL) {
        return ch(text, i + 1) != Some(cu('>'));
    }
    let cj = ch(text, j);
    if (cj == Some(cu('+')) || cj == Some(cu('-'))) && ch(text, j - 1) == cj {
        return false;
    }
    if cj.is_some_and(|c| w!("(,=:[!&|?{;+-*%~^").contains(&c)) {
        return true;
    }
    let tail = sub(text, 0.max(j - 6), j + 1);
    if let Some(keyword) = re!(r"(?<![\w$])(?:return|typeof|case|do|else|in|void|yield|await)$").exec(tail) {
        let mut before = j - keyword.s().len() as i64;
        while before >= 0 && is_ws(ch(text, before)) {
            before -= 1;
        }
        return ch(text, before) != Some(cu('.'));
    }
    if !re!(r"(?<![\w$.])of$").is_match(tail) {
        return false;
    }
    let mut k = j - 2;
    while k >= 0 && matches!(ch(text, k), Some(c) if c == SPACE || c == cu('\t') || c == NL) {
        k -= 1;
    }
    k >= 0 && ch(text, k).is_some_and(|c| is_word(Some(c)) || c == cu('$') || c == cu(')') || c == cu(']') || c == cu('}'))
}

pub fn skip_regex(text: &[u16], i: i64) -> i64 {
    let len = text.len() as i64;
    let mut in_class = false;
    let mut k = i + 1;
    while k < len {
        let c = text[k as usize];
        if c == NL {
            return k;
        }
        if c == BACKSLASH {
            k += 2;
            continue;
        }
        if c == cu('[') {
            in_class = true;
        } else if c == cu(']') {
            in_class = false;
        } else if c == cu('/') && !in_class {
            k += 1;
            while k < len && is_alpha(ch(text, k)) {
                k += 1;
            }
            return k;
        }
        k += 1;
    }
    len
}

pub fn line_starts(text: &[u16]) -> Vec<i64> {
    let mut starts = vec![0];
    for (i, &c) in text.iter().enumerate() {
        if c == NL {
            starts.push(i as i64 + 1);
        }
    }
    starts
}

pub fn line_at(starts: &[i64], index: i64) -> i64 {
    let mut lo = 0i64;
    let mut hi = starts.len() as i64 - 1;
    while lo < hi {
        let mid = (lo + hi + 1) >> 1;
        if starts[mid as usize] <= index {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }
    lo + 1
}

pub fn prose_apostrophe(text: &[u16], i: i64) -> bool {
    ch(text, i) == Some(SQ)
        && re!(r"[\p{L}\p{M}]$", "u").is_match(sub(text, 0.max(i - 2), i))
        && re!(r"^\p{L}", "u").is_match(sub(text, i + 1, i + 3))
}

pub fn tag_end(text: &[u16], from: i64, on_expression: Option<&mut dyn FnMut(i64, i64)>) -> i64 {
    let end = walk_tag(text, from, None, on_expression);
    if end == -1 { index_of_from(text, w!(">"), from) } else { end }
}

pub fn hidden_class() -> Re {
    re!(r"(?:^|\s)(?:sr-only|visually-hidden|visuallyhidden)(?=\s|$)", "")
}

pub fn void_tag() -> Re {
    re!(r"^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$", "i")
}

pub fn character_reference() -> Re {
    re!(r"&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|([A-Za-z][A-Za-z\d]*));", "y")
}

pub fn letter_reference() -> Re {
    let source = cat(&[
        w!("^(?:"),
        &join(
            &[
                w!("[A-Za-z](?:acute|grave|circ|uml|tilde|ring|cedil|slash|caron|macr|breve|ogon|dblac|strok)"),
                w!("[CcEeGgIiZz]dot|[Ll]midot|[A-Za-z]{2}lig|szlig|eth|ETH|thorn|THORN|ENG|eng|kgreen|imath|jmath|inodot|napos|ell"),
                w!("[Aa]lpha|[Bb]eta|[Gg]amma|[Dd]elta|[Ee]psilon|[Zz]eta|[Ee]ta|[Tt]heta|[Ii]ota|[Kk]appa|[Ll]ambda|[Mm]u|[Nn]u|[Xx]i"),
                w!("[Oo]micron|[Pp]i|[Rr]ho|[Ss]igma|sigmaf|[Tt]au|[Uu]psilon|[Pp]hi|[Cc]hi|[Pp]si|[Oo]mega|[Gg]ammad|digamma"),
                w!(
                    "thetasym|thetav|vartheta|upsih|piv|varpi|epsiv|varepsilon|straightepsilon|kappav|varkappa|phiv|varphi|straightphi|rhov|varrho|sigmav|varsigma"
                ),
                w!("[A-Za-z]{1,4}cy"),
                w!("[A-Za-z](?:fr|scr|opf)"),
            ],
            w!("|"),
        ),
        w!(")$"),
    ]);
    Re::new(&source, "")
}

pub fn shown_text(html: &[u16], budget: Option<&Budget>) -> S {
    let len = html.len() as i64;
    let mut out = S::new();
    let mut open: Vec<S> = Vec::new();
    let mut hidden_depth = -1i64;
    let mut i = 0i64;
    while i < len {
        if budget.is_some_and(|b| b.get() > SCAN_BUDGET) {
            out.extend(spaces(len - i));
            break;
        }
        if ch(html, i) == Some(cu('<')) && ch(html, i + 1).is_some_and(|c| is_alpha(Some(c)) || c == cu('/')) {
            let end = match budget {
                Some(b) => budgeted_tag_end(html, i + 1, b, None),
                None => tag_end(html, i + 1, None),
            };
            if end == -1 {
                out.extend(spaces(len - i));
                break;
            }
            let tag = slice(html, i, end + 1);
            let name = re!(r"^<\/?([A-Za-z][\w.:-]*)").exec(&tag);
            if let Some(name) = name.as_ref().filter(|_| ch(&tag, 1) == Some(cu('/'))) {
                let n = name.g(1).unwrap_or_default();
                if let Some(at) = open.iter().rposition(|o| o == n) {
                    open.truncate(at);
                    if hidden_depth > at as i64 {
                        hidden_depth = -1;
                    }
                }
            } else if let Some(name) = name.as_ref()
                && !re!(r"\/\s*>$").is_match(&tag)
                && !void_tag().is_match(name.g(1).unwrap_or_default())
            {
                let n = name.g(1).unwrap_or_default();
                open.push(n.to_vec());
                if hidden_depth == -1 && re!(r"^(?:title|desc)$").is_match(n) {
                    hidden_depth = open.len() as i64;
                }
                if hidden_depth == -1 {
                    let attrs = slice(&tag, name.s().len() as i64, -1);
                    for a in match_all(&attrs, &tag_attribute()) {
                        if a.g(1) != Some(w!("class")) && a.g(1) != Some(w!("className")) {
                            continue;
                        }
                        let value = a.g(2).or(a.g(3)).or(a.g(5)).or(a.g(6)).unwrap_or_default();
                        if hidden_class().is_match(value) {
                            hidden_depth = open.len() as i64;
                        }
                        break;
                    }
                }
            }
            out.extend(spaces(tag.len() as i64));
            i = end + 1;
        } else if ch(html, i) == Some(cu('{')) {
            let end = close_of(html, i);
            out.extend(spaces(end - i));
            i = end;
        } else {
            let mut reference = character_reference();
            reference.last_index = i as usize;
            let found = if ch(html, i) == Some(cu('&')) { reference.exec(html) } else { None };
            if let Some(found) = found {
                let whole = found.s();
                let (decimal, hex, name) = (found.g(1), found.g(2), found.g(3));
                let point = if let Some(d) = decimal.filter(|d| !d.is_empty()) {
                    to_number(d)
                } else if let Some(h) = hex.filter(|h| !h.is_empty()) {
                    parse_int(h, 16)
                } else {
                    -1.0
                };
                let letter = if let Some(name) = name.filter(|n| !n.is_empty()) {
                    letter_reference().is_match(name)
                } else {
                    point <= f64::from(0x10ffff) && point >= 0.0 && re!(r"\p{L}", "u").is_match(&from_code_point(point as u32))
                };
                out.push(if hidden_depth == -1 && letter { cu('x') } else { SPACE });
                out.extend(spaces(whole.len() as i64 - 1));
                i += whole.len() as i64;
                continue;
            }
            out.push(if hidden_depth == -1 { html[i as usize] } else { SPACE });
            i += 1;
        }
    }
    out
}

pub fn apply_directives(code: &[u16], stack: &str) -> Vec<DirectiveMatch> {
    let line: Vec<M> = matches(&re!(r"(?<![\w-])@apply\b[^;{}\n]*", "g"), code).collect();
    let sheets = stylesheets(code, stack);
    let plain = |m: &M| DirectiveMatch {
        index: m.idx(),
        text: m.s().to_vec(),
    };
    if sheets.is_empty() {
        return line.iter().map(plain).collect();
    }
    let mut out = Vec::new();
    let mut wrapped = re!(r"@apply\b[^;{}]*", "y");
    let mut si = 0usize;
    let mut end = -1i64;
    for m in &line {
        if m.idx() < end {
            continue;
        }
        while si < sheets.len() && sheets[si].offset + sheets[si].text.len() as i64 <= m.idx() {
            si += 1;
        }
        let Some(sheet) = sheets.get(si).filter(|sh| sh.offset <= m.idx()) else {
            out.push(plain(m));
            continue;
        };
        let at = m.idx() - sheet.offset;
        wrapped.last_index = at as usize;
        let found = if at < 0 { None } else { wrapped.exec(&sheet.text) };
        let Some(w) = found else {
            throw("Cannot read properties of null (reading '0')");
        };
        end = m.idx() + w.s().len() as i64;
        out.push(DirectiveMatch {
            index: m.idx(),
            text: w.s().to_vec(),
        });
    }
    out
}

pub const ARROW_LABEL_TAGS: &[&str] = &[
    "a",
    "Link",
    "NuxtLink",
    "RouterLink",
    "router-link",
    "button",
    "Button",
    "v-btn",
    "VBtn",
    "el-button",
    "ElButton",
    "ion-button",
    "IonButton",
    "q-btn",
    "QBtn",
    "UButton",
];

enum ArrowFrame {
    Code { braces: i64 },
    Markup { jsx: bool, name: S, depth: i64 },
}

impl ArrowFrame {
    fn code(&self) -> bool {
        matches!(self, ArrowFrame::Code { .. })
    }

    fn jsx_named(&self, n: &[u16]) -> bool {
        matches!(self, ArrowFrame::Markup { jsx: true, name, .. } if name.as_slice() == n)
    }

    fn jsx(&self) -> bool {
        matches!(self, ArrowFrame::Markup { jsx: true, .. })
    }

    fn dec_depth(&mut self) -> i64 {
        match self {
            ArrowFrame::Markup { depth, .. } => {
                *depth -= 1;
                *depth
            }
            ArrowFrame::Code { .. } => unreachable!(),
        }
    }

    fn inc_depth(&mut self) {
        if let ArrowFrame::Markup { depth, .. } = self {
            *depth += 1;
        }
    }
}

struct ArrowWalk<'a> {
    code: &'a [u16],
    jsx: bool,
    astro: bool,
    after_span: Re,
    openers: HashMap<S, i64>,
    budget: Budget,
    hits: Vec<i64>,
    brace_closes: HashMap<i64, i64>,
}

impl ArrowWalk<'_> {
    fn closes(&mut self, i: i64) -> i64 {
        if let Some(&v) = self.brace_closes.get(&i) {
            return v;
        }
        let code = self.code;
        let len = code.len() as i64;
        let mut open: Vec<i64> = Vec::new();
        let mut quote: Option<u16> = None;
        let mut j = i;
        while j < len {
            let c = code[j as usize];
            if let Some(q) = quote {
                if c == BACKSLASH {
                    j += 1;
                } else if c == q || (c == NL && q != BT) {
                    quote = None;
                }
            } else if (c == DQ || c == SQ || c == BT) && !prose_apostrophe(code, j) {
                quote = Some(c);
            } else if c == cu('{') {
                open.push(j);
            } else if c == cu('}') && !open.is_empty() {
                let o = open.pop().unwrap();
                self.brace_closes.insert(o, j);
                if open.is_empty() {
                    self.budget.add(j - i);
                    return j;
                }
            }
            j += 1;
        }
        for j in open {
            self.brace_closes.insert(j, -1);
        }
        self.budget.add(len - i);
        -1
    }

    fn read_tag(&mut self, at: i64, frames: &mut Vec<ArrowFrame>, nesting: i64) -> i64 {
        let code = self.code;
        let mut fragment = re!(r"<(\/?)>", "y");
        fragment.last_index = at as usize;
        if let Some(frag) = fragment.exec(code) {
            let closing = frag.g(1).is_some_and(|g| !g.is_empty());
            let top = frames.last_mut().unwrap();
            if !closing && top.code() {
                frames.push(ArrowFrame::Markup {
                    jsx: true,
                    name: S::new(),
                    depth: 1,
                });
            } else if !closing && top.jsx_named(w!("")) {
                top.inc_depth();
            } else if closing && top.jsx_named(w!("")) && top.dec_depth() == 0 {
                frames.pop();
            }
            return fragment.last_index as i64;
        }
        let mut tag_name = re!(r"<(\/?)([A-Za-z][\w:.-]*)(?=[\s/>])", "y");
        tag_name.last_index = at as usize;
        let Some(tag) = tag_name.exec(code) else {
            return -1;
        };
        let whole = tag.s();
        let closing = tag.g(1).is_some_and(|g| !g.is_empty());
        let name = tag.g(2).unwrap_or_default().to_vec();
        if closing {
            let end = index_of_from(code, w!(">"), at);
            if end == -1 {
                return -1;
            }
            self.openers.remove(&name);
            let top = frames.last_mut().unwrap();
            if top.jsx_named(&name) && top.dec_depth() == 0 {
                frames.pop();
            }
            return end + 1;
        }
        let attributes_from = at + whole.len() as i64;
        let top_code = frames.last().unwrap().code();
        if top_code && re!(r"^\s+extends\b").is_match(sub(code, attributes_from, attributes_from + 40)) {
            return -1;
        }
        let mut expressions: Vec<Span> = Vec::new();
        let end = {
            let mut push = |open: i64, close: i64| expressions.push((open, close));
            budgeted_tag_end(code, attributes_from, &self.budget, Some(&mut push))
        };
        if end == -1 || has_unexpected_open_angle(code, attributes_from, end, &expressions) {
            return -1;
        }
        if nesting < 200 {
            let outer = self.openers.clone();
            for &(open, close) in &expressions {
                self.walk(open, close, ArrowFrame::Code { braces: 0 }, nesting + 1);
            }
            self.openers = outer;
        }
        if re!(r"\/\s*$").is_match(sub(code, attributes_from, end)) {
            return end + 1;
        }
        if re!(r"^(?:script|style)$", "i").is_match(&name) {
            let mut raw_end = Re::new(&cat(&[w!("</"), &name, w!(r"\s*>")]), "ig");
            raw_end.last_index = (end + 1) as usize;
            let close = raw_end.exec(code);
            let len = code.len() as i64;
            self.budget.add(close.as_ref().map_or(len, |c| c.idx()) - end);
            if top_code {
                frames.push(ArrowFrame::Markup {
                    jsx: true,
                    name: name.clone(),
                    depth: 1,
                });
            }
            return close.as_ref().map_or(len, |c| c.idx());
        }
        let top = frames.last_mut().unwrap();
        if top_code {
            frames.push(ArrowFrame::Markup {
                jsx: true,
                name: name.clone(),
                depth: 1,
            });
        } else if top.jsx_named(&name) {
            top.inc_depth();
        }
        if ARROW_LABEL_TAGS.iter().any(|t| eq(&name, t)) {
            self.openers.insert(name, end);
        } else if eq(&name, "span") {
            self.after_span.last_index = (end + 1) as usize;
            let arrow_span = self.after_span.exec(code);
            let open = arrow_span
                .as_ref()
                .and_then(|a| self.openers.get(a.g(1).unwrap_or_default()).copied());
            if let Some(open) = open {
                let label = slice(code, open + 1, at);
                self.budget.add(label.len() as i64);
                let letter = search(&shown_text(&label, Some(&self.budget)), &re!(r"\p{L}", "u"));
                if letter != -1 {
                    self.hits.push(open + 1 + letter);
                }
            }
        }
        end + 1
    }

    fn walk(&mut self, from: i64, to: i64, first: ArrowFrame, nesting: i64) {
        let code = self.code;
        let mut frames = vec![first];
        let mut i = from;
        while i < to && self.budget.get() <= SCAN_BUDGET {
            if frames.last().unwrap().code() {
                let skipped = skip_expression_literal(code, i, to);
                if skipped != i {
                    self.budget.add(skipped - i);
                    i = skipped;
                    continue;
                }
                let c = ch(code, i);
                if c == Some(cu('/')) && regex_in_expression(code, i) {
                    let end = skip_regex(code, i).min(to);
                    self.budget.add(end - i);
                    i = end;
                    continue;
                }
                if self.jsx
                    && c == Some(cu('<'))
                    && ch(code, i + 1).is_some_and(|n| is_alpha(Some(n)) || n == cu('>'))
                    && (jsx_can_start(code, i) || re!(r"(?<![.\w$])export\s+default\s*$").is_match(sub(code, 0.max(i - 40), i)))
                {
                    let after = self.read_tag(i, &mut frames, nesting);
                    if after != -1 {
                        self.budget.add(after - i);
                        i = after;
                        continue;
                    }
                } else if c == Some(cu('{')) {
                    if let Some(ArrowFrame::Code { braces }) = frames.last_mut() {
                        *braces += 1;
                    }
                } else if c == Some(cu('}')) {
                    let depth = frames.len();
                    if let Some(ArrowFrame::Code { braces }) = frames.last_mut() {
                        if *braces > 0 {
                            *braces -= 1;
                        } else if depth > 1 {
                            frames.pop();
                        }
                    }
                }
                self.budget.add(1);
                i += 1;
                continue;
            }
            let len = code.len() as i64;
            let mut stop = i;
            while stop < len && code[stop as usize] != cu('<') && code[stop as usize] != cu('{') {
                stop += 1;
            }
            if stop >= len || stop >= to {
                break;
            }
            self.budget.add(stop - i);
            i = stop;
            if code[i as usize] == cu('{') {
                let top_jsx = frames.last().unwrap().jsx();
                let close = if top_jsx { 0 } else { self.closes(i) };
                if top_jsx || (self.astro && close != -1) {
                    frames.push(ArrowFrame::Code { braces: 0 });
                    i += 1;
                } else {
                    i = if close == -1 { i + 1 } else { close + 1 };
                }
                continue;
            }
            let after = self.read_tag(i, &mut frames, nesting);
            if after == -1 {
                i += 1;
            } else {
                self.budget.add(after - i);
                i = after;
            }
        }
    }
}

pub fn trailing_arrow_spans(code: &[u16], stack: &str, file: &[u16], arrow: &[u16]) -> Vec<i64> {
    let jsx = !re!(r"\.[cm]?ts$", "i").is_match(file);
    let astro = re!(r"\.astro$", "i").is_match(file);
    let after_span = Re::new(
        &cat(&[
            w!(r"\s*"),
            arrow,
            w!(r"\s*</span\s*>\s*</("),
            &s(&ARROW_LABEL_TAGS.join("|")),
            w!(r")\s*>"),
        ]),
        "uy",
    );
    let mut state = ArrowWalk {
        code,
        jsx,
        astro,
        after_span,
        openers: HashMap::new(),
        budget: Budget::new(),
        hits: Vec::new(),
        brace_closes: HashMap::new(),
    };
    let first = if stack == "js" {
        ArrowFrame::Code { braces: 0 }
    } else {
        ArrowFrame::Markup {
            jsx: false,
            name: S::new(),
            depth: 0,
        }
    };
    state.walk(0, code.len() as i64, first, 0);
    state.hits
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::js::json::{self, Obj, Value};

    fn st(v: &Value) -> S {
        v.as_str().unwrap().to_vec()
    }

    fn n(v: &Value) -> i64 {
        match v {
            Value::Num(x) => *x as i64,
            _ => panic!("not a number"),
        }
    }

    fn strs(v: Vec<S>) -> Value {
        Value::Arr(v.into_iter().map(Value::Str).collect())
    }

    fn nums(v: Vec<i64>) -> Value {
        Value::Arr(v.into_iter().map(|x| Value::Num(x as f64)).collect())
    }

    fn run(call: &Value) -> Value {
        let all = call.as_arr().unwrap();
        let f = lossy(all[0].as_str().unwrap());
        let a = &all[1..];
        let stack = |i: usize| lossy(a[i].as_str().unwrap());
        let flag = |i: usize| matches!(a.get(i), Some(Value::Bool(true)));
        match f.as_str() {
            "stackForFile" => stack_for_file(&st(&a[0])).map_or(Value::Null, Value::str),
            "hexToHsl" => {
                let h = hex_to_hsl(&st(&a[0]));
                let mut o = Obj::new();
                o.set("h", Value::Num(h.h));
                o.set("s", Value::Num(h.s));
                o.set("l", Value::Num(h.l));
                Value::Obj(o)
            }
            "hexColors" => strs(hex_colors(&st(&a[0]), &stack(1))),
            "cssFunctionColors" => strs(css_function_colors(&st(&a[0]))),
            "flutterColors" => strs(flutter_colors(&st(&a[0]))),
            "swiftRgbColors" => strs(swift_rgb_colors(&st(&a[0]))),
            "composeColors" => strs(compose_colors(&st(&a[0]))),
            "isSlopHue" => Value::Bool(is_slop_hue(&st(&a[0]))),
            "isSaturated" => Value::Bool(is_saturated(&st(&a[0]))),
            "followsUrlOpen" => Value::Bool(follows_url_open(&st(&a[0]), n(&a[1]))),
            "insideUnquotedUrl" => Value::Bool(inside_unquoted_url(&st(&a[0]), n(&a[1]))),
            "blankComments" => {
                let file = a.get(2).map(st);
                Value::Str(blank_comments(&st(&a[0]), &stack(1), file.as_deref()))
            }
            "commentStack" => Value::str(comment_stack(&st(&a[0]), &stack(1))),
            "blankTemplateComments" => Value::Str(blank_template_comments(&st(&a[0]), &st(&a[1]))),
            "blankLiquidComments" => Value::Str(blank_liquid_comments(&st(&a[0]))),
            "blankPairs" => Value::Str(blank_pairs(&st(&a[0]), &st(&a[1]), &st(&a[2]))),
            "dartRawQuote" => Value::Bool(dart_raw_quote(&st(&a[0]), n(&a[1]))),
            "skipTripleQuoted" => Value::Num(skip_triple_quoted(&st(&a[0]), n(&a[1]), flag(2)) as f64),
            "skipSwiftRawString" => Value::Num(skip_swift_raw_string(&st(&a[0]), n(&a[1])) as f64),
            "stringLiterals" => {
                let mut spans: HashMap<i64, i64> = HashMap::new();
                let lits = string_literals(
                    &st(&a[0]),
                    &stack(1),
                    StringLiteralsOpts {
                        skip_js_regex: flag(2),
                        regex_spans: Some(&mut spans),
                    },
                );
                let lits = lits
                    .into_iter()
                    .map(|l| {
                        let mut o = Obj::new();
                        o.set("start", Value::Num(l.start as f64));
                        o.set("from", Value::Num(l.from as f64));
                        o.set("contents", Value::Str(l.contents));
                        o.set("closed", Value::Bool(l.closed));
                        Value::Obj(o)
                    })
                    .collect();
                let mut sp: Vec<(i64, i64)> = spans.into_iter().collect();
                sp.sort_unstable();
                Value::Arr(vec![
                    Value::Arr(lits),
                    Value::Arr(sp.into_iter().map(|(x, y)| nums(vec![x, y])).collect()),
                ])
            }
            "isRegexStart" => Value::Bool(is_regex_start(&st(&a[0]), n(&a[1]), flag(2))),
            "skipRegex" => Value::Num(skip_regex(&st(&a[0]), n(&a[1])) as f64),
            "lineStarts" => nums(line_starts(&st(&a[0]))),
            "lineAt" => {
                let starts: Vec<i64> = a[0].as_arr().unwrap().iter().map(n).collect();
                Value::Num(line_at(&starts, n(&a[1])) as f64)
            }
            "proseApostrophe" => Value::Bool(prose_apostrophe(&st(&a[0]), n(&a[1]))),
            "tagEnd" => Value::Num(tag_end(&st(&a[0]), n(&a[1]), None) as f64),
            "shownText" => {
                if a.len() > 1 {
                    let budget = Budget::new();
                    budget.add(n(&a[1]));
                    let out = shown_text(&st(&a[0]), Some(&budget));
                    Value::Arr(vec![Value::Str(out), Value::Num(budget.get() as f64)])
                } else {
                    Value::Str(shown_text(&st(&a[0]), None))
                }
            }
            "applyDirectives" => Value::Arr(
                apply_directives(&st(&a[0]), &stack(1))
                    .into_iter()
                    .map(|d| Value::Arr(vec![Value::Num(d.index as f64), Value::Str(d.text)]))
                    .collect(),
            ),
            "trailingArrowSpans" => nums(trailing_arrow_spans(&st(&a[0]), &stack(1), &st(&a[2]), &st(&a[3]))),
            other => panic!("unknown function {other}"),
        }
    }

    const CASES: &[(&str, &str)] = &[
        (r##"["blankComments","","js"]"##, r##""""##),
        (
            r##"["blankComments","😀 // 😀\n/* 😀 */ '😀'","js"]"##,
            r##""😀      \n         '😀'""##,
        ),
        (
            r##"["blankComments","😀 // 😀\n/* 😀 */ '😀'","web"]"##,
            r##""😀 // 😀\n/* 😀 */ '😀'""##,
        ),
        (
            r##"["blankComments","😀 // 😀\n/* 😀 */ '😀'","css"]"##,
            r##""😀      \n         '😀'""##,
        ),
        (
            r##"["blankComments","😀 // 😀\n/* 😀 */ '😀'","swift"]"##,
            r##""😀      \n         '😀'""##,
        ),
        (r##"["stringLiterals","","js",false]"##, r##"[[],[]]"##),
        (
            r##"["stringLiterals","😀 // 😀\n/* 😀 */ '😀'","js",false]"##,
            r##"[[{"start":18,"from":19,"contents":"😀","closed":true}],[]]"##,
        ),
        (r##"["stringLiterals","😀 // 😀\n/* 😀 */ '😀'","js",true]"##, r##"[[],[[16,22]]]"##),
        (
            r##"["stringLiterals","😀 // 😀\n/* 😀 */ '😀'","web",false]"##,
            r##"[[{"start":18,"from":19,"contents":"😀","closed":true}],[]]"##,
        ),
        (
            r##"["stringLiterals","😀 // 😀\n/* 😀 */ '😀'","web",true]"##,
            r##"[[{"start":18,"from":19,"contents":"😀","closed":true}],[]]"##,
        ),
        (r##"["blankLiquidComments","😀>)}}é😀<?"]"##, r##""😀>)}}é😀<?""##),
        (
            r##"["blankLiquidComments","\"---\nendcomment---\n\"\"\"/s\"😀"]"##,
            r##""\"---\nendcomment---\n\"\"\"/s\"😀""##,
        ),
        (
            r##"["blankLiquidComments","</script>endcommenté#}/@\"\"\"<?%"]"##,
            r##""</script>endcommenté#}/@\"\"\"<?%""##,
        ),
        (
            r##"["blankLiquidComments",">#}</script>return x<!--s<?>😀>/<%<%é>return "]"##,
            r##"">#}</script>return x<!--s<?>😀>/<%<%é>return ""##,
        ),
        (r##"["blankTemplateComments","😀>)}}é😀<?","a.liquid"]"##, r##""😀>)}}é😀<?""##),
        (
            r##"["blankTemplateComments","\"---\nendcomment---\n\"\"\"/s\"😀","a.liquid"]"##,
            r##""\"---\nendcomment---\n\"\"\"/s\"😀""##,
        ),
        (
            r##"["blankTemplateComments","</script>endcommenté#}/@\"\"\"<?%","a.liquid"]"##,
            r##""</script>endcommenté#}/@\"\"\"<?%""##,
        ),
        (
            r##"["blankTemplateComments",">#}</script>return x<!--s<?>😀>/<%<%é>return ","a.liquid"]"##,
            r##"">#}</script>return x<!--s<?>😀>/<%<%é>return ""##,
        ),
        (r##"["blankPairs","😀>)}}é😀<?","/*","}}"]"##, r##""😀>)}}é😀<?""##),
        (
            r##"["blankPairs","\"---\nendcomment---\n\"\"\"/s\"😀","<!--","*/"]"##,
            r##""\"---\nendcomment---\n\"\"\"/s\"😀""##,
        ),
        (
            r##"["blankPairs","</script>endcommenté#}/@\"\"\"<?%","{{","}}"]"##,
            r##""</script>endcommenté#}/@\"\"\"<?%""##,
        ),
        (
            r##"["blankPairs",">#}</script>return x<!--s<?>😀>/<%<%é>return ","/*","}}"]"##,
            r##"">#}</script>return x<!--s<?>😀>/<%<%é>return ""##,
        ),
        (r##"["isRegexStart","😀>)}}é😀<?",5,true]"##, r##"false"##),
        (r##"["isRegexStart","\r\n",-1,true]"##, r##"true"##),
        (r##"["isRegexStart","\"---\nendcomment---\n\"\"\"/s\"😀",24,true]"##, r##"false"##),
        (r##"["isRegexStart","</script>endcommenté#}/@\"\"\"<?%",-1,true]"##, r##"true"##),
        (
            r##"["isRegexStart",">#}</script>return x<!--s<?>😀>/<%<%é>return ",19,true]"##,
            r##"true"##,
        ),
        (r##"["skipRegex","😀>)}}é😀<?",5]"##, r##"11"##),
        (r##"["skipRegex","\"---\nendcomment---\n\"\"\"/s\"😀",24]"##, r##"27"##),
        (r##"["skipRegex","</script>endcommenté#}/@\"\"\"<?%",0]"##, r##"8"##),
        (r##"["skipRegex",">#}</script>return x<!--s<?>😀>/<%<%é>return ",19]"##, r##"32"##),
        (r##"["proseApostrophe","😀>)}}é😀<?",5]"##, r##"false"##),
        (r##"["proseApostrophe","\"---\nendcomment---\n\"\"\"/s\"😀",24]"##, r##"false"##),
        (r##"["proseApostrophe","</script>endcommenté#}/@\"\"\"<?%",-1]"##, r##"false"##),
        (
            r##"["proseApostrophe",">#}</script>return x<!--s<?>😀>/<%<%é>return ",19]"##,
            r##"false"##,
        ),
        (r##"["dartRawQuote","😀>)}}é😀<?",5]"##, r##"false"##),
        (r##"["dartRawQuote","\"---\nendcomment---\n\"\"\"/s\"😀",24]"##, r##"false"##),
        (r##"["dartRawQuote","</script>endcommenté#}/@\"\"\"<?%",-1]"##, r##"false"##),
        (
            r##"["dartRawQuote",">#}</script>return x<!--s<?>😀>/<%<%é>return ",19]"##,
            r##"false"##,
        ),
        (r##"["followsUrlOpen","😀>)}}é😀<?",5]"##, r##"false"##),
        (r##"["followsUrlOpen","\"---\nendcomment---\n\"\"\"/s\"😀",24]"##, r##"false"##),
        (r##"["followsUrlOpen","</script>endcommenté#}/@\"\"\"<?%",0]"##, r##"false"##),
        (
            r##"["followsUrlOpen",">#}</script>return x<!--s<?>😀>/<%<%é>return ",19]"##,
            r##"false"##,
        ),
        (r##"["insideUnquotedUrl","😀>)}}é😀<?",5]"##, r##"false"##),
        (r##"["insideUnquotedUrl","\"---\nendcomment---\n\"\"\"/s\"😀",24]"##, r##"false"##),
        (r##"["insideUnquotedUrl","</script>endcommenté#}/@\"\"\"<?%",0]"##, r##"false"##),
        (
            r##"["insideUnquotedUrl",">#}</script>return x<!--s<?>😀>/<%<%é>return ",19]"##,
            r##"false"##,
        ),
        (r##"["skipTripleQuoted","😀>)}}é😀<?",5,true]"##, r##"11"##),
        (r##"["skipTripleQuoted","-",0,true]"##, r##"1"##),
        (r##"["skipTripleQuoted","\"---\nendcomment---\n\"\"\"/s\"😀",24,true]"##, r##"27"##),
        (r##"["skipTripleQuoted","</script>endcommenté#}/@\"\"\"<?%",0,true]"##, r##"30"##),
        (
            r##"["skipTripleQuoted",">#}</script>return x<!--s<?>😀>/<%<%é>return ",19,true]"##,
            r##"45"##,
        ),
        (r##"["skipSwiftRawString","😀>)}}é😀<?",5]"##, r##"11"##),
        (r##"["skipSwiftRawString","\"---\nendcomment---\n\"\"\"/s\"😀",24]"##, r##"27"##),
        (r##"["skipSwiftRawString","</script>endcommenté#}/@\"\"\"<?%",0]"##, r##"30"##),
        (
            r##"["skipSwiftRawString",">#}</script>return x<!--s<?>😀>/<%<%é>return ",19]"##,
            r##"45"##,
        ),
        (r##"["lineStarts","😀>)}}é😀<?"]"##, r##"[0]"##),
        (r##"["lineStarts","\"---\nendcomment---\n\"\"\"/s\"😀"]"##, r##"[0,5,19]"##),
        (r##"["lineStarts","</script>endcommenté#}/@\"\"\"<?%"]"##, r##"[0]"##),
        (r##"["lineStarts",">#}</script>return x<!--s<?>😀>/<%<%é>return "]"##, r##"[0]"##),
        (r##"["hexColors","{}\n","xml"]"##, r##"[]"##),
        (
            r##"["hexColors","<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <string name=\"app_name\">Unslop</string>\n    <string name=\"launch\">🚀 Launch</string>\n</resources>\n","xml"]"##,
            r##"[]"##,
        ),
        (
            r##"["hexColors","<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <string name=\"app_name\">Unslop</string>\n    <string name=\"launch\">🚀 Launch</string>\n</resources>\n","js"]"##,
            r##"[]"##,
        ),
        (r##"["cssFunctionColors","{}\n"]"##, r##"[]"##),
        (
            r##"["cssFunctionColors","<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <string name=\"app_name\">Unslop</string>\n    <string name=\"launch\">🚀 Launch</string>\n</resources>\n"]"##,
            r##"[]"##,
        ),
        (r##"["swiftRgbColors","{}\n"]"##, r##"[]"##),
        (
            r##"["swiftRgbColors","<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <string name=\"app_name\">Unslop</string>\n    <string name=\"launch\">🚀 Launch</string>\n</resources>\n"]"##,
            r##"[]"##,
        ),
        (r##"["composeColors","{}\n"]"##, r##"[]"##),
        (
            r##"["composeColors","<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <string name=\"app_name\">Unslop</string>\n    <string name=\"launch\">🚀 Launch</string>\n</resources>\n"]"##,
            r##"[]"##,
        ),
        (r##"["lineAt",[0,4,9,9,15,30],-2]"##, r##"1"##),
        (r##"["stackForFile","a.swift"]"##, r##""swift""##),
        (r##"["commentStack","a.swift","js"]"##, r##""js""##),
        (r##"["commentStack","A.SWIFT","js"]"##, r##""js""##),
        (r##"["commentStack","x.blade.php","js"]"##, r##""js""##),
        (r##"["commentStack",".blade.php","js"]"##, r##""js""##),
        (r##"["commentStack","x.html.erb","js"]"##, r##""js""##),
        (r##"["commentStack","x.erb","js"]"##, r##""js""##),
        (r##"["commentStack","x.php","js"]"##, r##""js""##),
        (r##"["commentStack","dir/y.TSX","js"]"##, r##""js""##),
        (
            r##"["hexToHsl","7C3AED"]"##,
            r##"{"h":262.1229050279329,"s":0.8325581395348838,"l":0.5784313725490197}"##,
        ),
        (r##"["isSlopHue","7C3AED"]"##, r##"true"##),
        (r##"["isSaturated","7C3AED"]"##, r##"true"##),
        (
            r##"["trailingArrowSpans","<a href=\"/x\">Learn more <span aria-hidden=\"true\">&rarr;</span></a>","js","a.tsx","(?:\\u2192|->|-&gt;|&rarr;|&#8594;|&#x2192;|\\u00bb|&raquo;|\\u2197|&nearr;|\\u203a|&rsaquo;|\\u279c)"]"##,
            r##"[13]"##,
        ),
        (
            r##"["trailingArrowSpans","<a href=\"/x\">Learn <b>more</b> <span aria-hidden=\"true\">→</span></a>","js","a.tsx","(?:\\u2192|->|-&gt;|&rarr;|&#8594;|&#x2192;|\\u00bb|&raquo;|\\u2197|&nearr;|\\u203a|&rsaquo;|\\u279c)"]"##,
            r##"[13]"##,
        ),
        (
            r##"["trailingArrowSpans","<a href=\"/x\">Learn <b>more</b> <span aria-hidden=\"true\">→</span></a>","js","a.ts","(?:\\u2192|->|-&gt;|&rarr;|&#8594;|&#x2192;|\\u00bb|&raquo;|\\u2197|&nearr;|\\u203a|&rsaquo;|\\u279c)"]"##,
            r##"[]"##,
        ),
        (
            r##"["trailingArrowSpans","const C = () => (\n  <div>\n    <a href=\"/x\">Learn <b>more</b> <span aria-hidden=\"true\">→</span></a>\n  </div>\n);","js","a.ts","(?:\\u2192|->|-&gt;|&rarr;|&#8594;|&#x2192;|\\u00bb|&raquo;|\\u2197|&nearr;|\\u203a|&rsaquo;|\\u279c)"]"##,
            r##"[]"##,
        ),
        (
            r##"["trailingArrowSpans","<a href=\"/x\">Learn <b>more</b> <span aria-hidden=\"true\">→</span></a>","js","a.jsx","(?:\\u2192|->|-&gt;|&rarr;|&#8594;|&#x2192;|\\u00bb|&raquo;|\\u2197|&nearr;|\\u203a|&rsaquo;|\\u279c)"]"##,
            r##"[13]"##,
        ),
        (
            r##"["shownText","</Link>\né<!-- c -->Go <Link to=\"x\">`<script><a>`}</a><Link to=\"x\"><span aria-hidden=\"true\"><button><></b>/<script>}"]"##,
            r##""       \né<!-- c -->Go              `           `}                                                  <>    /        }""##,
        ),
        (
            r##"["shownText","</span>=>xGo '${{a}<></><Link to=\"x\"> `<!-- c -->é/* c */<span aria-hidden=\"true\">😀Go // c\n<=><span aria-hidden=\"true\">/* c */</a><span><>"]"##,
            r##""       =>xGo '$                                                                                                                            ""##,
        ),
        (
            r##"["shownText","<!-- c -->  =>=>>{{a}</>=><Link to=\"x\"></Link>}</button>{a}`😀</Link>{<span aria-hidden=\"true\">{<&rarr;é<a>→"]"##,
            r##""<!-- c -->  =>=>>                                          `😀                                              ""##,
        ),
        (
            r##"["shownText","<a>><span aria-hidden=\"true\">/<span aria-hidden=\"true\">😀<!-- c -->{a}<span aria-hidden=\"true\">&rarr;<b><a> &rarr;</span><a>\né/<!-- c -->{<>"]"##,
            r##""   >                         /                         😀<!-- c -->                                                         \né/<!-- c -->   ""##,
        ),
        (r##"["shownText","<<script>=><span>"]"##, r##""<        =>      ""##),
        (
            r##"["shownText","Go <button>}→// c\n</a>'<a><a></a></span><script>/* c */</>{a}</>// c\n</span>''"]"##,
            r##""Go         }→// c\n    '                         /* c */         // c\n       ''""##,
        ),
        (
            r##"["shownText","Go =></button>/* c */<>\"\"{a}// c\n<<a><!-- c -->{😀/* c */x→</a><button>&rarr;<!-- c -->\n<<b>"]"##,
            r##""Go =>         /* c */<>\"\"   // c\n<   <!-- c -->                                             ""##,
        ),
        (
            r##"["shownText","</button>\nx<></* c */😀<>}😀{a}{a}'<</button>\n</>&rarr;"]"##,
            r##""         \nx<>            }😀      '<         \n         ""##,
        ),
        (
            r##"["shownText","x<Link to=\"x\"><a><b><b>{a}<b>=>"]"##,
            r##""x                            =>""##,
        ),
        (
            r##"["shownText","<span aria-hidden=\"true\">></Link><"]"##,
            r##""                         >       <""##,
        ),
        (
            r##"["shownText","<b>'/* c */{a}=><button><a>`"]"##,
            r##""   '/* c */   =>           `""##,
        ),
        (
            r##"["shownText","Go {</span>\nx</Link></></script>/<script>></Link>}<!-- c --><!-- c --></script>😀<span aria-hidden=\"true\"><button>// c\n<</b><&rarr;"]"##,
            r##""Go                                                <!-- c --><!-- c -->         😀                                 // c\n<    <      ""##,
        ),
        (
            r##"["shownText","</b>{a}é<span></button></b>"]"##,
            r##""       é                   ""##,
        ),
        (
            r##"["shownText","<span></>${${\n'<span aria-hidden=\"true\"><Link to=\"x\"></Link>=>{a}é<span>`<script>{</a>}/<button></><script>\n>"]"##,
            r##""         $                                                                                                   ""##,
        ),
        (
            r##"["shownText","<Link to=\"x\">😀/* c */ <Link to=\"x\"><!-- c --></script></a>"]"##,
            r##""             😀/* c */              <!-- c -->             ""##,
        ),
        (
            r##"["shownText","'/// c\n <button><script><span aria-hidden=\"true\">${\n&rarr;</Link></b>/* c */=>"]"##,
            r##""'/// c\n                                          $                            ""##,
        ),
        (
            r##"["shownText","</button>\n><script>// c\n</><script>><Link to=\"x\">` </></b>{a} <a>'</script>Go }"]"##,
            r##""         \n>        // c\n           >             `               '         Go }""##,
        ),
        (
            r##"["shownText",">=>// c\n<button><<b><span aria-hidden=\"true\"><</a></Link>"]"##,
            r##"">=>// c\n        <                            <           ""##,
        ),
        (
            r##"["shownText","</Link>\né<!-- c -->Go <Link to=\"x\">`<script><a>`}</a><Link to=\"x\"><span aria-hidden=\"true\"><button><></b>/<script>}",9999992]"##,
            r##"["       \né<!-- c -->Go                                                                                              ",10000008]"##,
        ),
        (
            r##"["shownText","</span>=>xGo '${{a}<></><Link to=\"x\"> `<!-- c -->é/* c */<span aria-hidden=\"true\">😀Go // c\n<=><span aria-hidden=\"true\">/* c */</a><span><>",68]"##,
            r##"["       =>xGo '$                                                                                                                            ",73]"##,
        ),
        (
            r##"["tagEnd","</Link>\né<!-- c -->Go <Link to=\"x\">`<script><a>`}</a><Link to=\"x\"><span aria-hidden=\"true\"><button><></b>/<script>}",0]"##,
            r##"6"##,
        ),
        (
            r##"["tagEnd","</span>=>xGo '${{a}<></><Link to=\"x\"> `<!-- c -->é/* c */<span aria-hidden=\"true\">😀Go // c\n<=><span aria-hidden=\"true\">/* c */</a><span><>",128]"##,
            r##"130"##,
        ),
        (
            r##"["tagEnd","<!-- c -->  =>=>>{{a}</>=><Link to=\"x\"></Link>}</button>{a}`😀</Link>{<span aria-hidden=\"true\">{<&rarr;é<a>→",93]"##,
            r##"94"##,
        ),
        (
            r##"["tagEnd","<a>><span aria-hidden=\"true\">/<span aria-hidden=\"true\">😀<!-- c -->{a}<span aria-hidden=\"true\">&rarr;<b><a> &rarr;</span><a>\né/<!-- c -->{<>",18]"##,
            r##"28"##,
        ),
        (
            r##"["applyDirectives","<style>\n.a { @apply bg-red-500 text-white; }\n.b { @apply\n  px-4\n  py-2; }\n</style><div class=\"@apply x\">","css"]"##,
            r##"[[13,"@apply bg-red-500 text-white"],[50,"@apply\n  px-4\n  py-2"],[94,"@apply x\">"]]"##,
        ),
        (
            r##"["flutterColors","Color.fromARGB(255, 124, 58, 237) Color.fromARGB(255, 124, 58, 237)"]"##,
            r##"["7C3AED","7C3AED"]"##,
        ),
    ];

    #[test]
    fn matches_the_javascript() {
        let mut failures = Vec::new();
        for (call, want) in CASES {
            let input = json::parse(&s(call)).unwrap();
            let got = json::stringify(&run(&input), 0).unwrap();
            let want = json::stringify(&json::parse(&s(want)).unwrap(), 0).unwrap();
            if got != want {
                failures.push(format!("{call}\n  want {}\n  got  {}", lossy(&want), lossy(&got)));
            }
        }
        assert!(
            failures.is_empty(),
            "{} of {} differ:\n{}",
            failures.len(),
            CASES.len(),
            failures.join("\n")
        );
    }

    #[test]
    fn constants_match_the_javascript() {
        assert_eq!(STACK_BY_EXT.len(), 33);
        assert_eq!(stack_for_file(w!("Theme.SCSS")), Some("css"));
        assert_eq!(stack_for_file(w!("a.blade.php")), Some("web"));
        assert_eq!(stack_for_file(w!(".blade.php")), None);
        assert!(letter_reference().is_match(w!("eacute")));
        assert!(!letter_reference().is_match(w!("nbsp")));
        let mut r = character_reference();
        r.last_index = 2;
        assert_eq!(r.exec(w!("a &#233; b")).map(|m| m.s().to_vec()), Some(s("&#233;")));
    }
}
