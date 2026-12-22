use super::Tree;
use super::annotation;
use crate::dwarf::Type;

/// Checks the annotated struct and its fields against the program's types.
pub(super) fn check(tree: annotation::Tree, types: &[Type]) -> Result<Tree, String> {
    let written = &tree.type_name;
    let named = types
        .iter()
        .position(|ty| {
            ty.name() == written && matches!(ty, Type::Struct { .. } | Type::Typedef { .. })
        })
        .ok_or_else(|| {
            let tagged = format!("struct {written}");
            if types.iter().any(|ty| ty.name() == tagged) {
                format!("the program has no type `{written}`; did you mean `{tagged}`?")
            } else {
                format!("the program has no struct `{written}`")
            }
        })?;
    let Type::Struct { name, fields, .. } = resolve(types, named) else {
        return Err(format!("`{written}` is not a struct"));
    };
    for (part, field) in [
        ("value", &tree.value),
        ("left", &tree.left),
        ("right", &tree.right),
    ] {
        if !fields.iter().any(|f| &f.name == field) {
            return Err(format!(
                "`{written}` has no field `{field}` for the `{part}` part"
            ));
        }
    }
    Ok(Tree {
        struct_name: name.clone(),
        value: tree.value,
        left: tree.left,
        right: tree.right,
    })
}

fn resolve(types: &[Type], index: usize) -> &Type {
    match &types[index] {
        Type::Typedef { to: Some(to), .. } | Type::Qualified { to: Some(to), .. } => {
            resolve(types, *to)
        }
        ty => ty,
    }
}
