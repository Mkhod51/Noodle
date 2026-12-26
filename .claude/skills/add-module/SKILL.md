---
name: add-module
description: Add a university module to Noodle from a folder of PDFs, with subtopics, questions, answers and quizzes. Use when asked to add or set up a module.
---

The student gives a module code, and usually a folder of PDFs, such as `CS258 ~/Degree/Year2/CS258`.

1. Read `CLAUDE.md`, `docs/adding-a-module.md` and `docs/writing-answers.md`.
2. Follow `docs/adding-a-module.md` from start to finish. Copy files, never move them.
3. Before committing to Noodle-assets, confirm it is still private: `gh api repos/Mkhod51/Noodle-assets --jq .private`.
4. Finish only when `npm run check` and `npm test` pass and you have opened the module in the app.
5. Report the number of subtopics, questions and quizzes, any subtopic without questions, and any answer you are not certain of.
