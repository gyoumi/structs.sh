use daily_challenges::wire::step_log_request;
use serde_json::{Value, json};

// Wire JSON for the `step_log` export, `algorithm: "hash-table-chaining"`.
// Expected replies are worked by hand from docs/hash-table-v2.md ("1a. Rust chaining"):
// h(key) = key.rem_euclid(capacity); the log is computeHash, one visit per node `curr` reaches
// from position 0, then one of append, alreadyPresent, found, notFound or unlink. A walk stops at
// the node holding the key, a new key is appended at the chain's old length, and delete unlinks
// the node. Every table here has capacity 11 unless the test says otherwise.

const ALGORITHM: &str = "hash-table-chaining";
const CAPACITY: usize = 11;

/// Capacity-11 chains, empty apart from `filled` (bucket, keys).
fn chains(filled: &[(usize, &[i32])]) -> Vec<Vec<i32>> {
    let mut chains = vec![Vec::new(); CAPACITY];
    for (bucket, keys) in filled {
        chains[*bucket] = keys.to_vec();
    }
    chains
}

fn request(chains: &[Vec<i32>], kind: &str, key: i32) -> Value {
    json!({
        "algorithm": ALGORITHM,
        "capacity": chains.len(),
        "chains": chains,
        "op": {"kind": kind, "key": key},
    })
}

fn compute_hash(key: i32, index: usize) -> Value {
    json!({"kind": "computeHash", "key": key, "capacity": CAPACITY, "index": index})
}

fn visit(bucket: usize, position: usize, key: i32) -> Value {
    json!({"kind": "visit", "bucket": bucket, "position": position, "key": key})
}

fn step_at(kind: &str, key: i32, bucket: usize, position: usize) -> Value {
    json!({"kind": kind, "key": key, "bucket": bucket, "position": position})
}

fn reply(chains: Vec<Vec<i32>>, steps: Vec<Value>) -> Value {
    let visits = steps.iter().filter(|step| step["kind"] == "visit").count();
    json!({"chains": chains, "steps": steps, "visits": visits})
}

fn assert_reply(request: &Value, expected: Value, behaviour: &str) {
    let bytes = request.to_string().into_bytes();
    let reply = step_log_request(&bytes).unwrap_or_else(|message| {
        panic!("step_log_request({request}) should succeed ({behaviour}), got Err({message:?})")
    });
    let reply: Value = serde_json::from_str(&reply).unwrap_or_else(|error| {
        panic!("step_log_request({request}) reply {reply:?} should be JSON: {error}")
    });
    assert_eq!(
        reply, expected,
        "step_log_request({request}): {behaviour};\n expected {expected},\n got      {reply}"
    );
}

/// The request must fail with a non-empty message containing every needle (ignoring case).
fn assert_rejected(request: &Value, needles: &[&str], behaviour: &str) {
    let reply = step_log_request(request.to_string().as_bytes());
    let message = reply.clone().err().unwrap_or_default();
    let lower = message.to_lowercase();
    let named = needles
        .iter()
        .all(|needle| lower.contains(&needle.to_lowercase()));
    assert!(
        reply.is_err() && !message.trim().is_empty() && named,
        "step_log_request({request}): {behaviour}, so it should return Err with a non-empty message naming {needles:?}; got {reply:?}"
    );
}

fn baseline() -> Value {
    request(&chains(&[(1, &[12, 23])]), "insert", 34)
}

/// The example request in docs/hash-table-v2.md (1a).
fn assert_baseline() {
    let steps = vec![
        compute_hash(34, 1),
        visit(1, 0, 12),
        visit(1, 1, 23),
        step_at("append", 34, 1, 2),
    ];
    assert_reply(
        &baseline(),
        reply(chains(&[(1, &[12, 23, 34])]), steps),
        "baseline: insert(34) into chains with bucket 1 = [12, 23] visits 12 and 23, then appends 34 at position 2 (visits 2)",
    );
}

fn with(mut request: Value, field: &str, value: Value) -> Value {
    request[field] = value;
    request
}

fn without(mut request: Value, field: &str) -> Value {
    if let Some(object) = request.as_object_mut() {
        object.remove(field);
    }
    request
}

#[test]
fn insert_appends_at_the_end_of_the_chain() {
    assert_baseline();
}

