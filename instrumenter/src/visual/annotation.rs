use super::tokens::{Token, tokenize};

pub(super) enum Annotation {
    Tree(Tree),
    List(List),
    Array(Array),
    Root(String),
    Start(String),
    Op(Op),
    /// An operation, and the functions the code panel shows for it instead of its own.
    Code(String, Vec<String>),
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
    /// As `Tree`'s.
    pub type_name: String,
    pub value: String,
    pub next: String,
}

pub(super) struct Array {
    /// As `Tree`'s.
    pub type_name: String,
    pub data: String,
    pub size: String,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum ParamKind {
    Root,
    Data,
    Size,
    Int,
}

impl ParamKind {
    pub(super) fn as_str(self) -> &'static str {
        match self {
            Self::Root => "root",
            Self::Data => "data",
            Self::Size => "size",
            Self::Int => "int",
        }
    }
}

pub(super) struct Op {
    pub function: String,
    pub label: String,
    /// The arguments the user gives, without `root`, `data` or `size`.
    pub arguments: Vec<String>,
    /// The root's place among the function's parameters, or None when it takes no root.
    pub root_at: Option<usize>,
    /// Every parameter's kind in order.
    pub params: Vec<ParamKind>,
}

const KINDS: &str = "tree, list, array, root, start, op or code";

pub(super) fn parse(text: &str) -> Result<Annotation, String> {
    let mut parser = Parser {
        tokens: tokenize(text)?.into_iter().peekable(),
    };
    let kind = parser.word(&format!("an annotation: {KINDS}"))?;
    parser.punct('(', &format!("after `{kind}`"))?;
    let annotation = match kind.as_str() {
        "tree" => Annotation::Tree(parser.tree()?),
        "list" => Annotation::List(parser.list()?),
        "array" => Annotation::Array(parser.array()?),
        "root" => Annotation::Root(parser.word("the root variable's name")?),
        "start" => Annotation::Start(parser.word("the start function's name")?),
        "op" => Annotation::Op(parser.op()?),
        "code" => {
            let (operation, functions) = parser.code()?;
            Annotation::Code(operation, functions)
        }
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

const NODE_STRUCT: &str = "the node's struct, such as `struct node`";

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
        let type_name = self.struct_name(NODE_STRUCT)?;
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
        let type_name = self.struct_name(NODE_STRUCT)?;
        let [value, next] = self.parts("list", ["value", "next"], "value or next")?;
        Ok(List {
            type_name,
            value,
            next,
        })
    }

    fn array(&mut self) -> Result<Array, String> {
        let type_name = self.struct_name("the array's struct, such as `struct array`")?;
        let [data, size] = self.parts("array", ["data", "size"], "data or size")?;
        Ok(Array {
            type_name,
            data,
            size,
        })
    }

    fn struct_name(&mut self, expected: &str) -> Result<String, String> {
        let mut type_words = vec![self.word(expected)?];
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
        let mut params = Vec::new();
        let mut root_at = None;
        while self.comma_follows() {
            let name = self.word("an argument, such as `value: int`")?;
            self.punct(':', &format!("after the argument `{name}`"))?;
            let ty = self.type_text(&name)?;
            match ty.as_str() {
                "int" => {
                    arguments.push(name);
                    params.push(ParamKind::Int);
                }
                "root" | "data" | "size" => {
                    let kind = match ty.as_str() {
                        "root" => ParamKind::Root,
                        "data" => ParamKind::Data,
                        _ => ParamKind::Size,
                    };
                    if params.contains(&kind) {
                        return Err(format!(
                            "`{name}` is a second `{ty}` argument; only one is allowed"
                        ));
                    }
                    if kind == ParamKind::Root {
                        root_at = Some(params.len());
                    }
                    params.push(kind);
                }
                _ => {
                    return Err(format!(
                        "argument `{name}` has type `{ty}`, but only `int`, `root`, `data` and `size` are supported"
                    ));
                }
            }
        }
        if root_at.is_none()
            && !params.contains(&ParamKind::Data)
            && !params.contains(&ParamKind::Size)
        {
            params.insert(0, ParamKind::Root);
            root_at = Some(0);
        }
        Ok(Op {
            function,
            label,
            arguments,
            root_at,
            params,
        })
    }

    fn code(&mut self) -> Result<(String, Vec<String>), String> {
        let operation = self.word("the operation's function name")?;
        let mut functions = Vec::new();
        while self.comma_follows() {
            let function = self.word("the name of a function to show")?;
            if functions.contains(&function) {
                return Err(format!("`{function}` is given twice"));
            }
            functions.push(function);
        }
        if functions.is_empty() {
            return Err(format!("no function to show for `{operation}`"));
        }
        Ok((operation, functions))
    }
}
