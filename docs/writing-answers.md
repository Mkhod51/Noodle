# Writing question text and answers

One file per question, in the **private** Noodle-assets repo: `<MODULE>/questions/<question id>.md`.

```
# Question

The full text of the question.

# Answer

The worked answer.
```

Those are the only two headings. Label parts **(a)**, **(b)**. Maths is LaTeX between `$...$`, or `$$...$$` on lines of its own, using commands [KaTeX supports](https://katex.org/docs/supported). Money is written `\$5`.

## The question

The Copy button copies this part, so it has to make sense pasted anywhere.

- Copy the printed wording exactly, with every part the crop shows. Don't correct or shorten it.
- Describe a figure in brackets with every number and label: `[Figure: ...]`.
- If it relies on something that isn't in the crop, such as a table or a theorem, add it: `[Context: ...]`.

## The answer

- **No official answer:** solve it in full. Show each step, name the rule used, prefer the method the lectures teach, and put each part's result in bold. The app labels it "Written by Claude".
- **Official answer:** the app already shows it. Leave the `# Answer` part out if it explains itself, and otherwise add the missing reasoning.
- **If you disagree with an official answer**, check the lecture notes' own definitions first. Only when certain, start with `**Differs from the official answer:**` and say what and why. For a harmless typo, write one line starting `**Slip in the official answer:**`.
- If a question is ambiguous or impossible as printed, say so and state the reading you took.
- **Don't write answers to graded coursework before its deadline.** Add those questions once it has passed.

## Getting them right

One agent solves and a different one checks. For a whole module, split the questions into batches of about 15 and give each batch to a subagent, if the student is happy for you to use them.

1. **Solvers** write the files from the crops, and check every number with Python: exact fractions, sympy or a simulation.
2. **Checkers** get batches they didn't write. They compare the text with the crop word for word, work the answer out before reading it, then fix what is wrong.
3. Look at every disagreement with an official answer yourself.
4. Run `npm run check`.
