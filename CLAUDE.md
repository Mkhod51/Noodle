# Noodle: context for agents

A Mac study app for one student. Each subtopic opens its notes, textbook pages and questions side by side, with a study assistant to ask about them. Plain JavaScript in Electron, no framework, no build step.

## Two repos

| Repo | Holds | Visibility |
| --- | --- | --- |
| `Noodle` (this one) | The app, and `modules/*.json`, which only point at files and pages | **Public** |
| `Noodle-assets` | PDFs, the text and answers of every question, and the quizzes | **Private** |

**Never put course material in this repo**: no PDFs, screenshots, question text, quizzes or answers, including in tests, docs and commit messages. `assets/` is ignored by git.

On the Mac, Noodle-assets is at `~/Library/Application Support/Noodle/assets`. The app and the scripts both read it from there. `NOODLE_ASSETS=/some/folder` points them somewhere else.

## What the student wants

- Dark, muted, quiet screens, with small satisfying animations. Nothing childish or crowded.
- Everything opens inside the app, never in Preview.
- Questions appear under their subtopic as pictures cut from the real papers, named only by where they come from ("Problem set 3, question 3"). Never invent titles.
- One AI feature: the study assistant, under a question or under or beside a page, and only when asked. It never opens by itself, every formula in a reply gets a line of its own, and it never gives an answer away when asked for a hint or a check. The copy buttons stay, for pasting elsewhere.
- The main menu stays calm: modules first, then plain lists. The activity grid shows only what was really ticked, never guesses.
- Skipped means put off on purpose: never suggested, still counted as left to do.
- Things that open also close smoothly, and nothing on screen jumps or replays when it hasn't changed. Use `reveal` in widgets.js and `leave` in dom.js.
- Answers we wrote are labelled as ours. Official ones come first.

## Common jobs

- **Add a module**: follow [docs/adding-a-module.md](docs/adding-a-module.md), or run the `add-module` skill. No app code changes.
- **Write or fix answers and quizzes**: follow [docs/writing-answers.md](docs/writing-answers.md).
- **Change the app**: see the map below, then run `npm test` and `npm run check`.
- **Release**: `npm run dist` on a Mac makes `dist/Noodle-mac.zip`. Ask the student before publishing a release.

## Map

```
app/main.cjs, app/main/   window, saving, course files, menu bar
app/js/main.js            moves between screens
app/js/views/             one file per screen; panels.js is the main menu's panels, documents.js draws notes, questions and whole files
app/js/pdf.js             draws PDF pages and crops
app/js/book.js            finds the page numbers to link on contents and index pages
app/js/course.js          loads the text files kept with the course files
app/js/questions.js       a question's text and answers, and what the copy buttons copy; markdown.js displays them
app/js/tutor.js           what the assistant is told: instructions, the question or page, the conversation
app/js/chat.js            keeps each conversation; views/ask.js shows it
app/main/dictation.cjs    starts the Mac's own dictation
app/main/gemini.cjs       talks to Gemini and keeps the student's key
app/js/quiz.js            reads a subtopic's quiz; views/quiz.js shows it
app/js/progress.js        ticks, skips, questions done, confidence, exam dates
app/js/activity.js        what was ticked on each day, for the grid on the main menu
app/js/refs.js            saved pointers to a subtopic or file, used by recent and pins
app/js/suggest.js         what to revisit, the question of the day, exam pace
app/js/places.js          tabs, scroll and open answers for each subtopic, and what Continue opens
modules/                  index.json is the order on the main menu, then one file per module
scripts/                  new-module, page, check-modules, build-mac, install
```

## Rules

- Never change an existing `id` in `modules/`. Progress is saved against them.
- Never overwrite, rename or delete the student's own files. `progress.json` is theirs.
- The Gemini key belongs to the student. It lives encrypted in `gemini-key` beside `progress.json`, never in code, logs, commits or the page.
- To try the assistant without a key, point `NOODLE_GEMINI` at a stand-in server. The built app ignores it.
- Pure logic goes in its own file with a test. Commit in small steps.
