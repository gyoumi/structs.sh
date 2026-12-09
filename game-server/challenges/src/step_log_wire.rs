use crate::hash_chaining;
use crate::hash_table::{self, HashOp, HashRunResult, HashSlot, Probing};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::Value;

type RawField = Value;

#[derive(Deserialize)]
#[serde(tag = "algorithm", deny_unknown_fields)]
enum RawStepLogRequest {
    #[serde(rename = "hash-table-linear")]
    Linear {
        capacity: RawField,
        slots: RawField,
        op: RawField,
    },
    #[serde(rename = "hash-table-quadratic")]
    Quadratic {
        capacity: RawField,
        slots: RawField,
        op: RawField,
    },
    #[serde(rename = "hash-table-double")]
    Double {
        capacity: RawField,
        slots: RawField,
        op: RawField,
    },
    #[serde(rename = "hash-table-chaining")]
    Chaining {
        capacity: RawField,
        chains: RawField,
        op: RawField,
    },
}

/// Decodes `request`, runs its algorithm, and returns the step log as JSON,
/// or the message to show.
pub fn step_log_request(request: &[u8]) -> Result<String, String> {
    let request = std::str::from_utf8(request)
        .map_err(|error| format!("The step log request is not UTF-8 text: {error}."))?;
    let request: Value = serde_json::from_str(request).map_err(unreadable)?;
    if !request.is_object() {
        return Err("The step log request has to be a JSON object.".to_owned());
    }
    let reply = match serde_json::from_value(request).map_err(unreadable)? {
        RawStepLogRequest::Linear {
            capacity,
            slots,
            op,
        } => serde_json::to_string(&run_probing_request(capacity, slots, op, Probing::Linear)?),
        RawStepLogRequest::Quadratic {
            capacity,
            slots,
            op,
        } => serde_json::to_string(&run_probing_request(
            capacity,
            slots,
            op,
            Probing::Quadratic,
        )?),
        RawStepLogRequest::Double {
            capacity,
            slots,
            op,
        } => serde_json::to_string(&run_probing_request(capacity, slots, op, Probing::Double)?),
        RawStepLogRequest::Chaining {
            capacity,
            chains,
            op,
        } => {
            let capacity: usize = field("capacity", capacity)?;
            let chains: Vec<Vec<i32>> = field("chains", chains)?;
            let op: HashOp = field("op", op)?;
            serde_json::to_string(&hash_chaining::run(capacity, &chains, op)?)
        }
    };
    reply.map_err(|error| format!("The step log reply could not be written: {error}."))
}

fn run_probing_request(
    capacity: RawField,
    slots: RawField,
    op: RawField,
    probing: Probing,
) -> Result<HashRunResult, String> {
    let capacity: usize = field("capacity", capacity)?;
    let slots: Vec<HashSlot> = field("slots", slots)?;
    let op: HashOp = field("op", op)?;
    hash_table::run_probing(capacity, &slots, op, probing)
}

fn unreadable(error: serde_json::Error) -> String {
    format!("The step log request could not be read: {error}.")
}

fn field<T: DeserializeOwned>(name: &str, value: RawField) -> Result<T, String> {
    serde_json::from_value(value)
        .map_err(|error| format!("The step log request's `{name}` is invalid: {error}."))
}
