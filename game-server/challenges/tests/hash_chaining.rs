use daily_challenges::hash_chaining::{ChainRunResult, ChainStep, run};
use daily_challenges::hash_table::HashOp;
use serde_json::json;

// Expected step logs are worked by hand from docs/hash-table-v2.md ("1a. Rust chaining"):
// h(key) = key.rem_euclid(capacity); every log is ComputeHash, then one Visit per node `curr`
// reaches in the hashed bucket's chain (from position 0, in order), then exactly one of Append,
// AlreadyPresent, Found, NotFound or Unlink. A walk stops at the first node holding the key. An
// insert of a new key and a failed search or delete visit every node, and an insert appends at
// the chain's old length. Delete unlinks the node and the chain closes up. `visits` counts Visits.
//
// Each case is "OP KEY | capacity | chains before | bucket: keys visited | terminal step | chains
// after", where chains are written sparsely as `b: k k k; b: k` (buckets not named are empty, `-`
// means every bucket is empty), the visited keys are the Visit steps at positions 0, 1, ... of
// that bucket, and `=` means the chains are unchanged.
const LEGEND: &str = "chains from bucket 0, each from its first node; steps: \
    `ComputeHash key K, capacity M, index I`, `Visit bucket B position P: key K`, then one of \
    `Append K at bucket B position P`, `AlreadyPresent K at bucket B position P`, \
    `Found K at bucket B position P`, `NotFound K in bucket B`, `Unlink K at bucket B position P`";

fn keys(spec: &str) -> Vec<i32> {
    let key = |k: &str| k.parse::<i32>().unwrap_or_else(|_| panic!("bad key {k:?}"));
    spec.split_whitespace().map(key).collect()
}

/// `capacity` chains, empty apart from the buckets `spec` names.
fn chains(capacity: usize, spec: &str) -> Vec<Vec<i32>> {
    let mut chains = vec![Vec::new(); capacity];
    for part in spec
        .split(';')
        .map(str::trim)
        .filter(|p| !p.is_empty() && *p != "-")
    {
        let (bucket, list) = part.split_once(':').expect("chain spec `b: keys`");
        chains[bucket.trim().parse::<usize>().expect("bucket")] = keys(list);
    }
    chains
}

fn show(chains: &[Vec<i32>]) -> String {
    format!("{chains:?}")
}

fn op(kind: &str, key: i32) -> HashOp {
    match kind {
        "Insert" => HashOp::Insert { key },
        "Search" => HashOp::Search { key },
        "Delete" => HashOp::Delete { key },
        _ => panic!("bad op {kind}"),
    }
}

fn hash(key: i32, capacity: usize, index: usize) -> String {
    format!("ComputeHash key {key}, capacity {capacity}, index {index}")
}

fn visit(bucket: usize, position: usize, key: i32) -> String {
    format!("Visit bucket {bucket} position {position}: key {key}")
}

fn describe(step: &ChainStep) -> String {
    match step {
        ChainStep::ComputeHash {
            key,
            capacity,
            index,
        } => format!("ComputeHash key {key}, capacity {capacity}, index {index}"),
        ChainStep::Visit {
            bucket,
            position,
            key,
        } => format!("Visit bucket {bucket} position {position}: key {key}"),
        ChainStep::Append {
            key,
            bucket,
            position,
        } => format!("Append {key} at bucket {bucket} position {position}"),
        ChainStep::AlreadyPresent {
            key,
            bucket,
            position,
        } => format!("AlreadyPresent {key} at bucket {bucket} position {position}"),
        ChainStep::Found {
            key,
            bucket,
            position,
        } => format!("Found {key} at bucket {bucket} position {position}"),
        ChainStep::NotFound { key, bucket } => format!("NotFound {key} in bucket {bucket}"),
        ChainStep::Unlink {
            key,
            bucket,
            position,
        } => format!("Unlink {key} at bucket {bucket} position {position}"),
    }
}

/// Runs every case (see the format at the top of the file): the step-log rules, the exact step
/// log, `visits`, and the returned chains.
fn run_cases(list: &[&str]) {
    for case in list {
        let fields: Vec<&str> = case.split(" | ").collect();
        let [op_spec, capacity, before, walked, end, after] = fields[..] else {
            panic!("bad case {case}")
        };
        let (kind, key) = op_spec.split_once(' ').expect("case op");
        let key: i32 = key.parse().expect("case key");
        let capacity: usize = capacity.parse().expect("case capacity");
        let (bucket, seen) = walked.split_once(':').expect("case walk `b: keys`");
        let bucket: usize = bucket.parse().expect("case bucket");
        let before = chains(capacity, before);
        let after = if after == "=" {
            before.clone()
        } else {
            chains(capacity, after)
        };
        let mut want = vec![hash(key, capacity, bucket)];
        let seen = keys(seen);
        want.extend(seen.iter().enumerate().map(|(p, k)| visit(bucket, p, *k)));
        want.push(end.to_owned());
        check(&before, (kind, key), &want, seen.len(), &after);
    }
}

