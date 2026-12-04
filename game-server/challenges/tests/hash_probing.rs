use daily_challenges::hash_table::{
    DOUBLE_HASH_MODULUS, HashOp, HashRunResult, HashSlot, HashStep, Probing, run, run_probing,
};
use serde_json::json;

// Expected step logs are worked by hand from docs/hash-table-v2.md ("2a. Rust quadratic probing
// and double hashing"): h(key) = key.rem_euclid(capacity); probe i (i = 0..capacity, probe_number
// i + 1) visits (h + i * i) % capacity for Quadratic and (h + i * h2) % capacity for Double, where
// h2 = 7 - key.rem_euclid(7). Double logs ComputeSecondHash { key, modulus: 7, step: h2 } right
// after ComputeHash. Insert, search and delete keep v1's rules: insert remembers the first
// tombstone and keeps probing until the key, an empty slot, or `capacity` probes; search and
// delete stop at the key or an empty slot. `probes` counts only Probe steps.
//
// Each case is "OP KEY | table before | HEAD: probes | terminal step | table after". Tables list
// one token per slot from slot 0 (capacity is the token count). HEAD is `h` for Quadratic and
// `h+h2` for Double. Each probe is `index:slot`, and `index:slot/t` means that Probe has
// first_tombstone Some(t). `=` means the table is unchanged.
const LEGEND: &str = "slots from slot 0: `.` = Empty, `x` = Tombstone, n = Occupied { key: n }; \
    steps: `ComputeHash key K, capacity M, index I`, `ComputeSecondHash key K, modulus 7, step S`, \
    `Probe #N index I: SLOT, first_tombstone T`, then the terminal step with its key and index";

fn slot(token: &str) -> HashSlot {
    match token {
        "." => HashSlot::Empty,
        "x" => HashSlot::Tombstone,
        n => HashSlot::Occupied {
            key: n.parse().expect("table token"),
        },
    }
}

fn table(spec: &str) -> Vec<HashSlot> {
    spec.split_whitespace().map(slot).collect()
}

fn show(slots: &[HashSlot]) -> String {
    let token = |slot: &HashSlot| match slot {
        HashSlot::Empty => ".".to_owned(),
        HashSlot::Tombstone => "x".to_owned(),
        HashSlot::Occupied { key } => key.to_string(),
    };
    slots.iter().map(token).collect::<Vec<_>>().join(" ")
}

fn hash(key: i32, capacity: usize, index: usize) -> String {
    format!("ComputeHash key {key}, capacity {capacity}, index {index}")
}

fn second(key: i32, modulus: usize, step: usize) -> String {
    format!("ComputeSecondHash key {key}, modulus {modulus}, step {step}")
}

fn probe(n: u32, index: usize, slot: &HashSlot, first: Option<usize>) -> String {
    let slot = match slot {
        HashSlot::Empty => "Empty".to_owned(),
        HashSlot::Tombstone => "Tombstone".to_owned(),
        HashSlot::Occupied { key } => format!("Occupied {key}"),
    };
    format!("Probe #{n} index {index}: {slot}, first_tombstone {first:?}")
}

fn describe(step: &HashStep) -> String {
    match *step {
        HashStep::ComputeHash {
            key,
            capacity,
            index,
        } => hash(key, capacity, index),
        HashStep::ComputeSecondHash { key, modulus, step } => second(key, modulus, step),
        HashStep::Probe {
            index,
            slot,
            probe_number,
            first_tombstone,
        } => probe(probe_number, index, &slot, first_tombstone),
        HashStep::Place {
            key,
            index,
            replaced_tombstone: r,
        } => format!("Place {key} at {index}, replaced_tombstone {r}"),
        HashStep::AlreadyPresent { key, index } => format!("AlreadyPresent {key} at {index}"),
        HashStep::Found { key, index } => format!("Found {key} at {index}"),
        HashStep::NotFound { key } => format!("NotFound {key}"),
        HashStep::MarkTombstone { key, index } => format!("MarkTombstone {key} at {index}"),
        HashStep::TableFull { key } => format!("TableFull {key}"),
    }
}

fn op(kind: &str, key: i32) -> HashOp {
    match kind {
        "Insert" => HashOp::Insert { key },
        "Search" => HashOp::Search { key },
        _ => HashOp::Delete { key },
    }
}

