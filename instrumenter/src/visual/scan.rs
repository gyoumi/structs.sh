/// The C source with comments, string and character literals and
/// preprocessor directives blanked to spaces, keeping every newline, so byte
/// offsets and lines match the original. Also the `//@structs` comments found.
pub(super) struct Scanned {
    pub code: Vec<u8>,
    pub annotations: Vec<Annotation>,
}

pub(super) struct Annotation {
    /// 1-based.
    pub line: usize,
    pub text: String,
    pub placement: Placement,
}

#[derive(PartialEq)]
pub(super) enum Placement {
    OwnLine,
    SharedLine,
}

const MARKER: &[u8] = b"//@structs";

pub(super) fn scan(source: &str) -> Scanned {
    let bytes = source.as_bytes();
    let mut code = bytes.to_vec();
    let mut annotations = Vec::new();
    let mut line = 1;
    let mut code_on_line = false;
    let mut in_directive = false;
    let mut i = 0;
    while i < bytes.len() {
        let start = i;
        match bytes[i] {
            b'\n' => {
                line += 1;
                in_directive &= i > 0 && bytes[i - 1] == b'\\';
                code_on_line = in_directive;
                i += 1;
                continue;
            }
            b'/' if bytes.get(i + 1) == Some(&b'/') => {
                i = end_of_line(bytes, i);
                if let Some(text) = annotation_text(&bytes[start..i]) {
                    let placement = if only_space_before(bytes, start) {
                        Placement::OwnLine
                    } else {
                        Placement::SharedLine
                    };
                    annotations.push(Annotation {
                        line,
                        text,
                        placement,
                    });
                }
            }
            b'/' if bytes.get(i + 1) == Some(&b'*') => {
                i = bytes[i + 2..]
                    .windows(2)
                    .position(|pair| pair == b"*/")
                    .map_or(bytes.len(), |end| i + 2 + end + 2);
            }
            b'#' if !code_on_line => {
                in_directive = true;
                code_on_line = true;
                i += 1;
            }
            quote @ (b'"' | b'\'') => {
                i = end_of_literal(bytes, i, quote);
                code_on_line = true;
            }
            byte => {
                code_on_line |= !byte.is_ascii_whitespace();
                i += 1;
                if !in_directive {
                    continue;
                }
            }
        }
        for byte in &mut code[start..i] {
            if *byte != b'\n' {
                *byte = b' ';
            }
        }
        let newlines = bytes[start..i]
            .iter()
            .filter(|&&byte| byte == b'\n')
            .count();
        if newlines > 0 {
            line += newlines;
            code_on_line = in_directive;
        }
    }
    Scanned { code, annotations }
}

fn only_space_before(bytes: &[u8], at: usize) -> bool {
    bytes[..at]
        .iter()
        .rev()
        .take_while(|&&byte| byte != b'\n')
        .all(u8::is_ascii_whitespace)
}

fn annotation_text(comment: &[u8]) -> Option<String> {
    let rest = comment.strip_prefix(MARKER)?;
    let first_line = rest.split(|&byte| byte == b'\n').next().unwrap_or_default();
    match first_line.first() {
        None | Some(b' ' | b'\t') => Some(
            String::from_utf8_lossy(first_line)
                .trim_matches([' ', '\t'])
                .to_string(),
        ),
        Some(_) => None,
    }
}

/// Where a line comment ends, following backslash-newlines.
fn end_of_line(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && bytes[i] != b'\n' {
        if bytes[i] == b'\\' && bytes.get(i + 1) == Some(&b'\n') {
            i += 1;
        }
        i += 1;
    }
    i
}

fn end_of_literal(bytes: &[u8], mut i: usize, quote: u8) -> usize {
    i += 1;
    while i < bytes.len() && bytes[i] != quote && bytes[i] != b'\n' {
        i += if bytes[i] == b'\\' { 2 } else { 1 };
    }
    if bytes.get(i) == Some(&quote) {
        i + 1
    } else {
        i.min(bytes.len())
    }
}
