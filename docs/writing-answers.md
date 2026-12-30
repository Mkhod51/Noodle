# Writing question text, answers and quizzes

One file per question, in the modules folder, never in this repo: `<MODULE>/questions/<question id>.md`.

```
# Question

The full text of the question.

# Official answer

The official answer, typed out. Only when the question has one.

# Answer

The worked answer, or what to add to the official one.
```

Use no other headings. Label parts **(a)**, **(b)**. Maths is LaTeX between `$...$`, or `$$...$$` on lines of its own, using commands [KaTeX supports](https://katex.org/docs/supported). Money is written `\$5`.

## The question

The copy buttons copy this part, so it has to make sense pasted anywhere.

- Copy the printed wording exactly, with every part the crop shows. Don't correct or shorten it.
- Describe a figure in brackets with every number and label: `[Figure: ...]`.
- If it relies on something that isn't in the crop, such as a table or a theorem, add it: `[Context: ...]`.

## The answer

- **No official answer:** solve it in full. Show each step, name the rule used, prefer the method the lectures teach, and put each part's result in bold. Never say in the file who or what wrote it.
- **Official answer:** the app shows it as a picture. Type it out under `# Official answer`, because that is what gets copied. Copy it faithfully, describe trees and graphs in words, and note a misprint in brackets: `[The printed 0.8 should be 0.5.]`. Leave the `# Answer` part out if it explains itself, and otherwise add the missing reasoning there.
- **If you disagree with an official answer**, check the lecture notes' own definitions first. Only when certain, start with `**Differs from the official answer:**` and say what and why. For a harmless typo, write one line starting `**Slip in the official answer:**`.
- If a question is ambiguous or impossible as printed, say so and state the reading you took.
- **Don't write answers to graded coursework before its deadline.** Add those questions once it has passed.

## Getting them right

One agent solves and a different one checks. For a whole module, split the questions into batches of about 15 and give each batch to a subagent, if the student is happy for you to use them.

1. **Solvers** write the files from the crops, and check every number with Python: exact fractions, sympy or a simulation.
2. **Checkers** get batches they didn't write. They compare the text with the crop word for word, work the answer out before reading it, then fix what is wrong.
3. Look at every disagreement with an official answer yourself.
4. Run `npm run check`.

## Quizzes

Every subtopic with pages to read has three multiple choice questions in `<MODULE>/quiz/<subtopic id>.md`, also in the modules folder. They check that the idea was understood, so ask about meaning, conditions, common mistakes and small calculations, not about wording.

```
? What is $2 + 3$?
+ $5$
- $6$
- $1$
- $23$
= Counting on three from two gives five. $6$ comes from multiplying.
```

- `?` is the question, `+` the right choice, `-` a wrong one and `=` the reason. Longer text carries on over the next lines, and a blank line separates questions.
- Exactly one choice is right, out of three to five. The app mixes them.
- Each wrong choice should be a mistake someone could really make. Don't use "all of the above", and don't let the right choice stand out by its length.
- Use only what that subtopic's notes and textbook pages teach, in their notation.
- Check them the way answers are checked: hide the marks, answer every question again, and compare.