/// The slot probe `i` (from 0) visits, per the spec's formula for each strategy.
fn spec_index(probing: Probing, start: usize, step: usize, i: usize, m: usize) -> usize {
    let offset = match probing {
        Probing::Linear => i as u128,
        Probing::Quadratic => (i as u128) * (i as u128),
        Probing::Double => (i as u128) * (step as u128),
    };
    ((start as u128 + offset) % m as u128) as usize
}

/// Runs every case (format at the top of the file) and checks invariants, the exact step log, and
/// the returned slots.
fn cases(probing: Probing, list: &[&str]) {
    for case in list {
        let fields: Vec<&str> = case.split(" | ").collect();
        let [op_field, before, probed, end, after] = fields[..] else {
            panic!("bad case {case}")
        };
        let (kind, key) = op_field.split_once(' ').expect("case op");
        let key: i32 = key.parse().expect("case key");
        let (head, seen) = probed.split_once(": ").expect("case probes");
        let mut head = head.split('+').map(|n| n.parse().expect("case HEAD"));
        let (start, step) = (head.next().expect("case h"), head.next());
        let after = if after == "=" { before } else { after };
        let slots = table(before);
        let m = slots.len();
        let mut want = vec![hash(key, m, start)];
        want.extend(step.map(|step| second(key, 7, step)));
        for (n, tok) in seen.split_whitespace().enumerate() {
            let (index, tok) = tok.split_once(':').expect("probe token index:slot");
            let (tok, first) = match tok.split_once('/') {
                Some((tok, t)) => (tok, Some(t.parse().expect("first tombstone"))),
                None => (tok, None),
            };
            let index = index.parse().expect("probe index");
            want.push(probe(n as u32 + 1, index, &slot(tok), first));
        }
        want.push(end.to_owned());
        let ctx =
            format!("run_probing({m}, [{before}], {kind} {{ key: {key} }}, Probing::{probing:?})");
        let result = match run_probing(m, &slots, op(kind, key), probing) {
            Ok(result) => result,
            Err(e) => panic!("{ctx}: expected Ok, got Err({e:?})"),
        };
        invariants(&ctx, probing, (kind, key), &result);
        let got: Vec<String> = result.steps.iter().map(describe).collect();
        let (want_log, got_log) = (want.join("\n  "), got.join("\n  "));
        assert_eq!(
            got, want,
            "{ctx}: wrong step log ({LEGEND})\nexpected:\n  {want_log}\nactual:\n  {got_log}"
        );
        let (want, actual) = (show(&table(after)), show(&result.slots));
        assert_eq!(
            actual, want,
            "{ctx}: returned slots ({LEGEND}) should be [{want}], got [{actual}]"
        );
    }
}

fn quadratic(list: &[&str]) {
    cases(Probing::Quadratic, list);
}

fn double(list: &[&str]) {
    cases(Probing::Double, list);
}

fn invariants(ctx: &str, probing: Probing, (kind, key): (&str, i32), result: &HashRunResult) {
    let m = result.slots.len();
    let start = i128::from(key).rem_euclid(m as i128) as usize;
    let step = 7 - i128::from(key).rem_euclid(7) as usize;
    let seconds_wanted = usize::from(matches!(probing, Probing::Double));
    let names: Vec<String> = result.steps.iter().map(describe).collect();
    let mut problems = Vec::new();
    let mut head = vec![hash(key, m, start), second(key, 7, step)];
    head.truncate(1 + seconds_wanted);
    let probes = names.iter().filter(|n| n.starts_with("Probe #")).count();
    if result.probes as usize != probes {
        problems.push(format!(
            "HashRunResult.probes is {} but there are {probes} Probe steps (ComputeHash and \
             ComputeSecondHash are not probes)",
            result.probes
        ));
    }
    if probes == 0 || probes > m {
        problems.push(format!("1 to capacity ({m}) Probe steps, got {probes}"));
    }
    let probe_fields = result.steps.iter().filter_map(|s| match *s {
        HashStep::Probe {
            index,
            probe_number,
            first_tombstone,
            ..
        } => Some((index, probe_number as usize, first_tombstone)),
        _ => None,
    });
    for (i, (index, number, first)) in probe_fields.enumerate() {
        let want = spec_index(probing, start, step, i, m);
        if number != i + 1 || index != want {
            problems.push(format!(
                "Probe {n} should have probe_number {n} and index {want} (h = {start}, h2 = {step}, \
                 i = {i}, Probing::{probing:?}), got {number} and {index}",
                n = i + 1
            ));
        }
        if kind != "Insert" && first.is_some() {
            problems.push(format!("{kind} Probe {} needs first_tombstone None", i + 1));
        }
    }
    let terminal = |n: &String| !n.starts_with("Compute") && !n.starts_with("Probe #");
    let terminals = names.iter().filter(|n| terminal(n)).count();
    if terminals != 1
        || !names.last().is_some_and(terminal)
        || names.get(..head.len()) != Some(&head[..])
        || names.len() != head.len() + probes + 1
    {
        problems.push(format!(
            "Probing::{probing:?}: the log should be {}, then {probes} Probe steps, then exactly \
             one terminal step (found {terminals})",
            head.join(", then ")
        ));
    }
    let problems = problems.join("\n  - ");
    let log = names.join("\n  ");
    assert!(
        problems.is_empty(),
        "{ctx}: step-log invariants broken:\n  - {problems}\nlog:\n  {log}"
    );
}

