use super::{S, lossy, s};

pub const SEP: &str = "/";

fn is_sep(c: u16) -> bool {
    c == u16::from(b'/')
}

const DOT: u16 = b'.' as u16;

fn normalize_string(path: &[u16], allow_above_root: bool) -> S {
    let mut res = S::new();
    let mut last_segment_length: i64 = 0;
    let mut last_slash: i64 = -1;
    let mut dots: i64 = 0;
    let mut code: u16 = 0;
    let len = path.len() as i64;
    let mut i: i64 = 0;
    while i <= len {
        if i < len {
            code = path[i as usize];
        } else if is_sep(code) {
            break;
        } else {
            code = u16::from(b'/');
        }
        if is_sep(code) {
            if last_slash == i - 1 || dots == 1 {
            } else if dots == 2 {
                let ends_with_dots = res.len() >= 2 && res[res.len() - 1] == DOT && res[res.len() - 2] == DOT;
                if res.len() < 2 || last_segment_length != 2 || !ends_with_dots {
                    if res.len() > 2 {
                        let last_slash_index = res.iter().rposition(|&c| is_sep(c));
                        match last_slash_index {
                            None => {
                                res.clear();
                                last_segment_length = 0;
                            }
                            Some(k) => {
                                res.truncate(k);
                                last_segment_length = res.len() as i64 - 1 - res.iter().rposition(|&c| is_sep(c)).map_or(-1, |p| p as i64);
                            }
                        }
                        last_slash = i;
                        dots = 0;
                        i += 1;
                        continue;
                    } else if !res.is_empty() {
                        res.clear();
                        last_segment_length = 0;
                        last_slash = i;
                        dots = 0;
                        i += 1;
                        continue;
                    }
                }
                if allow_above_root {
                    if !res.is_empty() {
                        res.extend(s("/.."));
                    } else {
                        res.extend(s(".."));
                    }
                    last_segment_length = 2;
                }
            } else {
                if !res.is_empty() {
                    res.push(u16::from(b'/'));
                }
                res.extend_from_slice(&path[(last_slash + 1) as usize..i as usize]);
                last_segment_length = i - last_slash - 1;
            }
            last_slash = i;
            dots = 0;
        } else if code == DOT && dots != -1 {
            dots += 1;
        } else {
            dots = -1;
        }
        i += 1;
    }
    res
}

pub fn cwd() -> S {
    match std::env::current_dir() {
        Ok(p) => s(&p.to_string_lossy()),
        Err(_) => s("/"),
    }
}

pub fn resolve(parts: &[&[u16]]) -> S {
    let mut resolved = S::new();
    let mut absolute = false;
    let mut i = parts.len() as i64 - 1;
    let cwd_value = cwd();
    while i >= -1 && !absolute {
        let path: &[u16] = if i >= 0 { parts[i as usize] } else { &cwd_value };
        i -= 1;
        if path.is_empty() {
            continue;
        }
        let mut next = path.to_vec();
        next.push(u16::from(b'/'));
        next.extend_from_slice(&resolved);
        resolved = next;
        absolute = is_sep(path[0]);
    }
    resolved = normalize_string(&resolved, !absolute);
    if absolute {
        let mut out = s("/");
        out.extend(resolved);
        return out;
    }
    if resolved.is_empty() { s(".") } else { resolved }
}

pub fn normalize(path: &[u16]) -> S {
    if path.is_empty() {
        return s(".");
    }
    let absolute = is_sep(path[0]);
    let trailing = is_sep(path[path.len() - 1]);
    let mut p = normalize_string(path, !absolute);
    if p.is_empty() {
        if absolute {
            return s("/");
        }
        return if trailing { s("./") } else { s(".") };
    }
    if trailing {
        p.push(u16::from(b'/'));
    }
    if absolute {
        let mut out = s("/");
        out.extend(p);
        return out;
    }
    p
}

pub fn is_absolute(path: &[u16]) -> bool {
    !path.is_empty() && is_sep(path[0])
}

pub fn join(parts: &[&[u16]]) -> S {
    let mut joined: Option<S> = None;
    for p in parts {
        if !p.is_empty() {
            match &mut joined {
                None => joined = Some(p.to_vec()),
                Some(j) => {
                    j.push(u16::from(b'/'));
                    j.extend_from_slice(p);
                }
            }
        }
    }
    match joined {
        None => s("."),
        Some(j) => normalize(&j),
    }
}

