use super::VisualSection;
use crate::dwarf::json_string;

pub(super) fn write(section: &VisualSection) -> String {
    let tree = section.tree.as_ref().map_or_else(
        || "null".to_string(),
        |tree| {
            format!(
                "{{\"struct\":{},\"value\":{},\"left\":{},\"right\":{}}}",
                json_string(&tree.struct_name),
                json_string(&tree.value),
                json_string(&tree.left),
                json_string(&tree.right)
            )
        },
    );
    let root = section
        .root
        .as_deref()
        .map_or_else(|| "null".to_string(), json_string);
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
                "{{\"function\":{},\"label\":{},\"arguments\":[{}],\"code\":{},\"lines\":[{}]}}",
                json_string(&operation.op.function),
                json_string(&operation.op.label),
                arguments.join(","),
                json_string(&operation.code),
                lines.join(",")
            )
        })
        .collect();
    format!(
        "{{\"tree\":{tree},\"root\":{root},\"operations\":[{}]}}",
        operations.join(",")
    )
}