#[test]
fn double_hash_modulus_is_7() {
    let modulus = DOUBLE_HASH_MODULUS;
    assert_eq!(modulus, 7, "DOUBLE_HASH_MODULUS should be 7, got {modulus}");
}

#[test]
fn run_probing_linear_matches_run() {
    let before = "x 21 32 43 . . . . . . 10";
    let list = [
        (before, "Insert", 32),
        (before, "Insert", 54),
        (before, "Search", 43),
        (before, "Delete", 32),
        ("22 12 13 14 15 16 17 18 19 20 21", "Insert", 45),
    ];
    for (spec, kind, key) in list {
        let slots = table(spec);
        let ctx = format!("capacity 11, slots [{spec}], {kind} {{ key: {key} }}");
        let linear = run_probing(11, &slots, op(kind, key), Probing::Linear);
        let v1 = run(11, &slots, op(kind, key));
        assert_eq!(
            linear, v1,
            "{ctx}: run_probing(.., Probing::Linear) should return exactly what run(..) returns"
        );
    }
}

#[test]
fn quadratic_probe_order_is_start_plus_i_squared() {
    quadratic(&[
        // h(22) = 0: offsets i * i mod 11 are 0 1 4 9 5 3 3 5 9 4 1.
        "Search 22 | 0 1 2 3 4 5 6 7 8 9 10 | 0: 0:0 1:1 4:4 9:9 5:5 3:3 3:3 5:5 9:9 4:4 1:1 | NotFound 22 | =",
        // h(16) = 5: 5 6 9 3 10 8 8 10 3 9 6.
        "Search 16 | 0 1 2 3 4 5 6 7 8 9 10 | 5: 5:5 6:6 9:9 3:3 10:10 8:8 8:8 10:10 3:3 9:9 6:6 | NotFound 16 | =",
    ]);
}

#[test]
fn quadratic_insert_places_new_keys() {
    quadratic(&[
        "Insert 23 | . . . . . . . . . . . | 1: 1:. | Place 23 at 1, replaced_tombstone false | . 23 . . . . . . . . .",
        // Collisions at 1 and 2, then the jump of 4 lands on 5.
        "Insert 23 | . 12 34 . . . . . . . . | 1: 1:12 2:34 5:. | Place 23 at 5, replaced_tombstone false | . 12 34 . . 23 . . . . .",
        // h(16) = 5: 5, 6, 9, then 5 + 9 = 14 wraps to 3, then 5 + 16 = 21 wraps to 10.
        "Insert 16 | . . . 3 . 5 6 . . 9 . | 5: 5:5 6:6 9:9 3:3 10:. | Place 16 at 10, replaced_tombstone false | . . . 3 . 5 6 . . 9 16",
        // h(43) = 10: 10, then 11 wraps to 0, then 14 wraps to 3.
        "Insert 43 | 32 . . . . . . . . . 21 | 10: 10:21 0:32 3:. | Place 43 at 3, replaced_tombstone false | 32 . . 43 . . . . . . 21",
    ]);
}

