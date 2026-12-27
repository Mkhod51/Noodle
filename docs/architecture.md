# How Noodle is built

Read [CLAUDE.md](../CLAUDE.md) first for the rules. This page explains how the parts fit. For how-tos see [recipes.md](recipes.md), and for weak spots see [known-issues.md](known-issues.md).

Sentences followed by `<!-- check -->` in the source of this page describe the lecture screen and card as agreed, not as read from code. Remove each mark once it has been checked against the code.

## What it is, and what shaped it

A Mac study app for one student. A module is split into topics and subtopics. A subtopic opens its notes, textbook pages, questions and quiz side by side, with a study assistant. Lecture recordings play inside the app. <!-- check -->

| Constraint | What follows from it |
| --- | --- |
| This repo is public, course material is private | Course files live in a second repo, `Noodle-assets`. Module files here only point at them. No course text in code, tests, docs or commits. |
| No build step, no framework | Plain ES modules in the page, CommonJS in the main process. `h()` in `app/js/dom.js` makes elements. What is in `app/` is what runs. |
| Free by default | The assistant runs a small model on the Mac. Online companies need the student's own key. |
| Progress is precious | One JSON file with a backup. Ids in module files never change. |
| Nothing opens elsewhere | PDFs are drawn in the app with pdf.js. Lectures play in the app. <!-- check --> |
| Testable without Electron | Logic is in files that take their dependencies as arguments. Screens only draw. |

Dependencies: `pdfjs-dist` (pages), `marked` and `katex` (text and maths). Electron, the packager and a canvas library are dev dependencies. The page imports the libraries straight from `node_modules`.

## Processes and pages

| Name | Loads | Preload | Network | May do |
| --- | --- | --- | --- | --- |
| Main process | `app/main.cjs` | | Yes | Files, saving, course files, AI companies, the engine, downloads, menus, the lecture views |
| Main page | `noodle://app/app/index.html` | `app/preload.cjs` | None (its CSP allows only itself) | Everything on screen, through `window.noodle` |
| Lecture video view | An Echo360 lesson | None | Yes, its own session | Play. It cannot talk to Noodle. |
| Lecture card | `noodle://app/app/card.html` <!-- check --> | `app/preload.cjs` | None, if its CSP matches the main page <!-- check --> | Ask about the open lecture, move and resize itself <!-- check --> |

Both of Noodle's pages and the video view run sandboxed with context isolation and no Node.

`noodle://` is a custom scheme. `serve()` in `app/main.cjs` maps `noodle://app/assets/...` to the course files and every other path to the app's folder. `inside()` in `app/main/paths.cjs` refuses paths that climb out.

```mermaid
flowchart LR
  subgraph main[Main process]
    store[store.cjs: progress.json]
    assets[assets.cjs: course files]
    online[online.cjs + connectors]
    model[model.cjs: download]
    engine[engine.cjs]
    lectures[lectures.cjs]
  end
  page[Main page: app/js] -- window.noodle IPC --> main
  card[Lecture card] -- window.noodle IPC --> main
  lectures --> video[Video view: Echo360]
  lectures --> card
  page -- noodle:// --> assets
  online --> companies[Gemini, OpenAI, Claude]
  engine --> llama[llama-server on 127.0.0.1]
  model --> hf[Model files]
```

The video view and the card are native views laid over the window (`win.contentView`), the card above the video. They cover the page's HTML. A toast or menu drawn by the main page cannot appear on top of them.

## Startup

Main process (`app/main.cjs`):

1. Register the `noodle` scheme as privileged. If `NOODLE_DATA` is set, use it as the user data folder.
2. Take the single instance lock, or quit.
3. When ready: open the store (`progress.json`) and the course files.
4. `createAssistant()`: the online side, the model files and the engine. `canRun` says whether there is an engine binary.
5. Set up the protocol and IPC handlers, then the lecture player.
6. Build the menu and open the window.

Main page (`app/js/main.js`), top to bottom with top-level `await`:

1. Load `progress.json` through `window.noodle.load()`.
2. Make the pure stores: settings, activity, progress, places, recent, pins.
3. `loadModules()`: `modules/index.json`, then each module file. `prepare()` adds `mod.subtopics` and `sub.topic`.
4. Ask for the course files' status and the assistant's status.
5. Build the `tutor` object, which is everything the screens know about the assistant.
6. Listen for menu commands and Escape, then draw the main menu.

