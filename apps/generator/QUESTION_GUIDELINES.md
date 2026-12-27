# Question Creation Guidelines

Guidelines for generating and editing trivia questions. These generally should be followed, but deviation is acceptable when a question reads more clearly or less revealingly without them.

## 1. Multiple Choice for Specific Numbers

Prefer multiple choice format when asking about a specific numerical value:
- Years ("In what year did X happen?")
- Distances, heights, speeds
- Scientific constants or measurements
- Durations (how long, how many years)
- Counts (how many, total number)

**Format:** Embed options directly in the question text. The `answerText` field contains the correct answer only.

**Example:**
```
questionText: "In what year was the original Game Boy released? A) 1985, B) 1989, C) 1992, D) 1996"
answerText: "1989 (B)"
```

**Exceptions — do NOT use multiple choice when:**
- The options would make the answer obvious (e.g., "Is the speed of light closer to A) 300,000 km/s, B) 30 km/s?" — too easy to eliminate)
- There aren't 3–4 plausible wrong answers to offer (don't pad with implausible options)
- The question is conceptual and a specific number isn't the key fact being tested
- The answer is meant to be computed directly (e.g., a straightforward mental-math or right-triangle problem where choices make it trivial)

## 2. Light Puns as Difficulty Aids

For especially difficult questions, it is acceptable to lightly pun in the question text as a hint toward the answer.

**Purpose:** Gives players a chance at particularly obscure facts; rewards wordplay thinking.

**Guideline:** Keep puns subtle — the question should still work without catching the pun. Don't pun on easy questions where it would make them trivial.

**Example:**
```
questionText: "This Japanese game console's name was a bit of a 'switch' from Nintendo's previous handheld strategy."
answerText: "Nintendo Switch"
```

## 3. Question Anti-Patterns to Avoid

Review every pack against these anti-patterns before publishing:

1. **Answer leaked in the question** — Do not include the answer, its root word, or obvious giveaway words from the answer in `questionText`.
   - *Bad:* `"What is the term for the formal process by which one country takes control of another territory, as when the U.S. annexed Texas?"` → `"Annexation"`
   - *Bad:* `"What is the term for the maximum heart rate a person should reach during intense exercise?"` → `"Maximum heart rate"`
   - *Fix:* Rephrase without the root word (e.g., *"incorporated Texas in 1845"*), or ask for a different fact.

2. **Hard-to-infer numbers without multiple choice** — Do not ask open-ended questions whose answers are arbitrary numbers, dates, measurements, or ranges that a player cannot reasonably deduce (e.g., exact stadium seating capacity, skiable acreage, or recommended warm-up duration). Either provide 4 plausible multiple-choice options or reframe the question conceptually.

3. **Unrelated, circular, or mismatched Q&A framing** — The answer must directly and naturally match what the question asks.
   - *Bad:* Asking `"What is the climax of a story ... also called?"` and answering `"The climax"`.
   - *Bad:* Asking `"What 1947 speech..."` and answering an invented title like `"The Truman Doctrine address"`.
   - *Bad:* Pairing a question with a loosely related or non-sequitur answer.

4. **Two-part compound questions** — Ask one clear thing per question rather than bundling two separate asks (`"What is X, and what are two warning signs of it?"`), which makes scoring ambiguous if a player gets only half right.
   - *Note:* Single conceptual prompts—such as *"What is the difference between X and Y?"* comparisons and open-ended definitions (*"What is a metaphor?"*)—are completely fine and do not violate this rule.

5. **Duplicate or near-duplicate questions in the same pack** — Do not test the same fact, year, or concept twice in one pack (e.g., two separate questions whose answer is `1945` for the end of World War II), and avoid letting one question's phrasing give away the answer to another question in the pack.

6. **Misaligned difficulty** — Calibrate `easy`, `medium`, and `hard` to the pack's actual topic and target audience. Avoid tagging universally known facts (`The Euro`, `The Cold War`, `Pablo Picasso`) as `hard`, or putting multiple-choice options on a `hard` math question that make it trivial.

7. **Subjective, disputable, or "it depends" guideline numbers** — Avoid trivia questions whose answers vary across sources or require hedging in `answerText` (e.g., `"About 2 liters — though needs vary with activity level and climate"`). Either attribute a specific authoritative standard or ask a concrete, indisputable fact instead.

## Retroactive Application

These guidelines can be applied during the `pnpm review` workflow when editing existing draft questions:
- Edit `questionText` to add multiple choice options where appropriate
- Edit `answerText` to include the correct option letter (e.g., "1989 (B)")
- Revise phrasing to add a subtle pun for very hard questions
- Rewrite or replace questions that hit any of the anti-patterns above

No schema changes are required — all formats fit within the existing `questionText`/`answerText` string fields.