#[test]
fn quadratic_insert_duplicates_and_tombstones() {
    quadratic(&[
        "Insert 23 | . 12 23 . . . . . . . . | 1: 1:12 2:23 | AlreadyPresent 23 at 2 | =",
        "Insert 23 | . 12 34 . . 23 . . . . . | 1: 1:12 2:34 5:23 | AlreadyPresent 23 at 5 | =",
        "Insert 23 | . x 23 . . . . . . . . | 1: 1:x/1 2:23/1 | AlreadyPresent 23 at 2 | =",
        "Insert 23 | . x 12 . . . . . . . . | 1: 1:x/1 2:12/1 5:./1 | Place 23 at 1, replaced_tombstone true | . 23 12 . . . . . . . .",
        // A later tombstone (5) does not replace the first one (2).
        "Insert 23 | . 12 x . . x . . . . . | 1: 1:12 2:x/2 5:x/2 10:./2 | Place 23 at 2, replaced_tombstone true | . 12 23 . . x . . . . .",
        // Every reachable slot but the tombstone is full: probe 11 revisits slot 1, and
        // first_tombstone stays Some(1) on both visits.
        "Insert 22 | 11 x . 33 44 55 . . . 99 . | 0: 0:11 1:x/1 4:44/1 9:99/1 5:55/1 3:33/1 3:33/1 5:55/1 9:99/1 4:44/1 1:x/1 | Place 22 at 1, replaced_tombstone true | 11 22 . 33 44 55 . . . 99 .",
    ]);
}

#[test]
fn quadratic_insert_is_table_full_while_empty_buckets_remain() {
    // 0, 11, 22, 33, 44, 55 inserted from h = 0 fill 0 1 4 9 5 3, leaving 2 6 7 8 10 empty.
    quadratic(&[
        "Insert 66 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 1:11 4:22 9:33 5:44 3:55 3:55 5:44 9:33 4:22 1:11 | TableFull 66 | =",
        "Insert 0 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 | AlreadyPresent 0 at 0 | =",
    ]);
}

#[test]
fn quadratic_search_and_delete() {
    quadratic(&[
        "Search 44 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 1:11 4:22 9:33 5:44 | Found 44 at 5 | =",
        "Search 55 | 0 x . 55 22 44 . . . 33 . | 0: 0:0 1:x 4:22 9:33 5:44 3:55 | Found 55 at 3 | =",
        "Search 23 | . 12 x . . . . . . . . | 1: 1:12 2:x 5:. | NotFound 23 | =",
        "Search 66 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 1:11 4:22 9:33 5:44 3:55 3:55 5:44 9:33 4:22 1:11 | NotFound 66 | =",
        "Delete 22 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 1:11 4:22 | MarkTombstone 22 at 4 | 0 11 . 55 x 44 . . . 33 .",
        "Delete 55 | 0 x . 55 22 44 . . . 33 . | 0: 0:0 1:x 4:22 9:33 5:44 3:55 | MarkTombstone 55 at 3 | 0 x . x 22 44 . . . 33 .",
        "Delete 23 | . 12 . . . . . . . . . | 1: 1:12 2:. | NotFound 23 | =",
        "Delete 66 | 0 11 . 55 22 44 . . . 33 . | 0: 0:0 1:11 4:22 9:33 5:44 3:55 3:55 5:44 9:33 4:22 1:11 | NotFound 66 | =",
    ]);
}

#[test]
fn quadratic_negative_and_extreme_keys_hash_with_rem_euclid() {
    quadratic(&[
        // -1 and -12 both hash to 10; 10 + 1 wraps to 0.
        "Insert -1 | . . . . . . . . . . . | 10: 10:. | Place -1 at 10, replaced_tombstone false | . . . . . . . . . . -1",
        "Insert -12 | . . . . . . . . . . -1 | 10: 10:-1 0:. | Place -12 at 0, replaced_tombstone false | -12 . . . . . . . . . -1",
        // i32::MIN rem_euclid 11 = 9; i32::MAX rem_euclid 11 = 1.
        "Insert -2147483648 | . . . . . . . . . . . | 9: 9:. | Place -2147483648 at 9, replaced_tombstone false | . . . . . . . . . -2147483648 .",
        "Search -2147483648 | . . . . . . . . . 20 . | 9: 9:20 10:. | NotFound -2147483648 | =",
        "Insert 2147483647 | . 12 . . . . . . . . . | 1: 1:12 2:. | Place 2147483647 at 2, replaced_tombstone false | . 12 2147483647 . . . . . . . .",
    ]);
}

