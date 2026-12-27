#[derive(PartialEq)]
pub(super) enum Token {
    Word(String),
    Label(String),
    Punct(char),
}

impl Token {
    pub(super) fn describe(&self) -> String {
        match self {
            Token::Word(word) => format!("`{word}`"),
            Token::Label(label) => format!("\"{label}\""),
            Token::Punct(punct) => format!("`{punct}`"),
        }
    }
}

pub(super) fn tokenize(text: &str) -> Result<Vec<Token>, String> {
    let mut tokens = Vec::new();
    let mut chars = text.char_indices().peekable();
    while let Some((start, c)) = chars.next() {
        if c == ' ' || c == '\t' {
            continue;
        }
        if c == '"' {
            let rest = &text[start + 1..];
            let end = rest
                .find('"')
                .ok_or_else(|| format!("the label \"{rest} has no closing `\"`"))?;
            tokens.push(Token::Label(rest[..end].to_string()));
            while chars.next_if(|&(i, _)| i <= start + end + 1).is_some() {}
        } else if c.is_ascii_alphanumeric() || c == '_' {
            let mut end = start + c.len_utf8();
            while let Some((i, next)) =
                chars.next_if(|&(_, n)| n.is_ascii_alphanumeric() || n == '_')
            {
                end = i + next.len_utf8();
            }
            let word = &text[start..end];
            if c.is_ascii_digit() {
                return Err(format!(
                    "`{word}` isn't a name: a name starts with a letter or `_`"
                ));
            }
            tokens.push(Token::Word(word.to_string()));
        } else if "(),:*".contains(c) {
            tokens.push(Token::Punct(c));
        } else {
            return Err(unexpected(c));
        }
    }
    Ok(tokens)
}

fn unexpected(c: char) -> String {
    if c.is_whitespace() || c.is_control() {
        format!("unexpected space character U+{:04X}", u32::from(c))
    } else {
        format!("unexpected `{c}`")
    }
}