#[test]
fn insert_into_an_empty_chain_has_no_visit() {
    let start = chains(&[(1, &[12])]);
    assert_reply(
        &request(&start, "insert", 16),
        reply(
            chains(&[(1, &[12]), (5, &[16])]),
            vec![compute_hash(16, 5), step_at("append", 16, 5, 0)],
        ),
        "insert(16) hashes to empty bucket 5: no visit, append at position 0, visits 0",
    );
}

#[test]
fn insert_of_a_key_already_present_changes_nothing() {
    let start = chains(&[(1, &[12, 23, 34])]);
    assert_reply(
        &request(&start, "insert", 23),
        reply(
            start.clone(),
            vec![
                compute_hash(23, 1),
                visit(1, 0, 12),
                visit(1, 1, 23),
                step_at("alreadyPresent", 23, 1, 1),
            ],
        ),
        "insert(23) into bucket 1 = [12, 23, 34] stops at 23 (position 1): alreadyPresent, chains unchanged",
    );
}

#[test]
fn search_found_and_not_found() {
    let start = chains(&[(1, &[12, 23, 34]), (6, &[17])]);
    assert_reply(
        &request(&start, "search", 12),
        reply(
            start.clone(),
            vec![
                compute_hash(12, 1),
                visit(1, 0, 12),
                step_at("found", 12, 1, 0),
            ],
        ),
        "search(12) finds 12 at the first node of bucket 1 = [12, 23, 34]",
    );
    assert_reply(
        &request(&start, "search", 45),
        reply(
            start.clone(),
            vec![
                compute_hash(45, 1),
                visit(1, 0, 12),
                visit(1, 1, 23),
                visit(1, 2, 34),
                json!({"kind": "notFound", "key": 45, "bucket": 1}),
            ],
        ),
        "search(45) walks all of bucket 1 = [12, 23, 34] and reports notFound with bucket 1",
    );
}

#[test]
fn delete_unlinks_and_delete_miss_is_not_found() {
    let start = chains(&[(1, &[12, 23, 34]), (2, &[13])]);
    assert_reply(
        &request(&start, "delete", 34),
        reply(
            chains(&[(1, &[12, 23]), (2, &[13])]),
            vec![
                compute_hash(34, 1),
                visit(1, 0, 12),
                visit(1, 1, 23),
                visit(1, 2, 34),
                step_at("unlink", 34, 1, 2),
            ],
        ),
        "delete(34) unlinks the last node of bucket 1 = [12, 23, 34], leaving [12, 23] and bucket 2 alone",
    );
    assert_reply(
        &request(&start, "delete", 9),
        reply(
            start.clone(),
            vec![
                compute_hash(9, 9),
                json!({"kind": "notFound", "key": 9, "bucket": 9}),
            ],
        ),
        "delete(9) looks in empty bucket 9: no visit, notFound with bucket 9, chains unchanged",
    );
}

#[test]
fn negative_keys_hash_with_rem_euclid() {
    let start = chains(&[(10, &[-1])]);
    assert_reply(
        &request(&start, "insert", -12),
        reply(
            chains(&[(10, &[-1, -12])]),
            vec![
                compute_hash(-12, 10),
                visit(10, 0, -1),
                step_at("append", -12, 10, 1),
            ],
        ),
        "insert(-12): -12 rem_euclid 11 is 10, so it visits -1 and appends at position 1 of bucket 10",
    );
}

#[test]
fn capacity_other_than_11() {
    let request = json!({
        "algorithm": ALGORITHM, "capacity": 3, "chains": [[], [4], [2]],
        "op": {"kind": "search", "key": 4},
    });
    let expected = json!({
        "chains": [[], [4], [2]],
        "steps": [
            {"kind": "computeHash", "key": 4, "capacity": 3, "index": 1},
            visit(1, 0, 4),
            step_at("found", 4, 1, 0),
        ],
        "visits": 1,
    });
    assert_reply(
        &request,
        expected,
        "search(4) with capacity 3 hashes to 1 and finds it at position 0",
    );
}

#[test]
fn rejects_unknown_top_level_fields() {
    assert_baseline();
    let cases = [
        ("extra", json!(true)),
        ("slots", json!([])),
        ("key", json!(23)),
    ];
    for (field, value) in cases {
        assert_rejected(
            &with(baseline(), field, value),
            &[field],
            "a hash-table-chaining request takes only algorithm, capacity, chains and op",
        );
    }
}