#[test]
fn quadratic_capacity_other_than_11() {
    quadratic(&[
        "Insert 7 | . | 0: 0:. | Place 7 at 0, replaced_tombstone false | 7",
        "Insert 7 | 5 | 0: 0:5 | TableFull 7 | =",
        "Insert 7 | x | 0: 0:x/0 | Place 7 at 0, replaced_tombstone true | 7",
        // Capacity 5: offsets 0 1 4 4 1, so slots 2 and 3 are never reached from h = 0.
        "Insert 10 | 5 6 . . 9 | 0: 0:5 1:6 4:9 4:9 1:6 | TableFull 10 | =",
        // Capacity 7: offsets 0 1 4 2 2 4 1.
        "Insert 14 | 7 8 . . 11 . . | 0: 0:7 1:8 4:11 2:. | Place 14 at 2, replaced_tombstone false | 7 8 14 . 11 . .",
        "Insert 21 | 7 x 9 . 11 . . | 0: 0:7 1:x/1 4:11/1 2:9/1 2:9/1 4:11/1 1:x/1 | Place 21 at 1, replaced_tombstone true | 7 21 9 . 11 . .",
    ]);
}

#[test]
fn quadratic_run_of_operations() {
    quadratic(&[
        "Insert 0 | . . . . . . . . . . . | 0: 0:. | Place 0 at 0, replaced_tombstone false | 0 . . . . . . . . . .",
        "Insert 11 | 0 . . . . . . . . . . | 0: 0:0 1:. | Place 11 at 1, replaced_tombstone false | 0 11 . . . . . . . . .",
        "Insert 22 | 0 11 . . . . . . . . . | 0: 0:0 1:11 4:. | Place 22 at 4, replaced_tombstone false | 0 11 . . 22 . . . . . .",
        "Delete 11 | 0 11 . . 22 . . . . . . | 0: 0:0 1:11 | MarkTombstone 11 at 1 | 0 x . . 22 . . . . . .",
        "Search 22 | 0 x . . 22 . . . . . . | 0: 0:0 1:x 4:22 | Found 22 at 4 | =",
        "Insert 33 | 0 x . . 22 . . . . . . | 0: 0:0 1:x/1 4:22/1 9:./1 | Place 33 at 1, replaced_tombstone true | 0 33 . . 22 . . . . . .",
        "Search 11 | 0 33 . . 22 . . . . . . | 0: 0:0 1:33 4:22 9:. | NotFound 11 | =",
    ]);
}

#[test]
fn double_second_hash_is_7_minus_key_rem_euclid_7() {
    // Searches on an empty table: HEAD is h+h2, with h2 for remainders 0..=6 being 7..=1.
    double(&[
        "Search 0 | . . . . . . . . . . . | 0+7: 0:. | NotFound 0 | =",
        "Search 1 | . . . . . . . . . . . | 1+6: 1:. | NotFound 1 | =",
        "Search 2 | . . . . . . . . . . . | 2+5: 2:. | NotFound 2 | =",
        "Search 3 | . . . . . . . . . . . | 3+4: 3:. | NotFound 3 | =",
        "Search 4 | . . . . . . . . . . . | 4+3: 4:. | NotFound 4 | =",
        "Search 5 | . . . . . . . . . . . | 5+2: 5:. | NotFound 5 | =",
        "Search 6 | . . . . . . . . . . . | 6+1: 6:. | NotFound 6 | =",
        "Search 13 | . . . . . . . . . . . | 2+1: 2:. | NotFound 13 | =",
        // -1 rem_euclid 7 = 6, -7 -> 0, -2 -> 5, i32::MIN -> 5, i32::MAX -> 1.
        "Search -1 | . . . . . . . . . . . | 10+1: 10:. | NotFound -1 | =",
        "Search -7 | . . . . . . . . . . . | 4+7: 4:. | NotFound -7 | =",
        "Search -2 | . . . . . . . . . . . | 9+2: 9:. | NotFound -2 | =",
        "Search -2147483648 | . . . . . . . . . . . | 9+2: 9:. | NotFound -2147483648 | =",
        "Search 2147483647 | . . . . . . . . . . . | 1+6: 1:. | NotFound 2147483647 | =",
    ]);
}

