//! The built-in word and sentence bank.

use crate::romaji;
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Word,
    Sentence,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Item {
    /// Stable key. Bookmarks are saved by id, so never change an existing one.
    pub id: String,
    pub level: String,
    /// Similar items share a group; wrong choices are drawn from it first.
    #[serde(skip_serializing)]
    pub group: String,
    pub jp: String,
    #[serde(serialize_with = "romaji::serialize")]
    pub romaji: String,
    /// Polite form: sentences only.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub polite: Option<String>,
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "romaji::serialize_opt"
    )]
    pub polite_romaji: Option<String>,
    pub th: String,
}

pub struct Bank {
    pub words: Vec<Item>,
    pub sentences: Vec<Item>,
}

impl Bank {
    pub fn of(&self, kind: Kind) -> &[Item] {
        match kind {
            Kind::Word => &self.words,
            Kind::Sentence => &self.sentences,
        }
    }

    pub fn find(&self, id: &str) -> Option<(Kind, &Item)> {
        [Kind::Word, Kind::Sentence]
            .into_iter()
            .find_map(|k| self.of(k).iter().find(|i| i.id == id).map(|i| (k, i)))
    }
}

pub fn bank() -> &'static Bank {
    static BANK: OnceLock<Bank> = OnceLock::new();
    BANK.get_or_init(|| Bank {
        words: serde_json::from_str(include_str!("../data/words.json")).expect("words.json"),
        sentences: serde_json::from_str(include_str!("../data/sentences.json"))
            .expect("sentences.json"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    fn has_kanji(s: &str) -> bool {
        s.chars().any(|c| ('\u{4e00}'..='\u{9fff}').contains(&c))
    }

    #[test]
    fn data_is_complete_and_unique() {
        let b = bank();
        let mut ids = HashSet::new();
        for kind in [Kind::Word, Kind::Sentence] {
            let (mut jp, mut th) = (HashSet::new(), HashSet::new());
            for i in b.of(kind) {
                assert!(ids.insert(&i.id), "duplicate id {}", i.id);
                assert!(jp.insert(&i.jp), "duplicate jp {}", i.jp);
                assert!(th.insert(&i.th), "duplicate th {}", i.th);
                assert!(["N5", "N4", "N3"].contains(&i.level.as_str()), "{}", i.id);
                for f in [&i.romaji, &i.th, &i.group] {
                    assert!(!f.trim().is_empty(), "empty field in {}", i.id);
                }
                assert!(i.romaji.is_ascii(), "{}", i.id);
                assert!(!i.th.is_ascii(), "{}", i.id);
                match (kind, &i.polite, &i.polite_romaji) {
                    (Kind::Word, None, None) => {}
                    (Kind::Sentence, Some(p), Some(r)) => {
                        assert!(!p.is_empty() && *p != i.jp, "{}", i.id);
                        assert!(!r.is_empty() && r.is_ascii(), "{}", i.id);
                    }
                    _ => panic!("only sentences have a polite form: {}", i.id),
                }
            }
        }
    }

    #[test]
    fn prompts_use_kanji() {
        for i in &bank().words {
            assert!(has_kanji(&i.jp), "{}", i.jp);
        }
    }

    #[test]
    fn every_level_is_covered() {
        for kind in [Kind::Word, Kind::Sentence] {
            for level in ["N5", "N4", "N3"] {
                assert!(bank().of(kind).iter().filter(|i| i.level == level).count() >= 30);
            }
        }
    }
}