fn check(
    before: &[Vec<i32>],
    (kind, key): (&str, i32),
    want: &[String],
    expected_visits: usize,
    after: &[Vec<i32>],
) {
    let capacity = before.len();
    let ctx = format!(
        "run(capacity {capacity}, chains {}, {kind} {{ key: {key} }})",
        show(before)
    );
    let result = match run(capacity, before, op(kind, key)) {
        Ok(result) => result,
        Err(e) => panic!("{ctx}: expected Ok, got Err({e:?})"),
    };
    let got: Vec<String> = result.steps.iter().map(describe).collect();
    let (want_log, got_log) = (want.join("\n  "), got.join("\n  "));
    assert_log_rules(&ctx, before, key, &result, &got_log);
    assert_eq!(
        got, want,
        "{ctx}: wrong step log ({LEGEND})\nexpected:\n  {want_log}\nactual:\n  {got_log}"
    );
    let visits = result.visits as usize;
    assert_eq!(
        visits, expected_visits,
        "{ctx}: ChainRunResult.visits should be {expected_visits} (the Visit steps expected), got {visits}"
    );
    let (want, actual) = (show(after), show(&result.chains));
    assert_eq!(
        actual, want,
        "{ctx}: returned chains (every bucket, from bucket 0) should be {want}, got {actual}"
    );
}

/// The rules every log follows, checked apart from the exact log so a failure says which broke.
fn assert_log_rules(ctx: &str, before: &[Vec<i32>], key: i32, result: &ChainRunResult, log: &str) {
    let capacity = before.len();
    let b = i128::from(key).rem_euclid(capacity as i128) as usize;
    let mut problems = Vec::new();
    let first = hash(key, capacity, b);
    if result.steps.first().map(describe).as_deref() != Some(first.as_str()) {
        problems.push(format!(
            "the first step should be {first} (key rem_euclid capacity)"
        ));
    }
    let visits: Vec<String> = result
        .steps
        .iter()
        .filter(|s| matches!(s, ChainStep::Visit { .. }))
        .map(describe)
        .collect();
    let (count, reported) = (visits.len(), result.visits as usize);
    if reported != count {
        problems.push(format!(
            "ChainRunResult.visits is {reported}, but the log holds {count} Visit steps"
        ));
    }
    for (p, got) in visits.iter().enumerate() {
        let want = before[b].get(p).map(|k| visit(b, p, *k));
        if want.as_deref() != Some(got.as_str()) {
            let want =
                want.unwrap_or_else(|| format!("none: bucket {b} has {} nodes", before[b].len()));
            problems.push(format!("Visit #{} should be {want}, got {got}", p + 1));
        }
    }
    if let Some(stop) = before[b].iter().position(|k| *k == key)
        && count > stop + 1
    {
        problems.push(format!(
            "the walk should stop at the first node holding {key} (position {stop}), \
             but it made {count} Visit steps"
        ));
    }
    if result.steps.len() != count + 2 {
        problems.push("the log should be ComputeHash, only Visit steps, then one last step".into());
    }
    let is_terminal =
        |s: &ChainStep| !matches!(s, ChainStep::ComputeHash { .. } | ChainStep::Visit { .. });
    let terminal_count = result.steps.iter().filter(|s| is_terminal(s)).count();
    if terminal_count != 1 || !result.steps.last().is_some_and(is_terminal) {
        problems.push(format!(
            "the log should end with exactly one Append, AlreadyPresent, Found, NotFound or \
             Unlink step, found {terminal_count}"
        ));
    }
    let problems = problems.join("\n  - ");
    assert!(
        problems.is_empty(),
        "{ctx}: step-log rules broken:\n  - {problems}\nlog:\n  {log}"
    );
}

#[test]
fn insert_into_an_empty_chain_appends_at_position_0_without_visiting() {
    run_cases(&[
        "Insert 23 | 11 | - | 1: | Append 23 at bucket 1 position 0 | 1: 23",
        // Other buckets are left alone.
        "Insert 16 | 11 | 1: 12 23; 4: 15 | 5: | Append 16 at bucket 5 position 0 | 1: 12 23; 4: 15; 5: 16",
        "Insert 0 | 11 | 10: 21 | 0: | Append 0 at bucket 0 position 0 | 0: 0; 10: 21",
    ]);
}

