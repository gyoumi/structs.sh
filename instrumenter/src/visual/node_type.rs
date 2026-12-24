use crate::dwarf::Type;

/// The annotated struct's own name, seen through typedefs, once it and the
/// field given for each part are checked against the program's types.
pub(super) fn check(
    written: &str,
    parts: &[(&str, &str)],
    types: &[Type],
) -> Result<String, String> {
    let named = types
        .iter()
        .position(|ty| {
            ty.name() == written && matches!(ty, Type::Struct { .. } | Type::Typedef { .. })
        })
        .ok_or_else(|| {
            let tagged = format!("struct {written}");
            if types.iter().any(|ty| ty.name() == tagged) {
                format!("the program has no type `{written}`; did you mean `{tagged}`?")
            } else if written.starts_with("struct ") {
                format!("the program has no struct `{written}`")
            } else {
                format!(
                    "the program has no struct `{written}`; if it's a typedef that no variable \
                     uses, name its struct instead, as in `struct node`"
                )
            }
        })?;
    let Type::Struct { name, fields, .. } = resolve(types, named) else {
        return Err(format!("`{written}` is not a struct"));
    };
    if name.contains('{') {
        return Err(format!(
            "the struct behind `{written}` has no name; write it as `struct node {{ ... }}`"
        ));
    }
    for (part, field) in parts {
        if !fields.iter().any(|f| f.name == *field) {
            return Err(format!(
                "`{written}` has no field `{field}` for the `{part}` part"
            ));
        }
    }
    Ok(name.clone())
}

fn resolve(types: &[Type], index: usize) -> &Type {
    match &types[index] {
        Type::Typedef { to: Some(to), .. } | Type::Qualified { to: Some(to), .. } => {
            resolve(types, *to)
        }
        ty => ty,
    }
}
