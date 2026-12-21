use std::collections::{HashMap, HashSet};

use unicode_normalization::UnicodeNormalization;

use super::Ctx;
use crate::detect::helpers::*;
use crate::js::*;
use crate::re;

fn mlen(m: &M) -> i64 {
    m.s().len() as i64
}

fn word_count(text: &[u16]) -> usize {
    split_re(trim(text), &re!(r"\s+")).len()
}

pub fn buzzword_copy(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let re = re!(
        r"\bunlock(?:s|ed|ing)?\s+(?:(?:your|the)\s+(?:full\s+)?potential|the\s+(?:full\s+)?power\s+of\b)|\bseamless(?:ly)?\b|\beffortless(?:ly)?\b|\bsupercharg(?:e|es|ed|ing)\b|all in one place|\bnext[- ]level\b|\bnext[- ]gen(?:eration)?\b(?!\s+of\b)|\belevat(?:e|es|ed|ing) your\b|\bgame(?:[- ]?chang(?:er|ing)|[- ]changers)\b|\bbest[- ]in[- ]class\b|\bworld[- ]class\b|\bstate[- ]of[- ]the[- ]art\b|\bfuture[- ]proof\b|\bindustry[- ]leading\b|\bunparalleled\b|\brevolutioni[sz](?:e|es|ed|ing)\b|\brevolutionary\s+(?:platform|app|tool|tools?|experience|approach|solution|technology|product|way|new)\b|\bunleash(?:es|ed|ing)?\b|\bempower(?:s|ing)? you|\bstreamlin(?:e|es|ed|ing) your\b|\bcutting[- ]edge\b|\bharness(?:es|ed|ing)? the power\b|\bfast[- ]paced world\b|\bsay goodbye to\b|\ball[- ]in[- ]one\b|\bboost(?:s|ed|ing)? your productivity\b|\btransform(?:s|ed|ing)? the way you\b|\bblazing(?:ly)?[- ]fast\b|\blightning[- ]fast\b",
        "i"
    );
    let mut hits = Vec::new();
    for m in matches(&re, code) {
        let idx = m.idx();
        let m0 = m.s();
        let len = mlen(&m);
        let back = sub(code, 0.max(idx - 300), idx);
        let before = sub_from(back, last_index_of(back, w!("\n")) + 1);
        let after = sub(code, idx + len, idx + len + 3);
        if re!(r#"\b(?:import|export)\b[^;"'`]*\bfrom\s*["'`][^"'`\n]*$"#).test(back) {
            continue;
        }
        if re!(r#"\b(?:import|require)\s*\(\s*["'`][^"'`\n]*$"#).test(back) {
            continue;
        }
        if re!(r#"(?:^|[\n;])\s*import\s+["'`][^"'`\n]*$"#).test(back) {
            continue;
        }
        if re!(r#"^\s*import\b[^"'`;]*$"#).test(before) {
            continue;
        }
        if re!(r"(?:^|[\n;])\s*(?:import|export)\s+(?:type\s+)?(?:\w+\s*,\s*)?\{[^};`]*$").test(sub(code, 0.max(idx - 2000), idx)) {
            continue;
        }
        if re!(r"^unleash(?:es|ed|ing)?$", "i").test(m0) && re!(r"\b(?:const|let|var|new)\s+$").test(before) {
            continue;
        }
        if re!(r"^all[- ]in[- ]one$", "i").test(m0)
            && re!(r"^\s+(?:apps|tools|suites|platforms)\b", "i").test(sub(code, idx + len, idx + len + 12))
        {
            continue;
        }
        if re!(r"^unleash(?:es|ed|ing)?$").test(m0)
            && (re!(r"^\.[A-Za-z_$]").test(after)
                || (re!(r"\{[^{}]*$").test(before) && re!(r"[{,]\s*$").test(before) && re!(r"^\s*[:,}]").test(after)))
        {
            continue;
        }
        if !re!(r"\s").test(m0)
            && (re!(r"[/\-_A-Za-z0-9]$").test(before)
                || re!(r"[_\d]|[a-z][A-Z]").test(m0)
                || (re!(r"\.$").test(before)
                    && (re!(r#"^\s*(?:$|[{"'`)\]])"#).test(after) || (re!(r"^[a-z]").test(m0) && re!(r"^\s*[,:;]").test(after))))
                || re!(r"^(?:[/\-_A-Za-z0-9]|\.[a-z_$0-9])").test(after))
        {
            continue;
        }
        if re!(r#"<[^<>]*\sclass(?:Name)?\s*=\s*\{?\s*(?:"[^"]*|'[^']*|`[^`]*)$"#).test(before) {
            continue;
        }
        hits.push(idx);
    }
    hits
}

struct Greeting {
    index: i64,
    text: S,
}

fn strip_marks_lower(word: &[u16]) -> S {
    let nfd: S = lossy(word).nfd().collect::<String>().encode_utf16().collect();
    to_lower(&replace(&nfd, &mut re!(r"\p{M}", "gu"), w!("")))
}

pub fn welcome_back(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let file = ctx.file;
    let stack = ctx.stack;
    let mut hits = Vec::new();
    let mut prefix_pattern = re!(
        r"\b(?:welcome back|(?:nice|good) to see you(?: again)?|welcome|good (?:morning|afternoon|evening)|good \$\{\w+\}|(?:hello|hi|hey|hola|ciao|salut)(?:\s+there)?|bienvenido(?:\s+de\s+nuevo|\s+a\s+casa)?|bem-vindo de volta|bentornato)\s*,\s*$",
        "iu"
    );
    let mut wrapped_end_boundary = re!(
        r#"^(?:\s*[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]+)?\s*(?:[!?.]|["'`}]|<|$)"#,
        "iu"
    );
    let mut greeting_code: Option<S> = None;
    for tag in matches(&re!(r"<(strong|b|em|span)(?=[\s/>])", "giu"), code) {
        let range_start = 0.max(tag.idx() - 200);
        let prefix = sub(code, range_start, tag.idx());
        if !prefix_pattern.test(prefix) {
            continue;
        }
        let tag_end_index = walk_tag(code, tag.idx() + mlen(&tag), None, None);
        if tag_end_index == -1 || re!(r"\/\s*$").test(sub(code, tag.idx() + mlen(&tag), tag_end_index)) {
            continue;
        }
        let gc = greeting_code.get_or_insert_with(|| code.to_vec());
        let canonical = cat(&[w!("<"), tag.g(1).unwrap_or_default(), w!(">")]);
        let mut i = tag.idx();
        while i <= tag_end_index {
            let replacement = ch(&canonical, i - tag.idx());
            let value = replacement.unwrap_or(if is(code, i, '\n') { u16::from(b'\n') } else { u16::from(b' ') });
            if (i as usize) < gc.len() {
                gc[i as usize] = value;
            }
            i += 1;
        }
    }
    let match_code: &[u16] = match &greeting_code {
        Some(g) => g,
        None => code,
    };
    let mut welcome_matches: Vec<Greeting> = matches(
        &re!(
            r#"\b(?:(?:welcome back|(?:nice|good) to see you again)\s*(?:,\s*(?:<(?:strong|b|em|span)(?=[\s/>])[^>\n]*>\s*)?(?:\$?\{[^}\n]{0,200}\}|\\\((?:[^()\n]|\([^()\n]*\))*\)|\$[A-Za-z_]\w*|%(?:\d+\$)?[sd@]|<%[=-][^%\n]*%>|\p{L}[\p{L}\p{M}'’\-]*(?:\s+\p{L}[\p{L}\p{M}'’\-]*)?))?|(?:welcome|(?:nice|good) to see you|good (?:morning|afternoon|evening)|good \$\{\w+\}|(?:hello|hi|hey|hola|ciao|salut)(?:\s+there)?|bienvenido(?:\s+de\s+nuevo|\s+a\s+casa)?|bem-vindo de volta|bentornato)\s*,\s*(?:<(?:strong|b|em|span)(?=[\s/>])[^>\n]*>\s*)?(?:\$?\{[^}\n]{0,200}\}|\\\((?:[^()\n]|\([^()\n]*\))*\)|\$[A-Za-z_]\w*|%(?:\d+\$)?[sd@]|<%[=-][^%\n]*%>|\p{L}[\p{L}\p{M}'’\-]*(?:\s+\p{L}[\p{L}\p{M}'’\-]*)?)|(?:welcome back|welcome|hello|hi|hey|good (?:morning|afternoon|evening)|good \$\{\w+\}|bienvenido(?:\s+de\s+nuevo|\s+a\s+casa)?)\s+(?:\$?\{[^}\n]{0,200}\}|\\\((?:[^()\n]|\([^()\n]*\))*\)|\$[A-Za-z_]\w*|%(?:\d+\$)?[sd@]|<%[=-][^%\n]*%>))(?=(?:\s*[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]+)?\s*(?:[!?.]|["'`}]|<|$))"#,
            "iu"
        ),
        match_code,
    )
    .map(|m| Greeting { index: m.idx(), text: m.s().to_vec() })
    .collect();
    let concatenated_name_pattern = re!(
        r#"(["'])((?:welcome back|(?:nice|good) to see you(?: again)?|welcome|good (?:morning|afternoon|evening)|hello|hi|hey|hola|ciao|salut|bienvenido(?:\s+de\s+nuevo|\s+a\s+casa)?|bem-vindo de volta|bentornato)\s*,)\s*\1[ \t]*\+[ \t]*([A-Za-z_$][\w$]*(?:(?:\?\.|\.)[A-Za-z_$][\w$]*)*)(?=[ \t]*(?:\+[ \t]*["'][!?.,;:]+["']|[;),}\]]|[!?.]|\r?\n|$))"#,
        "giu"
    );
    for concat in matches(&concatenated_name_pattern, code) {
        welcome_matches.push(Greeting {
            index: concat.idx() + 1,
            text: cat(&[
                concat.g(2).unwrap_or(w!("undefined")),
                w!(" "),
                concat.g(3).unwrap_or(w!("undefined")),
            ]),
        });
    }
    for m in &welcome_matches {
        let m0 = &m.text[..];
        let m_len = m0.len() as i64;
        let comma_greeting = re!(
            r"^(?:welcome back|(?:nice|good) to see you(?: again)?|welcome|good (?:morning|afternoon|evening)|good \$\{\w+\}|(?:hello|hi|hey|hola|ciao|salut)(?:\s+there)?|bienvenido(?:\s+de\s+nuevo|\s+a\s+casa)?|bem-vindo de volta|bentornato)\s*,",
            "i"
        )
        .test(m0);
        let comma = if comma_greeting { index_of(m0, w!(",")) } else { -1 };
        if comma != -1 {
            let original_match = sub(code, m.index, m.index + m_len);
            let comma_text = sub_from(original_match, comma + 1);
            let opening_tag = re!(r"^\s*<(strong|b|em|span)(?=[\s/>])", "iu").exec(comma_text);
            let mut after: S = trim(comma_text).to_vec();
            if re!(r"^\s*<(?!%)").test(comma_text) && opening_tag.is_none() {
                continue;
            }
            if let Some(opening_tag) = &opening_tag {
                let tag_start = m.index + comma + 1 + index_of(opening_tag.s(), w!("<"));
                let tag_end_index = walk_tag(code, tag_start, None, None);
                if tag_end_index == -1 || re!(r"\/\s*$").test(sub(code, tag_start, tag_end_index)) {
                    continue;
                }
                after = trim(sub(code, tag_end_index + 1, m.index + m_len)).to_vec();
                let match_end = m.index + m_len;
                let mut closing_pattern = Re::new(&cat(&[w!("</"), opening_tag.g(1).unwrap_or(w!("undefined")), w!(r"\s*>")]), "giu");
                closing_pattern.last_index = match_end as usize;
                let Some(closing_tag) = closing_pattern.exec(code) else {
                    continue;
                };
                if !re!(r"^[\s!?.}\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]*$", "u").test(sub(
                    code,
                    match_end,
                    closing_tag.idx(),
                )) {
                    continue;
                }
                if !wrapped_end_boundary.test(sub_from(code, closing_tag.idx() + mlen(&closing_tag))) {
                    continue;
                }
            }
            if re!(r"^I(?:['’]m| am)\b", "i").test(&after) {
                continue;
            }
            if re!(r"^(?:soy|somos|inicia|inicie|entra|entre|accede|acceda)\b", "i").test(&after) {
                continue;
            }
            let word = re!(r"^\p{L}[\p{L}\p{M}'’\-]*", "u").exec(&after);
            let base = word.map(|w| strip_marks_lower(w.s()));
            if let Some(base) = &base
                && !base.is_empty()
                && [
                    "world", "there", "everyone", "all", "mundo", "ca", "come", "tutti", "ragazzi", "tout", "ola",
                ]
                .iter()
                .any(|x| eq(base, x))
            {
                continue;
            }
        }
        if includes(m0, w!("<%-")) && !re!(r"\.ejs$", "i").test(file) {
            continue;
        }
        if inside_log_call(code, m.index, stack) {
            continue;
        }
        if inside_code_sample(code, m.index) {
            continue;
        }
        hits.push(m.index);
    }
    hits
}

fn is_vague_text(s: &[u16]) -> bool {
    re!(r"^(?:submit|click here|tap here)$", "i").test(s)
}

fn has_vague_label(slice: &[u16]) -> bool {
    let first = re!(r#"^\(\s*["']([^"']+)["']"#).exec(slice);
    if let Some(first) = &first
        && is_vague_text(first.g(1).unwrap_or_default())
    {
        return true;
    }
    for t in matches(&re!(r#"\b(?:Text|Label)\s*\(\s*(?:text\s*=\s*)?["']([^"']+)["']"#), slice) {
        if is_vague_text(t.g(1).unwrap_or_default()) {
            return true;
        }
    }
    false
}

struct TagEvent {
    at: i64,
    name: S,
    open: bool,
    button: bool,
}

pub fn vague_button(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let mut config_vars: HashSet<S> = match_all(
        code,
        &re!(r"\b(?:let|var)\s+(\w+)[^=\n]*=\s*UIButton\.Configuration\.\w+\s*\(", "g"),
    )
    .iter()
    .map(|c| c.g(1).unwrap_or(w!("undefined")).to_vec())
    .collect();
    for c in match_all(
        code,
        &re!(r"\b(?:let|var)\s+(\w+)\s*:\s*UIButton\.Configuration[?!]?\s*=\s*\.\w+\s*\(", "g"),
    ) {
        config_vars.insert(c.g(1).unwrap_or(w!("undefined")).to_vec());
    }
    let mut hits: Vec<i64> = matches(
        &re!(
            r#"(?:title|label|text)\s*[=:]\s*(?:\{\s*)?(["'`])(?:Submit|Click here|Tap here)\1"#,
            "i"
        ),
        code,
    )
    .filter(|m| {
        let before = sub(code, 0.max(m.idx() - 80), m.idx());
        let receiver = re!(r"(\w+)\s*[?!]*\s*\.\s*$").exec(before);
        if let Some(receiver) = receiver {
            let r1 = receiver.g(1).unwrap_or_default();
            if eq(r1, "configuration") {
                let owner = re!(r"(\w+)\s*[?!]*\s*\.\s*configuration\s*[?!]*\s*\.\s*$").exec(before);
                if let Some(owner) = owner {
                    return re!(r"(?:button|btn)$", "i").test(owner.g(1).unwrap_or_default());
                }
                return config_vars.contains(r1);
            }
            return re!(r"(?:button|btn)$", "i").test(r1) || config_vars.contains(r1);
        }
        if re!(r"^title\s*=", "i").test(m.s())
            && re!(r"\s$").test(before)
            && re!(r"^<[a-z][a-z\d]*(?![\w.:-])").test(&owner_tag(code, m.idx(), false).unwrap_or_default())
        {
            return false;
        }
        !re!(r"\b(?:Text|Label)\s*\(\s*$").test(before)
    })
    .map(|m| m.idx())
    .collect();
    let tag_budget = Budget::new();
    let labels: Vec<M> = matches(
        &re!(
            r#">\s*(?:\{\s*(["'`])\s*(?:Submit|Click here|Tap here)(?:\s*(?:→|›|»|&rarr;|&raquo;|!))?\s*\1\s*\}|(?:Submit|Click here|Tap here)(?:\s*(?:→|›|»|&rarr;|&raquo;|!))?)\s*<"#,
            "i"
        ),
        code,
    )
    .collect();
    if !labels.is_empty() {
        let button_tag = re!(
            r"<(\/?)(a|button|Link|NavLink|RouterLink|router-link|NuxtLink|nuxt-link|Pressable|Touchable\w*|[A-Za-z][\w.:-]*?(?:button|btn))(?=[\s/>])",
            "gi"
        );
        let mut events: Vec<TagEvent> = Vec::new();
        let mut read_to = code.len() as i64;
        for t in matches(&button_tag, code) {
            if tag_budget.get() > SCAN_BUDGET {
                read_to = t.idx();
                break;
            }
            let t2 = t.g(2).unwrap_or_default();
            let name = to_lower(t2);
            if t.g(1).is_some_and(|g| !g.is_empty()) {
                events.push(TagEvent {
                    at: t.idx() + mlen(&t),
                    name,
                    open: false,
                    button: false,
                });
                continue;
            }
            let close = budgeted_tag_end(code, t.idx() + mlen(&t), &tag_budget, None);
            if close == -1 || is(code, close - 1, '/') {
                continue;
            }
            events.push(TagEvent {
                at: close,
                name,
                open: true,
                button: !eq(t2, "link"),
            });
        }
        sort_by(&mut events, |a, b| (a.at - b.at) as f64);
        let mut open: HashMap<S, Vec<bool>> = HashMap::new();
        let mut open_buttons = 0i64;
        let mut next = 0usize;
        for m in &labels {
            if m.idx() >= read_to {
                break;
            }
            while next < events.len() && events[next].at <= m.idx() {
                let e = &events[next];
                let stack = open.entry(e.name.clone()).or_default();
                if e.open {
                    stack.push(e.button);
                    if e.button {
                        open_buttons += 1;
                    }
                } else if !stack.is_empty() && stack.pop() == Some(true) {
                    open_buttons -= 1;
                }
                next += 1;
            }
            if open_buttons > 0 {
                hits.push(m.idx());
            }
        }
    }
    let budget = Budget::new();
    for m in matches(&re!(r"<input\b", "i"), code) {
        if budget.get() > SCAN_BUDGET {
            break;
        }
        let end = budgeted_tag_end(code, m.idx() + mlen(&m), &budget, None);
        let raw = if end == -1 {
            sub_from(code, m.idx())
        } else {
            sub(code, m.idx(), end)
        };
        let bare = replace(raw, &mut re!(r#""[^"]*"|'[^']*'"#, "g"), w!(r#""""#));
        let tag = replace(
            raw,
            &mut re!(r#"(?<![\w-])(?!type\b|value\b)[\w:@.-]+\s*=\s*(?:"[^"]*"|'[^']*')"#, "gi"),
            w!(""),
        );
        let ty = re!(
            r#"(?<![\w-])type\s*=\s*(?:"(submit|button)"|'(submit|button)'|(submit|button)|\{\s*(?:"(submit|button)"|'(submit|button)'|`(submit|button)`)\s*\})(?![\w-])"#,
            "i"
        )
        .exec(&tag);
        let type_value: Option<S> = ty.as_ref().map(|t| {
            t.g(1)
                .or(t.g(2))
                .or(t.g(3))
                .or(t.g(4))
                .or(t.g(5))
                .or(t.g(6))
                .unwrap_or(w!("undefined"))
                .to_vec()
        });
        if type_value.as_ref().is_some_and(|v| !v.is_empty())
            && re!(
                r#"(?<![\w-])value\s*=\s*(?:\{\s*(["'`])(?:Submit|Click here|Tap here)\1\s*\}|(["'])(?:Submit|Click here|Tap here)\2|Submit(?=\s|\/?$))"#,
                "i"
            )
            .test(&tag)
        {
            hits.push(m.idx());
            continue;
        }
        let supplies_value = re!(
            r"(?<![\w-])(?:\[(?:attr\.)?value\]|v-bind:value|:value|value|\{value\})(?=[\s=/>]|$)",
            "i"
        )
        .test(&bare)
            || re!(r"(?<![\w-])v-bind(?=\s*=)", "i").test(&bare);
        if let Some(tv) = &type_value
            && !tv.is_empty()
            && re!(r"^submit$", "i").test(tv)
            && !supplies_value
            && !re!(r"\{\s*\.\.\.").test(&bare)
        {
            hits.push(m.idx());
        }
    }
    let native_button = re!(
        r"\b(?:(ExtendedFloatingActionButton|FloatingActionButton\.extended)|(?:ElevatedButton|TextButton|OutlinedButton|FilledTonalButton|FilledButton|CupertinoButton|Button)(?:\.\w+)?)\s*\("
    );
    let flutter_label = re!(r"\s*label\s*:\s*", "y");
    let compose_text = re!(r"\s*text\s*=\s*", "y");
    for m in matches(&native_button, code) {
        if budget.get() > SCAN_BUDGET {
            break;
        }
        let open = m.idx() + mlen(&m) - 1;
        let args_end = close_of(code, open);
        let lambda = re!(r"^\s*\{").exec(sub_from(code, args_end));
        let end = match &lambda {
            Some(l) => close_of(code, args_end + mlen(l) - 1),
            None => args_end,
        };
        budget.add(end - m.idx());
        if let Some(m1) = m.g(1) {
            let label: S = if eq(m1, "FloatingActionButton.extended") {
                named_call_argument(code, open + 1, args_end - 1, Some(&flutter_label))
            } else {
                let named = named_call_argument(code, open + 1, args_end - 1, Some(&compose_text));
                if named.is_empty() { slice(code, args_end, end) } else { named }
            };
            if has_vague_label(&label) {
                hits.push(m.idx());
            }
            continue;
        }
        let trailing_label = re!(r"^\s*label\s*:\s*\{").exec(sub_from(code, end));
        if let Some(trailing_label) = &trailing_label {
            let label_open = end + mlen(trailing_label) - 1;
            let label_end = close_of(code, label_open);
            if has_vague_label(sub(code, label_open, label_end)) {
                hits.push(m.idx());
            }
        } else if has_vague_label(sub(code, open, end)) {
            hits.push(m.idx());
        }
    }
    for m in matches(&re!(r"\bButton\s*\{"), code) {
        if budget.get() > SCAN_BUDGET {
            break;
        }
        let action_open = m.idx() + mlen(&m) - 1;
        let action_end = close_of(code, action_open);
        budget.add(action_end - m.idx());
        let Some(trailing_label) = re!(r"^\s*label\s*:\s*\{").exec(sub_from(code, action_end)) else {
            continue;
        };
        let label_open = action_end + mlen(&trailing_label) - 1;
        let label_end = close_of(code, label_open);
        if has_vague_label(sub(code, label_open, label_end)) {
            hits.push(m.idx());
        }
    }
    for m in matches(&re!(r#"\bsetTitle\s*\(\s*"([^"\\]*)"\s*,\s*for\s*:"#), code) {
        if is_vague_text(m.g(1).unwrap_or_default()) {
            hits.push(m.idx());
        }
    }
    let mut vague_labels: Vec<i64> = Vec::new();
    let link_tags: Vec<M> = matches(
        &re!(
            r"<(a|button|Link|NavLink|RouterLink|router-link|NuxtLink|nuxt-link)(?=[\s/>])",
            "gi"
        ),
        code,
    )
    .collect();
    let close_tags: Vec<M> = matches(
        &re!(r"<\/(?:a|button|Link|NavLink|RouterLink|router-link|NuxtLink|nuxt-link)\b", "i"),
        code,
    )
    .collect();
    let full_close_tags: Vec<M> = matches(
        &re!(r"<\/(?:a|button|Link|NavLink|RouterLink|router-link|NuxtLink|nuxt-link)\s*>", "i"),
        code,
    )
    .collect();
    let mut hidden_text = re!(
        r#"(?:class|className)\s*=\s*(?:"[^"]*|'[^']*|\{[^}]*)?(?:sr-only|visually-hidden)"#,
        "y"
    );
    let mut hidden_open = re!(r#"(?:class|className)\s*=\s*(["'{])?"#, "y");
    let class_at: Vec<i64> = matches(&re!(r"class"), code).map(|c| c.idx()).collect();
    let mut next_class = 0usize;
    let link_budget = Budget::new();
    let mut next_link = 0usize;
    let mut enclosing: Option<&M> = None;
    let mut enclosing_end: Option<i64> = None;
    let mut enclosing_labelled = false;
    let mut next_close = 0usize;
    let mut last_close: Option<&M> = None;
    let mut next_full_close = 0usize;
    let mut hidden_end: i64 = -1;
    let mut hidden_from: i64 = -1;
    for m in matches(
        &re!(
            r">\s*(Learn more|Read more|See more|Details|More)\s*(?:(?:→|›|»|&rarr;|&raquo;)\s*)?<",
            "gi"
        ),
        code,
    ) {
        if link_budget.get() > SCAN_BUDGET {
            break;
        }
        while next_link < link_tags.len() && link_tags[next_link].idx() + mlen(&link_tags[next_link]) <= m.idx() {
            enclosing = Some(&link_tags[next_link]);
            enclosing_end = None;
            next_link += 1;
        }
        let Some(enc) = enclosing else {
            continue;
        };
        if enclosing_end.is_none() {
            let ee = budgeted_tag_end(code, enc.idx() + mlen(enc), &link_budget, None);
            enclosing_end = Some(ee);
            let tag = if ee == -1 {
                sub_from(code, enc.idx())
            } else {
                sub(code, enc.idx(), ee + 1)
            };
            enclosing_labelled = re!(r"[\s:]aria-label\s*=|[\s:]aria-labelledby\s*=").test(tag);
        }
        let ee = enclosing_end.unwrap_or(-1);
        while next_close < close_tags.len() && close_tags[next_close].idx() + mlen(&close_tags[next_close]) <= m.idx() {
            last_close = Some(&close_tags[next_close]);
            next_close += 1;
        }
        if ee != -1 && last_close.is_some_and(|lc| lc.idx() >= ee) {
            continue;
        }
        if enclosing_labelled {
            continue;
        }
        let label_end = m.idx() + mlen(&m) - 1;
        while next_full_close < full_close_tags.len() && full_close_tags[next_full_close].idx() < label_end {
            next_full_close += 1;
        }
        if next_full_close == full_close_tags.len() {
            if re!(r#"(?:class|className)\s*=\s*(?:"[^"]*|'[^']*|\{[^}]*)?(?:sr-only|visually-hidden)"#).test(sub(
                code,
                label_end,
                label_end + 200,
            )) {
                continue;
            }
        } else {
            let end = full_close_tags[next_full_close].idx();
            if end != hidden_end {
                hidden_end = end;
                hidden_from = -1;
                let text = sub(code, 0, end);
                while next_class < class_at.len() && class_at[next_class] < label_end {
                    next_class += 1;
                }
                let mut i = next_class;
                while i < class_at.len() && class_at[i] < end {
                    let x = class_at[i];
                    i += 1;
                    hidden_open.last_index = x as usize;
                    let Some(open) = hidden_open.exec(text) else {
                        continue;
                    };
                    let stop = match open.g(1) {
                        Some(q) if !q.is_empty() => {
                            let closer: &[u16] = if eq(q, "{") { w!("}") } else { q };
                            index_of_from(text, closer, hidden_open.last_index as i64)
                        }
                        _ => hidden_open.last_index as i64,
                    };
                    link_budget.add((if stop == -1 { end } else { stop }) - x + 1);
                    if link_budget.get() > SCAN_BUDGET {
                        break;
                    }
                    hidden_text.last_index = x as usize;
                    if hidden_text.test(text) {
                        hidden_from = x;
                    }
                }
                if link_budget.get() > SCAN_BUDGET {
                    break;
                }
            }
            if hidden_from >= label_end {
                continue;
            }
        }
        vague_labels.push(m.idx());
    }
    for m in matches(
        &re!(
            r#"\bButton\s*\(\s*"(Learn more|Read more|See more|Details|More)"|\bText\s*\(\s*"(Learn more|Read more|See more|Details|More)"\s*\)"#,
            "gi"
        ),
        code,
    ) {
        let label = m.g(1).or(m.g(2));
        let around = sub(code, 0.max(m.idx() - 200), m.idx() + mlen(&m) + 200);
        if re!(r"aria-label|accessibilityLabel|contentDescription|sr-only|visually-hidden").test(around) {
            continue;
        }
        if label.is_some_and(|l| !l.is_empty()) {
            vague_labels.push(m.idx());
        }
    }
    if vague_labels.len() >= 2 {
        hits.extend(vague_labels);
    }
    hits
}

const STAT: &str = r"(?:(?:[$€£]|\\\$|[+\-−↑↓])?\d{1,3}(?:[.,]\d{1,3})*\s*(?:%|[kKM]\+?|\+)|(?:(?:[$€£]|\\\$)\d{1,3}(?:[.,]\d{1,3})*|\d{1,3}(?:[.,]\d{1,3})+)\s*B\+?|\d{1,3}\s*B\+|\d{1,3}\s+in\s+\d{1,3})";

pub fn invented_stat(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let stat = STAT;
    if stack == "xml" {
        let xml_re = Re::new(&s(&[r#"\bandroid:text\s*=\s*["']"#, stat, r#"["']"#].concat()), "g");
        return matches(&xml_re, code).map(|m| m.idx()).collect();
    }
    let re = Re::new(
        &s(&[
            r">\s*",
            stat,
            r#"\s*<|\bText\(\s*(?:text\s*=\s*)?["']"#,
            stat,
            r#"["']|(?<![\w$-])(["']?)(?:value|stat|metric|count|total|number|figure)\1\s*:\s*(["'\`])"#,
            stat,
            r#"\2|\.text\s*=\s*["']"#,
            stat,
            r#"["']"#,
        ]
        .concat()),
        "g",
    );
    let mut hits = Vec::new();
    for m in matches(&re, code) {
        if m.s().first() == Some(&u16::from(b'>')) {
            let open = last_index_of_from(code, w!("<"), m.idx());
            if open != -1
                && re!(r"^<\s*(?:option|button)(?=[\s/>])", "i").test(sub(code, open, m.idx() + 1))
                && walk_tag(code, open + 1, None, None) == m.idx()
            {
                continue;
            }
        }
        hits.push(m.idx());
    }
    if stack == "js" || stack == "web" {
        let prop = Re::new(
            &s(&[
                r#"(?<![\w-])(?:value|stat|metric|count|total|number|figure)\s*=\s*(?:""#,
                stat,
                r#""|'"#,
                stat,
                r#"'|\{\s*(["'\`])"#,
                stat,
                r#"\1\s*\})"#,
            ]
            .concat()),
            "g",
        );
        for m in matches(&prop, code) {
            let owner = owner_tag(code, m.idx(), false);
            let owner_text: &[u16] = owner.as_deref().unwrap_or_default();
            let name = re!(r"^<([\w.:-]+)").exec(owner_text).and_then(|n| n.g(1).map(<[u16]>::to_vec));
            let Some(name) = name.filter(|n| !n.is_empty()) else {
                continue;
            };
            let parts = split(&name, w!("."));
            let last = parts.last().cloned().unwrap_or_default();
            if !re!(r"Stat(?![a-rt-z])|Metric|Kpi|KPI|Counter").test(&last) {
                continue;
            }
            let start = last_index_of_from(code, &cat(&[w!("<"), &name]), m.idx());
            let key = re!(r"^\w+").exec(m.s()).map(|k| k.s().to_vec()).unwrap_or_default();
            let key_len = key.len() as i64;
            if slice(owner_text, m.idx() - start, m.idx() - start + key_len) == key {
                hits.push(m.idx());
            }
        }
    }
    hits
}

fn hover_words(text: &[u16]) -> S {
    let first = replace(text, &mut re!(r"([a-z])([A-Z])", "g"), w!("$1-$2"));
    replace(&first, &mut re!(r"([A-Z])(?=[A-Z](?!s(?![a-z]))[a-z])", "g"), w!("$1-"))
}

pub fn hover_no_focus(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let sheets = stylesheets(code, stack);
    if sheets.is_empty() || sheets.iter().any(|s| re!(r":focus(?:-visible|-within)?(?![\w-])").test(&s.text)) {
        return vec![];
    }
    let control = re!(
        r#"(?:^|[\s>+~,(])(?:a|button|input|select|textarea|summary)(?![\w-])|\[role\s*=\s*["']?(?:button|link|tab|menuitem)|\.[\w-]*(?:btn|button|link|nav|menu|cta)[\w-]*"#,
        "i"
    );
    let tab_class = re!(r"\.[\w-]*(?<![a-z])(?:tabs?|tablist|tabbar)(?![a-z])", "i");
    for sheet in &sheets {
        for rule in style_rules(&sheet.text, false) {
            if !std::iter::once(&rule.prelude)
                .chain(rule.parents.iter())
                .any(|prelude| re!(r":hover(?![\w-])").test(prelude))
            {
                continue;
            }
            let selector = nested_selector(&rule);
            if !re!(r":hover(?![\w-])").test(&selector) || !(control.is_match(&selector) || tab_class.is_match(&hover_words(&selector))) {
                continue;
            }
            if !re!(
                r"(?:^|[;\s])(?:color|background(?:-color|-image)?|opacity|border(?:-[a-z-]+)?|text-decoration(?:-[a-z-]+)?|box-shadow|outline(?:-[a-z-]+)?|fill|stroke|filter)\s*:"
            )
            .test(sub(&sheet.text, rule.start, rule.end))
            {
                continue;
            }
            let leaf_at = last_index_of_from(&sheet.text, &rule.prelude, rule.start);
            let mut chain: Vec<(Option<i64>, &[u16])> = vec![(Some(leaf_at), &rule.prelude)];
            for i in (0..rule.parents.len()).rev() {
                chain.push((rule.parent_at.get(i).copied(), &rule.parents[i]));
            }
            let hover = chain.iter().find(|p| re!(r":hover(?![\w-])").test(p.1));
            let at = match hover {
                Some((Some(a), _)) if *a != -1 => *a,
                _ => leaf_at,
            };
            return vec![sheet.offset + if at == -1 { rule.start } else { at }];
        }
    }
    vec![]
}

struct Accent {
    full: S,
    index: i64,
}

fn heading_level(attrs: &[u16], prop: &str) -> bool {
    let re = Re::new(
        &s(&[r"\s", prop, r#"\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(["'\`])([^"'\`]*)\3\s*\})"#].concat()),
        "",
    );
    let v = own_tag_attribute(attrs, &re);
    match v {
        Some(v) => re!(r"^h[1-3]$", "i").test(v.g(1).or(v.g(2)).or(v.g(4)).unwrap_or(w!("undefined"))),
        None => false,
    }
}

pub fn accent_word(ctx: &Ctx) -> Vec<i64> {
    let code_owned = lower_html_names(ctx.code, ctx.file);
    let code: &[u16] = &code_owned;
    let mut hits = Vec::new();
    let color_class = re!(
        r#"(?:^|[\s"'`{])(?:[\w-]+:)*(?:text-(?!(?:xs|sm|base|lg|xl|[2-9]xl|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|inherit|current|transparent)\b)[a-z]+(?:-\d{2,3})?(?:\/\d+)?|text-(?:\[(?:#[\da-f]{3,8}|color:[^\]\s]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\([^\]\s]*\)|var\(--[^\]\s]*\))\]|\((?:color:)?--[\w-]+\))(?:\/\d+)?|bg-[a-z]+-\d{2,3}|italic|underline|font-serif|accent|highlight|brand|primary|colored)(?![\w-])"#,
        "i"
    );
    for m in matches(&re!(r"<(h[1-3]|Heading|Typography|Title)(?=[\s>])", "i"), code) {
        let m1 = m.g(1).unwrap_or_default();
        if re!(r"^(?:heading|title)$", "i").test(m1) && !eq(m1, "Heading") && !eq(m1, "Title") {
            continue;
        }
        let open = tag_end(code, m.idx() + 1, None);
        if open == -1 {
            break;
        }
        if eq(m1, "Typography") {
            let attrs = sub(code, m.idx(), open);
            if !heading_level(attrs, "variant") && !heading_level(attrs, "component") {
                continue;
            }
        }
        if eq(m1, "Title") {
            let order = own_tag_attribute(sub(code, m.idx(), open), &re!(r#"\sorder\s*=\s*(?:"(\d)"|'(\d)'|\{\s*(\d)\s*\})"#));
            if let Some(order) = order
                && !re!(r"^[1-3]$").test(order.g(1).or(order.g(2)).or(order.g(3)).unwrap_or(w!("undefined")))
            {
                continue;
            }
        }
        if eq(m1, "Heading") {
            let as_ = own_tag_attribute(
                sub(code, m.idx(), open),
                &re!(r#"\sas\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(["'`])([^"'`]*)\3\s*\})"#),
            );
            if let Some(as_) = as_
                && re!(r"^h[4-6]$").test(as_.g(1).or(as_.g(2)).or(as_.g(4)).unwrap_or(w!("undefined")))
            {
                continue;
            }
        }
        let close = search(sub(code, open, open + 800), &Re::new(&cat(&[w!("</"), m1, w!(r"\s*>")]), "i"));
        if close == -1 {
            continue;
        }
        let inner = sub(code, open + 1, open + close);
        let mut accents: Vec<Accent> = Vec::new();
        for t in matches(&re!(r"<Text(?=[\s>])"), inner) {
            let end = tag_end(inner, t.idx() + 1, None);
            if end == -1 || is(inner, end - 1, '/') {
                continue;
            }
            let close = index_of_from(inner, w!("</Text>"), end);
            if close == -1 {
                continue;
            }
            let text = sub(inner, end + 1, close);
            if re!(r"[<>{}]").test(text) || !re!(r"\p{L}{2}", "u").test(text) || word_count(text) > 6 {
                continue;
            }
            let attrs = sub(inner, t.idx() + 5, end);
            let as_span = own_tag_attribute(
                attrs,
                &re!(r#"\sas\s*=\s*(?:"span"|'span'|\{\s*(["'`])span\1\s*\})|\sspan(?=\s|\/|$|\s*=\s*\{\s*true\s*\})"#),
            );
            if as_span.is_some() && own_tag_attribute(attrs, &re!(r"\s(?:color|c)\s*=")).is_some() {
                accents.push(Accent {
                    full: slice(inner, t.idx(), close + 7),
                    index: t.idx(),
                });
            }
        }
        for t in matches(&re!(r"<[A-Z][\w.]*(?=[\s>])"), inner) {
            let name = re!(r"^([A-Z][\w.]*)")
                .exec(sub_from(inner, t.idx() + 1))
                .and_then(|n| n.g(1).map(<[u16]>::to_vec))
                .unwrap_or_default();
            let end = tag_end(inner, t.idx() + 1, None);
            if end == -1 || is(inner, end - 1, '/') {
                continue;
            }
            let end_tag = index_of_from(inner, &cat(&[w!("</"), &name, w!(">")]), end);
            if end_tag == -1 {
                continue;
            }
            let text = sub(inner, end + 1, end_tag);
            if re!(r"[<>{}]").test(text) || !re!(r"\p{L}{2}", "u").test(text) || word_count(text) > 6 {
                continue;
            }
            let name_len = name.len() as i64;
            let attrs = sub(inner, t.idx() + name_len + 1, end);
            let as_span = own_tag_attribute(attrs, &re!(r#"\scomponent\s*=\s*(?:"span"|'span'|\{\s*(["'`])span\1\s*\})"#));
            if as_span.is_some()
                && (own_tag_attribute(attrs, &re!(r"\s(?:color|c)\s*=")).is_some()
                    || own_tag_attribute(attrs, &re!(r"\ssx\s*=\s*\{\s*\{[^{}]*(?<![\w-])color\s*:")).is_some())
            {
                accents.push(Accent {
                    full: slice(inner, t.idx(), end_tag + name_len + 3),
                    index: t.idx(),
                });
            }
        }
        for t in matches(&re!(r"<(span|em|i|strong|b|mark|u)(?=[\s>])", "i"), inner) {
            let tag = t.g(1).unwrap_or_default();
            let tag_len = tag.len() as i64;
            let end = tag_end(inner, t.idx() + 1, None);
            if end == -1 || is(inner, end - 1, '/') {
                continue;
            }
            let Some(close_match) = Re::new(&cat(&[w!("</"), tag, w!(r"\s*>")]), "i").exec(sub_from(inner, end + 1)) else {
                continue;
            };
            let text = sub(inner, end + 1, end + 1 + close_match.idx());
            if re!(r"[<>{}]").test(text) {
                continue;
            }
            let attrs = sub(inner, t.idx() + tag_len + 1, end);
            let c = Accent {
                full: slice(inner, t.idx(), end + 1 + close_match.idx() + mlen(&close_match)),
                index: t.idx(),
            };
            if !re!(r"\p{L}{2}", "u").test(text) || word_count(text) > 6 {
                continue;
            }
            if re!(r"(?<![\w-])(?:tw-)?(?:bg-clip-text|text-transparent|sr-only|not-italic)(?![\w-])(?!\s*=)").test(attrs) {
                continue;
            }
            let lower = to_lower(tag);
            let classes = re!(r#"(?<![\w-])(?:class|className)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{)"#, "i").exec(attrs);
            let mut own_attr = own_tag_attribute_scanner(attrs, 0);
            let module_class = matches(
                &re!(r#"(?<=\s)(?:className\s*=\s*\{|:class\s*=\s*["'])\s*(?:\$style|\w*[sS]tyles|classes|css|cls|s)\s*(?:\.\s*([\w$]+)|\[\s*["'`]([\w-]+)["'`]\s*\])\s*(?:\}|["'])"#),
                attrs,
            )
            .collect::<Vec<M>>()
            .into_iter()
            .find(|m| own_attr.own(m.idx()));
            let mut static_class: S = match &classes {
                Some(c) => c.g(1).or(c.g(2)).unwrap_or_default().to_vec(),
                None => S::new(),
            };
            if let Some(classes) = &classes
                && classes.g(1).is_none()
                && classes.g(2).is_none()
            {
                let brace_at = classes.idx() + mlen(classes) - 1;
                let end = close_index(attrs, brace_at, false);
                let expr = sub(attrs, brace_at + 1, if end == -1 { attrs.len() as i64 } else { end - 1 });
                let parts: Vec<S> = match_all(expr, &re!(r#"(["'])([^"']*)\1|`([^`]*)`"#, "g"))
                    .iter()
                    .map(|s| match s.g(2) {
                        Some(g) => g.to_vec(),
                        None => replace(s.g(3).unwrap_or(w!("undefined")), &mut re!(r"\$\{[^}]*\}", "g"), w!(" ")),
                    })
                    .collect();
                static_class = join(&parts, w!(" "));
            }
            let class_text = match &module_class {
                Some(mc) => cat(&[&static_class, w!(" "), mc.g(1).or(mc.g(2)).unwrap_or(w!("undefined"))]),
                None => static_class,
            };
            let styled = re!(
                r#"(?<![\w-])style\s*=\s*(?:["'][^"']*\bcolor\s*:|\{\s*\{[^}]*(?<![\w$.-])(["']?)color\1\s*:)"#,
                "i"
            )
            .test(attrs);
            if eq(&lower, "em")
                || eq(&lower, "i")
                || eq(&lower, "mark")
                || eq(&lower, "u")
                || styled
                || color_class.is_match(&cat(&[w!(" "), &class_text]))
            {
                accents.push(c);
            }
        }
        if accents.is_empty() || accents.len() > 2 {
            continue;
        }
        sort_by(&mut accents, |a, b| (a.index - b.index) as f64);
        let mut rest: S = inner.to_vec();
        for a in &accents {
            rest = replace_str(&rest, &a.full, w!(" "));
        }
        let stripped = replace(&rest, &mut re!(r"<[^<>]*>", "g"), w!(" "));
        let stripped = replace(&stripped, &mut re!(r"\{[^{}]*\}", "g"), w!(" "));
        if !re!(r"\p{L}{2}", "u").test(&stripped) {
            continue;
        }
        hits.push(open + 1 + accents[0].index);
    }
    hits
}

pub fn template_punctuation(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let file = ctx.file;
    let mut hits = Vec::new();
    let dot = r"(?:[\u00b7\u2022]|&middot;|&#183;|&#xb7;|&bull;|&#8226;)";
    let expr = r"\{{1,2}[^<>{}\n]{1,60}\}{1,2}";
    let part = [r#"(?:[^<>"'`{}\n\u00b7\u2022&]|"#, expr, ")"].concat();
    let piece = [part.as_str(), "{1,40}"].concat();
    let span_open = r#"<span\b(?:[^<>"']|"[^"]*"|'[^']*')*>"#;
    let sep = [r"(?:\s", dot, r"\s|\s{0,20}", span_open, r"\s*", dot, r"\s*</span>\s{0,20})"].concat();
    let first = [
        r"(?:[\p{L}\p{N}]",
        &piece,
        "?|",
        expr,
        &part,
        "{0,40}?)",
        &sep,
        &piece,
        &sep,
        r"(?:[\p{L}\p{N}]|",
        expr,
        ")",
    ]
    .concat();
    let has_dot = ["\u{00b7}", "\u{2022}", "&middot;", "&#183;", "&#xb7;", "&bull;", "&#8226;"]
        .iter()
        .any(|d| includes(code, &s(d)));
    if has_dot {
        for m in matches(&Re::new(&s(&first), "u"), code) {
            hits.push(m.idx());
        }
    }
    let arrow = r"(?:\u2192|->|-&gt;|&rarr;|&#8594;|&#x2192;|\u00bb|&raquo;|\u2197|&nearr;|\u203a|&rsaquo;|\u279c)";
    let space = r"(?:\s|&nbsp;|&#160;|&#[xX]0*[aA]0;)";
    let tags = ARROW_LABEL_TAGS.join("|");
    let glued_end = Re::new(&s(&[space, arrow, r"\s*</"].concat()), "u");
    let glued = [r"\p{L}[^<>{}\n]{0,60}?", space, arrow, r"\s*</(?:", &tags, r")\s*>"].concat();
    let has_arrow = [
        "\u{2192}", "->", "-&gt;", "&rarr;", "&#8594;", "&#x2192;", "\u{00bb}", "&raquo;", "\u{2197}", "&nearr;", "\u{203a}", "&rsaquo;",
        "\u{279c}",
    ]
    .iter()
    .any(|a| includes(code, &s(a)));
    let glued_matches: Vec<M> = if has_arrow {
        matches(&Re::new(&s(&glued), "u"), code).collect()
    } else {
        Vec::new()
    };
    for m in glued_matches {
        let r = re!(r"&[#\dA-Za-z]{0,10}$").exec(sub(code, 0.max(m.idx() - 11), m.idx()));
        if let Some(r) = r {
            let joined = cat(&[r.s(), sub(m.s(), 0, search(m.s(), &glued_end))]);
            let label = replace(&joined, &mut re!(r"&(?:nbsp|#160|#[xX]0*[aA]0);", "g"), w!(""));
            if !re!(r"[^\s;]").test(&label) {
                continue;
            }
        }
        hits.push(m.idx());
    }
    hits.extend(trailing_arrow_spans(code, stack, file, &s(arrow)));
    let arrow_icon = r"(?:[A-Z][a-z]{0,3}(?:Outline|Mini|Solid)?)?(?:ArrowRight|ArrowForward|ArrowNarrowRight|ArrowLongRight|ArrowSmallRight|ArrowSmRight|ChevronRight|MoveRight|CaretRight)(?:Icon|Outline|Outlined|Rounded|Sharp|Line|Fill|Bold|Alt|Mini|Solid)?";
    let icon_after_label = Re::new(
        &s(&[r">([^<>{}]*?)(?:</span\s*>)?\s*<(?:\w+\.)?", arrow_icon, r"(?=[\s/>])"].concat()),
        "u",
    );
    let close_label_tag = Re::new(&s(&[r"^\s*</(?:", &tags, r")\s*>"].concat()), "");
    let icon_budget = Budget::new();
    if Re::new(&s(arrow_icon), "").is_match(code) {
        for m in matches(&icon_after_label, code) {
            if icon_budget.get() > SCAN_BUDGET {
                break;
            }
            let m1 = m.g(1).unwrap_or_default();
            let label = trim(m1);
            if !re!(r"\p{L}", "u").test(label) || re!(r"^(?:next|continue|forward|go|older|newer|more|see all|view all)$", "i").test(label)
            {
                continue;
            }
            let end = budgeted_tag_end(code, m.idx() + mlen(&m), &icon_budget, None);
            if end == -1 || !is(code, end - 1, '/') || !close_label_tag.is_match(sub(code, end + 1, end + 60)) {
                continue;
            }
            hits.push(m.idx() + 1 + search(m1, &re!(r"\p{L}", "u")));
        }
    }
    for m in matches(&re!(r#"["'`]\p{L}[^"'`\n<>]{0,40}\s(?:\u2192|\u00bb)["'`]"#, "u"), code) {
        hits.push(m.idx());
    }
    hits
}

fn in_placeholder(code: &[u16], index: i64) -> bool {
    let tail = sub(code, 0.max(index - 300), index);
    let before = sub_from(tail, last_index_of(tail, w!("\n")) + 1);
    re!(r#"placeholder\w*\s*[=:]\s*\{?\s*["'`][^"'`\n]*$"#, "i").test(before)
        || re!(r#"(?:^|\s)(?::placeholder|v-bind:placeholder|\[(?:attr\.)?placeholder\])\s*=\s*(?:"\s*'[^"'\n]*|'\s*"[^"'\n]*)$"#, "i").test(before)
        || re!(r#"(?:\bhintText\s*:|\b(?:TextField|SecureField)\(|\bprompt\s*:\s*Text\(|\bplaceholder\s*=\s*\{\s*Text\((?:\s*text\s*=)?)\s*["'][^"'\n]*$"#).test(before)
}

pub fn placeholder_content(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let mut hits = Vec::new();
    let sources = [
        re!(
            r"\b(?:i\.)?pravatar\.cc\b|\brandomuser\.me\/api\/portraits\b|\bthispersondoesnotexist\.com\b|\bxsgames\.co\/randomusers\b|\bavatar\.iran\.liara\.run\b|\bui-avatars\.com\b|\bdicebear\.com\b|\brobohash\.org\b|\bboringavatars\.com\b|\bmultiavatar\.com\b|\bavatar\.vercel\.sh\b|\bfakeimg\.pl\b|\blorempixel\.com\b|\bplaceimg\.com\b|\bplacehold\.it\b|\bsource\.unsplash\.com\b|\bplacecage\.com\b|\bstevensegallery\.com\b|\bgenerated\.photos\b|\bfakestoreapi\.com\b|\b(?:via\.)?placeholder\.com\b|\bplacehold\.co\b|\bdummyimage\.com\b|\bplacekitten\.com\b|\bpicsum\.photos\b|\bloremflickr\.com\b|\blorem\.space\b|\bplacebeard\.it\b|\bplacebear\.com\b|\bbaconmockup\.com\b|\bplacedog\.net\b|\bplace\.dog\b|\blorem ipsum\b",
            "i"
        ),
        re!(r"\b(?:John|Jane) Doe\b|(?<![\w-])Acme\s(?:Inc|Corp|Corporation|Co|Ltd|LLC)\b|(?<![\w.,])\$?(?:123,456|1,234,567)(?![\d,])"),
        re!(
            r#"(?:(?<![\w.+-])[a-z][\w.+-]*:|(?<![^\s"'`(=]))\/\/(?:www\.)?(?:tailwindui\.com(?::\d+)?|tailwindcss\.com(?::\d+)?\/plus-assets)\/(?:[^\s"'`<>?#/]*\/)*?img\/logos\/"#,
            "i"
        ),
    ];
    for re in &sources {
        for m in matches(re, code) {
            if !in_placeholder(code, m.idx()) {
                hits.push(m.idx());
            }
        }
    }
    let placeholder_path = r#"\/placeholder(?:\.svg|\.(?:png|jpe?g|webp)|-user\.(?:png|jpe?g|webp)|-logo\.(?:svg|png))(?:\?[^"'\s]*)?"#;
    let placeholder_src = Re::new(
        &s(&[
            r#"\ssrc\s*=\s*(?:\{\s*(["'])"#,
            placeholder_path,
            r#"\1\s*\}|(["'])"#,
            placeholder_path,
            r#"\2)"#,
        ]
        .concat()),
        "g",
    );
    for tag in matches(
        &re!(
            r"<(?:img|Image|NuxtImg|nuxt-img|v-img|VImg|ion-img|IonImg|el-image|ElImage|AvatarImage|AvatarPrimitive\.Image|Avatar\.Image)(?=[\s/>])"
        ),
        code,
    ) {
        let start = tag.idx() + mlen(&tag);
        let end = tag_end(code, start, None);
        if end < 0 {
            continue;
        }
        let attrs = sub(code, start, end);
        let mut own = own_tag_attribute_scanner(attrs, 0);
        for src in matches(&placeholder_src, attrs) {
            if own.own(src.idx()) {
                hits.push(start + src.idx() + 1);
            }
        }
    }
    hits
}

fn last_compound(sel: &[u16]) -> S {
    split_re(trim(sel), &re!(r"\s*[>+~]\s*|\s+")).pop().unwrap_or_default()
}

fn suffix_of_classes(tail: &[u16]) -> bool {
    let mut i: i64 = 0;
    let n = tail.len() as i64;
    while i < n {
        if is(tail, i, '.') {
            let Some(m) = re!(r"^\.\w[\w-]*").exec(sub_from(tail, i)) else {
                return false;
            };
            i += mlen(&m);
        } else if is(tail, i, '[') {
            let close = index_of_from(tail, w!("]"), i);
            if close == -1 {
                return false;
            }
            i = close + 1;
        } else if starts_with_at(tail, w!("--"), i) || starts_with_at(tail, w!("__"), i) {
            let Some(m) = re!(r"^(?:--|__)[\w-]+").exec(sub_from(tail, i)) else {
                return false;
            };
            i += mlen(&m);
        } else {
            return false;
        }
    }
    i > 0
}

struct BodyRule {
    rule: StyleRule,
    body: S,
}

fn requires_scripting(c: &[u16]) -> bool {
    let t = trim(c);
    re!(r"^@media\s+", "i").test(t)
        && split_css_value(&replace(t, &mut re!(r"^@media\s+", "i"), w!("")), ',')
            .iter()
            .all(|b| !re!(r"\b(?:or|not)\b", "i").test(b) && re!(r"\(\s*scripting\s*:\s*enabled\s*\)", "i").test(b))
}

pub fn hidden_at_rest(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits = Vec::new();
    let hides = re!(
        r"(?:^|[;\s])(?:(opacity)\s*:\s*0(?:\.0*)?%?|visibility\s*:\s*hidden)\s*(?:!important\s*)?(?=;|$)",
        "i"
    );
    let shows = re!(
        r"(?:^|[;\s])(?:opacity\s*:\s*(?:1(?:\.0*)?|100%)|visibility\s*:\s*visible)\s*(?:!important\s*)?(?=;|$)",
        "i"
    );
    let skip = re!(
        r":(?:hover|focus|active|checked|disabled|empty|not|has|target|placeholder|invalid|focus-within|focus-visible|is|where)\b|::|\[(?:hidden|aria-|data-state|open|x-cloak)|(?:^|[\s.#])(?:html\.)?(?:js|has-js|js-enabled|no-js)(?![\w-])|-(?:enter|leave|appear|exit)(?:-from|-to|-active|-done)?(?![\w-])",
        "i"
    );
    let overlay = re!(
        r"(?<![a-z])(?:modal|dialog|toast|tooltip|popover|dropdown|drawer|offcanvas)s?(?![a-z])",
        "i"
    );
    let reveal = re!(
        r"\.[\w-]*(?:reveal|fade|animate|anim|in-?view|aos|on-?scroll|scroll-?in|slide-?(?:in|up)|stagger|observe|gsap)[\w-]*|\[data-(?:aos|animate|reveal|sal|scroll|anim|gsap)",
        "i"
    );
    for sheet in stylesheets(code, stack) {
        if re!(r"@starting-style\b|(?<![\w-])animation-timeline\s*:", "i").test(&sheet.text) {
            continue;
        }
        let rules: Vec<BodyRule> = style_rules(&sheet.text, false)
            .into_iter()
            .map(|r| {
                let body = slice(&sheet.text, r.start, r.end);
                BodyRule { rule: r, body }
            })
            .collect();
        let shown: Vec<S> = rules
            .iter()
            .filter(|r| shows.is_match(&r.body))
            .flat_map(|r| split_css_value(&r.rule.prelude, ',').into_iter().map(|s| trim(&s).to_vec()))
            .collect();
        let no_script: Vec<&BodyRule> = rules
            .iter()
            .filter(|r| r.rule.conditions.len() == 1 && re!(r"^@media\s*\(\s*scripting\s*:\s*none\s*\)$", "i").test(&r.rule.conditions[0]))
            .collect();
        for r in &rules {
            let Some(hide) = hides.find(&r.body) else {
                continue;
            };
            if re!(r"(?:^|[;\s])animation(?:-name)?\s*:", "i").test(&r.body) {
                continue;
            }
            if r.rule
                .conditions
                .iter()
                .any(|c| re!(r"prefers-reduced-motion\s*:\s*reduce|\bprint\b", "i").test(c))
            {
                continue;
            }
            if r.rule.conditions.iter().any(|c| requires_scripting(c)) {
                continue;
            }
            let hide_opacity = re!(r"(?:^|[;\s])opacity\s*:\s*0(?:\.0*)?%?\s*(!important\s*)?(?=;|$)", "i").exec(&r.body);
            let hide_vis = re!(r"(?:^|[;\s])visibility\s*:\s*hidden\s*(!important\s*)?(?=;|$)", "i").exec(&r.body);
            let restores_all = |body: &[u16]| -> bool {
                (match &hide_opacity {
                    None => true,
                    Some(h) => {
                        if h.g(1).is_some_and(|g| !g.is_empty()) {
                            re!(r"(?:^|[;\s])opacity\s*:\s*(?:1(?:\.0*)?|100%)\s*!important\s*(?=;|$)", "i").test(body)
                        } else {
                            re!(r"(?:^|[;\s])opacity\s*:\s*(?:1(?:\.0*)?|100%)\s*(?:!important\s*)?(?=;|$)", "i").test(body)
                        }
                    }
                }) && (match &hide_vis {
                    None => true,
                    Some(h) => {
                        if h.g(1).is_some_and(|g| !g.is_empty()) {
                            re!(r"(?:^|[;\s])visibility\s*:\s*visible\s*!important\s*(?=;|$)", "i").test(body)
                        } else {
                            re!(r"(?:^|[;\s])visibility\s*:\s*visible\s*(?:!important\s*)?(?=;|$)", "i").test(body)
                        }
                    }
                })
            };
            let revealed = split_css_value(&r.rule.prelude, ',').iter().map(|s| trim(s).to_vec()).any(|s| {
                if s.is_empty() || skip.is_match(&s) || overlay.is_match(&s) {
                    return false;
                }
                if no_script.iter().any(|over| {
                    over.rule.start > r.rule.start
                        && restores_all(&over.body)
                        && split_css_value(&over.rule.prelude, ',')
                            .iter()
                            .any(|selector| trim(selector) == &s[..])
                }) {
                    return false;
                }
                let last = last_compound(&s);
                if !reveal.is_match(&last) {
                    return false;
                }
                if re!(r"\.aos-init\b", "i").test(&s) && shown.iter().any(|t| re!(r"\.aos-animate\b", "i").test(t)) {
                    return true;
                }
                shown.iter().any(|t| {
                    if *t == s {
                        return false;
                    }
                    let t_last = last_compound(t);
                    let t_len = t.len() as i64;
                    let t_last_len = t_last.len() as i64;
                    let last_len = last.len() as i64;
                    if re!(r"\[aria-|:").test(&cat(&[sub(t, 0, t_len - t_last_len), sub_from(&t_last, last_len)])) {
                        return false;
                    }
                    if starts_with(&t_last, &last) && suffix_of_classes(sub_from(&t_last, last_len)) {
                        return true;
                    }
                    if ends_with(&t_last, &last) && t_last.len() > last.len() {
                        return true;
                    }
                    t_last == last && ends_with(t, &s) && re!(r"\.").test(sub(t, 0, t_len - s.len() as i64))
                })
            });
            if revealed {
                let h0 = hide.s();
                hits.push(sheet.offset + r.rule.start + hide.idx() + h0.len() as i64 - trim_start(h0).len() as i64);
            }
        }
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(f: fn(&Ctx) -> Vec<i64>, stack: &str, file: &str, code: &str) -> Vec<i64> {
        let code = s(code);
        let file = s(file);
        f(&Ctx {
            code: &code,
            stack,
            file: &file,
        })
    }

    #[test]
    fn welcome_back_non_ascii() {
        let code = "<h1>Welcome back, Mund\u{f3}!</h1>\n<p>Welcome back, World\u{301}!</p>\n<p>Hello, \u{130}lker \u{1f44b}\u{1f3fd}</p>\n<p>Hi, \u{212a}elvin!</p>";
        assert_eq!(run(welcome_back, "js", "a.jsx", code), vec![62, 87]);
        let code = "<p>Welcome back, <strong>{user.name}</strong>!</p><p>Hello, <b>Jos\u{e9}</b> \u{1f44b}</p><p>Good morning, \u{7530}\u{4e2d}</p>";
        assert_eq!(run(welcome_back, "js", "a.jsx", code), vec![3, 53, 81]);
        let code = "const s = \"Welcome back, \" + user.name;\nconst t = 'Hi, ' + name + '!';\nconsole.log(\"Welcome back, Sam!\");";
        assert_eq!(run(welcome_back, "js", "a.jsx", code), vec![11, 51]);
        let code = "<p>Welcome back, \u{1d49c}lice!</p><p>Hi, \u{1f600}Sam</p><p>Hey ${name} \u{1f389}</p><p>Hello, \u{df}</p>";
        assert_eq!(run(welcome_back, "js", "a.jsx", code), vec![3, 47, 68]);
        let code = "<p>Hello, W\u{f6}rld!</p><p>Salut, \u{c7}A!</p><p>Hi, \u{ff37}orld!</p><p>Hey, T\u{fc}tt\u{ec}!</p><p>Hi, \u{18e}VERYONE!</p><p>Hello, \u{1c4}!</p><p>Hi, \u{c5}lla!</p><p>Hey, \u{24b6}ll!</p><p>Hi, \u{ff21}ll!</p><p>Hello, \u{2160}</p>";
        assert_eq!(run(welcome_back, "js", "a.jsx", code), vec![40, 75, 95, 111, 143]);
    }

    #[test]
    fn buzzword_copy_non_ascii() {
        let code = "<p>Seamless \u{1f680} experience, next-gen \u{2728} tools, \u{130}stanbul's best-in-class \u{2028} world-class</p><div class=\"cutting-edge\">x</div>";
        assert_eq!(run(buzzword_copy, "web", "a.html", code), vec![3, 27, 56, 72]);
    }

    #[test]
    fn vague_button_labels() {
        let code = "<button>Submit \u{2192}</button><a href=\"#\">Click here \u{1f600}</a><Button>Tap here</Button><p>Submit</p>\n<a>Learn more</a> <a>Read more \u{203a}</a>";
        assert_eq!(run(vague_button, "js", "a.jsx", code), vec![7, 61, 95, 113]);
        assert_eq!(run(template_punctuation, "js", "a.jsx", code), vec![8, 114]);
    }

    #[test]
    fn invented_stat_tiles() {
        let code = "<div><StatCard value=\"12K\" /><p>98%</p><p>\u{2193}12%</p><p>\u{2212}5%</p><p>\u{20ac}4.5B</p><p>3 in 5</p><Text>Kelvin \u{212a}</Text></div>";
        assert_eq!(run(invented_stat, "js", "a.jsx", code), vec![31, 41, 52, 62, 74, 15]);
    }

    #[test]
    fn hover_no_focus_rules() {
        assert_eq!(
            run(
                hover_no_focus,
                "web",
                "a.html",
                "<style>.btn:hover{color:red}</style><a class=\"\u{130}btn\">x</a>"
            ),
            vec![7]
        );
        assert_eq!(
            run(
                hover_no_focus,
                "web",
                "a.html",
                "<style>.navTabs:hover { background: blue }</style>"
            ),
            vec![7]
        );
    }

    #[test]
    fn accent_word_headings() {
        let code = "<h1>Build <span className=\"text-indigo-500\">faster \u{1f680}</span> \u{130}\u{e7}in</h1><h2>Grow <em>\u{dc}nal</em> here</h2><Typography variant=\"h2\">The <Box component=\"span\" color=\"primary.main\">future</Box> now</Typography>";
        assert_eq!(run(accent_word, "js", "a.jsx", code), vec![10, 79, 131]);
    }

    #[test]
    fn template_punctuation_meta() {
        let code = "<p>Jan 3 \u{b7} 5 min read \u{b7} \u{130}zmir</p><a href=\"/\">Read the docs \u{2192}</a><Link>Pi\u{f9} info &rarr;</Link><a>\u{dc}nal <ArrowRightIcon /></a> const x = \"Voir plus \u{2192}\";";
        assert_eq!(run(template_punctuation, "js", "a.jsx", code), vec![3, 45, 70, 95, 133]);
    }

    #[test]
    fn placeholder_content_sources() {
        let code = "<img src=\"https://i.pravatar.cc/150\" /><p>John Doe \u{1f600} Acme Inc $123,456</p><img src=\"/placeholder.svg\" alt=\"\u{130}\" /><input placeholder=\"Jane Doe\" />";
        assert_eq!(run(placeholder_content, "js", "a.jsx", code), vec![18, 42, 54, 63, 80]);
    }

    #[test]
    fn hidden_at_rest_reveals() {
        let code = ".reveal { opacity: 0; }\n.reveal.is-visible { opacity: 1; }\n.fade-\u{130}n { visibility: hidden }\n.fade-\u{130}n--on { visibility: visible }";
        assert_eq!(run(hidden_at_rest, "css", "a.css", code), vec![10, 70]);
        let code = "<style>.aos-init{opacity:0}.aos-animate{opacity:1} .slide-up{opacity:0 !important}.is-in .slide-up{opacity:1 !important}</style>";
        assert_eq!(run(hidden_at_rest, "web", "a.html", code), vec![17, 61]);
    }
}
