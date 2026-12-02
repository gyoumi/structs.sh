use daily_challenges::wire::step_log_request;
use serde_json::{Value, json};

// Wire JSON for the `step_log` export, `algorithm: "hash-table-quadratic"` and
// `"hash-table-double"`. Expected replies are worked by hand from docs/hash-table-v2.md ("2a. Rust
// quadratic probing and double hashing"): h(key) = key.rem_euclid(capacity); probe i visits
// (h + i * i) % capacity (quadratic) or (h + i * h2) % capacity with h2 = 7 - key.rem_euclid(7)
// (double), for at most `capacity` probes. Double logs computeSecondHash { key, modulus: 7, step }
// right after computeHash, and `probes` counts only probe steps. Insert reuses the first
// tombstone; search and delete stop on an empty slot.
//
// Each case is "op KEY | slots before | HEAD: probes | terminal | slots after", building the JSON
// request and the exact JSON reply. Slots are one token per slot from slot 0 (capacity is the
// token count): `.` empty, `x` tombstone, n occupied by n. HEAD is `h` (one computeHash) or
// `h+h2` (computeHash, then computeSecondHash with step h2). Each probe is `index:slot`, and
// `index:slot/t` has firstTombstone t (otherwise null). The terminal is `kind key [index
// [replacedTombstone]]`. `=` means the slots are unchanged.

const QUADRATIC: &str = "hash-table-quadratic";
const DOUBLE: &str = "hash-table-double";

fn slot(token: &str) -> Value {
    match token {
        "." => json!({"kind": "empty"}),
        "x" => json!({"kind": "tombstone"}),
        n => json!({"kind": "occupied", "key": n.parse::<i32>().expect("slot token")}),
    }
}

fn slots(spec: &str) -> Vec<Value> {
    spec.split_whitespace().map(slot).collect()
}

fn request(algorithm: &str, slots: &[Value], kind: &str, key: i32) -> Value {
    json!({
        "algorithm": algorithm,
        "capacity": slots.len(),
        "slots": slots,
        "op": {"kind": kind, "key": key},
    })
}

fn terminal(spec: &str) -> Value {
    let parts: Vec<&str> = spec.split_whitespace().collect();
    let mut step = json!({"kind": parts[0], "key": parts[1].parse::<i32>().expect("terminal key")});
    if let Some(index) = parts.get(2) {
        step["index"] = json!(index.parse::<usize>().expect("terminal index"));
    }
    if let Some(replaced) = parts.get(3) {
        step["replacedTombstone"] = json!(*replaced == "true");
    }
    step
}

/// The request and exact reply a case describes (format at the top of the file).
fn parse_case(algorithm: &str, case: &str) -> (Value, Value) {
    let fields: Vec<&str> = case.split(" | ").collect();
    let [op, before, probed, end, after] = fields[..] else {
        panic!("bad case {case}")
    };
    let (kind, key) = op.split_once(' ').expect("case op");
    let key: i32 = key.parse().expect("case key");
    let before = slots(before);
    let capacity = before.len();
    let (head, seen) = probed.split_once(": ").expect("case probes");
    let mut head = head
        .split('+')
        .map(|n| n.parse::<usize>().expect("case HEAD"));
    let index = head.next().expect("case h");
    let mut steps =
        vec![json!({"kind": "computeHash", "key": key, "capacity": capacity, "index": index})];
    if let Some(step) = head.next() {
        steps.push(json!({"kind": "computeSecondHash", "key": key, "modulus": 7, "step": step}));
    }
    let tokens: Vec<&str> = seen.split_whitespace().collect();
    for (n, token) in tokens.iter().enumerate() {
        let (index, token) = token.split_once(':').expect("probe token index:slot");
        let (token, first) = match token.split_once('/') {
            Some((token, t)) => (token, json!(t.parse::<usize>().expect("first tombstone"))),
            None => (token, Value::Null),
        };
        let index: usize = index.parse().expect("probe index");
        steps.push(json!({"kind": "probe", "index": index, "slot": slot(token), "probeNumber": n + 1, "firstTombstone": first}));
    }
    steps.push(terminal(end));
    let after = if after == "=" {
        before.clone()
    } else {
        slots(after)
    };
    let reply = json!({"slots": after, "steps": steps, "probes": tokens.len()});
    (request(algorithm, &before, kind, key), reply)
}