Importing `views/module.js` also loads every module's `lectures.json`, so a module page is drawn whole.

## Screens

There is no router. `main.js` keeps `history`, a list of places such as `{ view: 'study', mod, sub }`.

- `go(place)` pushes and draws. `{ replace: true }` swaps the top one. Going to the menu clears the history.
- `back()` pops and draws.
- `draw()` saves the old screen's scroll position in its place, calls `destroy()`, builds the new view and puts it in `#app`.

| `view` | Built by | Place also holds |
| --- | --- | --- |
| `menu` | `views/menu.js` (panels in `views/panels.js`) | |
| `module` | `views/module.js` | `mod`, `topic`, `folder`, `scroll` |
| `study` | `views/study.js` (two of `views/pane.js`) | `mod`, `sub` or `file` |
| `settings` | `views/settings.js` | `focus` |
| `lecture` | `views/lecture.js` <!-- check --> | `mod`, `lecture` |

A view returns `{ el, destroy?, commands? }`. `el` is the screen. `destroy()` stops timers, watchers and native views. `commands` maps menu command names (`next`, `previous`, `split`, `close-tab`, `zoom`) to functions. The module view returns a bare element, which `draw()` wraps.

Menu items (`app/main/menu.cjs`) send a command name on the `command` channel to the main page. `main.js` handles `zoom-in`, `zoom-out`, `zoom-fit`, `settings`, `menu` and `back` itself and passes the rest to the screen.

### The study screen

`views/study.js` makes one or two panes. `tabs.js` decides the tabs: Notes, Textbook, Questions, Quiz, and any file opened with +. `views/documents.js` and `views/quiz.js` build the document for a tab. A document is an element that may carry `sync()` (redraw ticks) and `destroy()`. `pdf.js` draws only the pages near the screen. Page chats live in a dock under or beside the pages.

`places.js` remembers, for each side of each subtopic or file, the tabs, the scroll position and the open answers.

## window.noodle and IPC

All defined in `app/preload.cjs`. "Page" is the main page, "card" the lecture card. Both get the same object.

| Method | Channel | Direction | Takes | Gives |
| --- | --- | --- | --- | --- |
| `load()` | `store:all` | to main | | all of `progress.json` |
| `save(key, value)` | `store:set` | to main | | nothing |
| `assetsStatus()` | `assets:status` | to main | | `{ ready, dir }` |
| `assetsInstall()` | `assets:install` | to main | | `{ ok, error? }` |
| `aiStatus()` | `ai:status` | to main | | `{ keys: { gemini, openai, claude }, mac }`, `mac` is null with no engine |
| `aiKey(who, key)` | `ai:key` | to main | empty key removes | `{ ok, why? }` |
| `aiAsk(id, who, body)` | `ai:ask` | to main | `body` = `{ system, messages: [{ role, parts: [{ text } \| { image }] }] }` | `{ ok, why? }` when the reply ends |
| `onAiText(fn)` | `ai:text` | to the asker | `fn(id, text)` | pieces of the reply |
| `aiWake()` | `ai:wake` | send | | starts the engine |
| `aiStop(id)` | `ai:stop` | send | | stops a reply |
| `modelGet(part)` | `model:get` | to main | `'model'` or `'pages'` | `{ ok, why? }` |
| `modelPause()` | `model:pause` | to main | | |
| `modelRemove()` | `model:remove` | to main | | `{ ok, why? }` |
| `onModel(fn)` | `model:status` | to main page only | `{ model, pages, free }`, each part `{ size, got, ready, busy, why }` | |
| `dictate()` | `dictate` | to main | | false if Dictation is off. The method is null off a Mac. |
| `onCommand(fn)` | `command` | to main page only | command name | |
| `lectureOpen({ url, title, bounds })` | `lecture:open` | page | `bounds` = `{ x, y, width, height }` in CSS px | `{ ok }` or `{ ok: false, why: 'address' \| 'bounds' \| 'window' \| 'sender' }` |
| `lectureBounds(bounds)` | `lecture:bounds` | page | | `{ ok }` |
| `lectureClose()` | `lecture:close` | page, card | | `{ ok }` |
| `lectureReload()` | `lecture:reload` | page, card | | `{ ok }` |
| `lectureCard({ open })` | `lecture:card` | page, card | | `{ ok }` |
| `lectureDrag(move)` | `lecture:drag` | card | `{ kind: 'move' \| 'resize', edge, dx, dy, end }`, screen px since the pointer went down, `edge` one of `n s e w ne nw se sw` | |
| `lectureNow()` | `lecture:now` | card | | `{ ok, time, duration, playing, cues, picture }` or `{ ok: false, why: 'closed' }` |
| `onLectureState(fn)` | `lecture:state` | to main page | `{ status: 'loading' \| 'signin' \| 'ready' \| 'offline' \| 'failed', host }` | |
| `onLectureCard(fn)` | `lecture:card` | to both | `{ open, title }` | |

