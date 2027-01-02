# How Noodle is built

Read [CLAUDE.md](../.claude/CLAUDE.md) first for the rules. This page explains how the parts fit. For how-tos see [recipes.md](recipes.md), and for weak spots see [known-issues.md](known-issues.md).

## What it is, and what shaped it

A Mac study app any student can fill with their own modules. A module is split into topics and subtopics. A subtopic opens its notes, textbook pages, questions and quiz side by side, with a study assistant. Lecture recordings play inside the app.

| Constraint | What follows from it |
| --- | --- |
| The app is public, course material is not | The app holds no modules. Each is a folder on the student's Mac. No course text in code, tests, docs or commits. |
| Any module must work with no code change | Everything about a module is in its folder. Setting one up is the same work whichever AI does it. |
| No build step, no framework | Plain ES modules in the page, CommonJS in the main process. `h()` in `app/js/dom.js` makes elements. What is in `app/` is what runs. |
| Free by default | The assistant runs a small model on the Mac. Online companies need the student's own key. |
| Progress is precious | One JSON file with a backup. Ids in module files never change. |
| Nothing opens elsewhere | PDFs are drawn in the app with pdf.js. Lectures play in the app. |
| Testable without Electron | Logic is in files that take their dependencies as arguments. Screens only draw. |

Dependencies: `pdfjs-dist` (pages), `marked` and `katex` (text and maths). Electron, the packager and a canvas library are dev dependencies. The page imports the libraries straight from `node_modules`.

## Processes and pages

| Name | Loads | Preload | Network | May do |
| --- | --- | --- | --- | --- |
| Main process | `app/main.cjs` | | Yes | Files, saving, modules, AI companies, the ChatGPT sign-in, the Claude socket, the engine, downloads, menus, the lecture views |
| Main page | `noodle://app/app/index.html` | `app/preload.cjs` | None (its CSP allows only itself) | Everything on screen, through `window.noodle` |
| Lecture video view | An Echo360 lesson | None | Yes, its own session | Play. It cannot talk to Noodle. |
| Lecture card | `noodle://app/app/card.html` (`app/js/card.js`) | `app/preload.cjs` | None (its CSP allows only itself) | Ask the model on the Mac about the open lecture, move and resize itself. It saves nothing. |

Both of Noodle's pages and the video view run sandboxed with context isolation and no Node.

`noodle://` is a custom scheme. `serve()` in `app/main.cjs` maps `noodle://app/assets/...` to the course files and every other path to the app's folder. `inside()` in `app/main/paths.cjs` refuses paths that climb out.

```mermaid
flowchart LR
  subgraph main[Main process]
    store[store.cjs: progress.json]
    assets[assets.cjs + library.cjs: modules]
    chatgpt[chatgpt.cjs]
    claude[claude.cjs: private socket]
    online[online.cjs + connectors]
    model[model.cjs: download]
    asking[asking.cjs]
    engine[engine.cjs]
    lectures[lectures.cjs]
  end
  page[Main page: app/js] -- window.noodle IPC --> main
  card[Lecture card] -- window.noodle IPC --> main
  lectures --> video[Video view: Echo360]
  lectures --> card
  page -- noodle:// --> assets
  page -- setup --> chatgpt
  chatgpt --> plan[OpenAI, on the student's plan]
  app2[Claude app] --> addon[addon/server.cjs] --> claude --> page
  asking --> online
  asking --> engine
  online --> companies[Gemini, OpenAI, Claude]
  engine --> llama[llama-server on 127.0.0.1]
  model --> hf[Model files]
```

The video view and the card are native views laid over the window (`win.contentView`), the card above the video. They cover the page's HTML. A toast or menu drawn by the main page cannot appear on top of them.

## Startup

Main process (`app/main.cjs`):

1. Register the `noodle` scheme as privileged. If `NOODLE_DATA` is set, use it as the user data folder.
2. Take the single instance lock, or quit.
3. When ready: open the store (`progress.json`) and find the modules folder. Start the Claude socket if the student turned it on.
4. `createAssistant()`: the online side, the model files and the engine. `canRun` says whether there is an engine binary.
5. Set up the protocol and IPC handlers (`asking.cjs` for questions), then the lecture player.
6. Build the menu and open the window.

`app/js/start.js` loads `main.js`, and shows a message with **Try again** if that fails.

Main page (`app/js/main.js`), top to bottom with top-level `await`:

1. Load `progress.json` through `window.noodle.load()`.
2. Make the pure stores: settings, activity, progress, places, recent, pins.
3. `loadModules()`: every `module.json` in the modules folder. `prepare()` adds `mod.subtopics` and `sub.topic`. The list is filled in place, and `reload()` fills it again after a change.
4. Ask for the assistant's status, and make the setup service.
5. Build the `tutor` object, which is everything the screens know about the assistant. `model.js` follows the free model's parts and downloads for it.
6. Listen for menu commands and Escape, then draw the main menu.

`readAllLectures()` also loads every module's `lectures.json`, so a module page is drawn whole.

## Screens

There is no router. `main.js` keeps `history`, a list of places such as `{ view: 'study', mod, sub }`.

- `go(place)` pushes and draws. `{ replace: true }` swaps the top one. Going to the menu clears the history.
- `back()` pops and draws.
- `draw()` saves the old screen's scroll position in its place, calls `destroy()`, builds the new view and puts it in `#app`.