fn assert_reply(request: &Value, expected: &Value, behaviour: &str) {
    let bytes = request.to_string().into_bytes();
    let reply = step_log_request(&bytes).unwrap_or_else(|message| {
        panic!("step_log_request({request}) should succeed ({behaviour}), got Err({message:?})")
    });
    let reply: Value = serde_json::from_str(&reply).unwrap_or_else(|error| {
        panic!("step_log_request({request}) reply {reply:?} should be JSON: {error}")
    });
    assert_eq!(
        &reply, expected,
        "step_log_request({request}): {behaviour};\n expected {expected},\n got      {reply}"
    );
}

fn cases(algorithm: &str, list: &[&str]) {
    for case in list {
        let (request, reply) = parse_case(algorithm, case);
        assert_reply(&request, &reply, &format!("{algorithm} case `{case}`"));
    }
}

/// The request must fail with a non-empty message containing every needle (ignoring case).
fn assert_rejected(request: &Value, needles: &[&str], behaviour: &str) {
    let reply = step_log_request(request.to_string().as_bytes());
    let message = reply.clone().err().unwrap_or_default();
    let lower = message.to_lowercase();
    let named = needles.iter().all(|n| lower.contains(&n.to_lowercase()));
    assert!(
        reply.is_err() && !message.trim().is_empty() && named,
        "step_log_request({request}): {behaviour}, so it should return Err with a non-empty message naming {needles:?}; got {reply:?}"
    );
}

#[test]
fn quadratic_insert_jumps_by_squares_wraps_and_reuses_tombstones() {
    cases(
        QUADRATIC,
        &[
            // h(16) = 5: 5, 6, 9, then 5 + 9 wraps to 3, then 5 + 16 wraps to 10.
            "insert 16 | . . . 3 . 5 6 . . 9 . | 5: 5:5 6:6 9:9 3:3 10:. | place 16 10 false | . . . 3 . 5 6 . . 9 16",
            "insert 23 | . x 12 . . . . . . . . | 1: 1:x/1 2:12/1 5:./1 | place 23 1 true | . 23 12 . . . . . . . .",
            "insert 23 | . x 23 . . . . . . . . | 1: 1:x/1 2:23/1 | alreadyPresent 23 2 | =",
        ],
    );
}

#[test]
fn quadratic_insert_is_table_full_while_empty_buckets_remain() {
    // 0, 11, 22, 33, 44, 55 inserted from h = 0 fill 0 1 4 9 5 3; 2 6 7 8 10 stay empty but unreachable.
    cases(
        QUADRATIC,
        &[
            "insert 66 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 1:11 4:22 9:33 5:44 3:55 3:55 5:44 9:33 4:22 1:11 | tableFull 66 | =",
        ],
    );
}

#[test]
fn quadratic_search_and_delete() {
    cases(
        QUADRATIC,
        &[
            "search 55 | 0 x . 55 22 44 . . . 33 . | 0: 0:0 1:x 4:22 9:33 5:44 3:55 | found 55 3 | =",
            "search 66 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 1:11 4:22 9:33 5:44 3:55 3:55 5:44 9:33 4:22 1:11 | notFound 66 | =",
            "search 23 | . 12 . . . . . . . . . | 1: 1:12 2:. | notFound 23 | =",
            "delete 22 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 1:11 4:22 | markTombstone 22 4 | 0 11 . 55 x 44 . . . 33 .",
            "delete 23 | . 12 . . . . . . . . . | 1: 1:12 2:. | notFound 23 | =",
        ],
    );
}

#[test]
fn quadratic_negative_keys_and_other_capacities() {
    cases(
        QUADRATIC,
        &[
            // -12 rem_euclid 11 = 10, then 10 + 1 wraps to 0.
            "insert -12 | . . . . . . . . . . -1 | 10: 10:-1 0:. | place -12 0 false | -12 . . . . . . . . . -1",
            // i32::MIN rem_euclid 11 = 9.
            "search -2147483648 | . . . . . . . . . 20 . | 9: 9:20 10:. | notFound -2147483648 | =",
            // Capacity 7: offsets 0 1 4 2.
            "insert 14 | 7 8 . . 11 . . | 0: 0:7 1:8 4:11 2:. | place 14 2 false | 7 8 14 . 11 . .",
        ],
    );
}

