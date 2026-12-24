//! WebAssembly entry point. The page sends a JSON request and gets JSON back.
//!
//! Protocol: `alloc` a buffer, write the request, `call` it (which frees the
//! request), read the reply at the returned `ptr << 32 | len`, then `dealloc`.

mod data;
mod quiz;
mod romaji;

use data::{bank, Item, Kind};
use quiz::Quiz;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::cell::RefCell;

thread_local! {
    static QUIZ: RefCell<Option<Quiz>> = const { RefCell::new(None) };
}

#[derive(Deserialize)]
#[serde(tag = "cmd", rename_all = "lowercase")]
enum Request {
    Start { seed: u64 },
    Answer { choice: usize },
    Next,
    Summary,
    /// Look up bookmarked items; ids that no longer exist are skipped.
    Items { ids: Vec<String> },
}

#[derive(Serialize)]
struct Listed {
    kind: Kind,
    #[serde(flatten)]
    item: &'static Item,
}

fn handle(request: &[u8]) -> Result<Value, String> {
    let request: Request = serde_json::from_slice(request).map_err(|e| e.to_string())?;
    QUIZ.with_borrow_mut(|slot| {
        let value = match request {
            Request::Start { seed } => json!(slot.insert(Quiz::new(bank(), seed)).view()),
            Request::Items { ids } => json!(ids
                .iter()
                .filter_map(|id| bank().find(id))
                .map(|(kind, item)| Listed { kind, item })
                .collect::<Vec<_>>()),
            other => {
                let quiz = slot.as_mut().ok_or("no round in progress")?;
                match other {
                    Request::Answer { choice } => json!(quiz.answer(choice)?),
                    Request::Next => json!(quiz.next()?),
                    _ => json!(quiz.summary()?),
                }
            }
        };
        Ok(value)
    })
}

fn reply(request: &[u8]) -> Vec<u8> {
    match handle(request) {
        Ok(value) => json!({ "ok": value }),
        Err(error) => json!({ "error": error }),
    }
    .to_string()
    .into_bytes()
}

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// # Safety
/// `ptr` and `len` must come from `alloc` or `call`, and be freed only once.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}

/// # Safety
/// `ptr` and `len` must describe a buffer from `alloc`; this call takes it over.
#[no_mangle]
pub unsafe extern "C" fn call(ptr: *mut u8, len: usize) -> u64 {
    let request = Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len));
    let out = reply(&request).into_boxed_slice();
    let len = out.len() as u64;
    ((Box::into_raw(out) as *mut u8 as u64) << 32) | len
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask(request: Value) -> Value {
        serde_json::from_slice(&reply(request.to_string().as_bytes())).unwrap()
    }

    #[test]
    fn json_round_trip() {
        assert!(ask(json!({"cmd": "next"}))["error"].is_string());
        let q = &ask(json!({"cmd": "start", "seed": 9007199254740991u64}))["ok"];
        assert_eq!(q["choices"].as_array().unwrap().len(), 4);
        assert!(q.get("romaji").is_none() && q.get("correct").is_none());
        for n in 0..10 {
            let r = &ask(json!({"cmd": "answer", "choice": 0}))["ok"];
            assert_eq!(r["item"]["polite_romaji"].is_array(), n >= 5);
            assert_eq!(ask(json!({"cmd": "next"}))["ok"].is_object(), n < 9);
        }
        assert_eq!(ask(json!({"cmd": "summary"}))["ok"]["total"], 10);
        let items = ask(json!({"cmd": "items", "ids": ["w-taberu", "gone", "s-gohan-wo-taberu"]}));
        assert_eq!(items["ok"].as_array().unwrap().len(), 2);
        assert_eq!(items["ok"][0]["romaji"], json!(["ta be ru"]));
        assert_eq!(items["ok"][1]["kind"], "sentence");
        assert!(ask(json!({"cmd": "nonsense"}))["error"].is_string());
    }
}
