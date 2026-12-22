pub(super) enum Annotation {
    Tree(Tree),
    Root(String),
    Op(Op),
}

pub(super) struct Tree {
    /// As written, such as `struct node` or `Node`.
    pub type_name: String,
    pub value: String,
    pub left: String,
    pub right: String,
}

pub(super) struct Op {
    pub function: String,
    pub label: String,
    pub arguments: Vec<String>,
}

#[derive(PartialEq)]
enum Token {
    Word(String),
    Label(String),
    Punct(char),
}

impl Token {
    fn describe(&self) -> String {
        match self {
            Token::Word(word) => format!("`{word}`"),
            Token::Label(label) => format!("\"{label}\""),
            Token::Punct(punct) => format!("`{punct}`"),
        }
    }
}

pub(super) fn parse(text: &str) -> Result<Annotation, String> {
    let mut parser = Parser {
        tokens: tokenize(text)?.into_iter().peekable(),
    };
    let kind = parser.word("an annotation: tree, root or op")?;
    parser.punct('(', &format!("after `{kind}`"))?;
    let annotation = match kind.as_str() {
        "tree" => Annotation::Tree(parser.tree()?),
        "root" => Annotation::Root(parser.word("the root variable's name")?),
        "op" => Annotation::Op(parser.op()?),
        _ => {
            return Err(format!(
                "unknown annotation `{kind}`, expected tree, root or op"
            ));
        }
    };
    parser.punct(')', &format!("to close `{kind}(`"))?;
    match parser.tokens.next() {
        None => Ok(annotation),
        Some(token) => Err(format!(
            "unexpected {} after `{kind}(...)`",
            token.describe()
        )),
    }
}

fn tokenize(text: &str) -> Result<Vec<Token>, String> {
    let mut tokens = Vec::new();
    let mut chars = text.char_indices().peekable();
    while let Some((start, c)) = chars.next() {
        if c.is_whitespace() {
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
            return Err(format!("unexpected `{c}`"));
        }
    }
    Ok(tokens)
}

struct Parser {
    tokens: std::iter::Peekable<std::vec::IntoIter<Token>>,
}

impl Parser {
    fn found(&mut self) -> String {
        self.tokens
            .peek()
            .map_or_else(|| "the end of the line".to_string(), Token::describe)
    }

    fn word(&mut self, expected: &str) -> Result<String, String> {
        if let Some(Token::Word(word)) = self.tokens.peek() {
            let word = word.clone();
            self.tokens.next();
            return Ok(word);
        }
        Err(format!("expected {expected}, found {}", self.found()))
    }

    fn punct(&mut self, punct: char, context: &str) -> Result<(), String> {
        if self.tokens.next_if_eq(&Token::Punct(punct)).is_some() {
            return Ok(());
        }
        Err(format!(
            "expected `{punct}` {context}, found {}",
            self.found()
        ))
    }

    fn type_text(&mut self, argument: &str) -> Result<String, String> {
        let mut words = Vec::new();
        while let Some(Token::Word(text)) = self.tokens.peek() {
            words.push(text.clone());
            self.tokens.next();
        }
        while self.tokens.next_if_eq(&Token::Punct('*')).is_some() {
            words.push("*".to_string());
        }
        if words.is_empty() {
            return Err(format!(
                "expected the type of argument `{argument}`, found {}",
                self.found()
            ));
        }
        Ok(words.join(" "))
    }

    fn comma_follows(&mut self) -> bool {
        self.tokens.next_if_eq(&Token::Punct(',')).is_some()
    }

    fn tree(&mut self) -> Result<Tree, String> {
        let mut type_words = vec![self.word("the node's struct, such as `struct node`")?];
        while let Some(Token::Word(word)) = self.tokens.peek() {
            type_words.push(word.clone());
            self.tokens.next();
        }
        let type_name = type_words.join(" ");
        let [mut value, mut left, mut right] = [None, None, None];
        while self.comma_follows() {
            let part = self.word("a part: value, left or right")?;
            self.punct(':', &format!("after `{part}`"))?;
            let field = self.word(&format!("the field for `{part}`"))?;
            let slot = match part.as_str() {
                "value" => &mut value,
                "left" => &mut left,
                "right" => &mut right,
                _ => {
                    return Err(format!(
                        "unknown part `{part}`, expected value, left or right"
                    ));
                }
            };
            if slot.replace(field).is_some() {
                return Err(format!("`{part}` is given twice"));
            }
        }
        let missing = |part: &str| format!("`tree` is missing its `{part}` part");
        Ok(Tree {
            type_name,
            value: value.ok_or_else(|| missing("value"))?,
            left: left.ok_or_else(|| missing("left"))?,
            right: right.ok_or_else(|| missing("right"))?,
        })
    }

    fn op(&mut self) -> Result<Op, String> {
        let function = self.word("the operation's function name")?;
        self.punct(',', &format!("after `{function}`"))?;
        let label = match self.tokens.next() {
            Some(Token::Label(label)) => label,
            other => {
                let found = other.map_or_else(|| "the end of the line".into(), |t| t.describe());
                return Err(format!(
                    "expected the label in double quotes after `{function},`, found {found}"
                ));
            }
        };
        let mut arguments = Vec::new();
        while self.comma_follows() {
            let name = self.word("an argument, such as `value: int`")?;
            self.punct(':', &format!("after the argument `{name}`"))?;
            let ty = self.type_text(&name)?;
            if ty != "int" {
                return Err(format!(
                    "argument `{name}` has type `{ty}`, but only `int` is supported"
                ));
            }
            arguments.push(name);
        }
        Ok(Op {
            function,
            label,
            arguments,
        })
    }
}
