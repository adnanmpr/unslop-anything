use std::collections::{HashMap, HashSet};

use super::Ctx;
use crate::detect::helpers::*;
use crate::js::*;
use crate::re;

fn len(text: &[u16]) -> i64 {
    text.len() as i64
}

fn mend(m: &M) -> i64 {
    m.idx() + m.len() as i64
}

fn one_of(set: &str, c: Option<u16>) -> bool {
    c.is_some_and(|c| set.encode_utf16().any(|x| x == c))
}

pub fn drawer_nav(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let re = re!(
        r#"["']line\.(?:3\.horizontal|horizontal\.3)["']|\bIcons\.(?:(?:AutoMirrored\.)?(?:Default\.|Filled\.|Outlined\.|Rounded\.|Sharp\.|TwoTone\.))?(?:Menu|MenuOpen)\b|\b(?:Icons|Symbols)\.menu(?:_open)?(?:_rounded|_outlined|_sharp)?\b|\bCupertinoIcons\.(?:bars|line_horizontal_3)\b|\b(?:name|icon)=["'](?:menu(?:-outline|-sharp)?|bars)["']|\bfaBars\b|(?<![\w-])fa-bars(?![\w-])|\bcreateDrawerNavigator\b|from\s+["'](?:expo-router\/drawer|react-native-drawer-layout)["']|\b(?:(?:Modal|Dismissible)NavigationDrawer|ModalDrawer)\s*\(|\b(?:drawer|endDrawer):\s*(?:const\s+)?\w*Drawer\b|<ion-menu\b|<IonMenu(?:Button|Toggle)?\b|<(?:q-drawer|QDrawer)(?![\w-])|<(?:mat-sidenav|mat-drawer)(?![\w-])|<(?:v-navigation-drawer|VNavigationDrawer)(?![\w-])|\bBars3(?:BottomLeft|BottomRight|CenterLeft)?Icon\b|\bIconMenu2\b|\bMenu(?:Alt[1-3])?Icon\b|\bHamburgerIcon\b|<(?:androidx\.drawerlayout\.widget|android\.support\.v4\.widget)\.DrawerLayout\b|<DrawerLayoutAndroid(?=\s+[A-Za-z_{]|\s*\/|\s*>(?!\s*[(\[,;|&=?)>]))"#
    );
    let mut form_field = re!(
        r"^(?:input|select|textarea|option|form|button|fieldset|output|meta|iframe|object|param|map|slot|details)$",
        "i"
    );
    for m in matches(&re, code) {
        if re!(r"^(?:name|icon)=").test(m.s()) && form_field.test(&owner_tag_name(code, m.idx()).unwrap_or_default()) {
            continue;
        }
        return vec![m.idx()];
    }
    let mut hamburger = re!(
        r"(?<![\w$])(?:(?:Gi|Rx)HamburgerMenu|Hi(?:Outline)?Menu(?:Alt[1-4])?|FiMenu|Md(?:Outline)?Menu|IoMenu(?:Outline|Sharp)?|FaBars|RiMenu(?:Line|Fill)|AiOutlineMenu|BiMenu|CgMenu|TbMenu2?|LuMenu)(?![\w$])"
    );
    for m in matches(&re!(r#"\bimport\s*\{([^{}]*)\}\s*from\s*["']react-icons\/[\w-]+["']"#), code) {
        let g1 = m.g(1).unwrap_or_default();
        if let Some(icon) = hamburger.exec(g1) {
            return vec![m.idx() + index_of(m.s(), g1) + icon.idx()];
        }
    }

    if let Some(drawable) =
        re!(r"(?<=@drawable\/|\bR\.drawable\.)(?:ic_)?(?:(?:baseline|outline|round|sharp|twotone)_)?menu(?:_\d+)?\b").exec(code)
    {
        return vec![drawable.idx()];
    }
    let mut spent = 0;
    for m in matches(&re!(r"\bScaffold\s*\(", "g"), code) {
        if spent > SCAN_BUDGET {
            break;
        }
        let open = mend(&m) - 1;
        let close = close_of(code, open);
        spent += close - open;
        let args = slice(code, open, close);
        if let Some(arg) = re!(r"\bdrawerContent\s*=").exec(&args) {
            return vec![open + arg.idx()];
        }
        for d in matches(&re!(r"(?<![\w$])(?:drawer|endDrawer)\s*:\s*(?!null\b)(?=\S)", "g"), &args) {
            let mut depth = 0;
            let mut i = 1;
            while i < d.idx() {
                if one_of("([{", ch(&args, i)) {
                    depth += 1;
                } else if one_of(")]}", ch(&args, i)) {
                    depth -= 1;
                }
                i += 1;
            }
            if depth == 0 {
                return vec![open + d.idx()];
            }
        }
    }
    let lucide_import = re!(
        r#"\bimport\s*\{([^}]*)\}\s*from\s*["'](?:lucide-(?:react|react-native|vue-next|svelte|angular|preact|solid)|@lucide\/[\w-]+)["']"#
    );
    let ionicons_import = re!(r#"\bimport\s*\{([^}]*)\}\s*from\s*["']ionicons\/icons["']"#);
    for (source, mut name) in [
        (lucide_import, re!(r"^\s*(?:Menu|MenuIcon|LucideMenu)(?:\s+as\s+[\w$]+)?\s*$")),
        (ionicons_import, re!(r"^\s*menu(?:Outline|Sharp)?(?:\s+as\s+[\w$]+)?\s*$")),
    ] {
        for m in matches(&source, code) {
            let mut offset = index_of(m.s(), w!("{")) + 1;
            for specifier in split(m.g(1).unwrap_or_default(), w!(",")) {
                if name.test(&specifier) {
                    return vec![m.idx() + offset + search(&specifier, &re!(r"\S"))];
                }
                offset += len(&specifier) + 1;
            }
        }
    }
    vec![]
}

pub fn breadcrumbs_in_app(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let mut decl = re!(r"\b(?:interface|class|struct|type|enum|function|fun|data\s+class|const|let|var|val|object|protocol)\s+$");
    let sentry =
        re!(r#"\bimport\s+io\.sentry\.|(?:^|\n)[ \t]*(?:@\w+[ \t]+)*import[ \t]+Sentry\b|\bimport\s+["']package:sentry(?:_flutter)?\/"#)
            .test(code);
    for m in matches(
        &re!(
            r"<(?:Ion|Q|V|El|N|A|U|B|T|P|Nz|Sl)?Breadcrumbs?\b|<Breadcrumb(?:Item|Link|Separator)\b|<(?:ion|q|v|el|n|a|u|b|t|p|nz|sl)-breadcrumbs?(?![\w-])|\bBreadcrumbs?\s*[({]"
        ),
        code,
    ) {
        let before = sub(code, 0.max(m.idx() - 80), m.idx());
        if decl.test(before) {
            continue;
        }
        if sentry && re!(r"^Breadcrumb\s*\($").test(m.s()) {
            continue;
        }
        return vec![m.idx()];
    }
    vec![]
}

fn hover_hidden() -> Re {
    re!(r"(?:^|\s)(?:opacity-0|hidden|invisible|translate-[xy]-(?!0(?:\.0+)?(?=\s|$))\S+|scale-(?!100\b)\S+|rotate-(?!0\b)\S+)(?=\s|$)")
}

fn hover_revealed() -> Re {
    re!(
        r"(?:^|\s)(?:[\w./-]+:)*(?:(?:group|peer)-)?hover(?:\/[\w-]+)?(?::[\w./-]+)*?:(?:opacity-100|block|inline-block|flex|inline-flex|grid|inline-grid|visible|translate-[xy]-(?:0(?:\.0+)?|\[0(?:px|rem|em|%)?\])|scale-100|rotate-0)(?=\s|$)"
    )
}

fn reveals(scope: &[u16]) -> bool {
    let classes = replace(scope, &mut re!(r#"["'`]"#, "g"), w!(" "));
    if !hover_hidden().test(&classes) || !hover_revealed().test(&classes) {
        return false;
    }
    let hidden_axes: Vec<S> = match_all(&classes, &re!(r"(?:^|\s)translate-([xy])-(?!0(?:\.0+)?(?:\s|$))", "g"))
        .iter()
        .map(|a| a.g(1).unwrap_or_default().to_vec())
        .collect();
    let shown_axes: Vec<S> = match_all(
        &classes,
        &re!(
            r"(?:^|\s)(?:(?:group|peer)-)?hover(?:\/[\w-]+)?(?::[\w./-]+)*?:translate-([xy])-(?:0(?:\.0+)?|\[0(?:px|rem|em|%)?\]|full)",
            "g"
        ),
    )
    .iter()
    .map(|a| a.g(1).unwrap_or_default().to_vec())
    .collect();
    hidden_axes.is_empty() || hidden_axes.iter().all(|axis| shown_axes.contains(axis))
}

const TEMPLATE_EXPR: u16 = 0;

fn ternary_span(text: &[u16]) -> Option<(i64, i64, i64)> {
    let n = len(text);
    let is_ternary = |at: i64| {
        is(text, at, '?')
            && !is(text, at + 1, '?')
            && !(is(text, at + 1, '.') && !re!(r"\d").test(&ch(text, at + 2).map(|c| vec![c]).unwrap_or_default()))
    };
    let mut stack: Vec<u16> = Vec::new();
    let mut q = -1;
    let mut q_depth = 0;
    let mut colon = -1;
    let mut nested = 0;
    let mut i = 0;
    while i < n {
        if stack.last() == Some(&u16::from(b'`')) {
            if is(text, i, '\\') {
                i += 2;
            } else if is(text, i, '`') {
                stack.pop();
                i += 1;
            } else if is(text, i, '$') && is(text, i + 1, '{') {
                stack.push(TEMPLATE_EXPR);
                i += 2;
            } else {
                i += 1;
            }
            continue;
        }
        let c = text[i as usize];
        let is_c = |x: char| c == x as u16;
        if (is_c('"') || is_c('\'')) && !prose_apostrophe(text, i) {
            i = skip_expression_literal(text, i, n);
            continue;
        }
        if is_c('`') {
            stack.push(c);
            i += 1;
            continue;
        }
        if is_c('/') && (is(text, i + 1, '/') || is(text, i + 1, '*')) {
            i = skip_expression_literal(text, i, n);
            continue;
        }
        if is_c('/') && regex_in_expression(text, i) {
            i = skip_regex(text, i);
            continue;
        }
        if is_c('(') || is_c('[') || is_c('{') {
            stack.push(c);
            i += 1;
            continue;
        }
        if is_c(')') || is_c(']') || is_c('}') {
            if q != -1 && len_of(&stack) == q_depth {
                return if colon == -1 { None } else { Some((q, colon, i)) };
            }
            stack.pop();
            i += 1;
            continue;
        }
        if is_c('?') && !is_ternary(i) {
            i += if is(text, i + 1, '?') || is(text, i + 1, '.') { 2 } else { 1 };
            continue;
        }
        if q == -1 {
            if is_c('?') {
                q = i;
                q_depth = len_of(&stack);
                nested = 1;
            }
        } else if colon == -1 && len_of(&stack) == q_depth {
            if is_c('?') {
                nested += 1;
            } else if is_c(':') {
                nested -= 1;
                if nested == 0 {
                    colon = i;
                }
            }
        } else if len_of(&stack) == q_depth && (is_c(',') || is_c(';')) {
            return Some((q, colon, i));
        }
        i += 1;
    }
    if q == -1 || colon == -1 { None } else { Some((q, colon, n)) }
}

fn len_of(stack: &[u16]) -> i64 {
    stack.len() as i64
}

fn branch_scopes(scope: &[u16]) -> Vec<S> {
    let mut scopes: Vec<S> = vec![scope.to_vec()];
    let mut round = 0;
    while round < 12 && scopes.len() < 16 {
        let mut next: Vec<S> = Vec::new();
        let mut changed = false;
        for text in &scopes {
            let Some((q, colon, else_end)) = ternary_span(text) else {
                next.push(text.clone());
                continue;
            };
            changed = true;
            next.push(cat(&[
                sub(text, 0, q),
                w!(" "),
                sub(text, q + 1, colon),
                w!(" "),
                sub_from(text, else_end),
            ]));
            next.push(cat(&[
                sub(text, 0, q),
                w!(" "),
                sub(text, colon + 1, else_end),
                w!(" "),
                sub_from(text, else_end),
            ]));
        }
        next.truncate(16);
        scopes = next;
        if !changed {
            break;
        }
        round += 1;
    }
    scopes
}

pub fn hover_only(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    if re!(r"hover:\s*hover").test(code) {
        return vec![];
    }
    let mut found: Vec<i64> = matches(
        &re!(r#"\bonHoverIn\b|\bon(?:[Mm]ouse|[Pp]ointer)(?:[Ee]nter|[Oo]ver)\b|[@:](?:mouse|pointer)(?:enter|over)\b|\((?:mouse|pointer)(?:enter|over)\)|:hover\b|@HostListener\(\s*(["'])(?:mouse|pointer)(?:enter|over)\1|\baddEventListener\(\s*(["'`])(?:mouse|pointer)(?:enter|over)\2"#),
        code,
    )
    .map(|m| m.idx())
    .collect();
    let mut expr_end = -1;
    for m in matches(
        &re!(r#"(?:\b(?:className|class)|\[ngClass\])\s*=\s*(?:"([^"]*)"|'([^']*)'|\{)"#),
        code,
    ) {
        if m.idx() < expr_end {
            continue;
        }
        if m.g(1).is_some() || m.g(2).is_some() {
            let scope = m.g(1).or(m.g(2)).unwrap_or_default();
            if branch_scopes(scope).iter().any(|s| reveals(s)) {
                found.push(m.idx());
            }
            continue;
        }
        let open = mend(&m) - 1;
        let end = close_index(code, open, true);
        expr_end = if end == -1 { len(code) } else { end };
        if end != -1 && branch_scopes(sub(code, open, end)).iter().any(|s| reveals(s)) {
            found.push(m.idx());
        }
    }
    for m in matches(&re!(r"(?<![\w-])@apply\b[^;{}]*", "g"), code) {
        if reveals(&replace(m.s(), &mut re!(r"@apply", "i"), w!(" "))) {
            found.push(m.idx());
        }
    }
    found
}

pub fn keyboard_cover(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    if stack == "dart" {
        if !re!(r"\b(?:Cupertino)?TextField\s*\(|\bTextFormField\s*\(").test(code) {
            return vec![];
        }
        if re!(r"\bviewInsets\s*\.\s*bottom\b|\bviewInsetsOf\s*\(").test(code) || padded_by_whole_view_insets(&mask_strings(code, "dart")) {
            return vec![];
        }
        return matches(&re!(r"\bresizeToAvoidBottomInset\s*:\s*false\b"), code)
            .map(|m| m.idx())
            .collect();
    }
    if stack == "xml" {
        return matches(&re!(r#"android:windowSoftInputMode\s*=\s*["'][^"']*\badjustNothing\b"#), code)
            .map(|m| m.idx())
            .collect();
    }
    let kit_input = re!(r#"from\s+["'](?:native-base|react-native-elements|@rneui\/[\w.-]+|@ui-kitten\/components|tamagui|@tamagui\/input|@gluestack-ui\/(?:themed|input))["']"#).test(code);
    let input = re!(r"<TextInput\b")
        .exec(code)
        .or_else(|| if kit_input { re!(r"<Input\b").exec(code) } else { None });
    let Some(input) = input else {
        return vec![];
    };
    let where_ = replace_all_str(&project_relative(ctx.file), w!("\\"), w!("/"));
    let name = replace(&crate::js::path::basename(&where_), &mut re!(r"\.[^.]+$"), w!(""));
    let screen_path = re!(r"(?:^|\/)screens\/").test(&where_)
        || re!(r"Screen$").test(&name)
        || (re!(r"(?:^|\/)app\/").test(&where_) && !starts_with(&name, w!("_")));
    if !screen_path && !re!(r"<(?:ScrollView|FlatList|FlashList|SafeAreaView|KeyboardAwareScrollView)\b").test(code) {
        return vec![];
    }
    if re!(r"KeyboardAvoidingView|KeyboardAware|KeyboardProvider|KeyboardStickyView|KeyboardController|automaticallyAdjustKeyboardInsets|keyboardShouldPersistTaps").test(code) {
        return vec![];
    }
    if re!(r"\b(?:useAnimatedKeyboard|useKeyboardHandler|useReanimatedKeyboardAnimation)\s*\(").test(code) {
        return vec![];
    }
    if re!(r"<AvoidSoftInputView\b").test(code) || re!(r"\bAvoidSoftInput\.setEnabled\s*\(\s*true\s*,?\s*\)").test(code) {
        return vec![];
    }
    vec![input.idx()]
}

pub fn safe_area_off(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let mut hits: Vec<i64> = Vec::new();
    let full_edges = w!(
        r"(?:\.(?:all|vertical)\b|\[(?:[^\]]{0,200}\.(?:all|vertical)\b|[^\]]{0,200}\.top\b[^\]]{0,200}\.bottom\b|[^\]]{0,200}\.bottom\b[^\]]{0,200}\.top\b)[^\]]{0,200}\])"
    );
    let safe_area_re = Re::new(
        &cat(&[
            w!(r"\.ignoresSafeArea\(\s*(?:\.(?:all|container)\s*)?(?:,?\s*edges:\s*"),
            full_edges,
            w!(r"\s*)?\)|\.edgesIgnoringSafeArea\(\s*"),
            full_edges,
            w!(r"\s*\)"),
        ]),
        "",
    );
    for m in matches(&safe_area_re, code) {
        if is_background_safe_area(code, m.idx()) {
            continue;
        }
        hits.push(m.idx());
    }
    if !re!(r"\bsafeAreaLayoutGuide\b|\bsafeAreaInsets\b").test(code) {
        for m in matches(
            &re!(r"\.contentInsetAdjustmentBehavior\s*=\s*(?:UIScrollView\.ContentInsetAdjustmentBehavior)?\.\s*never\b"),
            &blank_literals(code, "swift", false),
        ) {
            hits.push(m.idx());
        }
    }
    hits.sort();
    hits
}

fn strip_not_args(s: &[u16]) -> S {
    let mut out = S::new();
    let mut i = 0;
    let lower = to_lower(s);
    let n = len(s);
    while i < n {
        let not_at = index_of_from(&lower, w!(":not("), i);
        let has_at = index_of_from(&lower, w!(":has("), i);
        let at = if not_at == -1 {
            has_at
        } else if has_at == -1 {
            not_at
        } else {
            not_at.min(has_at)
        };
        if at == -1 {
            out.extend_from_slice(sub_from(s, i));
            break;
        }
        out.extend_from_slice(sub(s, i, at));
        out.extend_from_slice(if starts_with_at(&lower, w!(":not("), at) {
            w!(":not()")
        } else {
            w!(":has()")
        });
        let mut depth = 1;
        let mut quote: Option<u16> = None;
        let mut j = at + 5;
        while j < n && depth > 0 {
            let c = ch(s, j);
            if let Some(qc) = quote {
                if c == Some(qc) {
                    quote = None;
                }
            } else if is(s, j, '"') || is(s, j, '\'') {
                quote = c;
            } else if is(s, j, '(') {
                depth += 1;
            } else if is(s, j, ')') {
                depth -= 1;
            }
            j += 1;
        }
        i = j;
    }
    out
}

fn has_thead_type(s: &[u16]) -> bool {
    re!(r"(?:^|[\s>+~,(])thead(?![\w-])").test(&strip_not_args(s))
}

fn last_segment_is_th(s: &[u16]) -> bool {
    let n = len(s);
    let mut depth = 0;
    let mut quote: Option<u16> = None;
    let mut start = 0;
    let mut last: S = S::new();
    let mut i = 0;
    while i <= n {
        let c = ch(s, i);
        let sep = c.is_some_and(|c| is_space(c) || c == u16::from(b'>') || c == u16::from(b'+') || c == u16::from(b'~'));
        if i == n || (depth == 0 && quote.is_none() && sep) {
            let seg = trim(sub(s, start, i));
            if !seg.is_empty() {
                last = seg.to_vec();
            }
            start = i + 1;
        } else if let Some(qc) = quote {
            if c == Some(qc) {
                quote = None;
            }
        } else if is(s, i, '"') || is(s, i, '\'') {
            quote = c;
        } else if is(s, i, '(') || is(s, i, '[') {
            depth += 1;
        } else if (is(s, i, ')') || is(s, i, ']')) && depth > 0 {
            depth -= 1;
        }
        i += 1;
    }
    re!(r"^th(?![\w-])").test(&last)
}

fn is_header_member(member: &[u16]) -> bool {
    has_thead_type(member) || last_segment_is_th(member)
}

fn cut_at_sibling(line: &[u16]) -> S {
    let mut depth = 0;
    let mut quote: Option<u16> = None;
    let n = len(line);
    let mut i = 0;
    while i < n {
        let c = ch(line, i);
        if let Some(qc) = quote {
            if is(line, i, '\\') {
                i += 1;
            } else if c == Some(qc) {
                quote = None;
            }
            i += 1;
            continue;
        }
        if is(line, i, '"') || is(line, i, '\'') {
            quote = c;
        } else if is(line, i, '(') || is(line, i, '[') || is(line, i, '{') {
            depth += 1;
        } else if (is(line, i, ')') || is(line, i, ']') || is(line, i, '}')) && depth > 0 {
            depth -= 1;
        } else if is(line, i, ';') && depth == 0 {
            return slice(line, 0, i);
        }
        i += 1;
    }
    line.to_vec()
}

fn paren_depth(s: &[u16]) -> i64 {
    let mut depth = 0;
    let mut quote: Option<u16> = None;
    let n = len(s);
    let mut i = 0;
    while i < n {
        let c = ch(s, i);
        if let Some(qc) = quote {
            if is(s, i, '\\') {
                i += 1;
            } else if c == Some(qc) {
                quote = None;
            }
            i += 1;
            continue;
        }
        if is(s, i, '"') || is(s, i, '\'') {
            quote = c;
        } else if is(s, i, '(') {
            depth += 1;
        } else if is(s, i, ')') && depth > 0 {
            depth -= 1;
        }
        i += 1;
    }
    depth
}

fn caps_text(code: &[u16], m: &M) -> bool {
    let open = last_index_of_from(code, w!("Text("), m.idx());
    if open == -1 || m.idx() - open > 300 {
        return false;
    }
    let window = slice(code, open, m.idx() + 400);
    let close = close_index(&window, 4, false);
    if close != -1 && close < m.idx() - open {
        return false;
    }
    let body = if close == -1 { window.clone() } else { slice(&window, 0, close) };
    let lit = re!(r#"^Text\(\s*(?:text\s*=\s*)?(["'])([^"'\n]*)\1\s*(\.(?:toUpperCase|uppercase)\s*\()?"#).exec(&body);
    if let Some(lit) = &lit {
        let l2 = lit.g(2).unwrap_or_default();
        let caps = match_global(l2, &mut re!(r"[A-Z]", "g")).map_or(0, |v| v.len());
        if lit.g(3).is_some_and(|g| !g.is_empty()) || (!re!(r"[a-z]").test(l2) && caps >= 3) {
            return true;
        }
    }
    let args_to = if ends_with(&body, w!(")")) { len(&body) - 1 } else { len(&body) };
    let named = named_call_argument(&body, 5, args_to, Some(&re!(r"\s*text\s*=\s*", "y")));
    let text_arg = if named.is_empty() {
        named_call_argument(&body, 5, args_to, None)
    } else {
        named
    };
    let text_arg = trim(&text_arg);
    re!(r"\.(?:toUpperCase|uppercase)\s*\(\s*(?:Locale\.[A-Za-z_.]+)?\s*\)$").test(text_arg)
}

fn owner_name(owner: &Option<S>) -> Option<S> {
    owner
        .as_ref()
        .and_then(|o| re!(r"^<([A-Za-z][\w:.-]*)").exec(o).and_then(|x| x.g(1).map(<[u16]>::to_vec)))
}

fn decl_block(code: &[u16], index: i64) -> S {
    let from = 0
        .max(last_index_of_from(code, w!("{"), index))
        .max(last_index_of_from(code, w!("`"), index));
    let stops: Vec<i64> = [index_of_from(code, w!("}"), index), index_of_from(code, w!("`"), index)]
        .into_iter()
        .filter(|&i| i != -1)
        .collect();
    match stops.iter().min() {
        Some(&end) => slice(code, from, end),
        None => slice_from(code, from),
    }
}

pub fn tracked_caps_label(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits: Vec<i64> = Vec::new();
    let mut inside_table_header = table_header_lookup(code, None);
    let mut inside_mui_table_head: Option<TableHeaderLookup> = None;
    let mut tracking_class =
        re!(r"(?<![\w-])(?:tw-)?tracking-(?:(?:wide|wider|widest)(?![\w-])|\[(?:\d|\.\d))|(?<![\w-])\[letter-spacing:\s*(?:\d|\.\d)");
    let call_scopes = tailwind_call_scopes(code);
    let mut upper_state = CallState::default();
    let mut split_calls: HashSet<i64> = HashSet::new();
    let mut call_tracking: HashMap<i64, bool> = HashMap::new();
    let mut header_name = re!(r"^(?:th|TableHead)$");
    for m in matches(&re!(r#"["'`][^"'`\n]*(?<![\w-])(?:tw-)?uppercase(?![\w-])[^"'`\n]*["'`]"#), code) {
        let mut tracked = tracking_class.test(m.s());
        let call = call_holding(&call_scopes, m.idx(), &mut upper_state);
        if let Some(call) = call {
            if split_calls.contains(&call.open) {
                continue;
            }
            if !tracked {
                tracked = *call_tracking
                    .entry(call.open)
                    .or_insert_with(|| tracking_class.test(sub(code, call.open, call.end)));
            }
            if tracked {
                split_calls.insert(call.open);
            }
        }
        if tracked {
            let owner = owner_tag(code, m.idx(), false);
            let name = owner_name(&owner);
            if let Some(name) = &name
                && header_name.test(name)
            {
                continue;
            }
            if name.as_deref().is_some_and(|n| eq(n, "TableCell")) && inside_table_header.check(m.idx()) {
                continue;
            }
            hits.push(m.idx());
        }
    }
    if stack == "js" || stack == "web" {
        let mut track_state = CallState::default();
        for m in matches(
            &re!(
                r#"["'`][^"'`\n]*(?<![\w-])(?:tw-)?tracking-(?:(?:wide|wider|widest)(?![\w-])|\[(?:0?\.(?:0[5-9]|[1-9])|[1-9])[^\]]*\])[^"'`\n]*["'`]"#
            ),
            code,
        ) {
            if re!(r"(?<![\w-])(?:tw-)?uppercase(?![\w-])").test(m.s())
                || re!(r"(?<![\w-])(?:tw-)?text-(?:xl|[2-9]xl)(?![\w-])").test(m.s())
            {
                continue;
            }
            let call = call_holding(&call_scopes, m.idx(), &mut track_state);
            if let Some(call) = call
                && split_calls.contains(&call.open)
            {
                continue;
            }
            let px = re!(r"(?<![\w-])(?:tw-)?text-\[(\d+(?:\.\d+)?)px\](?![\w-])").exec(m.s());
            if let Some(px) = &px
                && to_number(px.g(1).unwrap_or_default()) > 16.0
            {
                continue;
            }
            let owner = owner_tag(code, m.idx(), false);
            let name = owner_name(&owner);
            let Some(name) = name else {
                continue;
            };
            let owner = owner.unwrap_or_default();
            if header_name.test(&name) || ends_with(&owner, w!("/>")) {
                continue;
            }
            if eq(&name, "TableCell") && inside_table_header.check(m.idx()) {
                continue;
            }
            let open = last_index_of_from(code, &cat(&[w!("<"), &name]), m.idx());
            if open == -1 || !is(code, open + len(&owner) - 1, '>') {
                continue;
            }
            let rest = slice_from(code, open + len(&owner));
            let first = re!(r"^[^<{}]*").exec(&rest).map(|x| x.s().to_vec()).unwrap_or_default();
            let text = trim(&first);
            let upper = match_global(text, &mut re!(r"\p{Lu}", "gu")).map_or(0, |v| v.len());
            if len(text) > 60 || re!(r"\p{Ll}", "u").test(text) || upper < 3 {
                continue;
            }
            hits.push(m.idx());
        }
    }
    let mut tracked_spacing = re!(
        r#"(?<![\w-])letter-spacing:\s*(?:(?:0?\.(?:0[5-9]|[1-9])\d*|[1-9][\d.]*)r?em|[1-9][\d.]*px|var\(\s*--tracking-(?:wide|wider|widest)\s*\)|theme\(\s*(?:"letterSpacing\.(?:wide|wider|widest)"|'letterSpacing\.(?:wide|wider|widest)'|letterSpacing\.(?:wide|wider|widest))\s*\))"#
    );
    if stack == "js" || stack == "web" {
        for m in matches(&re!(r#"(?<![\w$-])(["']?)textTransform\1\s*:\s*["'`]uppercase["'`]"#), code) {
            let around = slice(code, 0.max(m.idx() - 160), m.idx() + 160);
            let ls = re!(
                r#"(?<![\w$-])(["']?)letterSpacing\1\s*:\s*(?:(["'`])(?:(-?\d*\.?\d+)(em|rem|px)|(wide|wider|widest))\2|(\d+(?:\.\d+)?))"#
            )
            .exec(&around);
            let Some(ls) = ls else {
                continue;
            };
            let num3 = || to_number(ls.g(3).unwrap_or_default());
            let ok = ls.g(5).is_some()
                || match ls.g(6) {
                    Some(g6) => to_number(g6) >= 0.8,
                    None => {
                        if ls.g(4).is_some_and(|g| eq(g, "px")) {
                            num3() >= 1.0
                        } else {
                            num3() >= 0.05
                        }
                    }
                };
            if ok {
                hits.push(m.idx());
            }
        }
        for m in matches(
            &re!(
                r#"(?<![\w$-])textTransform\s*=\s*(?:["']uppercase["']|\{\s*(["'`])uppercase\1\s*\})"#,
                "g"
            ),
            code,
        ) {
            let around = slice(code, 0.max(m.idx() - 200), m.idx() + 200);
            if re!(r#"(?<![\w$-])letterSpacing\s*=\s*(?:(["'])(?:(?:0?\.(?:0[5-9]|[1-9])\d*|[1-9][\d.]*)r?em|[1-9][\d.]*px|wide|wider|widest)\1|\{\s*(["'`])(?:(?:0?\.(?:0[5-9]|[1-9])\d*|[1-9][\d.]*)r?em|[1-9][\d.]*px|wide|wider|widest)\2\s*\})"#).test(&around) {
                hits.push(m.idx());
            }
        }
        for m in matches(
            &re!(r#"(?<![\w-])tt\s*=\s*(?:["']uppercase["']|\{\s*(["'`])uppercase\1\s*\})"#, "g"),
            code,
        ) {
            let around = slice(code, 0.max(m.idx() - 200), m.idx() + 200);
            if re!(r#"(?<![\w-])lts\s*=\s*(?:(["'])(?:(?:0?\.(?:0[5-9]|[1-9])\d*|[1-9][\d.]*)r?em|[1-9][\d.]*px)\1|\{\s*(["'`])(?:(?:0?\.(?:0[5-9]|[1-9])\d*|[1-9][\d.]*)r?em|[1-9][\d.]*px)\2\s*\})"#).test(&around) {
                hits.push(m.idx());
            }
        }
        for m in matches(&re!(r"(?<![\w-])text-transform:\s*uppercase"), code) {
            let last_tick = last_index_of_from(code, w!("`"), m.idx());
            let sel = slice(
                code,
                last_index_of_from(code, w!("}"), m.idx()).max(last_tick) + 1,
                last_index_of_from(code, w!("{"), m.idx()),
            );
            let probe = cat(&[&sel, &slice(code, 0.max(last_tick - 20), last_tick)]);
            if re!(r"(?:^|[\s>+~,(])th(?:ead)?(?![\w-])|styled\.th(?:ead)?\b").test(&probe) {
                continue;
            }
            if tracked_spacing.test(&decl_block(code, m.idx())) {
                hits.push(m.idx());
            }
        }
        let budget = Budget::new();
        for m in matches(&re!(r"<Typography(?![\w.:-])"), code) {
            if budget.get() > SCAN_BUDGET {
                break;
            }
            let end = budgeted_tag_end(code, m.idx() + 1, &budget, None);
            let tag = if end == -1 {
                slice_from(code, m.idx())
            } else {
                slice(code, m.idx(), end + 1)
            };
            let variant = re!(r#"(?<![\w-])variant\s*=\s*(?:"overline"|'overline'|\{\s*(["'])overline\1\s*\})"#).exec(&tag);
            let Some(variant) = variant else {
                continue;
            };
            if re!(r#"(?<![\w$-])textTransform:\s*["']none["']|(?<![\w$-])letterSpacing:\s*0(?![\d.])"#).test(&tag) {
                continue;
            }
            let lookup = inside_mui_table_head.get_or_insert_with(|| table_header_lookup(code, Some(w!("TableHead(?:er)?"))));
            if lookup.check(m.idx()) {
                continue;
            }
            hits.push(m.idx() + variant.idx());
        }
    }
    if stack == "css" || stack == "web" {
        for m in matches(&re!(r"(?<![\w-])text-transform:\s*uppercase"), code) {
            let open = last_index_of_from(code, w!("{"), m.idx());
            let close = index_of_from(code, w!("}"), m.idx());
            let block = if close == -1 {
                slice_from(code, open)
            } else {
                slice(code, open, close)
            };
            let prev_close = last_index_of_from(code, w!("}"), open - 1);
            let mut sel_start = prev_close + 1;
            let styles = match_all(&slice(code, sel_start, open), &re!(r"<style\b[^>]*>", "gi"));
            if let Some(last_style) = styles.last() {
                sel_start += mend(last_style);
            }
            let selector = slice(code, sel_start, open);
            let members: Vec<S> = split_css_value(&selector, ',').into_iter().filter(|x| !x.is_empty()).collect();
            if !members.is_empty() && members.iter().all(|x| is_header_member(x)) {
                continue;
            }
            if tracked_spacing.test(&block) {
                hits.push(m.idx());
            }
        }
    }
    if stack == "swift" {
        for m in matches(&re!(r"\.textCase\(\s*\.uppercase\s*\)"), code) {
            let around = slice(code, 0.max(m.idx() - 160), m.idx() + 160);
            if re!(r"\.(?:tracking|kerning)\(\s*[1-9]").test(&around) {
                hits.push(m.idx());
            }
        }
        for m in matches(&re!(r#"Text\(\s*(?:verbatim\s*:\s*)?"([^"\n]*)"(\.uppercased\(\s*\))?\s*\)"#), code) {
            let g1 = m.g(1).unwrap_or_default();
            let text = if m.g(2).is_some_and(|g| !g.is_empty()) {
                to_upper(g1)
            } else {
                g1.to_vec()
            };
            let caps = match_global(&text, &mut re!(r"[A-Z]", "g")).map_or(0, |v| v.len());
            if re!(r"[a-z]").test(&text) || caps < 3 {
                continue;
            }
            let rest = slice(code, mend(&m), mend(&m) + 600);
            let lines = split(&rest, w!("\n"));
            let mut chain = cut_at_sibling(&lines[0]);
            let mut depth = paren_depth(&chain);
            let mut starts_mod = re!(r"^\s*\.");
            for line in lines.iter().skip(1) {
                if depth > 0 || starts_mod.test(line) {
                    chain = cat(&[&chain, w!("\n"), line]);
                    depth = paren_depth(&chain);
                } else {
                    break;
                }
            }
            if re!(r"\.textCase\(\s*\.uppercase\s*\)").test(&chain) {
                continue;
            }
            let spacings = match_all(&chain, &re!(r"\.(?:tracking|kerning)\(\s*(\d+(?:\.\d+)?)\s*\)", "g"));
            if spacings.iter().any(|x| to_number(x.g(1).unwrap_or_default()) >= 1.0) {
                hits.push(m.idx());
            }
        }
    }
    if stack == "dart" {
        for m in matches(&re!(r"\bletterSpacing:\s*(\d+(?:\.\d+)?)"), code) {
            if to_number(m.g(1).unwrap_or_default()) >= 1.0 && caps_text(code, &m) {
                hits.push(m.idx());
            }
        }
    }
    if stack == "kotlin" {
        for m in matches(&re!(r"letterSpacing\s*=\s*(\d+(?:\.\d+)?)[fF]?\.(sp|em)\b"), code) {
            let v = to_number(m.g(1).unwrap_or_default());
            let ok = if m.g(2).is_some_and(|g| eq(g, "em")) { v >= 0.05 } else { v >= 1.0 };
            if ok && caps_text(code, &m) {
                hits.push(m.idx());
            }
        }
    }
    if stack == "xml" {
        for m in matches(&re!(r#"(?:android|app):textAllCaps\s*=\s*["']true["']"#), code) {
            let open = last_index_of_from(code, w!("<"), m.idx());
            let close = index_of_from(code, w!(">"), m.idx());
            let block = slice(
                code,
                if open == -1 { 0.max(m.idx() - 200) } else { open },
                if close == -1 { m.idx() + 200 } else { close },
            );
            let ls = re!(r#"android:letterSpacing\s*=\s*["'](\d+(?:\.\d+)?)["']"#).exec(&block);
            if let Some(ls) = ls
                && to_number(ls.g(1).unwrap_or_default()) >= 0.05
            {
                hits.push(m.idx());
            }
        }
        let mut style_open = re!(r"<style\b[^<>]*>", "gi");
        let mut style_end = re!(r"<\/style\s*>", "gi");
        while let Some(style) = style_open.exec(code) {
            let body_offset = mend(&style);
            style_end.last_index = body_offset as usize;
            let Some(end) = style_end.exec(code) else {
                break;
            };
            style_open.last_index = style_end.last_index;
            let mut caps_items: Vec<i64> = Vec::new();
            let mut has_letter_spacing = false;
            let body = slice(code, body_offset, end.idx());
            for item in matches(&re!(r"<item\b([^<>]*)>([^<]*)<\/item\s*>", "i"), &body) {
                let name = re!(r#"\bname\s*=\s*["']([^"']+)["']"#)
                    .exec(item.g(1).unwrap_or_default())
                    .and_then(|x| x.g(1).map(<[u16]>::to_vec));
                let value = trim(item.g(2).unwrap_or_default());
                let is_name = |n: &str| name.as_deref().is_some_and(|x| eq(x, n));
                if (is_name("android:textAllCaps") || is_name("textAllCaps")) && eq(value, "true") {
                    caps_items.push(item.idx());
                }
                if is_name("android:letterSpacing") && to_number(value) >= 0.05 {
                    has_letter_spacing = true;
                }
            }
            if has_letter_spacing {
                for index in caps_items {
                    hits.push(body_offset + index);
                }
            }
        }
    }
    for m in apply_directives(code, stack) {
        if !re!(r"(?<![\w-])(?:tw-)?uppercase(?![\w-])").test(&m.text)
            || !re!(r"(?<![\w-])(?:tw-)?tracking-(?:(?:wide|wider|widest)(?![\w-])|\[(?:\d|\.\d))").test(&m.text)
        {
            continue;
        }
        let sel = slice(
            code,
            last_index_of_from(code, w!("}"), m.index) + 1,
            last_index_of_from(code, w!("{"), m.index),
        );
        if re!(r"(?:^|[\s>+~,(])th(?:ead)?(?![\w-])").test(&sel) {
            continue;
        }
        hits.push(m.index);
    }
    hits
}

fn dart_flat(s: &[u16]) -> S {
    let mut depth = 0;
    let mut out = S::with_capacity(s.len());
    let mut i = 0;
    while i < s.len() {
        let c = s[i];
        let pair = (0xd800..0xdc00).contains(&c) && i + 1 < s.len() && (0xdc00..0xe000).contains(&s[i + 1]);
        let width = if pair { 2 } else { 1 };
        if one_of("([{", Some(c)) {
            depth += 1;
        }
        if depth > 1 {
            out.push(u16::from(b' '));
        } else {
            out.extend_from_slice(&s[i..i + width]);
        }
        if one_of(")]}", Some(c)) {
            depth -= 1;
        }
        i += width;
    }
    out
}

fn in_range(n: f64, lo: f64, hi: f64) -> bool {
    n >= lo && n <= hi
}

fn icon_tile_dart(code: &[u16]) -> Vec<i64> {
    let mut hits = Vec::new();
    for m in matches(&re!(r"\bContainer\s*\("), code) {
        let open = mend(&m) - 1;
        let window = slice(code, open, open + 1500);
        let close = close_index(&window, 0, false);
        if close == -1 {
            continue;
        }
        let args = slice(&window, 0, close);
        let top = dart_flat(&args);
        let width = re!(r"(?<![\w.])width:\s*(\d+(?:\.\d+)?)").exec(&top);
        let height = re!(r"(?<![\w.])height:\s*(\d+(?:\.\d+)?)").exec(&top);
        let (Some(width), Some(height)) = (width, height) else {
            continue;
        };
        if !in_range(to_number(width.g(1).unwrap_or_default()), 28.0, 56.0)
            || !in_range(to_number(height.g(1).unwrap_or_default()), 28.0, 56.0)
        {
            continue;
        }
        let child = re!(r"(?<![\w.])child:").exec(&top);
        let Some(child) = child else {
            continue;
        };
        if !re!(r"^child:\s*(?:const\s+)?(?:Center\s*\(\s*child:\s*(?:const\s+)?)?Icon\s*\(").test(sub_from(&args, child.idx())) {
            continue;
        }
        let deco = re!(r"(?<![\w.])decoration:\s*(?:const\s+)?BoxDecoration\b").exec(&top);
        let d_open = match &deco {
            Some(deco) => index_of_from(&args, w!("("), deco.idx()),
            None => -1,
        };
        if d_open == -1 {
            continue;
        }
        let d = slice(&args, d_open, close_index(&args, d_open, false));
        let d_top = dart_flat(&d);
        if re!(r"\bshape:\s*BoxShape\.circle").test(&d_top) || !re!(r"(?<![\w.])borderRadius:").test(&d_top) {
            continue;
        }
        let color = re!(r"(?<![\w.])color:").exec(&d_top);
        let Some(color) = color else {
            continue;
        };
        let comma = index_of_from(&d_top, w!(","), color.idx());
        let c = if comma == -1 {
            slice_from(&d, color.idx())
        } else {
            slice(&d, color.idx(), comma)
        };
        let opacity = re!(r"\.withOpacity\(\s*(\d*\.?\d+)\s*\)").exec(&c);
        let values = re!(r"\.withValues\([^)]*?\balpha:\s*(\d*\.?\d+)").exec(&c);
        let alpha = re!(r"\.withAlpha\(\s*(\d+)\s*\)").exec(&c);
        let swatch = re!(r"\bColors\.(?!grey\b|blueGrey\b)\w+\s*(?:\.shade(?:50|100)\b|\[\s*(?:50|100)\s*\])").test(&c);
        let container =
            re!(r"(?:\bcolorScheme\s*\.\s*|\bColorScheme\s*\.\s*of\s*\([^)]*\)\s*\.\s*)(?:primary|secondary|tertiary)Container\b").test(&c);
        let g1 = |x: &Option<M>| x.as_ref().map(|x| to_number(x.g(1).unwrap_or_default()));
        let tinted = if opacity.is_some() || values.is_some() || alpha.is_some() {
            g1(&opacity).is_some_and(|v| in_range(v, 0.05, 0.2))
                || g1(&values).is_some_and(|v| in_range(v, 0.05, 0.2))
                || g1(&alpha).is_some_and(|v| in_range(v, 13.0, 51.0))
        } else {
            swatch || container
        };
        if tinted {
            hits.push(m.idx());
        }
    }
    hits
}

fn icon_tile_kotlin(code: &[u16]) -> Vec<i64> {
    let mut hits = Vec::new();
    for m in matches(&re!(r"\b(?:Box|Surface)\s*\("), code) {
        let window = slice(code, mend(&m) - 1, m.idx() + 800);
        let close = close_index(&window, 0, false);
        if close == -1 || !re!(r"^\s*\{\s*Icon\s*\(").test(sub_from(&window, close)) {
            continue;
        }
        let around = sub(&window, 0, close);
        if !re!(r"\.size\s*\(\s*(?:2[89]|[34]\d|5[0-6])(?:\.\d+)?\.dp\s*\)").test(around) {
            continue;
        }
        if !re!(r"(?:\.copy\s*\(\s*(?:alpha\s*=\s*)?0?\.(?:0[5-9]|1\d?|20?)f?\s*\)|\b(?:primary|secondary|tertiary)Container\b)")
            .test(around)
        {
            continue;
        }
        if !re!(r"\bRoundedCornerShape\s*\(|\bMaterialTheme\s*\.\s*shapes\s*\.\s*(?:extraSmall|small|medium|large)\b").test(around) {
            continue;
        }
        hits.push(m.idx());
    }
    hits
}

fn is_faint_alpha(raw: &[u16]) -> bool {
    let v = to_number(raw);
    (0.05..=0.2).contains(&v)
}

fn is_faint(s: &[u16]) -> bool {
    re!(r"\.(?:tertiary|quaternary)\b").test(s)
        || matches(&re!(r"\.opacity\s*\(\s*(\d*\.?\d+)\s*\)"), s).any(|x| is_faint_alpha(x.g(1).unwrap_or_default()))
}

fn has_tile_frame(arg: &[u16]) -> bool {
    let Some(fm) = re!(r"^\s*\(\s*width:\s*(\d+(?:\.\d+)?)\s*,\s*height:\s*(\d+(?:\.\d+)?)\s*\)").exec(arg) else {
        return false;
    };
    let w = to_number(fm.g(1).unwrap_or_default());
    let h = to_number(fm.g(2).unwrap_or_default());
    (28.0..=56.0).contains(&w) && (28.0..=56.0).contains(&h)
}

fn is_tile_bg(bg: &[u16], has_shape: bool) -> bool {
    for rr in matches(&re!(r"\bRoundedRectangle\s*\("), bg) {
        let rr_end = close_index(bg, mend(&rr) - 1, false);
        let fill = if rr_end != -1 {
            re!(r"^\s*\.fill\s*\(").exec(sub_from(bg, rr_end))
        } else {
            None
        };
        let fill_end = match &fill {
            Some(fill) => close_index(bg, rr_end + fill.len() as i64 - 1, false),
            None => -1,
        };
        let post_op = if fill_end != -1 {
            re!(r"^\s*\.opacity\s*\(\s*(\d*\.?\d+)\s*\)").exec(sub_from(bg, fill_end))
        } else {
            None
        };
        if fill_end != -1 {
            let fill_len = fill.as_ref().map_or(0, |f| f.len() as i64);
            if is_faint(sub(bg, rr_end + fill_len - 1, fill_end))
                || post_op.as_ref().is_some_and(|p| is_faint_alpha(p.g(1).unwrap_or_default()))
            {
                return true;
            }
        }
    }
    is_faint(bg) && (has_shape || re!(r"\bin:\s*(?:RoundedRectangle\s*\(|\.rect\s*\(\s*cornerRadius:)").test(bg))
}

fn icon_tile_swift(code: &[u16]) -> Vec<i64> {
    let mut hits: Vec<i64> = Vec::new();
    let mut spent = 0;
    for m in matches(&re!(r"\bImage\s*\(\s*systemName:"), code) {
        if spent > SCAN_BUDGET {
            break;
        }
        let window = slice(code, m.idx(), m.idx() + 1500);
        let pos = close_index(&window, index_of(&window, w!("(")), false);
        spent += if pos < 0 { len(&window) } else { pos };
        if pos == -1 {
            continue;
        }
        let mut has_frame = false;
        let mut has_shape = false;
        let mut bgs: Vec<S> = Vec::new();
        let chain = swift_modifier_chain(&window, pos);
        spent += chain.end - pos;
        for SwiftModifier { name, arg } in &chain.mods {
            if eq(name, "frame") && has_tile_frame(arg) {
                has_frame = true;
            } else if (eq(name, "cornerRadius") && re!(r"^\s*\(").test(arg))
                || (eq(name, "clipShape") && re!(r"^\s*\(\s*(?:RoundedRectangle\s*\(|\.rect\s*\(\s*cornerRadius:)").test(arg))
            {
                has_shape = true;
            } else if eq(name, "background") && !arg.is_empty() {
                bgs.push(arg.clone());
            }
        }
        if !has_frame || bgs.is_empty() {
            continue;
        }
        if bgs.iter().any(|bg| is_tile_bg(bg, has_shape)) {
            hits.push(m.idx());
        }
    }

    for z in matches(&re!(r"\bZStack\b[^{}\n]*\{"), code) {
        if spent > SCAN_BUDGET {
            break;
        }

        let close = close_index(code, mend(&z) - 1, false);
        spent += (if close == -1 { len(code) } else { close }) - z.idx();
        if close == -1 {
            continue;
        }

        let body = slice(code, mend(&z), close - 1);
        let flat = flatten_nested(&body);
        let icon = re!(r"\bImage\s*\(\s*systemName:").exec(&body);
        let Some(icon) = icon else {
            continue;
        };
        if !starts_with_at(&flat, w!("Image"), icon.idx()) {
            continue;
        }

        let rects: Vec<M> = matches(&re!(r"\bRoundedRectangle\s*\("), &flat).collect();
        let tile = rects.iter().any(|r| {
            let mods = swift_modifier_chain(&body, close_index(&body, mend(r) - 1, false)).mods;
            let mut paint = re!(r"^(?:fill|foregroundStyle|foregroundColor)$");
            let filled = mods.iter().any(|x| paint.test(&x.name) && is_faint(&x.arg))
                || mods
                    .iter()
                    .any(|x| eq(&x.name, "opacity") && is_faint_alpha(&replace(&x.arg, &mut re!(r"[()\s]", "g"), w!(""))));

            filled && mods.iter().any(|x| eq(&x.name, "frame") && has_tile_frame(&x.arg))
        });
        let at = mend(&z) + icon.idx();
        if tile && !hits.contains(&at) {
            hits.push(at);
        }
    }

    hits
}

fn is_tile_classes(c: &[u16]) -> bool {
    if !re!(r"(?<![\w-])(?:tw-)?rounded-(?:md|lg|xl|2xl|3xl|full|\[(?:0?\.[1-9]\d*|[1-9]\d*(?:\.\d+)?)(?:px|rem|em)\])(?![\w-])").test(c) {
        return false;
    }
    let tinted = re!(r"(?<![\w-])(?:tw-)?bg-(?:[a-z]+-(?:50|100)|[a-z]+(?:-\d{3})?\/(?:5|10|15|20)|primary\/\d+|accent)(?![\w-])").test(c)
        || re!(r#"(?<![\w-])bg-\[[^\]\s"'`]+\]\/(?:5|10|15|20)(?![\w-])"#).test(c);
    if !tinted {
        return false;
    }
    let sized = re!(r"(?<![\w-])(?:tw-)?(?:size|h|w)-(?:8|9|10|11|12|14)(?![\w-])").test(c)
        || re!(r"(?<![\w-])(?:size|h|w)-\[(?:3[2-9]|4\d|5[0-6])px\](?![\w-])").test(c);
    if !sized {
        return false;
    }
    re!(r"\b(?:items-center|place-items-center|justify-center)\b").test(c)
}

fn is_styled_suffix(suffix: &[u16]) -> bool {
    let mut pos = 0;
    let n = len(suffix);
    if let Some(attrs) = re!(r"^\s*\.attrs\s*\(").exec(suffix) {
        let close = close_index(suffix, attrs.len() as i64 - 1, false);
        if close == -1 {
            return false;
        }
        pos = close;
        while pos < n && is_space(suffix[pos as usize]) {
            pos += 1;
        }
    }
    if pos >= n {
        return true;
    }
    let rest = sub_from(suffix, pos);
    starts_with(rest, w!("<")) && !includes(&top_level_only(rest, None), w!(";")) && skip_type_arguments(rest, 0) == len(rest)
}

fn collect_tagged(code: &[u16], from: i64, to: i64, depth: i64, tile_sheets: &mut Vec<(S, i64)>) {
    let template_tag = re!(r"(?<![\w$.])(?:css|styled(?:\.[\w$]+|\s*\([^()\n]*\)))(?=[\s.<]|$)");
    let mut delimiters = re!(r#"["'`/]"#, "g");
    delimiters.last_index = from.max(0) as usize;
    while let Some(token) = delimiters.exec(code) {
        if token.idx() >= to {
            break;
        }
        let start = token.idx();
        let tok = token.s()[0];
        if tok != u16::from(b'`') {
            let slash = tok == u16::from(b'/');
            let line_end = if slash { -1 } else { index_of_from(code, w!("\n"), start) };
            let stop = if slash || line_end == -1 || line_end > to { to } else { line_end };
            let end = if slash && regex_in_expression(code, start) {
                skip_regex(code, start)
            } else {
                skip_expression_literal(code, start, stop)
            };
            if end > start {
                delimiters.last_index = end as usize;
            }
            continue;
        }
        let Some(template) = read_css_template(code, start + 1, to) else {
            break;
        };
        delimiters.last_index = template.end as usize;
        let prefix = slice(code, from.max(start - 256), start);
        let tagged = matches(&template_tag, &prefix).any(|m| is_styled_suffix(trim_end(sub_from(&prefix, mend(&m)))));
        if tagged {
            tile_sheets.push((template.text.clone(), start + 1));
        }
        if depth < 8 {
            for &(open, close) in &template.interpolations {
                collect_tagged(code, open, close, depth + 1, tile_sheets);
            }
        }
    }
}

pub fn icon_tile(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    if stack == "dart" {
        return icon_tile_dart(code);
    }
    if stack == "kotlin" {
        return icon_tile_kotlin(code);
    }
    if stack == "swift" {
        return icon_tile_swift(code);
    }
    let mut hits: Vec<i64> = Vec::new();
    let call_scopes = tailwind_call_scopes(code);
    let mut call_state = CallState::default();
    let mut read_calls: HashSet<i64> = HashSet::new();
    for m in matches(
        &re!(r#"(?<=\s(?::[\w-]+|\[[\w.-]+\])=)"[^"\n]{0,300}"|["'`][^"'`\n]{0,300}["'`]"#),
        code,
    ) {
        let call = call_holding(&call_scopes, m.idx(), &mut call_state);
        if let Some(call) = call {
            if read_calls.contains(&call.open) {
                continue;
            }
            read_calls.insert(call.open);
        }
        let scope = match call {
            Some(call) => sub(code, call.open, call.end),
            None => m.s(),
        };
        if is_tile_classes(scope) {
            hits.push(m.idx());
        }
    }
    let mut tile_sheets: Vec<(S, i64)> = Vec::new();
    if stack == "js" {
        for m in matches(&re!(r"<style\b[^>]*>([\s\S]*?)<\/style\s*>", "gi"), code) {
            let g1 = m.g(1).unwrap_or_default();
            let template = re!(r"^\s*\{\s*`([\s\S]*)`\s*\}\s*$").exec(g1);
            if let Some(template) = template {
                let t1 = template.g(1).unwrap_or_default();
                let body_start = m.idx() + index_of(m.s(), w!(">")) + 1 + index_of(g1, w!("`")) + 1;
                let parsed = read_css_template(code, body_start, body_start + len(t1) + 1);
                tile_sheets.push((parsed.map_or_else(|| t1.to_vec(), |p| p.text), body_start));
            } else {
                tile_sheets.push((g1.to_vec(), m.idx() + index_of(m.s(), w!(">")) + 1));
            }
        }
        collect_tagged(code, 0, len(code), 0, &mut tile_sheets);
    } else {
        tile_sheets.extend(stylesheets(code, stack).into_iter().map(|sh| (sh.text, sh.offset)));
    }
    for sheet in tile_sheets.iter_mut() {
        sheet.0 = blank_comments(&sheet.0, "css", None);
    }
    for (text, offset) in &tile_sheets {
        for m in matches(&re!(r"(?<![\w-])@apply\b[^;{}]*", "g"), text) {
            if is_tile_classes(m.s()) {
                hits.push(offset + m.idx());
            }
        }
    }

    let mut read_to = -1;
    for m in matches(&re!(r"<ThemeIcon(?=[\s/>])"), code) {
        if m.idx() < read_to {
            continue;
        }
        let end = tag_end(code, mend(&m), None);
        read_to = if end == -1 { len(code) } else { end };
        let tag = sub(code, m.idx(), read_to);
        if theme_icon_tile(tag) {
            hits.push(m.idx());
        }
    }

    for (text, offset) in &tile_sheets {
        let props = css_custom_properties(text);
        let sheet_rules = style_rules(text, false);
        let mut holders: HashSet<S> = HashSet::new();
        for rule in &sheet_rules {
            for selector in split_css_value(&nested_selector(rule), ',') {
                if let Some(child) = re!(r"[\s>](?:svg|img|i)$").exec(&selector) {
                    let head = replace(sub(&selector, 0, child.idx()), &mut re!(r"[\s>]+$"), w!(""));
                    holders.insert(replace(&head, &mut re!(r"\s+", "g"), w!(" ")));
                }
            }
        }
        for rule in &sheet_rules {
            if starts_with(&rule.prelude, w!("@")) {
                continue;
            }
            let selectors: Vec<S> = split_css_value(&nested_selector(rule), ',')
                .iter()
                .map(|x| replace(x, &mut re!(r"\s+", "g"), w!(" ")))
                .collect();
            let compound = |x: &[u16]| -> S {
                let cut = last_index_of(x, w!(" "))
                    .max(last_index_of(x, w!(">")))
                    .max(last_index_of(x, w!("+")))
                    .max(last_index_of(x, w!("~")));
                slice_from(x, cut + 1)
            };
            let mut icon_name = re!(r"(?:^|[.#_-])(?:ic|icon|ico|glyph|symbol)(?:$|[-_:[])", "i");
            let icon_like = selectors.iter().any(|x| holders.contains(x) || icon_name.test(&compound(x)));
            if icon_like && css_icon_tile(&css_declarations(sub(text, rule.start, rule.end)), &props) {
                hits.push(offset + rule.at);
            }
        }
    }

    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(find: fn(&Ctx) -> Vec<i64>, stack: &str, file: &str, code: &str) -> Vec<i64> {
        let code = s(code);
        let file = s(file);
        find(&Ctx {
            code: &code,
            stack,
            file: &file,
        })
    }

    #[test]
    fn drawer_nav_matches_js() {
        assert_eq!(
            run(drawer_nav, "js", "x.tsx", "import { Menu as 😀M, Home } from \"lucide-react\";\n"),
            Vec::<i64>::new()
        );
        assert_eq!(
            run(
                drawer_nav,
                "js",
                "x.tsx",
                "import { Home,  menuOutline } from \"ionicons/icons\";\n"
            ),
            vec![16]
        );
        assert_eq!(
            run(
                drawer_nav,
                "dart",
                "x.dart",
                "Scaffold(appBar: AppBar(title: Text(\"İ😀\")), body: Foo(drawer: x), endDrawer: MyThing())"
            ),
            vec![67]
        );
        assert_eq!(
            run(drawer_nav, "js", "x.tsx", "import { FaHome, FaBars } from \"react-icons/fa\";"),
            vec![17]
        );
        assert_eq!(
            run(drawer_nav, "web", "x.html", "<input name=\"menu\"> <i icon=\"bars\"></i>"),
            vec![23]
        );
    }

    #[test]
    fn breadcrumbs_in_app_matches_js() {
        assert_eq!(
            run(
                breadcrumbs_in_app,
                "kotlin",
                "x.kt",
                "import io.sentry.Breadcrumb\nval b = Breadcrumb(\n<Breadcrumbs />"
            ),
            vec![48]
        );
        assert_eq!(
            run(
                breadcrumbs_in_app,
                "js",
                "x.tsx",
                "interface Breadcrumb {}\nconst x = <IonBreadcrumbs>😀</IonBreadcrumbs>"
            ),
            vec![34]
        );
    }

    #[test]
    fn hover_only_matches_js() {
        assert_eq!(
            run(
                hover_only,
                "js",
                "x.tsx",
                "<div className={cn(\"opacity-0 😀\", isOpen ? \"group-hover:opacity-100\" : \"x\", \"İ\")} />"
            ),
            vec![5]
        );
        assert_eq!(
            run(
                hover_only,
                "js",
                "x.tsx",
                "<div className={isOpen ? \"opacity-0\" : \"group-hover:opacity-100\"} />"
            ),
            Vec::<i64>::new()
        );
        assert_eq!(
            run(
                hover_only,
                "js",
                "x.tsx",
                "<div className={`translate-y-2 ${a ? \"x\" : \"y\"} group-hover:translate-x-0`} />"
            ),
            Vec::<i64>::new()
        );
        assert_eq!(
            run(
                hover_only,
                "js",
                "x.tsx",
                "<div className={`translate-y-2 ${a ? \"x\" : \"y\"} group-hover:translate-y-0 Kelvin K`} />"
            ),
            vec![5]
        );
        assert_eq!(
            run(hover_only, "css", "x.css", ".a { @apply opacity-0 group-hover:opacity-100; }"),
            vec![5]
        );
        assert_eq!(
            run(
                hover_only,
                "js",
                "x.tsx",
                "<div class=\"hidden hover:block\">😀</div><a onMouseEnter={f}/>"
            ),
            vec![43, 5]
        );
    }

    #[test]
    fn keyboard_cover_matches_js() {
        assert_eq!(
            run(
                keyboard_cover,
                "dart",
                "x.dart",
                "Scaffold(resizeToAvoidBottomInset: false, body: TextField())"
            ),
            vec![9]
        );
        assert_eq!(
            run(
                keyboard_cover,
                "xml",
                "AndroidManifest.xml",
                "<activity android:windowSoftInputMode=\"stateHidden|adjustNothing\" />"
            ),
            vec![10]
        );
    }

    #[test]
    fn safe_area_off_matches_js() {
        assert_eq!(
            run(
                safe_area_off,
                "swift",
                "x.swift",
                "VStack {}.ignoresSafeArea(edges: [.top, .bottom])\nscroll.contentInsetAdjustmentBehavior = .never\n// İ😀"
            ),
            vec![9, 56]
        );
    }

    #[test]
    fn tracked_caps_label_matches_js() {
        assert_eq!(
            run(
                tracked_caps_label,
                "js",
                "x.tsx",
                "<p className=\"text-xs uppercase tracking-widest\">İ😀</p><th className=\"uppercase tracking-wide\">x</th>"
            ),
            vec![13]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "js",
                "x.tsx",
                "<span className=\"tracking-[0.2em] text-xs\">ÉTÉ ÜBER</span><span className=\"tracking-wider\">Ünï</span>"
            ),
            vec![16]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "js",
                "x.tsx",
                "<p className={cn(\"uppercase\", \"tracking-widest\")}>A</p>"
            ),
            vec![17]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "js",
                "x.tsx",
                "const s = { textTransform: \"uppercase\", letterSpacing: 1.2 };\n<Text textTransform=\"uppercase\" letterSpacing=\"0.1em\">x</Text><Title tt=\"uppercase\" lts=\"2px\" />"
            ),
            vec![12, 68, 131]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "js",
                "x.tsx",
                "const H = styled.div`\n  text-transform: uppercase;\n  letter-spacing: 0.1em;\n`;\n<Typography variant=\"overline\">İ</Typography>"
            ),
            vec![24, 91]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "css",
                "x.css",
                "th:nth-child(2n + 1), thead .x { text-transform: uppercase; letter-spacing: 2px }\n.eyebrow:not(thead İ) { text-transform: uppercase; letter-spacing: .1em }"
            ),
            vec![106]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "swift",
                "x.swift",
                "Text(\"straße\".uppercased())\n  .tracking(2)\nText(\"OVERVIEW\"); Text(\"x\")\n  .tracking(2)\nText(verbatim: \"ﬃXYZ\")\n .kerning(\n 3\n)"
            ),
            vec![0, 43, 86]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "dart",
                "x.dart",
                "Text(\"FEATURES 😀\", style: TextStyle(letterSpacing: 2))\nText(l10n.eyebrow.toUpperCase(), style: TextStyle(letterSpacing: 1.5))"
            ),
            vec![37, 106]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "kotlin",
                "x.kt",
                "Text(text = stringResource(R.string.e).uppercase(), letterSpacing = 2f.sp)\nText(\"ABC\", letterSpacing = 0.1.em)"
            ),
            vec![52, 87]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "xml",
                "x.xml",
                "<TextView app:textAllCaps=\"true\" android:letterSpacing=\"0.1\" />\n<style name=\"A\"><item name=\"textAllCaps\">true</item><item name=\"android:letterSpacing\">0.08</item></style>"
            ),
            vec![10, 80]
        );
        assert_eq!(
            run(
                tracked_caps_label,
                "css",
                "x.css",
                ".a { @apply text-xs uppercase tracking-widest; }\nthead .b { @apply uppercase tracking-wide; }"
            ),
            vec![5]
        );
    }

    #[test]
    fn icon_tile_matches_js() {
        assert_eq!(
            run(
                icon_tile,
                "dart",
                "x.dart",
                "Container(width: 40, height: 40, decoration: BoxDecoration(color: Colors.blue.withOpacity(0.1), borderRadius: BorderRadius.circular(8)), child: Icon(Icons.star))"
            ),
            vec![0]
        );
        assert_eq!(
            run(
                icon_tile,
                "dart",
                "x.dart",
                "Container(width: 40, height: 40, padding: E(😀😀), decoration: BoxDecoration(color: Colors.indigo.shade50, borderRadius: R(8)), child: Center(child: Icon(Icons.star)))"
            ),
            Vec::<i64>::new()
        );
        assert_eq!(
            run(
                icon_tile,
                "kotlin",
                "x.kt",
                "Box(modifier = Modifier.size(40.dp).background(Color.Blue.copy(alpha = 0.1f), RoundedCornerShape(8.dp))) { Icon(Icons.Default.Star, null) }"
            ),
            vec![0]
        );
        assert_eq!(
            run(
                icon_tile,
                "swift",
                "x.swift",
                "Image(systemName: \"star\")\n  .frame(width: 40, height: 40)\n  .background(RoundedRectangle(cornerRadius: 8).fill(Color.blue.opacity(0.1)))\nZStack {\n RoundedRectangle(cornerRadius: 8).fill(.tertiary).frame(width: 36, height: 36)\n Image(systemName: \"bolt\")\n}"
            ),
            vec![0, 227]
        );
        assert_eq!(
            run(
                icon_tile,
                "js",
                "x.tsx",
                "<div className=\"flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-100\">😀</div><div className={cn(\"flex size-10 items-center\", \"rounded-xl bg-primary/10\")} />"
            ),
            vec![15, 112]
        );
        assert_eq!(
            run(
                icon_tile,
                "js",
                "x.tsx",
                "const Icon = styled.div`\n  display: flex; width: 40px; height: 40px; align-items: center; justify-content: center; border-radius: 10px; background: rgba(99,102,241,0.1);\n`;\n<style>{`.feature-icon { @apply flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-100; }`}</style><ThemeIcon size=\"lg\" variant=\"light\"><X/></ThemeIcon>"
            ),
            vec![181, 198, 285]
        );
        assert_eq!(
            run(
                icon_tile,
                "css",
                "x.css",
                ".feature .ic { display:flex; width:40px; height:40px; align-items:center; justify-content:center; border-radius:12px; background:#eef2ff }\n.card > svg { }\n/* İ😀 */ .card { width:44px;height:44px;display:grid;place-items:center;border-radius:8px;background:rgba(99,102,241,.12) }"
            ),
            vec![0, 165]
        );
    }
}