pub fn relative(from: &[u16], to: &[u16]) -> S {
    if from == to {
        return S::new();
    }
    let from = resolve(&[from]);
    let to = resolve(&[to]);
    if from == to {
        return S::new();
    }
    let from_start = 1usize;
    let from_end = from.len();
    let from_len = from_end - from_start;
    let to_start = 1usize;
    let to_len = to.len() - to_start;
    let length = from_len.min(to_len);
    let mut last_common_sep: i64 = -1;
    let mut i = 0usize;
    while i < length {
        let fc = from[from_start + i];
        if fc != to[to_start + i] {
            break;
        } else if is_sep(fc) {
            last_common_sep = i as i64;
        }
        i += 1;
    }
    if i == length {
        if to_len > length {
            if is_sep(to[to_start + i]) {
                return to[to_start + i + 1..].to_vec();
            }
            if i == 0 {
                return to[to_start + i..].to_vec();
            }
        } else if from_len > length {
            if is_sep(from[from_start + i]) {
                last_common_sep = i as i64;
            } else if i == 0 {
                last_common_sep = 0;
            }
        }
    }
    let mut out = S::new();
    let mut k = from_start as i64 + last_common_sep + 1;
    while k <= from_end as i64 {
        if k == from_end as i64 || is_sep(from[k as usize]) {
            if out.is_empty() {
                out.extend(s(".."));
            } else {
                out.extend(s("/.."));
            }
        }
        k += 1;
    }
    let rest_start = (to_start as i64 + last_common_sep) as usize;
    out.extend_from_slice(&to[rest_start..]);
    out
}

pub fn dirname(path: &[u16]) -> S {
    if path.is_empty() {
        return s(".");
    }
    let has_root = is_sep(path[0]);
    let mut end: i64 = -1;
    let mut matched_slash = true;
    let mut i = path.len() as i64 - 1;
    while i >= 1 {
        if is_sep(path[i as usize]) {
            if !matched_slash {
                end = i;
                break;
            }
        } else {
            matched_slash = false;
        }
        i -= 1;
    }
    if end == -1 {
        return if has_root { s("/") } else { s(".") };
    }
    if has_root && end == 1 {
        return s("//");
    }
    path[..end as usize].to_vec()
}

pub fn basename(path: &[u16]) -> S {
    let mut start = 0usize;
    let mut end: i64 = -1;
    let mut matched_slash = true;
    let mut i = path.len() as i64 - 1;
    while i >= 0 {
        if is_sep(path[i as usize]) {
            if !matched_slash {
                start = i as usize + 1;
                break;
            }
        } else if end == -1 {
            matched_slash = false;
            end = i + 1;
        }
        i -= 1;
    }
    if end == -1 {
        return S::new();
    }
    path[start..end as usize].to_vec()
}

pub fn extname(path: &[u16]) -> S {
    let mut start_dot: i64 = -1;
    let mut start_part: i64 = 0;
    let mut end: i64 = -1;
    let mut matched_slash = true;
    let mut pre_dot_state: i64 = 0;
    let mut i = path.len() as i64 - 1;
    while i >= 0 {
        let code = path[i as usize];
        if is_sep(code) {
            if !matched_slash {
                start_part = i + 1;
                break;
            }
            i -= 1;
            continue;
        }
        if end == -1 {
            matched_slash = false;
            end = i + 1;
        }
        if code == DOT {
            if start_dot == -1 {
                start_dot = i;
            } else if pre_dot_state != 1 {
                pre_dot_state = 1;
            }
        } else if start_dot != -1 {
            pre_dot_state = -1;
        }
        i -= 1;
    }
    if start_dot == -1 || end == -1 || pre_dot_state == 0 || (pre_dot_state == 1 && start_dot == end - 1 && start_dot == start_part + 1) {
        return S::new();
    }
    path[start_dot as usize..end as usize].to_vec()
}

pub fn to_os(path: &[u16]) -> std::path::PathBuf {
    std::path::PathBuf::from(lossy(path))
}

pub fn from_os(path: &std::path::Path) -> S {
    s(&path.to_string_lossy())
}