#[test]
fn double_insert_probes_by_the_second_hash() {
    double(&[
        "Insert 23 | . . . . . . . . . . . | 1+5: 1:. | Place 23 at 1, replaced_tombstone false | . 23 . . . . . . . . .",
        // h(23) = 1, h2 = 5: 1, 6, then 11 wraps to 0.
        "Insert 23 | . 12 . . . . 17 . . . . | 1+5: 1:12 6:17 0:. | Place 23 at 0, replaced_tombstone false | 23 12 . . . . 17 . . . .",
        // The whole 11-slot order from h = 1, h2 = 5: 1 6 0 5 10 4 9 3 8 2 7.
        "Insert 23 | 22 12 13 14 15 16 17 18 19 20 21 | 1+5: 1:12 6:17 0:22 5:16 10:21 4:15 9:20 3:14 8:19 2:13 7:18 | TableFull 23 | =",
        "Insert 23 | 22 12 13 14 15 16 17 x 19 20 21 | 1+5: 1:12 6:17 0:22 5:16 10:21 4:15 9:20 3:14 8:19 2:13 7:x/7 | Place 23 at 7, replaced_tombstone true | 22 12 13 14 15 16 17 23 19 20 21",
        "Insert 23 | . 12 . . . . 23 . . . . | 1+5: 1:12 6:23 | AlreadyPresent 23 at 6 | =",
        "Insert 23 | . x . . . . 23 . . . . | 1+5: 1:x/1 6:23/1 | AlreadyPresent 23 at 6 | =",
        "Insert 23 | . x . . . . 12 . . . . | 1+5: 1:x/1 6:12/1 0:./1 | Place 23 at 1, replaced_tombstone true | . 23 . . . . 12 . . . .",
    ]);
}

#[test]
fn double_search_and_delete() {
    double(&[
        "Search 23 | 23 x . . . . 12 . . . . | 1+5: 1:x 6:12 0:23 | Found 23 at 0 | =",
        "Search 23 | . 12 . . . . . . . . . | 1+5: 1:12 6:. | NotFound 23 | =",
        "Search 23 | 22 12 13 14 15 16 17 18 19 20 21 | 1+5: 1:12 6:17 0:22 5:16 10:21 4:15 9:20 3:14 8:19 2:13 7:18 | NotFound 23 | =",
        "Delete 23 | . 12 . . . . 23 . . . . | 1+5: 1:12 6:23 | MarkTombstone 23 at 6 | . 12 . . . . x . . . .",
        "Delete 23 | . . . . . . . . . . . | 1+5: 1:. | NotFound 23 | =",
        "Delete 23 | 22 12 13 14 15 16 17 18 19 20 21 | 1+5: 1:12 6:17 0:22 5:16 10:21 4:15 9:20 3:14 8:19 2:13 7:18 | NotFound 23 | =",
    ]);
}

#[test]
fn double_negative_and_extreme_keys() {
    double(&[
        // -1: h = 10, h2 = 7 - 6 = 1, so 10 then 0.
        "Insert -1 | . . . . . . . . . . 21 | 10+1: 10:21 0:. | Place -1 at 0, replaced_tombstone false | -1 . . . . . . . . . 21",
        // -12: h = 10, -12 rem_euclid 7 = 2, h2 = 5, so 10 then 15 % 11 = 4.
        "Insert -12 | . . . . . . . . . . -1 | 10+5: 10:-1 4:. | Place -12 at 4, replaced_tombstone false | . . . . -12 . . . . . -1",
        // -7: h = 4, h2 = 7, so 4 then 11 % 11 = 0.
        "Search -7 | . . . . 3 . . . . . . | 4+7: 4:3 0:. | NotFound -7 | =",
        // i32::MIN: h = 9, h2 = 2, so 9 then 0.
        "Search -2147483648 | . . . . . . . . . 20 . | 9+2: 9:20 0:. | NotFound -2147483648 | =",
        // i32::MAX: h = 1, h2 = 6, so 1 then 7.
        "Insert 2147483647 | . 12 . . . . . . . . . | 1+6: 1:12 7:. | Place 2147483647 at 7, replaced_tombstone false | . 12 . . . . . 2147483647 . . .",
    ]);
}