#[test]
fn insert_of_a_new_key_visits_every_node_and_appends_at_the_old_length() {
    run_cases(&[
        "Insert 34 | 11 | 1: 12 23 | 1: 12 23 | Append 34 at bucket 1 position 2 | 1: 12 23 34",
        "Insert 67 | 11 | 1: 12 23 34 45 56; 3: 3 | 1: 12 23 34 45 56 | Append 67 at bucket 1 position 5 | 1: 12 23 34 45 56 67; 3: 3",
        // The longest chain keys 0 to 99 can make: 0, 11, ..., 99 all hash to 0.
        "Insert 99 | 11 | 0: 0 11 22 33 44 55 66 77 88; 9: 9 | 0: 0 11 22 33 44 55 66 77 88 | Append 99 at bucket 0 position 9 | 0: 0 11 22 33 44 55 66 77 88 99; 9: 9",
        // Appended at the end, not kept sorted.
        "Insert 7 | 11 | 7: 29 18 | 7: 29 18 | Append 7 at bucket 7 position 2 | 7: 29 18 7",
    ]);
}

#[test]
fn insert_of_a_key_already_present_stops_there_and_changes_nothing() {
    run_cases(&[
        "Insert 12 | 11 | 1: 12 23 34; 2: 13 | 1: 12 | AlreadyPresent 12 at bucket 1 position 0 | =",
        "Insert 23 | 11 | 1: 12 23 34; 2: 13 | 1: 12 23 | AlreadyPresent 23 at bucket 1 position 1 | =",
        "Insert 34 | 11 | 1: 12 23 34; 2: 13 | 1: 12 23 34 | AlreadyPresent 34 at bucket 1 position 2 | =",
        "Insert 5 | 11 | 5: 5 | 5: 5 | AlreadyPresent 5 at bucket 5 position 0 | =",
    ]);
}

#[test]
fn search_found_stops_at_the_node_holding_the_key() {
    run_cases(&[
        "Search 12 | 11 | 1: 12 23 34; 6: 17 | 1: 12 | Found 12 at bucket 1 position 0 | =",
        "Search 23 | 11 | 1: 12 23 34; 6: 17 | 1: 12 23 | Found 23 at bucket 1 position 1 | =",
        "Search 34 | 11 | 1: 12 23 34; 6: 17 | 1: 12 23 34 | Found 34 at bucket 1 position 2 | =",
        // The tail of the longest chain keys 0 to 99 can make: every node is visited.
        "Search 99 | 11 | 0: 0 11 22 33 44 55 66 77 88 99; 9: 9 | 0: 0 11 22 33 44 55 66 77 88 99 | Found 99 at bucket 0 position 9 | =",
    ]);
}

#[test]
fn search_not_found_walks_the_whole_chain() {
    run_cases(&[
        "Search 23 | 11 | - | 1: | NotFound 23 in bucket 1 | =",
        // Bucket 4 is empty even though other buckets are not.
        "Search 15 | 11 | 1: 12 23; 5: 16 | 4: | NotFound 15 in bucket 4 | =",
        "Search 45 | 11 | 1: 12 23 34; 2: 13 | 1: 12 23 34 | NotFound 45 in bucket 1 | =",
        // 110 hashes to 0 too, so the miss walks all 10 nodes.
        "Search 110 | 11 | 0: 0 11 22 33 44 55 66 77 88 99; 9: 9 | 0: 0 11 22 33 44 55 66 77 88 99 | NotFound 110 in bucket 0 | =",
    ]);
}

#[test]
fn delete_unlinks_the_node_and_the_chain_closes_up() {
    run_cases(&[
        "Delete 12 | 11 | 1: 12 23 34; 2: 13; 10: 21 | 1: 12 | Unlink 12 at bucket 1 position 0 | 1: 23 34; 2: 13; 10: 21",
        "Delete 23 | 11 | 1: 12 23 34; 2: 13; 10: 21 | 1: 12 23 | Unlink 23 at bucket 1 position 1 | 1: 12 34; 2: 13; 10: 21",
        "Delete 34 | 11 | 1: 12 23 34; 2: 13; 10: 21 | 1: 12 23 34 | Unlink 34 at bucket 1 position 2 | 1: 12 23; 2: 13; 10: 21",
        // The tail of the longest chain keys 0 to 99 can make, after visiting all 10 nodes.
        "Delete 99 | 11 | 0: 0 11 22 33 44 55 66 77 88 99; 9: 9 | 0: 0 11 22 33 44 55 66 77 88 99 | Unlink 99 at bucket 0 position 9 | 0: 0 11 22 33 44 55 66 77 88; 9: 9",
        // Deleting the only node leaves an empty chain.
        "Delete 13 | 11 | 1: 12 23 34; 2: 13 | 2: 13 | Unlink 13 at bucket 2 position 0 | 1: 12 23 34",
    ]);
}