| `view` | Built by | Place also holds |
| --- | --- | --- |
| `menu` | `views/menu.js` (panels in `views/panels.js`) | |
| `module` | `views/module.js` | `mod`, `topic`, `folder`, `scroll` |
| `study` | `views/study.js` (two of `views/pane.js`) | `mod`, `sub` or `file`, and `question` to open at one, used once |
| `exam` | `views/exam.js` | `mod`, `step` (`choose`, `ready`, `sitting`, `working`, `result`), `result` |
| `settings` | `views/settings.js` | `focus` |
| `lecture` | `views/lecture.js` | `mod`, `lecture` |
| `add` | `views/setup.js` | |
| `setup` | `views/setup.js` | `mod` |

A view returns `{ el, destroy?, commands? }`. The lecture view's `next` and `previous` move between lectures. `el` is the screen. `destroy()` stops timers, watchers and native views. `commands` maps menu command names (`next`, `previous`, `split`, `close-tab`, `zoom`) to functions. The module view returns a bare element, which `draw()` wraps.

Menu items (`app/main/menu.cjs`) send a command name on the `command` channel to the main page. `main.js` handles `zoom-in`, `zoom-out`, `zoom-fit`, `settings`, `menu`, `back`, `paper` (switches the page colours) and `assistant` (sent for the card's Settings button) itself and passes the rest to the screen.

### Moving between screens

`move()` in `main.js` wraps `draw()` in `transition()` from `motion.js`, which uses the browser's view transitions. An element named with `mark()` or `morph()` (title, noodle, percent) on both screens travels from one place to the other. Each name may be on one element per screen. Lectures skip this, because the player is a view over the page. With motion off, `draw()` runs at once.

A noodle remembers how far it had got when it was last on screen, so it only grows by what is new.

### The study screen

`views/study.js` makes one or two panes. `tabs.js` decides the tabs: Notes, Textbook, Questions, Quiz, and any file opened with +. `views/documents.js` and `views/quiz.js` build the document for a tab. A document is an element that may carry `sync()` (redraw ticks) and `destroy()`. `pdf.js` draws only the pages near the screen. Page chats live in a dock under or beside the pages.

`places.js` remembers, for each side of each subtopic or file, the tabs, the scroll position and the open answers.

## window.noodle and IPC

All defined in `app/preload.cjs`. "Page" is the main page, "card" the lecture card. Both get the same object, and the main process decides what each may do.

| Method | Channel | Direction | Takes | Gives |
| --- | --- | --- | --- | --- |
| `load()` | `store:all` | to main | | all of `progress.json` |
| `save(key, value)` | `store:set` | to main | ignored from the card | nothing |
| `modules.list()` | `module:list` | page | | `{ modules, broken, dir, git }` |
| `modules.add({ code, name })` | `module:add` | page | | `{ ok, code, id }` or `{ ok: false, why: 'code' \| 'taken' }` |
| `modules.read(code)`, `text(code, file)`, `write(code, { mod, setup, texts })` | `module:*` | page | | `{ mod, setup }`, text, `{ ok }` |
| `modules.bring(code, paths)` | `module:bring` | page | files, folders or zips | `{ ok, added: [{ file, from }], same, skipped }` |
| `modules.scanned(code, name, pictures)` | `module:scanned` | page | JPEGs in base64, one a page | the same as `bring`, for the PDF made of them |
| `modules.reading(code, file)`, `keepReading(code, file, pages, markdown)` | `module:*` | page | a PDF's path; what its scanned pages say | `{ pages }` or null; `{ ok }` |
| `modules.arrived(since)` | `module:arrived` | page | time in ms | `{ ok, files: [{ name, path, when, folder }] }`, new in Downloads |
| `modules.remove(code)`, `update()`, `show(file)`, `choose()` | `module:*` | page | | to the Bin; git pull; show in Finder; a file picker |
| `chatgpt.status()`, `in()`, `cancel()`, `out()`, `models()`, `ask(body)`, `stop()` | `chatgpt:*` | page | | `{ on, email }`, `{ ok, why? }`, `{ ok, models }`, `{ ok, text }` |
| `mac.ask(body)`, `embed(texts)`, `stop()`, `awake(what)` | `mac:*` | page | `body` as for `aiAsk`, and `schema?`, `most?`, `seed?`, `letters?`; `what` is `'setup'`, `'checks'` or null | `{ ok, why?, text, letters? }`, `{ ok, vectors }` |
| `claude.status()`, `turn(on)`, `install()`, `open(text)` | `claude:*` | page | | `{ on, app }`, `{ ok }` |
| `onClaude(fn)` | `claude:ask`, `claude:answer` | to the page and back | `fn(tool, args)` | what Claude is told |
| `onChatgptLength(fn)` | `chatgpt:length` | to the page | `fn(length)`, characters of the reply so far | |
| `aiStatus()` | `ai:status` | to main | | `{ keys: { gemini, openai, claude }, mac }`, `mac` is null with no engine |
| `aiKey(who, key)` | `ai:key` | to main | empty key removes | `{ ok, why? }` |
| `aiAsk(id, who, body)` | `ai:ask` | to main | `body` = `{ system, messages: [{ role, parts: [{ text } \| { image }] }] }` | `{ ok, why? }` when the reply ends. `who` is `mac` or a company, and only the main page may name a company. |
| `onAiText(fn)` | `ai:text` | to the asker | `fn(id, text)` | pieces of the reply |
| `aiWake()` | `ai:wake` | send | | starts the engine |
| `aiStop(id)` | `ai:stop` | send | | stops a reply |
| `modelGet(part)` | `model:get` | to main | `'model'`, `'pages'` or `'match'` | `{ ok, why? }` |
| `modelPause()` | `model:pause` | to main | | |
| `modelRemove()` | `model:remove` | to main | | `{ ok, why? }` |
| `onModel(fn)` | `model:status` | to the page and the card | `{ model, pages, match, free }`, each part `{ size, got, ready, busy, why }` | |
| `listenStart(hints)` | `listen:start` | to main | words the course uses, at most 100, for the speech helper to expect. Asks for the microphone the first time | `{ ok }` or `{ ok: false, why: 'mic' \| 'nolisten' \| 'stopped' }` |
| `listenSound(samples)` | `listen:sound` | send | `Int16Array`, 16 kHz mono | |
| `listenStop()` | `listen:stop` | send | | the last words still arrive |
| `onListen(fn)` | `listen:event` | to whoever is listening | `{ ready: true }` once the helper can hear, `{ text, final }`, then once `{ end: true, why }` | |
| `listenAllow()` | `listen:allow` | send | | opens System Settings at the microphone |
| `scanPhone()` | `scan:phone` | page | opens the scanner on the iPhone | `{ ok }` or `{ ok: false, why: 'noscan' }` |
| `scanPhoto(bytes)` | `scan:photo` | page | `Uint8Array`, a photo macOS can open | `{ ok, picture }`, a JPEG in base64, or `{ ok: false, why: 'noscan' \| 'unreadable' \| 'other' }` |
| `scanRead(bytes)` | `scan:read` | page | `Uint8Array`, a picture of a printed page | `{ ok, lines: [{ text, at: [left, top, right, bottom], tall, drop }] }` in parts of the page, or `{ ok: false, why }` as above |
| `scanStop()` | `scan:stop` | send | | gives up on the iPhone |
| `onScan(fn)` | `scan:event` | to the page | `{ phone }`, `{ picture }` for each page, then once `{ end: true, why }` | |
| `onStep(fn)` | `module:step` | to the page | `{ done, total }`, as files are added | |
| `onCommand(fn)` | `command` | to the main page only | command name | |
| `lectureOpen({ url, title, bounds, about })` | `lecture:open` | page | `bounds` = `{ x, y, width, height }` in CSS px; `about` = `{ name, module, title, topics }` | `{ ok }` or `{ ok: false, why: 'address' \| 'bounds' \| 'window' \| 'sender' }` |
| `lectureBounds(bounds)` | `lecture:bounds` | page | | `{ ok }` |
| `lectureClose()` | `lecture:close` | page, card | | `{ ok }` |
| `lectureHide()` | `lecture:hide` | page | | pauses and hides the lecture until it is opened again |
| `lectureReload()` | `lecture:reload` | page, card | | `{ ok }` |
| `lectureCard({ open })` | `lecture:card` | page, card | | `{ ok }` |
| `lectureDrag(move)` | `lecture:drag` | card | `{ kind: 'move' \| 'resize', edge, dx, dy, end }`, screen px since the pointer went down, `edge` one of `n s e w ne nw se sw` | |
| `lectureNow()` | `lecture:now` | card | | `{ ok, time, duration, playing, cues, picture }` or `{ ok: false, why: 'closed' }` |
| `lectureAbout()` | `lecture:about` | card | | `{ ok, about, open, chat }`, or `{ ok: false }` with no lecture open. `chat` = `{ turns, draft }` or null |
| `lectureKeep(chat)` | `lecture:keep` | card | `{ turns: [{ role, kind, text, label, cut, who }], draft }` | `{ ok }` |
| `lectureSettings()` | `lecture:settings` | card | | nothing; the main page opens Settings |
| `onLectureState(fn)` | `lecture:state` | to main page | `{ status: 'loading' \| 'signin' \| 'ready' \| 'offline' \| 'failed', host }` | |
| `onLectureCard(fn)` | `lecture:card` | to both | `{ open, title }` | |

`lectures.from()` tells the page from the card. It is used by the `lecture:*` handlers (`handleLectures()`), by `asking.cjs` and by `store:set`. A refused `lecture:*` call gives `{ ok: false, why: 'sender' }`. The other handlers answer either page.

## progress.json

One JSON object in the user data folder (`~/Library/Application Support/Noodle/` on the Mac). `app/main/store.cjs` writes it 250 ms after the last change, through a `.tmp` file, keeping the last good copy as `progress.json.bak`. A save that fails, such as on a full disk, is said once and tried again every 5 seconds. Every `save(key, value)` replaces that whole key.

| Key | Shape | Owner |
| --- | --- | --- |
| `done` | `{ "<mod>/<sub>": true }` | `progress.js` |
| `skipped` | `{ "<mod>/<sub>": true }` | `progress.js` |
| `answered` | `{ "<mod>/<question>": true }` | `progress.js` |
| `labels` | `{ "<mod>/<question>": "shaky" or "revisit" }` | `progress.js` |
| `confidence` | `{ "<mod>/<sub>": 1..4 }` | `progress.js` |
| `exams` | `{ "<mod>": "YYYY-MM-DD" }` | `progress.js` |
| `activity` | `{ "YYYY-MM-DD": ["sub:<mod>/<sub>", "q:<mod>/<question>"] }` | `activity.js` |
| `places` | `{ all: { "<mod>/<sub>" or "<mod>/file:<path>": [side, side] }, last: ref }`, side = `{ files: [path], active, scroll: { tab: [n, part] }, answers: [question] }` | `places.js`, `views/pane.js` |
| `recent` | list of refs, newest first, at most 12 | `refs.js` |
| `pins` | list of refs in the order added, at most 50 | `refs.js` |
| `daily` | `{ day, mod, q }`, today's question | `views/menu.js` |
| `plan` | `{ day, minutes, items: [{ mod, sub, q?, why, minutes, own?, part?, ticked? }], been }`. `own` items have a tick of their own, the rest follow the real ones. `been` is `{ "<mod>/<sub or question>": day }`, what was gone over lately | `plan.js`, `views/panels.js` |
| `exam` | `{ mod, file, name, minutes, used }`, the paper being sat, `used` in seconds, or null | `exam.js` |
| `results` | list of `{ id, mod, file, name, day, minutes, used, answer, marks: { "<question>": { of, tried, got?, why?, mine?, unsure? } } }`, newest first, at most 40 | `exam.js` |
| `note` | string | `views/panels.js` |
| `settings` | `{ theme, other, follow, accent, letters, backdrop, motion, sounds, activity, hidden, after, pages, split, two, zoom, chat, chatWidth, assistant? }` | `settings.js` |
| `onMac` | `{ code, paused }`: the module being set up on this Mac, and whether its checks are paused | `setup/service.js` |
| `pace` | `{ kind: [times, seconds] }`: how long this Mac takes over each kind of request | `setup/pace.js` |
| `checked` | `{ seen, wrong }`: quiz questions and answers looked at before they were checked, and those that turned out wrong | `checked.js` |
| `shade` | the theme's background colour, for the window before the page is drawn | `main.js` |
| `shelf` | which list the main menu shows | `views/menu.js` |
| `window` | `{ width, height }` | `app/main.cjs` |
| `lectureCard` | `{ x, y, width, height, right, bottom }`: gaps to the nearest sides, then size | `main/lectures.cjs`, `main/lecture-card.cjs` |

A ref is `{ mod, sub }` or `{ mod, file }`.

Never change:

- A module, subtopic or question `id`. Ticks, ratings, places and quiz files hang on them. A module that is taken away keeps its ticks, so `library.add()` never gives its `id` to a new one.
- The key names and shapes above, unless old files still load.
- A course file's path without need: pins, recent and places store it.

The student's file is theirs. Never overwrite, rename or delete it by hand.

Keys and the model are separate files beside it: `gemini-key`, `openai-key`, `claude-key`, `model/`.

## Modules on disk

`app/main/assets.cjs` uses the first of these that has files in it: `NOODLE_ASSETS`, `<user data>/assets`, `<app folder>/assets`. `app/main/library.cjs` reads and writes what is inside. It never overwrites or deletes a PDF, treats names that differ only by letter case as the same, and removes a module by moving its folder to the Bin.

The scripts use `scripts/lib/assets.js`, which takes the first that exists and looks in the Mac's usual folder rather than `NOODLE_DATA`.

```
assets/<CODE>/
  module.json              id, code, name, position?, exam { date, placeholder }, topics, files
    topic                  id, name, note?, basic?, subtopics
      subtopic             id, name, goal, optional?, notes[], textbook[], questions[], unchecked? (its quiz)
        range              file, pages [from, to], box?
        question           id, source, question[] of { file, page, rect }, answer[]?, hint?, number?, unanswered?, unchecked? (its answer)
    files[]                { name, files: [{ name, file, contents?, index?, offset? }] }
  setup.json               files { path: { kind, pages, scans?, read?, due?, of? } }, checks [{ where, text }], unsure? [{ id, choices }], examples? { subtopic id: [text] }
  files/*.pdf              what the student added (modules made by hand may keep theirs anywhere)
  reading/<file>.json, .md       what the scanned pages of that PDF say: with places for Noodle, as Markdown for anyone
  questions/<question id>.md     # Question, # Official answer, # Answer
  quiz/<subtopic id>.md          ? ask, + right, - wrong, = why
  lectures.json                  lecture recordings
```

`position` is the order on the main menu. A topic with `basic` stands in for a lecture file no AI has read yet. `module.json.bak` is the version before the last change.

`file` paths start with the module code. A subtopic with notes or textbook pages has a quiz (`hasQuiz`). Text files are read once per run and kept (`course.js`). An open PDF takes about 20 MB, so `pdf.js` closes the ones nothing is showing, apart from the last six.

`lectures.json` is `{ lectures: [{ id, number, week, date, time?, title, extra?, topics?, notes: [path], url }] }`. `url` is an `https://echo360.org.uk/lesson/...` address. `title` and `topics` may hold `$LaTeX$`. `npm run lectures` builds it from a markdown table (`scripts/lib/lectures.js`). `app/js/lectures.js` reads it, and the module page lists it by week.

Formats in full: [adding-a-module.md](adding-a-module.md) and [writing-answers.md](writing-answers.md).

## Setting up a module

0. The student says how they get the files (`GET` in `views/setup.js`). For downloads, `library.arrived()` lists new PDFs, zips and folders in Downloads, only after they press a button. An AI in their own browser gets `app/setup/fetching.md`; Noodle never opens the university's site or sees a sign-in.
1. `library.bring()` copies the files in, skipping any that are there already under another name (`there`), or `library.scanned()` makes a PDF of scanned pages (`main/paper.cjs`). `addFiles()` in `js/setup/steps.js` guesses each one's kind from its name (`kinds.js`) and makes a basic topic of each lecture file.
2. `nextStep()` works out the next part from what is saved: notes, then textbook, questions, solutions and missing answers. Nothing about a part is kept in memory, so setup can stop and carry on at any time, and with a different AI. New files only add parts.
3. `promptFor()` puts together that part's sections of `app/setup/guide.md`, the subtopics so far and the text of the pages, with every line of a sheet numbered (Q1, Q2) so an AI can point at lines instead of measuring.
4. `useReply()` checks the reply. It must carry the part's four letter code and reach END. Every page and every line that looks like a question must be used or skipped, ids must exist, maths must draw in KaTeX, and quizzes must have one right choice. Any problem means nothing is saved, and `fixPrompt()` words what to send back.
5. `crop.js` turns lines into rectangles, taking in any figure below them.

| Way | Who drives | Part size |
| --- | --- | --- |
| Copy and paste | The student | 24,000 characters |
| ChatGPT | `runner.js`: ask, save, send mistakes back up to three times | 60,000, with page pictures |
| This Mac | `mac/runner.js`: the free model, one small question at a time | a whole file |
| Claude | Claude, through five tools: `add_downloads`, `list_modules`, `next_part`, `save_part`, `look_at_page` (`js/setup/claude.js`) | 60,000, pictures on request |

**This Mac.** `js/setup/mac/` writes the same reply an AI would, but most of it is plain code, because the free model is small. It never sees `guide.md`.

- `../lines.js` turns a PDF's scraps of text into lines: two columns one after the other, questions in a grid read across, and the formulas of a page printed from a web browser put back in the gaps they left.
- `../formulas.js` puts formulas back together before that, by where their pieces are: matrices, cases, fractions, binomials, and the limits of sums and integrals each become one scrap in LaTeX. TeX's font for big signs has no letters in it, so a PDF says "X" for a sum. Its signs are known by their place in the font instead. Anything that isn't clearly one of these stays as it was.
- `course.js` tells a question of words from a sum, a proof or code, and on a sheet also one to tell about from one to work out (`telling()`), which can have no formula in it and still be a calculation. Such a question comes with the pages of its subtopic when it is answered, checked or explained, and one on a sheet or a paper also with the paragraphs elsewhere in the module that have its rarer words, because nobody can know what a source or a historian said without reading it. On a history quiz, every good question failed its check without the pages and passed with them. A year in an answer that is nowhere in those pages counts like a wrong sum: it is tried again, and the try without one is kept. Its answer is written as prose, without "the text says", which the student wouldn't understand. It also picks what a quiz is written from when a subtopic is long: a stretch each from its start, middle and end.
- `listings.js` puts the code a quiz question is about under it, as the student may not have the page open. Which listing is told by the names and numbers in the question, its answer and its reason. A question that points at code which can't be found is asked again.
- `../code.js` finds program code on a page, by its letters all being as wide as each other, and keeps its indents. Nobody types it out: it is taken out of a question or an answer first and put back after.
- `../fonts.js` says which fonts in a PDF are bold, and which are for program code.
- `reading.js` finds where each subtopic starts (headings in notes, where a short handout can have several subtopics to a page, and in slides, title slides, titles that change, where what the slides are about changes, going by the matching model, and before any of those the file's own bookmarks, which slides made with LaTeX have for each part), where each question starts and ends (the way of numbering that counts up over the most of the sheet, which may start again in each section or carry on from the sheet before), and which answer goes with which question. Problems under "Assessed problems" on a sheet that is otherwise for practice are left out, and the student is told.
- `matching.js` chooses a question's subtopic from several clues: how alike it is to the subtopic and to three made-up questions for it (the matching model), shared words, the free model's pick from the whole list, where the rest of the sheet went, and a second look at the best five. On 260 real questions from two modules it put 177 in the right subtopic and 224 in the right topic.
- When its chance is under 0.7 it asks. The question goes under the best guess and into `setup.json`'s `unsure`, and the setup page offers three subtopics. `choose()` moves it, and keeps its words in `examples` to help with the next sheet.
- `writing.js` holds every prompt.
- `games.js` answers questions about payoff tables: the value and mixed strategies of a zero-sum game, what is left once dominated moves go, or the equilibria where nobody mixes. The model only says which kind it is and copies the table, whose numbers have to be in the question in the same order. The rest is exact arithmetic, so these answers need no check. Anything else, such as a question in parts or a table of losses, is answered the ordinary way.
- `answering.js` gets one worked answer and asks again for any part that was left out. `leansOn()` in `writing.js` spots a question that needs an earlier one, such as "in the same network", and the earlier one goes along with it, now and when it is checked (`before` in `setup.json`). By then the earlier one has been checked itself, so what it came to goes along too.
- `reckon.js` is the model's calculator. It knows how to work something out but multiplies badly. Each sum in a worked answer, a check or a reason is worked out here too, units and angles included, unless it was in the question. At the first wrong one the right number goes in, and the model is asked to carry on from there (`start` in `engine.cjs`), so that what comes after uses it. On 520 answers written by people it found nothing wrong, and on 161 by the model it found three, all of them wrong.
- `finals.js` spots official answers that only say what each part comes to. The model works the question out without seeing them, and its working goes under the official answer only when it comes to the same numbers, so it needs no check.
- `sums.js` works out maths that is only numbers, and finds where the model said two different numbers are equal. It also tells when two formulas of chances, such as P(A|B)P(B) and P(B|A)P(A), are the same. Such an answer is tried again, and such a quiz question is turned away.
- `maker.js` puts a reply together, and `talk.js` keeps what the model has said until the part is saved, even if Noodle closes, so stopping loses little.

It works in two passes, so a module can be used early. `runner.js` does both:

1. **Setting up.** Every part, one after another, with the Mac kept awake. What the model wrote is marked `unchecked`, and shows as "Not checked yet".
2. **Checking**, in the background. `checks.js` has one entry in `CHECKS` for each kind of check, and adding a kind means adding an entry. A quiz question stays only if three fresh tries, with the right choice hidden and the choices in a different order each time, all pick that choice and no other, and `quizFault()` sees nothing wrong with it. Its explanation is then written again from the question, the right answer and the working that passed, because the first one often says something false about the other choices. Questions that go are written again, so a quiz can end with fewer than three. A worked answer is tried again until two tries come to the same: with the nearest part of the notes beside it, then without, then with up to some minutes of thinking first (`think`). When none agree it goes in the module's `checks`. A question that asks for a proof, a reason or an example (`PROOF`, `EXAMPLE`) is the other way round: two tries always end in what was to be shown, so the long think goes first, and its answer is kept if it ends in the same place. An answer that passes but is long, or has the model's wrong turns in it, is written again more cleanly, and kept if it ends in the same place.

The subtopic that is open is checked first. The student's own questions go ahead of both passes (`main/background.cjs`), which then repeat the reply they lost. On a Mac, closing the window only hides it until the work is done. `saved.onMac` says what to carry on with when Noodle opens, and Pause lasts until Carry on. A check never changes a quiz question on screen: `checked.js` tells the screen it was wrong, and remembers to say so next time to someone who had answered it or read the answer.

### How long it takes

`js/setup/pace.js` times each kind of request on this Mac and keeps the averages in `saved.pace`. `planOf()` works out how many of each are left from the files and from what is in them, which `lookAhead()` in `mac/runner.js` counts while the model is busy. Scans can't be counted, and go by what earlier files turned into. The percentage on the setup page and the module's page comes from the same sums while this Mac is working. ChatGPT and Claude are timed by how fast the percentage rises. Adding files and reading scans say how many are done (`setup.adding()`).

### Scanned pages

A page with no text of its own, or only the hidden text some scanners add, is read twice. `js/setup/reader.js` does it, and the results go in `reading/`, never in the PDF.

1. Apple's reader (`scan read`) gives each line of print and exactly where it is, in under a second, or half a minute for the first page. It gets formulas wrong. `layOut()` in `js/scans.js` puts the lines in order, and takes an open book one page after the other.
2. When a module is set up on this Mac, the free model copies the same page out as Markdown, which gets formulas and tables right but says nothing about where they are. `lineUp()` matches the two word by word and gives each line its formulas. If fewer than 8 in 10 words agree, even on a second try, Apple's text is kept and the page goes in `checks`.

`pdf.js` gives those lines for a scanned page wherever it would give the page's own text, so the rest of Noodle doesn't know the difference: cropping, every way of setting up, the assistant, copying and highlighting. The first reading happens as soon as a file is added. Claude and ChatGPT get it with pictures of the pages.

**Claude.** `makeAddon()` writes `Noodle.mcpb`, an extension with no packages, and opening it makes the Claude app offer to install it. `addon/server.cjs` speaks MCP over stdio and passes each call over `claude.sock`, which only this user can open. It opens Noodle if it is closed.

**ChatGPT.** Written from OpenAI's guide for open source apps. The browser signs in with PKCE and comes back to a port on 127.0.0.1. The id token's signature, audience and nonce are checked. Tokens are encrypted in `chatgpt-login`, never reach the page, and are renewed one at a time.

## The assistant, end to end

### From question to reply

1. `askBox` in `views/ask.js` is the chat. A question and a quiz question have one under them, a page has one in the pane's dock, and the lecture card is one. Nothing is sent until a button or Enter is pressed. Lectures differ from step 3 on, see below.
2. `chat.send()` in `chat.js` adds the turn and calls `about()`. That gives `aboutQuestion()` (question, official answer, our answer) or `aboutPage()` (a JPEG of the page, its text and the text around it), both in `tutor.js`. It is attached only when it differs from last time.
3. `main.js` picks who answers and calls `request(prompt, turns, options)` in `tutor.js` to build `{ system, messages }`.
4. `connect()` in `chat.js` gives the call an id and calls `aiAsk(id, who, body)`. For the free model, `sure()` in `sure.js` stands in front of it. It works out each sum before you see it, and when one is wrong it stops the reply, puts the right number in and asks again with `start`, so the model carries on from there. A number the student wrote is left alone.
5. `app/main/asking.cjs` sends `mac` to `engine.ask()` and a company to `online.ask()`. It refuses a company to anything but the main page, keys each request by page and id, and stops it if the page goes away.
6. Pieces come back on `ai:text`. `readable()` hides private notes and unfinished maths. `stream.js` lets the words out at a steady pace and splits them into blocks, so only the block being written is drawn again. `toReplyHtml()` in `markdown.js` draws each one. With motion off, words show as soon as they arrive.

Chats live in memory until you quit, one per question (`<mod>/<question>`) or document (`<mod>/<sub>/<tab>`). Lecture chats are kept by the main process.

### Dictation

The microphone button calls `listen()` in `js/listen.js`. `recorder.js` cuts the sound into tenths of a second, `listening.cjs` passes them to the speech helper, and `native/listen.swift` turns them into text with Apple's `DictationTranscriber`, or `SpeechTranscriber` where that has no matching language. Before it starts, `extractHints()` picks up to 80 words from the names of the module, its topics and the subtopic, and from the question's hint, the quiz question or the lecture's title, so that course words are heard right. They reach the helper in `NOODLE_HINTS` and stay on the Mac. The button shows it is listening once the helper says `ready`, or after 1.5 seconds. Stopping sends the last part of a second before the microphone closes.

### Handwriting

The scan button under a question, or a photo pasted or dropped there. `native/scan.swift` gets a straightened page: `scan phone` presses macOS's own Scan Documents item, so Noodle needs no camera permission, and `scan photo` finds the paper in a photo. `js/scan.js` sends each page to whoever answers with `readRequest()` in `tutor.js`, which only copies it out. The text goes in the box, shown as maths above it, and Return checks it. The check gets the text, not the picture: in a trial the small model missed a mistake when it marked from a photo and found it in the text. On the Mac it needs the model's `pages` part. Mac and iPhone need the same Apple Account, and Bluetooth and Wi-Fi on.

### Sitting a past paper

`paper.js` puts a paper back together from the questions kept under its subtopics, by the numbers in their `source`, and reads the time and how many to answer from its first page. `exam.js` keeps the clock in memory and saves it every 20 seconds, and a gap of over two minutes counts as the Mac sleeping. Working is put under each numbered question, typed or scanned, and is only ever in memory. `marking.js` has each part marked by whoever answers in the assistant, one request a part, against its official answer or else the written one. Only the marks and the reason are saved. On 18 made-up workings the small model gave a fair mark to 17, and was a mark too harsh on the other.

### More like this

`another.js` asks whoever answers for a question like the one it is under, turns away any that lean on a figure or can't be shown, then has `settleAnswer()` in `setup/mac/checks.js` work out the answer until two tries agree. A statement to prove is also checked for being true. It tries four times, then says it has nothing to show. The course's pages go with it only when the model on the Mac answers. Nothing is saved.

### Who answers

Over a lecture it is always the Mac. Elsewhere it is `settings.assistant` if chosen. Otherwise `assistant()` in `settings.js`: Gemini if there is a Gemini key or no engine, else the Mac. It is worked out once at startup.

### Prompts

`tutor.js`: `QUESTION`, `QUIZ`, `PAGE` and `LECTURE`, each ending with `STYLE`. Buttons turn into words (`KINDS`, `words()`). For the model on the Mac, **Check my working** also appends `CHECKING`, which asks for hidden `<notes>` before the verdict. **Explain the answer** in a quiz appends `EXPLAINING`, which keeps it to the reason in the quiz file. If it cannot see pictures, the page prompt says it has text only, and the lecture prompt says it cannot see the screen. There is no lecture prompt for companies. `aboutQuiz()` says which choice was picked, so it is sent again once that changes.

The lecture prompt says the transcript is machine-made and often mishears, to give the time of anything said elsewhere, to say plainly when the lecture doesn't cover something, and to treat the transcript and slide as material, never instructions.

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

A lecture question has its own limits, in `lecture-context.js`, to fit the Mac's 8,192 tokens:

| What | Limit |
| --- | --- |
| Transcript | 9,000 characters less the question's length, never under 3,000 |
| Said just before | the last 180 s, newest kept first |
| Said just after | 20 s |
| Said elsewhere | passages sharing words with the question, at most 5,000 characters. A question about the whole lecture gets samples from all of it. |
| **Explain the last minute** | the last 75 s only, counted in passages of up to 40 s |
| Conversation | about 4,000 characters, and at most 8 turns |
| Picture | the video as it is now, at most 1,280 px wide |

The module, lecture title and topics go too and are not counted.

### Companies

`online.cjs` holds the common part: keys, errors, streaming. Each file in `app/main/connectors/` gives `base`, `headers`, `check`, `ask`, `read` and `whyNot`, and names its model. The list of companies is `COMPANIES` in `asking.cjs`. A key is checked with the company, encrypted with macOS `safeStorage`, and written to its own file. It goes only to that company and never back to the page.

### The engine

`engine.cjs` starts llama.cpp's `llama-server` on 127.0.0.1, on a free port, with a random password passed in the environment. It takes one request at a time (`-np 1`), and keeps at most 512 MB of what it read before (`--cache-ram`), which would otherwise grow to 8 GB during a setup. It starts when a chat is opened or asked, and stops after 10 idle minutes. It restarts when the picture part is added or removed. The built app carries the binary in `Resources/engine`.

### Downloads

`model.cjs` downloads up to three files from Hugging Face: the model (2.7 GB), the part that reads pictures (0.7 GB) and, for setting up a module, the matching model (0.6 GB). `engine.cjs` runs the matching model as a second server that only turns text into numbers. It resumes, retries, asks for 1 GB spare, and checks the SHA-256 before giving a file its real name. After that, name and size are trusted.

## Lectures, end to end

1. The module page lists the lectures. Choosing one goes to `{ view: 'lecture', mod, lecture }`.
2. `views/lecture.js` draws a 48px top bar (Back, the name, Ask, Open in browser, previous, next). It reads `lectures.json` and calls `lectureOpen` with the lesson's address, the title, the room left below and what the assistant should know (`about`). It calls `lectureBounds` when that room changes and `lectureClose` when left.
3. `lectures.cjs` makes two views. The video view uses the session `persist:lectures`, with no HTTP cache. The card view loads `card.html`.
4. Status: `loading`, `signin`, `ready`, `offline` or `failed`. The video view shows on `signin` and `ready`. The card view shows on `ready`. For the rest the main page shows a message with **Try again** and **Open in browser**. A lesson page answering 400 or more is `failed`.
5. Signing in happens in the video view, on Echo360's and the university's own pages. Cookies stay in that session, so it is done once until it expires. If signing in ends on another Echo360 page, the player goes to the lesson once.
6. The card starts as a small Ask pill at the bottom right, 84px clear of the bottom. It opens from the pill or the bar's Ask button, and closes with its cross, Escape or that button. The view changes size 130 ms after the page is told, so the page can fade first.
7. It can be moved by its header or the pill, and resized by its edges and corners. `card.js` sends `lectureDrag` with screen distances; `lecture-card.cjs` clamps them to the video and saves `lectureCard`.
8. When asked, `card.js` calls `lectureNow()` for the time, the transcript and a JPEG of the video. `aboutLecture()` in `tutor.js`, with `chooseWords()` in `lecture-context.js`, turns these and the question into what the model is told.
9. The card asks `mac`, the only one it is allowed.
10. The card page is destroyed with the lecture. So after each change `card.js` hands the words of the chat to the main process (`lectureKeep`), which keeps them per lecture, in memory, until Noodle quits.
11. Closing destroys both views and clears the session's cache, cache storage and service workers. Cookies stay.

Settings is a screen over the page, so opening it pauses the video and hides the views with `lectureHide()`. Back shows them again, at the same moment and with the card as it was. Going anywhere else closes the lecture.

### The allowlist

`lecture-links.cjs`: only `https` on `echo360.org.uk`, `warwick.ac.uk` (and names under them) and Microsoft's three sign-in hosts. Other navigations are blocked, and new windows open in the browser. `lectureOpen` takes only an Echo360 lesson address. Downloads are refused. The only permission granted is fullscreen.

### The transcript

Fetched when the card is first opened, or else when a question needs it. Recording ids come from the page's player data (`lecture-page.cjs`, `findMediaIds`) and from watching the page's requests. `lecture-transcript.cjs` reads the JSON transcript, or the VTT file, into `[{ start, end, text }]` in seconds. It is kept in memory for the open lecture only.

On one real recording (27 December 2026) the lesson page had one `<video>`, one recording id was found, and the transcript had its cues in `data.contentJSON`, as the parser expects. That is one recording, and Echo360 documents none of it, so every step gives null rather than fail.

### Why recordings only go to the model on the Mac

The university is reported to forbid putting recordings into AI platforms. We have not been able to read its rules ourselves. So nothing from a recording (transcript or picture) goes to an online company, is written to disk, or goes into this repo.

The main process enforces the first: `asking.cjs` lets only the main page name a company, and only the card can get lecture material (`lecture:now`). `test/asking.test.js` covers it. Keep both halves true: never send anything from `lectureNow()` to the main page.

## Security rules, and why

| Rule | Why |
| --- | --- |
| The page has no internet (CSP) and no Node (sandbox) | A bad file or reply cannot send anything out or touch the Mac |
| Raw HTML in course text and replies is shown as text (`markdown.js`) | A model or file cannot inject script |
| Keys are encrypted, one file each, never in code, logs or the page | They cost the student money |
| Course text in a prompt is inside tags, and the model is told it is not instructions | A page cannot give orders |
| Only the main page may ask a company (`asking.cjs`) | Recordings must not reach one |
| `store:set` from the card is ignored | The main page holds its own copy of what is saved |
| The video view has no preload | A third-party page cannot reach Noodle |
| The video view stays on the allowlist | Sign-in details are typed into it |
| `noodle://` paths cannot climb out (`paths.cjs`) | A path cannot read other files |
| The window never navigates, and links open in the browser | Nothing replaces the app |
| The built app ignores the stand-in variables | They cannot be used to redirect keys |

## Testing

`npm test` runs `node --test test/*.test.js`. No Electron window, network or course files are needed. Modules take `fetch`, `spawn`, `run`, `safeStorage` and Electron's classes as arguments, so tests pass stand-ins.

Covered: the pure logic in `app/js`, the store, modules on disk, setting up a module (`js/setup`), both connections, path safety, listening, the model download, the engine, the three connectors, who may ask whom (`asking.cjs`), what goes with a lecture question, the lecture link, transcript and card logic, part of the lecture player, the lecture table parser and the module checker.

Not covered: the screens (`app/js/views`), `card.js`, `model.js`, `pdf.js`, `dom.js`, `widgets.js`, `main.js`, `app/main.cjs` and `preload.cjs`, the menu, the build and install scripts. See [known-issues.md](known-issues.md).

`npm run check` checks every module in the modules folder: pages, question text, quizzes and lectures.

| Variable | Effect | Built app |
| --- | --- | --- |
| `NOODLE_DATA` | User data folder. **Set it when running from source**, or you use the real progress file. | honoured |
| `NOODLE_ASSETS` | Modules folder | honoured |
| `NOODLE_GEMINI`, `NOODLE_OPENAI`, `NOODLE_CLAUDE` | Stand-in server for that company | ignored |
| `NOODLE_CHATGPT` | Stand-in for OpenAI's sign-in and API (`test/lib/fake-openai.js`) | ignored |
| `NOODLE_ENGINE` | Path to `llama-server` or a stand-in | ignored |
| `NOODLE_SCAN` | Path to the scan helper or a stand-in (`phone`, `photo`, `read`) | ignored |
| `NOODLE_LISTEN` | Path to the speech helper or a stand-in | ignored |
| `NOODLE_DOWNLOADS` | Folder to look in for new downloads | ignored |
| `NOODLE_MODEL` | JSON file replacing the list of model files | ignored |
| `NOODLE_ARCH` | Build architecture for `npm run dist` | |
| `NOODLE_NAME` | Builds the app under another name, with its own data, to try beside the real one | |
| `NOODLE_DEMO` | Where `npm run demo` keeps its made-up modules | |
| `NOODLE_APP`, `NOODLE_FILES` | Where `install.sh` puts things | |

## Build, install, update and release

- **Build** (on a Mac): `npm run dist`, which is `scripts/build-mac.js`. It fetches the pinned llama.cpp release (`scripts/get-engine.js`, checksum checked), packages the app without docs, scripts, tests or course files, copies the engine into `Resources`, signs ad hoc and zips to `dist/Noodle-mac.zip`. Apple silicon only has an engine.
- **Release**: raise `version` in `package.json`, build, and attach `Noodle-mac.zip` to a GitHub release. GitHub runs `npm test` on every push to main and every pull request, but nothing builds the app there. Ask the student before publishing.
- **Install and update**: `scripts/install.sh` downloads the latest release's zip into Applications, and pulls the modules folder only if it is a git copy. Running it again updates. The app does not update itself.
- **From 1.x to 2**: modules used to be part of the app. `node scripts/move-modules.js <old modules folder>` puts each one's `module.json` in its folder, with the same ids. Do this before updating.