#[test]
fn rejects_missing_fields_by_name() {
    assert_baseline();
    for field in ["capacity", "chains", "op"] {
        assert_rejected(
            &without(baseline(), field),
            &[field],
            "every hash-table-chaining request needs this field",
        );
    }
}

#[test]
fn rejects_badly_typed_chains_naming_the_field() {
    assert_baseline();
    let cases = [
        (json!("12,23"), "chains is a string"),
        (json!(null), "chains is null"),
        (
            json!([12, 23]),
            "chains is a flat list of keys, not a list of chains",
        ),
        (
            json!({"1": [12, 23]}),
            "chains is an object keyed by bucket",
        ),
        (
            json!([[], ["12"], [], [], [], [], [], [], [], [], []]),
            "a key is a string",
        ),
        (
            json!([[], [1.5], [], [], [], [], [], [], [], [], []]),
            "a key is fractional",
        ),
        (
            json!([[], [2_147_483_648_i64], [], [], [], [], [], [], [], [], []]),
            "a key is past i32::MAX",
        ),
        (
            json!([[], [{"kind": "occupied", "key": 12}], [], [], [], [], [], [], [], [], []]),
            "a key is a v1 slot object",
        ),
    ];
    for (value, behaviour) in cases {
        assert_rejected(
            &with(baseline(), "chains", value),
            &["chains"],
            &format!("{behaviour}, so the error should name the `chains` field"),
        );
    }
}

#[test]
fn rejects_bad_ops_and_capacity_naming_the_field() {
    assert_baseline();
    for (op, behaviour) in [
        (json!({"kind": "upsert", "key": 1}), "an unknown op kind"),
        (
            json!({"kind": "insert", "key": 1, "value": 2}),
            "an op with an unknown field",
        ),
    ] {
        assert_rejected(
            &with(baseline(), "op", op),
            &["op"],
            &format!("op is {behaviour}"),
        );
    }
    assert_rejected(
        &with(baseline(), "capacity", json!("11")),
        &["capacity"],
        "capacity is a string",
    );
}

#[test]
fn passes_on_run_errors() {
    assert_baseline();
    let zero = json!({
        "algorithm": ALGORITHM, "capacity": 0, "chains": [],
        "op": {"kind": "insert", "key": 1},
    });
    assert_rejected(
        &zero,
        &["capacity must be at least 1"],
        "capacity 0 is rejected by hash_chaining::run",
    );
    let short = with(baseline(), "chains", json!([[], [12, 23], []]));
    assert_rejected(
        &short,
        &["capacity is 11 but 3 chains were given"],
        "capacity 11 with 3 chains is rejected by hash_chaining::run",
    );
}

#[test]
fn hash_table_linear_still_works_and_rejects_chains() {
    let mut slots = vec![json!({"kind": "empty"}); CAPACITY];
    let linear = json!({
        "algorithm": "hash-table-linear", "capacity": CAPACITY, "slots": slots,
        "op": {"kind": "insert", "key": 23},
    });
    slots[1] = json!({"kind": "occupied", "key": 23});
    let expected = json!({
        "slots": slots,
        "steps": [
            {"kind": "computeHash", "key": 23, "capacity": CAPACITY, "index": 1},
            {"kind": "probe", "index": 1, "slot": {"kind": "empty"}, "probeNumber": 1, "firstTombstone": null},
            {"kind": "place", "key": 23, "index": 1, "replacedTombstone": false},
        ],
        "probes": 1,
    });
    assert_reply(
        &linear,
        expected,
        "hash-table-linear insert(23) into an empty table still places 23 in slot 1 next to the new chaining tag",
    );
    assert_rejected(
        &with(linear, "chains", json!(chains(&[]))),
        &["chains"],
        "chains is not a hash-table-linear field",
    );
}

#[test]
fn rejects_an_unknown_algorithm_by_name() {
    assert_baseline();
    assert_rejected(
        &with(baseline(), "algorithm", json!("hash-table-cuckoo")),
        &["hash-table-cuckoo"],
        "\"hash-table-cuckoo\" is not a step-log algorithm",
    );
}
