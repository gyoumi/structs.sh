use super::VisualSection;
use crate::dwarf::json_string;

pub(super) fn write(section: &VisualSection) -> String {
    let tree = section.tree.as_ref().map(|tree| {
        format!(
            "{{\"struct\":{},\"value\":{},\"left\":{},\"right\":{}}}",
            json_string(&tree.type_name),
            json_string(&tree.value),
            json_string(&tree.left),
            json_string(&tree.right)
        )
    });
    let list = section.list.as_ref().map(|list| {
        format!(
            "{{\"struct\":{},\"value\":{},\"next\":{}}}",
            json_string(&list.type_name),
            json_string(&list.value),
            json_string(&list.next)
        )
    });
    let root = section.root.as_deref().map(json_string);
    let start = section.start.as_deref().map(json_string);
    let operations: Vec<String> = section
        .operations
        .iter()
        .map(|operation| {
            let arguments: Vec<String> = operation
                .op
                .arguments
                .iter()
                .map(|name| format!("{{\"name\":{},\"type\":\"int\"}}", json_string(name)))
                .collect();
            let lines: Vec<String> = operation.lines.iter().map(usize::to_string).collect();
            format!(
                "{{\"function\":{},\"label\":{},\"arguments\":[{}],\"rootAt\":{},\"code\":{},\"lines\":[{}]}}",
                json_string(&operation.op.function),
                json_string(&operation.op.label),
                arguments.join(","),
                operation.op.root_at,
                json_string(&operation.code),
                lines.join(",")
            )
        })
        .collect();
    format!(
        "{{\"tree\":{},\"list\":{},\"root\":{},\"start\":{},\"operations\":[{}]}}",
        or_null(tree),
        or_null(list),
        or_null(root),
        or_null(start),
        operations.join(",")
    )
}

fn or_null(json: Option<String>) -> String {
    json.unwrap_or_else(|| "null".to_string())
}