#[test]
fn double_logs_compute_second_hash_after_compute_hash() {
    let case =
        "insert 23 | . . . . . . . . . . . | 1+5: 1:. | place 23 1 false | . 23 . . . . . . . . .";
    let (request, expected) = parse_case(DOUBLE, case);
    let second = &expected["steps"][1];
    let want = json!({"kind": "computeSecondHash", "key": 23, "modulus": 7, "step": 5});
    assert_eq!(
        second, &want,
        "the expected reply for `{case}` is built wrongly"
    );
    let behaviour = "insert(23): computeHash (index 1), then computeSecondHash {key 23, modulus 7, \
        step 7 - 23 % 7 = 5}, one probe, place; probes is 1 because computeSecondHash is not a probe";
    assert_reply(&request, &expected, behaviour);
}

#[test]
fn double_insert_wraps_reuses_tombstones_and_finds_duplicates() {
    cases(
        DOUBLE,
        &[
            // h(23) = 1, h2 = 5: 1, 6, then 11 wraps to 0.
            "insert 23 | . 12 . . . . 17 . . . . | 1+5: 1:12 6:17 0:. | place 23 0 false | 23 12 . . . . 17 . . . .",
            "insert 23 | . x . . . . 12 . . . . | 1+5: 1:x/1 6:12/1 0:./1 | place 23 1 true | . 23 . . . . 12 . . . .",
            "insert 23 | . x . . . . 23 . . . . | 1+5: 1:x/1 6:23/1 | alreadyPresent 23 6 | =",
            // The whole order from h = 1, h2 = 5: 1 6 0 5 10 4 9 3 8 2 7.
            "insert 23 | 22 12 13 14 15 16 17 18 19 20 21 | 1+5: 1:12 6:17 0:22 5:16 10:21 4:15 9:20 3:14 8:19 2:13 7:18 | tableFull 23 | =",
        ],
    );
}

#[test]
fn double_search_and_delete() {
    cases(
        DOUBLE,
        &[
            "search 23 | 23 x . . . . 12 . . . . | 1+5: 1:x 6:12 0:23 | found 23 0 | =",
            "search 23 | . 12 . . . . . . . . . | 1+5: 1:12 6:. | notFound 23 | =",
            "delete 23 | . 12 . . . . 23 . . . . | 1+5: 1:12 6:23 | markTombstone 23 6 | . 12 . . . . x . . . .",
            "delete 23 | . . . . . . . . . . . | 1+5: 1:. | notFound 23 | =",
        ],
    );
}

#[test]
fn double_negative_keys_and_other_capacities() {
    cases(
        DOUBLE,
        &[
            // -1: h = 10, h2 = 7 - 6 = 1, so 10 then 0.
            "insert -1 | . . . . . . . . . . 21 | 10+1: 10:21 0:. | place -1 0 false | -1 . . . . . . . . . 21",
            // i32::MIN: h = 9, h2 = 7 - 5 = 2, so 9 then 0.
            "search -2147483648 | . . . . . . . . . 20 . | 9+2: 9:20 0:. | notFound -2147483648 | =",
            // Capacity 7, key 0: h2 = 7, so all 7 probes land on full slot 0 though 1 to 6 are empty.
            "insert 0 | 5 . . . . . . | 0+7: 0:5 0:5 0:5 0:5 0:5 0:5 0:5 | tableFull 0 | =",
            // Capacity 5, key 3: h = 3, h2 = 4: 3 2 1 0.
            "insert 3 | . 11 12 13 . | 3+4: 3:13 2:12 1:11 0:. | place 3 0 false | 3 11 12 13 .",
        ],
    );
}

fn with(mut request: Value, field: &str, value: Value) -> Value {
    request[field] = value;
    request
}

fn without(mut request: Value, field: &str) -> Value {
    request.as_object_mut().map(|object| object.remove(field));
    request
}

