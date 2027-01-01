# Recipes

Short how-tos. Background is in [architecture.md](architecture.md). Finish each with `npm test` and `npm run check`, and try it in the app with `NOODLE_DATA` set to a spare folder.

## Add a screen

1. `app/js/views/<name>.js`: export a function that takes the `common` object from `draw()` and returns `{ el, destroy, commands }`. Build with `h()` from `../dom.js`. A view that returns `commands` needs a `zoom` entry, or ⌘= on it throws (see known issues). Give the root the class `screen`, and use a `header.topbar.drag` with a Back button, as `views/settings.js` does.
2. `app/js/main.js`: import it and add a branch in `draw()`. An unknown `view` falls through to the main menu.
3. Open it with `go({ view: '<name>', ... })`.
4. New CSS: a file in `app/styles/`, linked in `app/index.html` (and `app/card.html` if the card uses it). Use the colour variables from `themes.css`.
5. A menu shortcut: add an `item()` in `app/main/menu.cjs`, then handle the name in `command()` in `main.js` or in the view's `commands`.

## Add an IPC call

1. `app/preload.cjs`: add the method. Use `invoke` for an answer, `send` for none.
2. `app/main.cjs`: add `ipcMain.handle` or `ipcMain.on`. Put the real work in a file in `app/main/` that takes its dependencies as arguments.
3. Validate the arguments there. The lecture card shares the preload, so if only one page should call it, check the sender with `lectures.from()`, as `handleLectures()` does. A `lecture:*` message goes there, with its list of senders. Never give the main page a way to get lecture material.
4. Events to the pages: `win.webContents.send` reaches only the main page, and `lectures.toCard()` only the card. To answer whoever asked, use `e.sender` and check `isDestroyed()`.
5. Add a test in `test/` for the file in `app/main/`.
6. Add the row to the table in `architecture.md`.

## Add a setting

1. `app/js/settings.js`: add the default to `DEFAULTS`. If only some values make sense, check them in `createSettings`.
2. If CSS needs it, set it on the root in `apply()`, as `theme` and `pages` are.
3. `app/js/views/settings.js`: add a section in `settingsView`. `choice()` makes a row of options.
4. Read it with `settings.get(name)`. `settings.set(name, value)` saves. The card reads settings once when it loads and saves nothing.
5. `test/settings.test.js`.

## Add a tab kind

1. `app/js/tabs.js`: add it in `subtopicTabs()`. Say in `test/tabs.test.js` when it appears.
2. Write the document builder in `app/js/views/`. It returns an element with class `doc`, with `sync()` if ticks can change it and `destroy()` if it holds anything.
3. `app/js/views/pane.js`: add a branch in `draw()`. Without one the kind falls to `pagesDoc`.
4. In `pane.js`, add your blocks to the selector in `boxes()` so the scroll position is remembered.
5. If it shows pages that can be asked about, add the kind to `pages` in `drawDock()`.

## Add a theme

1. `app/styles/themes.css`: copy a `[data-theme='...']` block and set every variable.
2. `app/js/settings.js`: add `{ id, name, shade }` to `THEMES`, where `shade` is its `--bg`. Its picture in Settings follows by itself, and `npm test` checks that it can be read.
3. A light theme also needs `light: true`. That puts `data-tone="light"` on the page, which the styles use.

The lecture video and the window behind it use a fixed dark colour (`DARK` in `main/lectures.cjs`, `backgroundColor` in `main.cjs`).

## Add an assistant prompt

For example, a new quick button.

1. `app/js/tutor.js`: add the label to `KINDS` and the words sent to `words()`. For a new kind of subject, add the instructions to `PROMPTS` and `SMALL`, and an `about...()` function that returns `{ id, parts, label?, small? }`.
2. `app/js/views/ask.js`: add it to `quick` in `TEXT`. A button that needs typed text must be listed in the check inside `send()`.
3. `test/tutor.test.js`.
4. A button on the lecture card: add it to `TEXT.lecture.quick`, `KINDS` and `words()`. If it needs a different stretch of transcript, handle the kind in `chooseWords()` in `lecture-context.js`, with a test. The lecture instructions are `LECTURE`.
5. The model on the Mac is small. Try any change on real examples, right and wrong, before shipping.

## Add an AI company

