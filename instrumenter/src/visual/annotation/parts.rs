//! The annotations that name a struct and the field for each of its parts.

use super::super::tokens::Token;
use super::{Array, List, Parser, Tree};

const NODE_STRUCT: &str = "the node's struct, such as `struct node`";

impl Parser {
    pub(super) fn tree(&mut self) -> Result<Tree, String> {
        let type_name = self.struct_name(NODE_STRUCT)?;
        let [value, left, right] =
            self.parts(["value", "left", "right"], "value, left or right")?;
        Ok(Tree {
            type_name,
            value: required("tree", "value", value)?,
            left: required("tree", "left", left)?,
            right: required("tree", "right", right)?,
        })
    }

    pub(super) fn list(&mut self) -> Result<List, String> {
        let type_name = self.struct_name(NODE_STRUCT)?;
        let [value, next] = self.parts(["value", "next"], "value or next")?;
        Ok(List {
            type_name,
            value: required("list", "value", value)?,
            next: required("list", "next", next)?,
        })
    }

    pub(super) fn array(&mut self) -> Result<Array, String> {
        let type_name = self.struct_name("the array's struct, such as `struct array`")?;
        let [data, size, state] = self.parts(["data", "size", "state"], "data, size or state")?;
        Ok(Array {
            type_name,
            data: required("array", "data", data)?,
            size: required("array", "size", size)?,
            state,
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

    /// The field given for each of `names`, which can be written in any order,
    /// or None for one that isn't given.
    fn parts<const N: usize>(
        &mut self,
        names: [&str; N],
        choices: &str,
    ) -> Result<[Option<String>; N], String> {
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
        Ok(fields)
    }
}

fn required(kind: &str, part: &str, field: Option<String>) -> Result<String, String> {
    field.ok_or_else(|| format!("`{kind}` is missing its `{part}` part"))
}