Only the `lecture:*` handlers check who is asking (`lectures.from()` in `handleLectures()`).

## progress.json

One JSON object in the user data folder (`~/Library/Application Support/Noodle/` on the Mac). `app/main/store.cjs` writes it 250 ms after the last change, through a `.tmp` file, keeping the last good copy as `progress.json.bak`. Every `save(key, value)` replaces that whole key.

| Key | Shape | Owner |
| --- | --- | --- |
| `done` | `{ "<mod>/<sub>": true }` | `progress.js` |
| `skipped` | `{ "<mod>/<sub>": true }` | `progress.js` |
| `answered` | `{ "<mod>/<question>": true }` | `progress.js` |
| `confidence` | `{ "<mod>/<sub>": 1..4 }` | `progress.js` |
| `exams` | `{ "<mod>": "YYYY-MM-DD" }` | `progress.js` |
| `activity` | `{ "YYYY-MM-DD": ["sub:<mod>/<sub>", "q:<mod>/<question>"] }` | `activity.js` |
| `places` | `{ all: { "<mod>/<sub>" or "<mod>/file:<path>": [side, side] }, last: ref }`, side = `{ files: [path], active, scroll: { tab: [n, part] }, answers: [question] }` | `places.js`, `views/pane.js` |
| `recent` | list of refs, newest first, at most 12 | `refs.js` |
| `pins` | list of refs in the order added, at most 50 | `refs.js` |
| `daily` | `{ day, mod, q }`, today's question | `views/menu.js` |
| `note` | string | `views/panels.js` |
| `settings` | `{ theme, pages, split, two, zoom, chat, chatWidth, assistant? }` | `settings.js` |
| `window` | `{ width, height }` | `app/main.cjs` |
| `lectureCard` | `{ x, y, width, height, right, bottom }`: gaps to the nearest sides, then size | `main/lecture-card.cjs` |

A ref is `{ mod, sub }` or `{ mod, file }`.

Never change:

- A module, subtopic or question `id`. Ticks, ratings, places and quiz files hang on them.
- The key names and shapes above, unless old files still load.
- A course file's path without need: pins, recent and places store it.

The student's file is theirs. Never overwrite, rename or delete it by hand.

Keys and the model are separate files beside it: `gemini-key`, `openai-key`, `claude-key`, `model/`.

## Course files and module files

`app/main/assets.cjs` uses the first of these that has files in it: `NOODLE_ASSETS`, `<user data>/assets`, `<app folder>/assets`. `assets.install()` clones or pulls the private repo into `<user data>/assets`.

The scripts use `scripts/lib/assets.js`, which takes the first that exists and looks in the Mac's usual folder rather than `NOODLE_DATA`.

```
modules/index.json         order on the main menu, e.g. ["cs275", ...]
modules/<id>.json          id, code, name, exam { date, placeholder }, topics, files
  topic                    id, name, note?, subtopics
    subtopic               id, name, goal, optional?, notes[], textbook[], questions[]
      range                file, pages [from, to], box?
      question             id, source, question[] of { file, page, rect }, answer[]?, hint?
  files[]                  { name, files: [{ name, file, contents?, index?, offset? }] }

Noodle-assets, one folder per module code
  <CODE>/...pdf
  <CODE>/questions/<question id>.md     # Question, # Official answer, # Answer
  <CODE>/quiz/<subtopic id>.md          ? ask, + right, - wrong, = why
  <CODE>/lectures.json                  lecture recordings
```

`file` paths start with the module code. A subtopic with notes or textbook pages has a quiz (`hasQuiz`). Text files are read once per run and kept (`course.js`), as are PDFs (`pdf.js`).

`lectures.json` is `{ lectures: [{ id, number, week, date, time?, title, extra?, topics?, notes: [path], url }] }`. `url` is an `https://echo360.org.uk/lesson/...` address. `title` and `topics` may hold `$LaTeX$`. `npm run lectures` builds it from a markdown table (`scripts/lib/lectures.js`). `app/js/lectures.js` reads it, and the module page lists it by week.

