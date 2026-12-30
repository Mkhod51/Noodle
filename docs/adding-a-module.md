# Adding a module

Most modules are added in the app, with **Add a module**. This page is for writing one in an editor instead. A module is one folder in the modules folder, with a `module.json` in it. The app needs no changes.

**The quick way:** open Claude Code in this folder and type `/add-module CS258 ~/Degree/Year2/CS258`. It follows the steps below.

## 1. Copy in the PDFs

Copy the module's PDFs into the modules folder, in a folder named after the module. Leave out submissions, marks and anything personal.

```bash
cd "$HOME/Library/Application Support/Noodle/assets"
mkdir CS258
```

```
CS258/Textbook.pdf
CS258/Lecture Notes/Week 1.pdf
CS258/Problem Sets/ps1.pdf
CS258/Past Papers/Summer 2026.pdf
CS258/questions/          made in step 5
CS258/quiz/               made in step 6
```

## 2. Start the module file

```bash
npm run new-module -- CS258 "Database Systems"
```

This makes `CS258/module.json` in the modules folder and lists its PDFs, one group per folder. Tidy the names, because the student sees them. Put the groups in this order: Textbook, Past papers, Problem sets, Lecture notes, then anything else.

## 3. Write the topics

Read all the notes first, then split the module the way its lectures do. A subtopic is one sitting: roughly 2 to 8 pages of notes with one clear goal. CS275 has 18 topics with about 6 subtopics each.

- `goal` is one sentence saying what the student can do afterwards. The app doesn't show it.
- A topic may have a `note`, shown under its name, and a question a `hint`, shown under its picture.
- `notes` and `textbook` are page ranges, counted from the PDF's first page as 1. A textbook's printed numbers are usually different.
- Mark extra material `"optional": true`. It is left out of the progress percentage.

## 4. Cut out the questions

Go through every problem set, quiz, exercise sheet and past paper, and file each question under the subtopic it tests most. Textbook exercises count too. If a subtopic has none, leave `"questions": []` and the app says so. Never invent questions.

```bash
npm run page -- "CS258/Problem Sets/ps1.pdf" 2
npm run page -- "CS258/Problem Sets/ps1.pdf" 2 60,120,540,260
```

The first saves a picture of the page with a ruler and prints each line of text with its position. The second shows exactly what a `rect` will cut out. **Look at every crop**: the whole question must be in it, with its figure, and nothing from its neighbours. A question that runs over a page has two entries in `question`.

If there is an official solution, add its crop as `answer`.

## 5. Write the text and answers

Each question needs `CS258/questions/<question id>.md` in the modules folder, for the copy buttons and the Answer drop-down. See [Writing answers](writing-answers.md).

## 6. Write the quizzes

Each subtopic with notes or textbook pages needs `CS258/quiz/<subtopic id>.md` in the modules folder, with three multiple choice questions. The format is in [Writing answers](writing-answers.md#quizzes).

## 7. Check it

```bash
npm run check
npm test
npm start
```

`npm run check` finds missing files, wrong pages, repeated topic and subtopic ids (not question ids, so check those yourself), questions without text or an answer, missing quizzes, and maths that won't display. Then open the module and click through a few subtopics.

## 8. Save it

If you keep your modules folder in a git repo, commit it there and make sure that repo is private. Nothing from a course may go in this one.

## Lectures

If the module has recordings, see [Add lectures to a module](recipes.md#add-lectures-to-a-module). Nothing about them goes in this repo.

## The module file

```json
{
  "id": "cs258",
  "code": "CS258",
  "name": "Database Systems",
  "exam": { "date": "2027-05-15", "placeholder": true },
  "topics": [
    {
      "id": "t01",
      "name": "The relational model",
      "subtopics": [
        {
          "id": "t01-01",
          "name": "Keys",
          "goal": "Tell candidate, primary and foreign keys apart.",
          "notes": [{ "file": "CS258/Lecture Notes/Week 1.pdf", "pages": [3, 6] }],
          "textbook": [],
          "questions": [
            {
              "id": "P1.2",
              "source": "Problem set 1, question 2",
              "question": [{ "file": "CS258/Problem Sets/ps1.pdf", "page": 1, "rect": [60, 120, 540, 260] }],
              "answer": [{ "file": "CS258/Problem Sets/ps1-solutions.pdf", "page": 1, "rect": [60, 120, 540, 400] }]
            }
          ]
        }
      ]
    }
  ],
  "files": [
    { "name": "Textbook", "files": [{ "name": "Database System Concepts", "file": "CS258/Textbook.pdf", "contents": [6, 13], "index": [566, 572], "offset": 22 }] }
  ]
}
```

- `rect` and `box` are left, top, right, bottom, in points from the page's top left corner. A4 is 595 by 842.
- `box` is optional on notes and textbook ranges, and trims the white margins.
- `answer` is only for official answers.
- `contents`, `index` and `offset` are optional on any file and make its page numbers clickable. The first two are PDF page ranges. `offset` is the PDF page minus the printed page.
- Question ids only use letters, digits, dots and dashes, because they are also file names. Never change an `id` later: ticks are saved against it.
