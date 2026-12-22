use std::ops::RangeInclusive;

/// The 1-based lines of `function`'s definition, from its first token to its
/// closing brace. `code` is the source with comments, literals and directives
/// blanked, so only code is matched.
pub(super) fn find(code: &[u8], function: &str) -> Option<RangeInclusive<usize>> {
    let mut depth = 0usize;
    let mut i = 0;
    while i < code.len() {
        match code[i] {
            b'{' | b'(' | b'[' => depth += 1,
            b'}' | b')' | b']' => depth = depth.saturating_sub(1),
            byte if is_word_byte(byte) => {
                let end = word_end(code, i);
                if depth == 0
                    && &code[i..end] == function.as_bytes()
                    && let Some(close) = body_close(code, end)
                {
                    return Some(line_of(code, first_token(code, i))..=line_of(code, close));
                }
                i = end;
                continue;
            }
            _ => {}
        }
        i += 1;
    }
    None
}

/// Where the body that follows a name ends, when the name starts a function
/// definition rather than a prototype or a variable.
fn body_close(code: &[u8], after_name: usize) -> Option<usize> {
    let mut i = skip_space(code, after_name);
    if code.get(i) != Some(&b'(') {
        return None;
    }
    i = skip_space(code, matching(code, i)? + 1);
    i = skip_attributes(code, i)?;
    if code.get(i) != Some(&b'{') {
        // A K&R definition declares its parameters before the brace.
        if !code.get(i).is_some_and(|&byte| is_word_byte(byte)) {
            return None;
        }
        let brace = i + code[i..].iter().position(|&byte| byte == b'{')?;
        let declarations = &code[i..brace];
        if declarations.contains(&b'(')
            || declarations.contains(&b'=')
            || declarations.trim_ascii_end().last() != Some(&b';')
        {
            return None;
        }
        i = brace;
    }
    matching(code, i)
}

fn skip_attributes(code: &[u8], mut i: usize) -> Option<usize> {
    while code[i..].starts_with(b"__attribute__") {
        let open = skip_space(code, i + b"__attribute__".len());
        if code.get(open) != Some(&b'(') {
            return None;
        }
        i = skip_space(code, matching(code, open)? + 1);
    }
    Some(i)
}

/// The definition's first token: after the last `;` or `}` before its name.
fn first_token(code: &[u8], name: usize) -> usize {
    let boundary = code[..name]
        .iter()
        .rposition(|&byte| byte == b';' || byte == b'}')
        .map_or(0, |at| at + 1);
    skip_space(code, boundary)
}

/// The bracket that closes the one at `open`.
fn matching(code: &[u8], open: usize) -> Option<usize> {
    let mut depth = 0usize;
    for (i, &byte) in code.iter().enumerate().skip(open) {
        match byte {
            b'{' | b'(' | b'[' => depth += 1,
            b'}' | b')' | b']' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
    }
    None
}

fn is_word_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_' || !byte.is_ascii()
}

fn word_end(code: &[u8], start: usize) -> usize {
    start
        + code[start..]
            .iter()
            .position(|&byte| !is_word_byte(byte))
            .unwrap_or(code.len() - start)
}

fn skip_space(code: &[u8], from: usize) -> usize {
    from + code[from.min(code.len())..]
        .iter()
        .position(|byte| !byte.is_ascii_whitespace())
        .unwrap_or(code.len().saturating_sub(from))
}

fn line_of(code: &[u8], at: usize) -> usize {
    1 + code[..at].iter().filter(|&&byte| byte == b'\n').count()
}
