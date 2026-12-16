# Adding a module

1. Put the module's PDFs in the private Noodle-assets repo, in a folder named after it, such as `CS258/`.
2. Create `modules/cs258.json`, laid out as below.
3. Add `"cs258"` to `modules/index.json`. The main menu follows that order.
4. Run `npm run check`. It lists any missing file, wrong page or repeated id.

Never put PDFs in this repo, because it is public.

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
          "notes": [{ "file": "CS258/notes/01.pdf", "pages": [3, 6] }],
          "textbook": [],
          "questions": [
            {
              "id": "ps1-2",
              "source": "Problem set 1, question 2",
              "question": [{ "file": "CS258/ps1.pdf", "page": 1, "rect": [60, 120, 540, 260] }],
              "answer": [{ "file": "CS258/ps1-solutions.pdf", "page": 1, "rect": [60, 120, 540, 400] }]
            }
          ]
        }
      ]
    }
  ],
  "files": [
    { "name": "Problem sets", "files": [{ "name": "Problem set 1", "file": "CS258/ps1.pdf" }] }
  ]
}
```

- `file` is a path inside Noodle-assets.
- `pages` is the first and last page, counting the PDF's first page as 1. A textbook's printed page numbers are usually different.
- `box` is optional on notes and textbook pages. It trims the white margins, in the same units as `rect`.
- `rect` is the part of the page to show: left, top, right, bottom, in points from the top left corner. A4 is 595 by 842. A question that runs over two pages has two entries.
- `answer` is optional. Without it there is no Show answer button.
- `questions: []` shows the "no questions" message.
- `optional: true` on a subtopic leaves it out of the progress percentage.
- Don't change an `id` once you have ticked things, because progress is saved against it.
