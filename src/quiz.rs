//! One round: five words, then five sentences, each with four Thai choices.

use crate::data::{Bank, Item, Kind};
use serde::Serialize;

pub const PER_KIND: usize = 5;
pub const CHOICES: usize = 4;

/// SplitMix64: small, and plenty for shuffling a quiz.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    fn shuffle<T>(&mut self, v: &mut [T]) {
        for i in (1..v.len()).rev() {
            v.swap(i, (self.next() % (i as u64 + 1)) as usize);
        }
    }
}

struct Question {
    kind: Kind,
    item: &'static Item,
    choices: Vec<&'static str>,
    correct: usize,
    picked: Option<usize>,
}

/// What the page may see before an answer is given: no solution included.
#[derive(Debug, Serialize)]
pub struct QuestionView {
    pub number: usize,
    pub total: usize,
    pub kind: Kind,
    pub level: &'static str,
    pub jp: &'static str,
    pub choices: Vec<&'static str>,
}

#[derive(Debug, Serialize)]
pub struct Reveal {
    pub is_correct: bool,
    pub correct: usize,
    pub score: usize,
    pub last: bool,
    pub item: &'static Item,
}

#[derive(Debug, Serialize)]
pub struct Summary {
    pub score: usize,
    pub total: usize,
    pub words: usize,
    pub sentences: usize,
    pub per_kind: usize,
    pub missed: Vec<&'static Item>,
}

pub struct Quiz {
    questions: Vec<Question>,
    current: usize,
}

impl Quiz {
    pub fn new(bank: &'static Bank, seed: u64) -> Self {
        let mut rng = Rng(seed);
        let mut questions = Vec::with_capacity(PER_KIND * 2);
        for kind in [Kind::Word, Kind::Sentence] {
            let pool = bank.of(kind);
            let mut picks: Vec<&'static Item> = pool.iter().collect();
            rng.shuffle(&mut picks);
            for item in picks.into_iter().take(PER_KIND) {
                questions.push(Self::question(kind, item, pool, &mut rng));
            }
        }
        Quiz { questions, current: 0 }
    }

    fn question(
        kind: Kind,
        item: &'static Item,
        pool: &'static [Item],
        rng: &mut Rng,
    ) -> Question {
        let mut others: Vec<&'static Item> = pool.iter().filter(|o| o.th != item.th).collect();
        rng.shuffle(&mut others);
        // Stable sort: same group first, still random inside each half.
        others.sort_by_key(|o| o.group != item.group);

        let mut choices = vec![item.th.as_str()];
        choices.extend(others.iter().take(CHOICES - 1).map(|o| o.th.as_str()));
        rng.shuffle(&mut choices);
        let correct = choices.iter().position(|c| *c == item.th).unwrap();
        Question { kind, item, choices, correct, picked: None }
    }

    pub fn view(&self) -> QuestionView {
        let q = &self.questions[self.current];
        QuestionView {
            number: self.current + 1,
            total: self.questions.len(),
            kind: q.kind,
            level: &q.item.level,
            jp: &q.item.jp,
            choices: q.choices.clone(),
        }
    }

    pub fn answer(&mut self, choice: usize) -> Result<Reveal, &'static str> {
        let last = self.current + 1 == self.questions.len();
        let q = &mut self.questions[self.current];
        if q.picked.is_some() {
            return Err("already answered");
        }
        if choice >= q.choices.len() {
            return Err("no such choice");
        }
        q.picked = Some(choice);
        let (is_correct, correct, item) = (choice == q.correct, q.correct, q.item);
        Ok(Reveal { is_correct, correct, score: self.score(None), last, item })
    }

    pub fn next(&mut self) -> Result<QuestionView, &'static str> {
        if self.questions[self.current].picked.is_none() {
            return Err("answer the question first");
        }
        if self.current + 1 == self.questions.len() {
            return Err("the round is finished");
        }
        self.current += 1;
        Ok(self.view())
    }

    fn score(&self, kind: Option<Kind>) -> usize {
        self.questions
            .iter()
            .filter(|q| kind.map_or(true, |k| q.kind == k) && q.picked == Some(q.correct))
            .count()
    }

    pub fn summary(&self) -> Result<Summary, &'static str> {
        if self.questions.iter().any(|q| q.picked.is_none()) {
            return Err("the round is not finished");
        }
        Ok(Summary {
            score: self.score(None),
            total: self.questions.len(),
            words: self.score(Some(Kind::Word)),
            sentences: self.score(Some(Kind::Sentence)),
            per_kind: PER_KIND,
            missed: self
                .questions
                .iter()
                .filter(|q| q.picked != Some(q.correct))
                .map(|q| q.item)
                .collect(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::bank;
    use std::collections::HashSet;

    #[test]
    fn rounds_are_well_formed() {
        for seed in 0..2000 {
            let quiz = Quiz::new(bank(), seed);
            assert_eq!(quiz.questions.len(), 10);
            let ids: HashSet<_> = quiz.questions.iter().map(|q| &q.item.id).collect();
            assert_eq!(ids.len(), 10);
            for (n, q) in quiz.questions.iter().enumerate() {
                assert_eq!(q.kind, if n < 5 { Kind::Word } else { Kind::Sentence });
                assert_eq!(q.choices.iter().collect::<HashSet<_>>().len(), CHOICES);
                assert_eq!(q.choices[q.correct], q.item.th);
            }
        }
    }

    #[test]
    fn correct_position_is_spread_evenly() {
        let mut seen = [0usize; CHOICES];
        for seed in 0..1000 {
            for q in Quiz::new(bank(), seed).questions {
                seen[q.correct] += 1;
            }
        }
        assert!(seen.iter().all(|n| (2200..2800).contains(n)), "{seen:?}");
    }

    #[test]
    fn scoring_and_order_rules() {
        let mut quiz = Quiz::new(bank(), 7);
        assert!(quiz.next().is_err());
        assert!(quiz.summary().is_err());
        for n in 0..10 {
            let right = quiz.questions[n].correct;
            // Miss the first word and the last two sentences.
            let miss = n == 0 || n >= 8;
            let pick = if miss { (right + 1) % CHOICES } else { right };
            assert!(quiz.answer(CHOICES).is_err());
            let r = quiz.answer(pick).unwrap();
            assert_eq!((r.is_correct, r.correct, r.last), (!miss, right, n == 9));
            assert!(quiz.answer(right).is_err(), "cannot answer twice");
            assert_eq!(quiz.next().is_ok(), n < 9);
        }
        let s = quiz.summary().unwrap();
        assert_eq!((s.score, s.words, s.sentences, s.missed.len()), (7, 4, 3, 3));
    }
}