1. `app/main/connectors/<id>.cjs`: export `base`, `headers(key)`, `check`, `ask({ system, messages })` giving `{ path, body }`, `read(event)` giving `{ text, end }`, `whyNot(status, text)` and, if needed, `usable`.
2. `app/main/online.cjs`: add it to `CONNECTORS`. The stream must be `data:` lines of JSON (`events.cjs`).
3. `app/main/asking.cjs`: add the id to `COMPANIES`. `app/main.cjs`: add a `bases` entry reading `env.NOODLE_<ID>`.
4. `app/js/settings.js`: add to `ASSISTANTS`.
5. `app/js/tutor.js`: add to `NAMES`, `MAKER` and `BILLING`.
6. `app/js/views/settings.js`: add to `COMPANIES` and to `panes` in `assistantSection()`.
7. `test/online.test.js`, and the company lists in `README.md`, `docs/guide.md` and `.claude/CLAUDE.md`.

The page's CSP needs no change: the main process makes the request. The lecture card never uses a company.

## Add lectures to a module

1. Make a markdown table of the recordings outside this repo. It needs a title column and a video column with a link to each `https://echo360.org.uk/lesson/...` page, plus `#`, week and date columns. Columns are found by their headings (`HEADINGS` in `scripts/lib/lectures.js`). Rows with no link are left out.
2. `npm run lectures -- <CODE> path/to/table.md`. It writes `<CODE>/lectures.json` in the course files. If the file exists it lists the differences and stops; add `--replace` to overwrite.
3. `npm run check`.
4. Commit in Noodle-assets. Nothing about the lectures goes in this repo.

No app change is needed. The module page shows **Lectures** when the file has any.

## Run without a Mac

Tests need no display:

```bash
npm test
```

The app runs on Linux with a virtual screen. Unset `NODE_OPTIONS`, and keep data away from anything real:

```bash
npm install && npx install-electron
NOODLE_DATA=$(mktemp -d) NOODLE_ASSETS=/path/to/made-up/files \
  env -u NODE_OPTIONS xvfb-run -a node_modules/electron/dist/electron --no-sandbox .
```

Without modules the app shows a welcome with **Add a module**. Made-up files are enough: a `<CODE>/lectures.json`, `<CODE>/questions/<id>.md` and PDFs at the paths a module names.

**The model on the Mac**, stood in for:

- `NOODLE_ENGINE`: any executable that reads `--port` from its arguments, answers `GET /health` with 200 and `POST /v1/chat/completions` with `data:` lines in the OpenAI chat format. For setting up a module it also needs `POST /v1/embeddings`.
- `NOODLE_MODEL`: a JSON file like `{ "model": { "name": "m.gguf", "size": 1, "sha256": "-", "url": "http://127.0.0.1:1/" }, "pages": { "name": "p.gguf", "size": 1, "sha256": "-", "url": "http://127.0.0.1:1/" } }`.
- Put one-byte files `m.gguf` and `p.gguf` in `$NOODLE_DATA/model/`. A file of the right name and size counts as downloaded.

**Lectures**: the player needs the real Echo360 and a sign-in. Without them you see the loading, offline or failed screen. Test the player with the stand-in Electron in `test/lectures-main.test.js`.

**The companies**: point `NOODLE_GEMINI`, `NOODLE_OPENAI` or `NOODLE_CLAUDE` at a local server. Saving a key needs the system's encryption. On Linux with no keyring it fails with `lock`, so test connectors in `test/online.test.js` there.

**The microphone**: point `NOODLE_LISTEN` at any executable that reads sound from stdin and prints `{"ready":true}` and then lines like `{"text":"hello","final":false}` until stdin closes, and start Electron with `--use-fake-device-for-media-stream`.

**The scanner**: point `NOODLE_SCAN` at any executable that takes `phone`, `photo` or `read`. The first two print `{"phone":"name"}` and `{"page":"<JPEG in base64>"}` lines or `{"error":"nophone"}`. `read` takes a picture on stdin and prints `{"lines":[…]}`, and `test/pages/read.json` has real ones for the two made-up pages beside it. On a Mac, `node scripts/build-scan.js` makes the real one, in `build/scan`.

Not available off a Mac: real speech recognition, `npm run dist`'s signing and zip, and `install.sh`.
