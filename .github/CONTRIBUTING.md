# Contributing

Bug reports and ideas are welcome as [issues](https://github.com/Mkhod51/Noodle/issues). For a bug, say what you pressed, what happened, and your macOS and Noodle versions.

**Please open an issue before writing code.** Noodle's owner wants to stay able to change its licence, so a pull request can only be merged once you have both agreed how your code may be used.

**Never include course material**: no PDFs, screenshots of notes, question text, answers, or lecture titles, links or transcripts. That covers issues, tests and commit messages. For a screenshot, run `npm run demo`, which opens Noodle with made-up modules.

## Running it

```bash
npm install
npx install-electron
npm run demo
```

`npm start` opens it with your own modules and progress. Set `NOODLE_DATA` to a spare folder first, or it uses the same progress as your installed app.

Before sending a change, run `npm test`. [Architecture](../docs/architecture.md) explains how the parts fit, and [Recipes](../docs/recipes.md) has short how-tos.
