use crumbs::hash_table::{HashOp, HashSlot};
use serde_json::{Value, json};

// The JSON a HashSlot and a HashOp refuse: v2's strategies are checked against this engine through
// it (docs/structs-compiler.md, section 27). What they accept is in hash_table.rs.

fn rejects<T: serde::de::DeserializeOwned + std::fmt::Debug>(what: &str, json: &Value, why: &str) {
    if let Ok(value) = serde_json::from_value::<T>(json.clone()) {
        panic!("{what} from {json}: should be rejected ({why}), got {value:?}");
    }
}

#[test]
fn bad_slots_are_rejected() {
    let cases = [
        (json!({"kind": "occupied"}), "an occupied slot with no key"),
        (json!({"kind": "full"}), "an unknown kind"),
        (json!({"kind": "Empty"}), "kinds are camelCase"),
        (json!({"key": 1}), "no kind"),
        (
            json!({"kind": "occupied", "key": 1, "extra": 1}),
            "an unknown field",
        ),
        (
            json!({"kind": "occupied", "key": 2_147_483_648_i64}),
            "a key past i32::MAX",
        ),
        (json!(5), "a bare number"),
        (Value::Null, "null"),
    ];
    for (json, why) in cases {
        rejects::<HashSlot>("HashSlot", &json, why);
    }
}

#[test]
fn bad_ops_are_rejected() {
    let cases = [
        (json!({"kind": "insert"}), "an insert with no key"),
        (json!({"kind": "upsert", "key": 1}), "an unknown kind"),
        (json!({"key": 1}), "no kind"),
        (json!({"kind": "insert", "key": 1.5}), "a fractional key"),
        (
            json!({"kind": "search", "key": 2_147_483_648_i64}),
            "a key past i32::MAX",
        ),
        (
            json!({"kind": "delete", "key": 1, "value": 2}),
            "an unknown field",
        ),
        (json!("insert 23"), "a string, not an object"),
        (Value::Null, "null"),
    ];
    for (json, why) in cases {
        rejects::<HashOp>("HashOp", &json, why);
    }
}
