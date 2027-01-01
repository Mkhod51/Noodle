<div align="center">

<img src="build/icon.png" width="112" alt="Noodle's icon">

# Noodle

**A Mac app for studying your own university modules.**<br>
Notes, questions and quizzes side by side, and a noodle that grows as you learn.

[![Tests](https://github.com/Mkhod51/Noodle/actions/workflows/test.yml/badge.svg)](https://github.com/Mkhod51/Noodle/actions/workflows/test.yml)
[![Licence: GPL-3.0](https://img.shields.io/badge/licence-GPL--3.0-ffca20)](LICENSE)
![macOS, Apple silicon](https://img.shields.io/badge/macOS-Apple%20silicon-312e27)

[Install](#install) · [What it does](#what-it-does) · [Guide](docs/guide.md) · [How it's built](docs/architecture.md)

<img src="docs/media/tour.webp" width="100%" alt="Opening a subtopic, checking an answer, passing a quiz question and marking it done, which makes the noodle longer">

<sub><a href="docs/media/tour.mp4">Full-quality video</a>. Every module shown here is made up.</sub>

</div>

You give Noodle the files you download from your university's site. It sorts them into topics, and each one opens with everything you need to study it in one window. Your files stay on your Mac, and Noodle comes with no course material of its own.

## What it does

### Everything for a topic, in one place

Notes and textbook pages on one side, questions on the other. Answers fold out under each question, and you can label one **Shaky** so it comes back later. **Continue** on the main menu returns you to exactly where you stopped.

<img src="docs/media/module.webp" width="100%" alt="A module's page, with its topics, progress, confidence ratings and the days left until the exam">

### Quick quizzes

A few questions on each subtopic, to check you understood it. Pick a choice to see whether it's right, and why.

<img src="docs/media/quiz.webp" width="100%" alt="Answering two quiz questions, one wrong and one right">

### A study assistant that doesn't give it away

Type your working, say it, or scan it with your iPhone. The assistant already knows the question and its answer, so it can check what you did or give you a hint. It runs free on your Mac, offline, or with your own Gemini, OpenAI or Claude key.

<img src="docs/media/ask.webp" width="100%" alt="Working typed under a question, with buttons to check it or ask for a hint">

### Add any module

Drop in a folder, or let Noodle find what you've just downloaded. It works out which files are notes, problem sheets, solutions and past papers, and makes a topic of each lecture. Scan pages of a printed textbook with your iPhone and they work like any other file.

<img src="docs/media/add-a-module.webp" width="100%" alt="Adding a module from files in Downloads">

You can study from there without any AI. If you want the topics split up, questions filed under them, and answers and quizzes written, Claude, ChatGPT or any AI chat can do that with [Noodle's instructions](app/setup/guide.md). That sends your files to that company, so check your university allows it. The free model can do it too, on your Mac, but it's slower and makes more mistakes. This part is new, so check anything that looks wrong.

### 15 themes

<img src="docs/media/themes.webp" width="100%" alt="Switching between colour themes, each spreading out from where it was pressed">

**Also in there:** lecture recordings from Echo360 with the assistant beside them, a question of the day, exam countdowns, pins, and a grid of the days you studied. The [guide](docs/guide.md) covers everything.

## Install

You need a Mac with Apple silicon. Paste this into Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/Mkhod51/Noodle/main/scripts/install.sh | bash
```

It puts Noodle in Applications and opens it. Run it again to update. Your modules and progress are never touched.

Then press **Add a module**. The [guide](docs/guide.md#add-a-module) walks through each way to get your files.

## Privacy

- Your modules and progress are kept in a folder on your Mac. There is no account.
- With the free model, nothing you write leaves your Mac.
- If you use your own API key, what you ask goes to that company, and only when you press a button.
- Lecture recordings are streamed, never saved, and never sent to an AI company.

## Run it from source

```bash
git clone https://github.com/Mkhod51/Noodle.git
cd Noodle
npm install
npx install-electron
npm run demo
```

`npm run demo` opens Noodle with the made-up modules from the videos above. It's plain JavaScript in Electron, with no framework and no build step.

| Command | What it does |
| --- | --- |
| `npm start` | Runs the app with your own modules and progress |
| `npm test` | Runs the tests |
| `npm run check` | Checks every module: its files, pages, question text, answers and quizzes |
| `npm run new-module -- CS258 "Database Systems"` | Starts a module by hand, without the app |
| `npm run page -- "CS258/ps1.pdf" 2` | Shows a PDF page with a ruler, for cutting out questions |
| `npm run lectures -- CS258 table.md` | Adds a module's lecture recordings |
| `npm run dist` | Builds `dist/Noodle-mac.zip`, on a Mac |

```
app/        the app: screens, styles, and Electron's side in app/main
build/      icons
docs/       the guide, how it's built, and how to write modules by hand
native/     Swift helpers for speech and scanning
scripts/    install, build, demo, and module tools
test/       tests
```

Start with [the documentation](docs/README.md). To report a bug or suggest something, see [Contributing](.github/CONTRIBUTING.md).

## Licence and credits

Noodle is free software under the [GNU General Public License, version 3](LICENSE). It isn't made by or connected to Anthropic, OpenAI or any university.

The free model runs on [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT licence, included in the app). The model is Qwen3.5-4B by the Qwen team (Apache 2.0), in the GGUF files made by [Unsloth](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF). Setting up a module with it also uses [Qwen3-Embedding-0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF) (Apache 2.0).