#[test]
fn delete_not_found_walks_the_whole_chain_and_changes_nothing() {
    run_cases(&[
        "Delete 9 | 11 | - | 9: | NotFound 9 in bucket 9 | =",
        "Delete 20 | 11 | 1: 12; 9: 31 | 9: 31 | NotFound 20 in bucket 9 | =",
        "Delete 45 | 11 | 1: 12 23 34; 2: 13 | 1: 12 23 34 | NotFound 45 in bucket 1 | =",
    ]);
}

#[test]
fn negative_and_extreme_keys_hash_with_rem_euclid() {
    run_cases(&[
        // -1 and -12 both hash to 10.
        "Insert -1 | 11 | - | 10: | Append -1 at bucket 10 position 0 | 10: -1",
        "Insert -12 | 11 | 10: -1 | 10: -1 | Append -12 at bucket 10 position 1 | 10: -1 -12",
        "Search -12 | 11 | 10: -1 -12 | 10: -1 -12 | Found -12 at bucket 10 position 1 | =",
        "Delete -1 | 11 | 10: -1 -12 | 10: -1 | Unlink -1 at bucket 10 position 0 | 10: -12",
        // i32::MIN = -2147483648 = 11 * -195225787 + 9.
        "Insert -2147483648 | 11 | - | 9: | Append -2147483648 at bucket 9 position 0 | 9: -2147483648",
        // i32::MAX = 2147483647 = 11 * 195225786 + 1.
        "Search 2147483647 | 11 | 1: 12 | 1: 12 | NotFound 2147483647 in bucket 1 | =",
        // With capacity 3, i32::MIN = 3 * -715827883 + 1.
        "Insert -2147483648 | 3 | 1: 4 | 1: 4 | Append -2147483648 at bucket 1 position 1 | 1: 4 -2147483648",
    ]);
}

#[test]
fn capacity_other_than_11_is_honoured() {
    run_cases(&[
        // Capacity 7: 15 hashes to 1, so it collides with 1 and 8.
        "Insert 15 | 7 | 1: 1 8; 4: 11 | 1: 1 8 | Append 15 at bucket 1 position 2 | 1: 1 8 15; 4: 11",
        "Delete 8 | 7 | 1: 1 8 15 | 1: 1 8 | Unlink 8 at bucket 1 position 1 | 1: 1 15",
        // Capacity 1: every key is in bucket 0.
        "Search 5 | 1 | 0: 3 4 5 | 0: 3 4 5 | Found 5 at bucket 0 position 2 | =",
        "Insert 6 | 1 | 0: 3 4 5 | 0: 3 4 5 | Append 6 at bucket 0 position 3 | 0: 3 4 5 6",
        "Delete 6 | 1 | - | 0: | NotFound 6 in bucket 0 | =",
        // Capacity 3: 11 hashes to 2.
        "Insert 11 | 3 | 2: 2 | 2: 2 | Append 11 at bucket 2 position 1 | 2: 2 11",
    ]);
}

#[test]
fn input_is_not_checked_for_misplaced_or_duplicate_keys() {
    run_cases(&[
        // 5 sits in bucket 1, but search looks only in bucket h(5) = 5.
        "Search 5 | 11 | 1: 5 | 5: | NotFound 5 in bucket 5 | =",
        // A duplicate: the walk stops at the first 12, and delete unlinks only that node.
        "Delete 12 | 11 | 1: 12 12 | 1: 12 | Unlink 12 at bucket 1 position 0 | 1: 12",
    ]);
}