/// Both new algorithms' insert(23) on an empty table, checked to work before anything is broken.
fn baselines() -> [Value; 2] {
    let empty = ". . . . . . . . . . .";
    let after = ". 23 . . . . . . . . .";
    [(QUADRATIC, "1: 1:."), (DOUBLE, "1+5: 1:.")].map(|(algorithm, probed)| {
        let case = format!("insert 23 | {empty} | {probed} | place 23 1 false | {after}");
        let (request, reply) = parse_case(algorithm, &case);
        assert_reply(
            &request,
            &reply,
            &format!("baseline {algorithm} case `{case}`"),
        );
        request
    })
}

#[test]
fn rejects_unknown_missing_and_badly_typed_fields_by_name() {
    for base in baselines() {
        let alg = base["algorithm"].clone();
        let only = format!("a {alg} request takes only algorithm, capacity, slots and op");
        for (field, value) in [
            ("extra", json!(true)),
            ("chains", json!([])),
            ("strategy", json!(2)),
        ] {
            assert_rejected(&with(base.clone(), field, value), &[field], &only);
        }
        for field in ["capacity", "slots", "op"] {
            let why = format!("a {alg} request needs {field}");
            assert_rejected(&without(base.clone(), field), &[field], &why);
            let why = format!("{alg}: {field} null is invalid");
            assert_rejected(&with(base.clone(), field, Value::Null), &[field], &why);
        }
        let bad = [
            (
                "slots",
                json!({"0": {"kind": "empty"}}),
                "slots is not a list",
            ),
            (
                "slots",
                json!([{"kind": "full"}]),
                "a slot has an unknown kind",
            ),
            ("op", json!("insert 23"), "op is a string"),
            (
                "op",
                json!({"kind": "upsert", "key": 1}),
                "op has an unknown kind",
            ),
            ("capacity", json!("11"), "capacity is a string"),
            ("capacity", json!(-1), "capacity is negative"),
        ];
        for (field, value, why) in bad {
            let why = format!("{alg}: {why}");
            assert_rejected(&with(base.clone(), field, value), &[field], &why);
        }
    }
}

#[test]
fn rejects_capacity_0_and_slot_count_mismatch_from_run_probing() {
    for base in baselines() {
        let alg = base["algorithm"].clone();
        let zero = with(with(base.clone(), "capacity", json!(0)), "slots", json!([]));
        let why = format!("{alg}: capacity 0 is rejected by run_probing");
        assert_rejected(&zero, &["capacity must be at least 1"], &why);
        let short = with(
            with(base.clone(), "capacity", json!(7)),
            "slots",
            json!(slots(". . . .")),
        );
        let why = format!("{alg}: 4 slots for capacity 7 is rejected by run_probing");
        assert_rejected(&short, &["capacity is 7 but 4 slots were given"], &why);
    }
}

#[test]
fn linear_and_chaining_requests_still_work() {
    baselines();
    let case = "insert 23 | . 12 34 . . . . . . . . | 1: 1:12 2:34 3:. | place 23 3 false | . 12 34 23 . . . . . . .";
    let (request, reply) = parse_case("hash-table-linear", case);
    let why = format!("hash-table-linear still probes by +1 with no computeSecondHash: `{case}`");
    assert_reply(&request, &reply, &why);
    let mut chains = vec![Vec::<i32>::new(); 11];
    chains[1] = vec![12, 23];
    let op = json!({"kind": "insert", "key": 34});
    let chaining =
        json!({"algorithm": "hash-table-chaining", "capacity": 11, "chains": chains, "op": op});
    let mut after = chains.clone();
    after[1].push(34);
    let steps = json!([
        {"kind": "computeHash", "key": 34, "capacity": 11, "index": 1},
        {"kind": "visit", "bucket": 1, "position": 0, "key": 12},
        {"kind": "visit", "bucket": 1, "position": 1, "key": 23},
        {"kind": "append", "key": 34, "bucket": 1, "position": 2}
    ]);
    let expected = json!({"chains": after, "steps": steps, "visits": 2});
    let why = "hash-table-chaining insert(34) into bucket 1 = [12, 23] still appends at position 2";
    assert_reply(&chaining, &expected, why);
}
