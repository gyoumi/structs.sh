//! Separate-chaining hash table, run one operation at a time.
//!
//! # Algorithm
//!
//! [`run`] takes the table's current chains and one [`HashOp`], and returns
//! the updated chains and the [`ChainStep`] log. Keys hash to
//! `key.rem_euclid(capacity)`, and every operation walks that bucket's chain
//! from its first node.
//!
//! - `insert(key)` keeps set semantics. It walks the whole chain, stops if it
//!   meets `key`, and otherwise appends `key` at the end of the chain.
//! - `search(key)` walks the chain until it meets `key` or reaches the end.
//! - `delete(key)` searches, then unlinks a found node.
//!
//! # Step log
//!
//! Every log starts with [`ChainStep::ComputeHash`], has one
//! [`ChainStep::Visit`] per node the walk reaches (from position 0, in
//! order), and ends with exactly one terminal step. Steps describe only what
//! the algorithm did; callers map them to code lines.

use crate::hash_table::HashOp;
use serde::{Deserialize, Serialize};

/// One recorded event while an operation runs.
///
/// A node's `position` counts from 0 at the first node of `bucket`'s chain.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ChainStep {
    /// `key` hashed to bucket `index` in a table of `capacity` buckets.
    ComputeHash {
        key: i32,
        capacity: usize,
        index: usize,
    },
    /// The walk reached the node at `position` in `bucket`, which holds `key`.
    Visit {
        bucket: usize,
        position: usize,
        key: i32,
    },
    /// An insert added `key` at the end of `bucket`'s chain, at `position`.
    Append {
        key: i32,
        bucket: usize,
        position: usize,
    },
    /// An insert found `key` already at `position`; nothing changed.
    AlreadyPresent {
        key: i32,
        bucket: usize,
        position: usize,
    },
    /// A search found `key` at `position`.
    Found {
        key: i32,
        bucket: usize,
        position: usize,
    },
    /// A search or delete reached the end of `bucket`'s chain without `key`.
    NotFound { key: i32, bucket: usize },
    /// A delete removed the node holding `key` at `position`.
    Unlink {
        key: i32,
        bucket: usize,
        position: usize,
    },
}

/// The chains and step log after one operation.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChainRunResult {
    /// The chains after the operation, each from its first node to its last.
    pub chains: Vec<Vec<i32>>,
    /// Everything the operation did, in order.
    pub steps: Vec<ChainStep>,
    /// How many [`ChainStep::Visit`] steps `steps` holds.
    pub visits: u32,
}

/// Runs `op` on a table of `capacity` buckets, where `chains[b]` is bucket
/// `b`'s chain from its first node to its last.
///
/// Returns an error when `capacity` is 0 or `chains.len()` differs from
/// `capacity`. It doesn't check which bucket each stored key is in, or look
/// for duplicates.
pub fn run(capacity: usize, chains: &[Vec<i32>], op: HashOp) -> Result<ChainRunResult, String> {
    if capacity == 0 {
        return Err("capacity must be at least 1".to_string());
    }
    if chains.len() != capacity {
        return Err(format!(
            "capacity is {capacity} but {} chains were given",
            chains.len()
        ));
    }

    let mut table = Table {
        chains: chains.to_vec(),
        steps: Vec::new(),
        visits: 0,
    };
    match op {
        HashOp::Insert { key } => {
            let bucket = table.hash(key);
            let step = match table.find(bucket, key) {
                Some(position) => ChainStep::AlreadyPresent {
                    key,
                    bucket,
                    position,
                },
                None => {
                    let chain = &mut table.chains[bucket];
                    chain.push(key);
                    ChainStep::Append {
                        key,
                        bucket,
                        position: chain.len() - 1,
                    }
                }
            };
            table.steps.push(step);
        }
        HashOp::Search { key } => {
            let bucket = table.hash(key);
            let step = match table.find(bucket, key) {
                Some(position) => ChainStep::Found {
                    key,
                    bucket,
                    position,
                },
                None => ChainStep::NotFound { key, bucket },
            };
            table.steps.push(step);
        }
        HashOp::Delete { key } => {
            let bucket = table.hash(key);
            let step = match table.find(bucket, key) {
                Some(position) => {
                    table.chains[bucket].remove(position);
                    ChainStep::Unlink {
                        key,
                        bucket,
                        position,
                    }
                }
                None => ChainStep::NotFound { key, bucket },
            };
            table.steps.push(step);
        }
    }
    Ok(ChainRunResult {
        chains: table.chains,
        steps: table.steps,
        visits: table.visits,
    })
}

struct Table {
    chains: Vec<Vec<i32>>,
    steps: Vec<ChainStep>,
    visits: u32,
}

impl Table {
    /// Logs the hash of `key` and returns its bucket.
    fn hash(&mut self, key: i32) -> usize {
        let capacity = self.chains.len();
        let index = i128::from(key).rem_euclid(capacity as i128) as usize;
        self.steps.push(ChainStep::ComputeHash {
            key,
            capacity,
            index,
        });
        index
    }

    /// Walks `bucket`'s chain, logging each node reached, until `key` turns
    /// up or the chain ends.
    fn find(&mut self, bucket: usize, key: i32) -> Option<usize> {
        for (position, &stored) in self.chains[bucket].iter().enumerate() {
            self.visits += 1;
            self.steps.push(ChainStep::Visit {
                bucket,
                position,
                key: stored,
            });
            if stored == key {
                return Some(position);
            }
        }
        None
    }
}
