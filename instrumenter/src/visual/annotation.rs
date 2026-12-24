pub(super) enum Annotation {
    Tree(Tree),
    List(List),
    Root(String),
    Start(String),
    Op(Op),
}

pub(super) struct Tree {
    /// As written, such as `struct node` or `Node`, until it's checked. Then
    /// the struct's own name, seen through typedefs.
    pub type_name: String,
    pub value: String,
    pub left: String,
    pub right: String,
}

pub(super) struct List {
    /// As written, such as `struct node` or `Node`, until it's checked. Then
    /// the struct's own name, seen through typedefs.
    pub type_name: String,
    pub value: String,
    pub next: String,
}

pub(super) struct Op {
    pub function: String,
    pub label: String,
    /// The arguments the user gives, without the root.
    pub arguments: Vec<String>,
    /// The root's place among the function's parameters.
    pub root_at: usize,
}

const KINDS: &str = "tree, list, root, start or op";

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
    let kind = parser.word(&format!("an annotation: {KINDS}"))?;
    parser.punct('(', &format!("after `{kind}`"))?;
    let annotation = match kind.as_str() {
        "tree" => Annotation::Tree(parser.tree()?),
        "list" => Annotation::List(parser.list()?),
        "root" => Annotation::Root(parser.word("the root variable's name")?),
        "start" => Annotation::Start(parser.word("the start function's name")?),
        "op" => Annotation::Op(parser.op()?),
        _ => {
            return Err(format!("unknown annotation `{kind}`, expected {KINDS}"));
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
        let type_name = self.struct_name()?;
        let [value, left, right] =
            self.parts("tree", ["value", "left", "right"], "value, left or right")?;
        Ok(Tree {
            type_name,
            value,
            left,
            right,
        })
    }

    fn list(&mut self) -> Result<List, String> {
        let type_name = self.struct_name()?;
        let [value, next] = self.parts("list", ["value", "next"], "value or next")?;
        Ok(List {
            type_name,
            value,
            next,
        })
    }

    fn struct_name(&mut self) -> Result<String, String> {
        let mut type_words = vec![self.word("the node's struct, such as `struct node`")?];
        while let Some(Token::Word(word)) = self.tokens.peek() {
            type_words.push(word.clone());
            self.tokens.next();
        }
        Ok(type_words.join(" "))
    }

    /// The field given for each of `names`, which can be written in any order.
    fn parts<const N: usize>(
        &mut self,
        kind: &str,
        names: [&str; N],
        choices: &str,
    ) -> Result<[String; N], String> {
        let mut fields = [const { None }; N];
        while self.comma_follows() {
            let part = self.word(&format!("a part: {choices}"))?;
            self.punct(':', &format!("after `{part}`"))?;
            let field = self.word(&format!("the field for `{part}`"))?;
            let slot = names
                .iter()
                .position(|name| *name == part)
                .ok_or_else(|| format!("unknown part `{part}`, expected {choices}"))?;
            if fields[slot].replace(field).is_some() {
                return Err(format!("`{part}` is given twice"));
            }
        }
        if let Some(missing) = fields.iter().position(Option::is_none) {
            return Err(format!("`{kind}` is missing its `{}` part", names[missing]));
        }
        Ok(fields.map(Option::unwrap_or_default))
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
        let mut root_at = None;
        while self.comma_follows() {
            let name = self.word("an argument, such as `value: int`")?;
            self.punct(':', &format!("after the argument `{name}`"))?;
            let ty = self.type_text(&name)?;
            match ty.as_str() {
                "int" => arguments.push(name),
                "root" => {
                    if root_at.replace(arguments.len()).is_some() {
                        return Err(format!(
                            "`{name}` is a second `root` argument; only one is allowed"
                        ));
                    }
                }
                _ => {
                    return Err(format!(
                        "argument `{name}` has type `{ty}`, but only `int` and `root` are supported"
                    ));
                }
            }
        }
        Ok(Op {
            function,
            label,
            arguments,
            root_at: root_at.unwrap_or(0),
        })
    }
}
