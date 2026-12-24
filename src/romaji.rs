//! Splits romaji the way kana are written: `taberu` becomes `ta be ru`.

use serde::{Serialize, Serializer};

/// One string per word, with a space between syllables. Each chunk is one kana
/// sound; a doubled consonant (small っ) stays with the syllable before it.
pub fn split(text: &str) -> Vec<String> {
    text.split_whitespace().map(split_word).collect()
}

fn split_word(word: &str) -> String {
    let chars: Vec<char> = word.chars().collect();
    let at = |i: usize| chars.get(i).map(|c| c.to_ascii_lowercase());
    let is_vowel = |c: char| "aiueo".contains(c);

    let mut chunks: Vec<String> = Vec::new();
    let mut current = String::new();
    for (i, &c) in chars.iter().enumerate() {
        let (lower, next) = (c.to_ascii_lowercase(), at(i + 1));
        let small_tsu = next == Some(lower) || (lower == 't' && next == Some('c'));
        if is_vowel(lower) {
            current.push(c);
            chunks.push(std::mem::take(&mut current));
        } else if lower == '\'' {
            // Only marks that the n before it stands alone, as in kon'ya.
        } else if lower == 'n' && !next.is_some_and(|n| is_vowel(n) || n == 'y') {
            chunks.push(c.to_string());
        } else if !lower.is_ascii_alphabetic() || (small_tsu && !chunks.is_empty()) {
            match chunks.last_mut() {
                Some(last) => last.push(c),
                None => current.push(c),
            }
        } else {
            current.push(c);
        }
    }
    if !current.is_empty() {
        chunks.push(current);
    }
    chunks.join(" ")
}

pub fn serialize<S: Serializer>(text: &str, s: S) -> Result<S::Ok, S::Error> {
    split(text).serialize(s)
}

pub fn serialize_opt<S: Serializer>(text: &Option<String>, s: S) -> Result<S::Ok, S::Error> {
    text.as_deref().map(split).serialize(s)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::{bank, Kind};

    #[test]
    fn splits_by_kana() {
        for (input, expected) in [
            ("taberu", "ta be ru"),
            ("Gohan wo", "Go ha n|wo"),
            ("gakkou", "gak ko u"),
            ("kekkon", "kek ko n"),
            ("konna", "ko n na"),
            ("Kon'ya", "Ko n ya"),
            ("shinjiru", "shi n ji ru"),
            ("ryokan", "ryo ka n"),
            ("matcha", "mat cha"),
            ("chiisai", "chi i sa i"),
            ("nareta?", "na re ta?"),
        ] {
            assert_eq!(split(input).join("|"), expected);
        }
    }

    #[test]
    fn whole_bank_splits_cleanly() {
        for item in [Kind::Word, Kind::Sentence].iter().flat_map(|k| bank().of(*k)) {
            for text in [Some(&item.romaji), item.polite_romaji.as_ref()].into_iter().flatten() {
                let words = split(text);
                assert_eq!(words.concat().replace(' ', ""), text.replace([' ', '\''], ""));
                for chunk in words.iter().flat_map(|w| w.split(' ')) {
                    let vowels = chunk.to_lowercase().matches(['a', 'i', 'u', 'e', 'o']).count();
                    let lone_n = matches!(chunk.trim_end_matches('?'), "n" | "N");
                    assert!(vowels == 1 || lone_n, "{chunk} in {text}");
                }
            }
        }
    }
}