/// Hand-worked states in sequence: each case starts from the chains the previous case ends with.
#[test]
fn a_hand_worked_sequence_each_case_starting_from_the_previous_result() {
    run_cases(&[
        "Insert 12 | 11 | - | 1: | Append 12 at bucket 1 position 0 | 1: 12",
        "Insert 23 | 11 | 1: 12 | 1: 12 | Append 23 at bucket 1 position 1 | 1: 12 23",
        "Insert 5 | 11 | 1: 12 23 | 5: | Append 5 at bucket 5 position 0 | 1: 12 23; 5: 5",
        "Insert 34 | 11 | 1: 12 23; 5: 5 | 1: 12 23 | Append 34 at bucket 1 position 2 | 1: 12 23 34; 5: 5",
        "Delete 23 | 11 | 1: 12 23 34; 5: 5 | 1: 12 23 | Unlink 23 at bucket 1 position 1 | 1: 12 34; 5: 5",
        "Search 34 | 11 | 1: 12 34; 5: 5 | 1: 12 34 | Found 34 at bucket 1 position 1 | =",
        "Search 23 | 11 | 1: 12 34; 5: 5 | 1: 12 34 | NotFound 23 in bucket 1 | =",
        "Insert 23 | 11 | 1: 12 34; 5: 5 | 1: 12 34 | Append 23 at bucket 1 position 2 | 1: 12 34 23; 5: 5",
        "Insert 12 | 11 | 1: 12 34 23; 5: 5 | 1: 12 | AlreadyPresent 12 at bucket 1 position 0 | =",
    ]);
}

fn expect_err(ctx: &str, result: Result<ChainRunResult, String>) -> String {
    match result {
        Ok(r) => panic!(
            "{ctx}: expected Err, got Ok with chains {}",
            show(&r.chains)
        ),
        Err(message) => message,
    }
}

#[test]
fn zero_capacity_is_rejected_with_the_spec_message() {
    for kind in ["Insert", "Search", "Delete"] {
        let ctx = format!("run(capacity 0, chains [], {kind} {{ key: 5 }})");
        let message = expect_err(&ctx, run(0, &[], op(kind, 5)));
        let want = "capacity must be at least 1";
        assert_eq!(
            message, want,
            "{ctx}: the error message should be exactly {want:?}"
        );
    }
}

#[test]
fn chain_count_must_match_capacity_with_the_spec_message() {
    for (capacity, len, kind) in [
        (11, 3, "Insert"),
        (11, 12, "Search"),
        (3, 7, "Delete"),
        (2, 0, "Insert"),
    ] {
        let ctx = format!("run(capacity {capacity}, {len} empty chains, {kind} {{ key: 5 }})");
        let given = vec![Vec::new(); len];
        let message = expect_err(&ctx, run(capacity, &given, op(kind, 5)));
        let want = format!("capacity is {capacity} but {len} chains were given");
        assert_eq!(
            message, want,
            "{ctx}: the error message should be exactly {want:?}"
        );
    }
}

#[test]
fn chain_steps_read_back_from_camel_case_json_and_reject_unknown_fields() {
    let steps = json!([
        {"kind": "computeHash", "key": -1, "capacity": 11, "index": 10},
        {"kind": "visit", "bucket": 1, "position": 2, "key": 34},
        {"kind": "append", "key": 45, "bucket": 1, "position": 3},
        {"kind": "alreadyPresent", "key": 23, "bucket": 1, "position": 1},
        {"kind": "found", "key": 12, "bucket": 1, "position": 0},
        {"kind": "notFound", "key": 9, "bucket": 9},
        {"kind": "unlink", "key": 23, "bucket": 1, "position": 1}
    ]);
    let want = [
        "ComputeHash key -1, capacity 11, index 10",
        "Visit bucket 1 position 2: key 34",
        "Append 45 at bucket 1 position 3",
        "AlreadyPresent 23 at bucket 1 position 1",
        "Found 12 at bucket 1 position 0",
        "NotFound 9 in bucket 9",
        "Unlink 23 at bucket 1 position 1",
    ];
    for (json, want) in steps.as_array().unwrap().iter().zip(want) {
        let step = serde_json::from_value::<ChainStep>(json.clone())
            .unwrap_or_else(|e| panic!("ChainStep from {json} should deserialise as {want}: {e}"));
        let got = describe(&step);
        assert_eq!(
            got, want,
            "ChainStep from {json} should read back as {want}"
        );
        let back = serde_json::to_value(step).expect("serialise ChainStep");
        assert_eq!(&back, json, "{want} should serialise back to {json}");
    }
    let bad = json!([
        {"kind": "found", "key": 1, "bucket": 1, "position": 0, "line": 5},
        {"kind": "notFound", "key": 1, "bucket": 1, "position": 0},
        {"kind": "visit", "bucket": 1, "position": 0, "key": 1, "index": 1},
        {"kind": "computeHash", "key": 1, "capacity": 11, "index": 1, "bucket": 1}
    ]);
    for json in bad.as_array().unwrap() {
        let rejected = serde_json::from_value::<ChainStep>(json.clone()).is_err();
        assert!(
            rejected,
            "ChainStep from {json}: the unknown field should be rejected"
        );
    }
}