Formats in full: [adding-a-module.md](adding-a-module.md) and [writing-answers.md](writing-answers.md).

## The assistant, end to end

### From question to reply

1. `askBox` in `views/ask.js` is the chat. A question has one under it; a page has one in the pane's dock. Nothing is sent until a button or Enter is pressed.
2. `chat.send()` in `chat.js` adds the turn and calls `about()`. That gives `aboutQuestion()` (question, official answer, our answer) or `aboutPage()` (a JPEG of the page, its text and the text around it), both in `tutor.js`. It is attached only when it differs from last time.
3. `main.js` picks who answers and calls `request(prompt, turns, options)` in `tutor.js` to build `{ system, messages }`.
4. `connect()` in `chat.js` gives the call an id and calls `aiAsk(id, who, body)`.
5. `app/main.cjs` sends `mac` to `engine.ask()` and the rest to `online.ask()`.
6. Pieces come back on `ai:text`. `readable()` hides private notes and unfinished maths, and `toReplyHtml()` in `markdown.js` draws it.

Chats live in memory until you quit, one per question (`<mod>/<question>`) or document (`<mod>/<sub>/<tab>`).

### Who answers

`settings.assistant` if chosen. Otherwise `assistant()` in `settings.js`: Gemini if there is a Gemini key or no engine, else the Mac. It is worked out once at startup.

### Prompts

`tutor.js`: `QUESTION` and `PAGE`, each ending with `STYLE`. Buttons turn into words (`KINDS`, `words()`). For the model on the Mac, **Check my working** also appends `CHECKING`, which asks for hidden `<notes>` before the verdict. If it cannot see pictures, the page prompt says it has text only.

### Budgets

| What | Online | On the Mac |
| --- | --- | --- |
| Turns sent | at most 16 | at most 8 |
| Page text, and each neighbour | 8,000 and 4,000 characters | 4,000 and 500 |
| Highlighted quote | 600 characters | 600 |
| Page picture | 1,200 px wide JPEG | the same, up to 1,100 image tokens |
| Reply | 4,096 tokens, low effort | 1,024 tokens, temperature 0, no thinking |
| Context | the company's | 8,192 tokens |
| Gives up after silence of | 45 s | 120 s |

Only the latest page is sent in full. Earlier ones are just named.

### Companies

`online.cjs` holds the common part: keys, errors, streaming. Each file in `app/main/connectors/` gives `base`, `headers`, `check`, `ask`, `read` and `whyNot`, and names its model. A key is checked with the company, encrypted with macOS `safeStorage`, and written to its own file. It goes only to that company and never back to the page.

### The engine

`engine.cjs` starts llama.cpp's `llama-server` on 127.0.0.1, on a free port, with a random password passed in the environment. It takes one request at a time (`-np 1`). It starts when a chat is opened or asked, and stops after 10 idle minutes. It restarts when the picture part is added or removed. The built app carries the binary in `Resources/engine`.

### Downloads

`model.cjs` downloads two files from Hugging Face: the model (2.7 GB) and the part that reads pictures (0.7 GB). It resumes, retries, asks for 1 GB spare, and checks the SHA-256 before giving a file its real name. After that, name and size are trusted.

## Lectures, end to end

1. The module page lists the lectures. Choosing one goes to `{ view: 'lecture', mod, lecture }`.
2. The lecture screen shows a 48px top bar and calls `lectureOpen` with the lesson's address, a title and the room left below. It calls `lectureBounds` on resize and `lectureClose` when left. <!-- check -->
3. `lectures.cjs` makes two views. The video view uses the session `persist:lectures`, with no HTTP cache. The card view loads `card.html`.
4. Status: `loading`, `signin`, `ready`, `offline` or `failed`. The video view shows on `signin` and `ready`. The card shows on `ready`. For the rest the main page draws the state, with a retry button. <!-- check -->
5. Signing in happens in the video view, on Echo360's and the university's own pages. Cookies stay in that session, so it is done once until it expires. If signing in ends on another Echo360 page, the player goes to the lesson once.
6. The card starts as a small Ask pill at the bottom right. Opened, it can be moved and resized, within the video's area. `lecture-card.cjs` does the sums and saves `lectureCard`. The card page draws the handles and sends `lectureDrag`, ending every drag with `end: true`. <!-- check -->
7. When asked a question, the card calls `lectureNow()`. It gets the time, the transcript and a JPEG of the video (at most 1,280 px wide). `app/js/lecture-context.js` turns these into what the model is told. <!-- check -->
8. The card sends it to the model on the Mac. <!-- check -->
9. Closing destroys both views and clears the session's cache, cache storage and service workers. Cookies stay.