#[test]
fn double_capacity_other_than_11() {
    double(&[
        "Insert 7 | . | 0+7: 0:. | Place 7 at 0, replaced_tombstone false | 7",
        "Insert 8 | 5 | 0+6: 0:5 | TableFull 8 | =",
        // Capacity 7 with key 0: h2 = 7, so every probe lands on slot 0 again.
        "Insert 0 | 5 . . . . . . | 0+7: 0:5 0:5 0:5 0:5 0:5 0:5 0:5 | TableFull 0 | =",
        "Search 0 | 5 . . . . . . | 0+7: 0:5 0:5 0:5 0:5 0:5 0:5 0:5 | NotFound 0 | =",
        "Insert 14 | x . . . . . . | 0+7: 0:x/0 0:x/0 0:x/0 0:x/0 0:x/0 0:x/0 0:x/0 | Place 14 at 0, replaced_tombstone true | 14 . . . . . .",
        // Capacity 5, key 3: h = 3, h2 = 4: 3 2 1 0 4.
        "Insert 3 | 10 11 12 13 14 | 3+4: 3:13 2:12 1:11 0:10 4:14 | TableFull 3 | =",
    ]);
}

#[test]
fn compute_second_hash_json_round_trips_and_rejects_bad_fields() {
    let ctx = "run_probing(1, [.], Insert { key: 7 }, Probing::Double)";
    let result = run_probing(1, &table("."), op("Insert", 7), Probing::Double)
        .unwrap_or_else(|e| panic!("{ctx}: expected Ok, got Err({e:?})"));
    let want = json!({"slots": [{"kind": "occupied", "key": 7}], "probes": 1, "steps": [
        {"kind": "computeHash", "key": 7, "capacity": 1, "index": 0},
        {"kind": "computeSecondHash", "key": 7, "modulus": 7, "step": 7},
        {"kind": "probe", "index": 0, "slot": {"kind": "empty"}, "probeNumber": 1, "firstTombstone": null},
        {"kind": "place", "key": 7, "index": 0, "replacedTombstone": false}]});
    let got = serde_json::to_value(&result).expect("serialise HashRunResult");
    let why = "camelCase kind tags and fields, probes counting only Probe steps";
    assert_eq!(
        got, want,
        "{ctx}: JSON ({why}) should be\n  {want}\ngot\n  {got}"
    );
    let wire = json!({"kind": "computeSecondHash", "key": -1, "modulus": 7, "step": 1});
    let back = serde_json::from_value::<HashStep>(wire.clone()).map(|s| describe(&s));
    let back = back.map_err(|e| e.to_string());
    let want = Ok(second(-1, 7, 1));
    assert_eq!(
        back, want,
        "HashStep from {wire} should read back as {want:?}"
    );
    // An unknown field, a snake_case or PascalCase tag, and a missing `modulus`.
    let bad = json!([
        {"kind": "computeSecondHash", "key": 1, "modulus": 7, "step": 6, "extra": 1},
        {"kind": "compute_second_hash", "key": 1, "modulus": 7, "step": 6},
        {"kind": "ComputeSecondHash", "key": 1, "modulus": 7, "step": 6},
        {"kind": "computeSecondHash", "key": 1, "step": 6}
    ]);
    for json in bad.as_array().unwrap() {
        let parsed = serde_json::from_value::<HashStep>(json.clone()).map(|s| describe(&s));
        let rejected = parsed.is_err();
        assert!(
            rejected,
            "HashStep from {json} should be rejected, got {parsed:?}"
        );
    }
}

#[test]
fn run_probing_validates_capacity_and_slot_count() {
    for probing in [Probing::Linear, Probing::Quadratic, Probing::Double] {
        for spec in ["", ". ."] {
            let ctx =
                format!("run_probing(0, [{spec}], Insert {{ key: 5 }}, Probing::{probing:?})");
            let got = run_probing(0, &table(spec), op("Insert", 5), probing);
            let got = got.map(|r| show(&r.slots));
            let ok = matches!(&got, Err(m) if m.contains("capacity must be at least 1"));
            let want = "Err containing \"capacity must be at least 1\"";
            assert!(ok, "{ctx}: should be {want}, got {got:?}");
        }
        for (capacity, len, kind) in [(11, 10, "Insert"), (11, 12, "Search"), (3, 7, "Delete")] {
            let ctx = format!("run_probing({capacity}, {len} Empty slots, {kind} 5, {probing:?})");
            let slots = vec![HashSlot::Empty; len];
            let got = run_probing(capacity, &slots, op(kind, 5), probing).map(|r| show(&r.slots));
            let want = format!("capacity is {capacity} but {len} slots were given");
            let ok = matches!(&got, Err(m) if m.contains(&want));
            assert!(ok, "{ctx}: should be Err containing {want:?}, got {got:?}");
        }
    }
}
