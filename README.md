# Noodle

A Mac app for working through my modules. Every subtopic opens its notes, textbook pages and questions side by side, with nothing opening in Preview.

## Install

Paste this into Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/Mkhod51/Noodle/main/scripts/install.sh | bash
```

It puts Noodle in Applications, downloads the course files and opens the app. Run the same line again to update. It needs an Apple silicon Mac.

The course files are in a separate private repo, [Noodle-assets](https://github.com/Mkhod51/Noodle-assets), so the Mac has to be signed in to a GitHub account that can see it. If it isn't:

```bash
brew install gh && gh auth login && gh auth setup-git
```

## What it does

- **Main menu**: each module with its progress and the days left until its exam.
- **Module page**: every topic and subtopic, with ticks, a confidence rating from 1 to 4, and the textbook, past papers, problem sets and notes.
- **Study**: two sides with a divider you can drag. Each side has tabs for Notes, Textbook and Questions, and **+** opens any other file. Questions are cut straight from the papers. If a subtopic has none, it says so.
- **Settings**: exam dates, colour theme, dark or white pages, and the course files.

Exam dates start as **15 May 2027, which is a placeholder**. Set the real ones in Settings or on a module's page.

Progress is saved in `~/Library/Application Support/Noodle/progress.json`. Updating the app doesn't touch it.

## Add a module

A module is one JSON file in `modules/` and a folder of PDFs in Noodle-assets. The app needs no code changes. See [Adding a module](docs/adding-a-module.md).

## Work on it

```bash
git clone https://github.com/Mkhod51/Noodle.git
cd Noodle
npm install
npx install-electron
npm start
```

| Command | What it does |
| --- | --- |
| `npm start` | Runs the app |
| `npm test` | Runs the tests |
| `npm run check` | Checks that every module file is right and every page it points to exists |
| `npm run dist` | Builds `dist/Noodle-mac.zip` |

```
app/main/     files, saving, menus (Electron)
app/js/       the screens
app/styles/   colours and layout
modules/      one file per module
scripts/      install, build, check
```