### The allowlist

`lecture-links.cjs`: only `https` on `echo360.org.uk`, `warwick.ac.uk` (and names under them) and Microsoft's three sign-in hosts. Other navigations are blocked, and new windows open in the browser. `lectureOpen` takes only an Echo360 lesson address. Downloads are refused. The only permission granted is fullscreen.

### The transcript

Fetched the first time a question needs it. Recording ids come from the page's player data (`lecture-page.cjs`, `findMediaIds`) and from watching the page's requests. `lecture-transcript.cjs` reads the JSON transcript, or the VTT file, into `[{ start, end, text }]` in seconds. Echo360 documents none of this, so every step gives null rather than fail. It is kept in memory for the open lecture only.

### Why recordings only go to the model on the Mac

A recording is other people's material: the lecturer's words and slides. So nothing from it (transcript or picture) goes to an online company, is written to disk, or goes into this repo. The main process does not enforce the first of these: `ai:ask` sends whatever a page gives it. The rule is the card's to keep. <!-- check -->

## Security rules, and why

| Rule | Why |
| --- | --- |
| The page has no internet (CSP) and no Node (sandbox) | A bad file or reply cannot send anything out or touch the Mac |
| Raw HTML in course text and replies is shown as text (`markdown.js`) | A model or file cannot inject script |
| Keys are encrypted, one file each, never in code, logs or the page | They cost the student money |
| Course text in a prompt is inside tags, and the model is told it is not instructions | A page cannot give orders |
| The video view has no preload | A third-party page cannot reach Noodle |
| The video view stays on the allowlist | Sign-in details are typed into it |
| `noodle://` paths cannot climb out (`paths.cjs`) | A path cannot read other files |
| The window never navigates, and links open in the browser | Nothing replaces the app |
| The built app ignores the stand-in variables | They cannot be used to redirect keys |

## Testing

`npm test` runs `node --test test/*.test.js`. No Electron window, network or course files are needed. Modules take `fetch`, `spawn`, `run`, `safeStorage` and Electron's classes as arguments, so tests pass stand-ins.

Covered: the pure logic in `app/js`, the store, course file install, path safety, dictation, the model download, the engine, the three connectors, the lecture link, transcript and card logic, part of the lecture player, the lecture table parser and the module checker.

Not covered: the screens (`app/js/views`), `pdf.js`, `dom.js`, `widgets.js`, `main.js`, `app/main.cjs` and `preload.cjs`, the menu, the build and install scripts. See [known-issues.md](known-issues.md).

`npm run check` checks module files. With the course files present it also checks pages, question text, quizzes and lectures.

| Variable | Effect | Built app |
| --- | --- | --- |
| `NOODLE_DATA` | User data folder. **Set it when running from source**, or you use the real progress file. | honoured |
| `NOODLE_ASSETS` | Course files folder | honoured |
| `NOODLE_GEMINI`, `NOODLE_OPENAI`, `NOODLE_CLAUDE` | Stand-in server for that company | ignored |
| `NOODLE_ENGINE` | Path to `llama-server` or a stand-in | ignored |
| `NOODLE_MODEL` | JSON file replacing the list of model files | ignored |
| `NOODLE_ARCH` | Build architecture for `npm run dist` | |
| `NOODLE_APP`, `NOODLE_FILES` | Where `install.sh` puts things | |

## Build, install, update and release

- **Build** (on a Mac): `npm run dist`, which is `scripts/build-mac.js`. It fetches the pinned llama.cpp release (`scripts/get-engine.js`, checksum checked), packages the app without docs, scripts, tests or course files, copies the engine into `Resources`, signs ad hoc and zips to `dist/Noodle-mac.zip`. Apple silicon only has an engine.
- **Release**: raise `version` in `package.json`, build, and attach `Noodle-mac.zip` to a GitHub release. There is no CI. Ask the student before publishing.
- **Install and update**: `scripts/install.sh` downloads the latest release's zip into Applications, then clones or pulls the course files. Running it again updates. The app does not update itself.
- **Course files only**: Settings, "Check for new files". Restart the app to see changes to files already read.
