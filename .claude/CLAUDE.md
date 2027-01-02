# Noodle: context for agents

A Mac study app that any student can fill with their own modules. Each subtopic opens its notes, textbook pages and questions side by side, with a study assistant to ask about them, and lecture recordings play inside the app. Plain JavaScript in Electron, no framework, no build step.

Before changing code, read [docs/architecture.md](../docs/architecture.md). How-tos are in [docs/recipes.md](../docs/recipes.md), and known weak spots in [docs/known-issues.md](../docs/known-issues.md).

## The app and the modules

The app is one fixed thing. A module is a folder the student adds, and adding or changing one never touches app code.

| What | Where |
| --- | --- |
| The app | This repo. **Public**, GPL-3.0. |
| Modules | `~/Library/Application Support/Noodle/assets/<CODE>/`, on each student's Mac. `module.json`, `setup.json`, `files/`, `questions/`, `quiz/`, `lectures.json`. |
| `Noodle-assets` | A **private** repo where Noodle's owner keeps their own modules folder. Nobody else needs one. |

**Never put course material in this repo**: no PDFs, screenshots, module files, question text, quizzes, answers, lecture titles, lecture links or transcripts, including in tests, docs and commit messages. Tests use made-up modules. `assets/` is ignored by git.

`NOODLE_ASSETS=/some/folder` points the app and the scripts at another modules folder.

## What the student wants

- Calm screens with one strong idea, the three-strand noodle from the logo, which shows progress everywhere. Satisfying animations that mean something. Nothing childish or crowded.
- Everything opens inside the app, never in Preview.
- A lecture opens big, in the player, with a card for the assistant over it that can be moved and resized.
- Questions appear under their subtopic as pictures cut from the real papers, named only by where they come from ("Problem set 3, question 3"). Never invent titles.
- Two uses of AI, both only when asked. The first is the study assistant, which also marks a past paper and writes questions like one you got wrong, under a question or a quiz question, under or beside a page, or in the card over a lecture, and only when asked. The student picks who answers in Settings: a free model on the Mac (the default) or their own Gemini, OpenAI or Claude key. Lectures always use the one on the Mac. It never opens by itself and never changes who answers by itself, every formula in a reply gets a line of its own, and it never gives an answer away when asked for a hint or a check. The copy buttons stay, for pasting elsewhere.
- The second is setting up a module, with the free model on the Mac, the student's own Claude or ChatGPT, or a prompt they copy and paste. It says plainly when files go to a company, and Noodle works without any of them.
- The main menu stays calm: where you stopped, the modules, then one shelf that shows one list at a time. New things for it go on the shelf, with a switch in Settings, never under it as another panel. The activity grid shows only what was really ticked, never guesses.
- A question can be labelled Shaky or Needs revisiting, one at a time. Labels are separate from ticks, and only the student puts them on or takes them off.
- Under **More like this** a fresh question shows only once its answer was worked out twice and came out the same. If none does, it says so and shows nothing.
- Sitting a past paper shows no answers, hints or assistant until it is handed in. The marks are always called an estimate, and the student can change every one.
- Skipped means put off on purpose: never suggested, still counted as left to do.
- Things that open also close smoothly, and nothing on screen jumps or replays when it hasn't changed. Use `reveal` in widgets.js, `leave` in dom.js, and `transition` in motion.js between screens.
- Official answers come first and are marked Official. Nothing in the app says who or what wrote an answer, a question or a quiz.

## Common jobs

- **Add a module**: use **Add a module** in the app. To write one in an editor, follow [docs/adding-a-module.md](../docs/adding-a-module.md) or run the `add-module` skill.
- **Change what an AI is told when it sets up a module**: `app/setup/guide.md`, the one place for Claude, ChatGPT and copy and paste. `app/js/setup/` checks the replies, so change both together, and run `npm test`. The free model gets small prompts of its own, in `app/js/setup/mac/writing.js`.
- **Write or fix answers and quizzes**: follow [docs/writing-answers.md](../docs/writing-answers.md).
- **Change the app**: see the map below, then run `npm test` and `npm run check`. When running from source, set `NOODLE_DATA` to a spare folder, or you use the real progress file.
- **Add lectures to a module**: `npm run lectures`, see [docs/recipes.md](../docs/recipes.md#add-lectures-to-a-module).
- **Show Noodle to people**: `npm run demo` opens it with made-up modules and progress (`scripts/demo/`), and never touches the student's own. Use it for every screenshot and video. `npm run demo -- --again` puts the progress back.
- **Change the README's pictures**: they are in `docs/media/`, all filmed from `npm run demo`. GitHub doesn't play an `.mp4` kept in the repo inside a README, so the moving ones are animated `.webp`. What the app does in detail goes in `docs/guide.md`, not the README.
- **Release**: `npm run dist` on a Mac makes `dist/Noodle-mac.zip`. Ask the student before publishing a release.

## Map

```
app/main.cjs             window, IPC, the noodle:// protocol
app/preload.cjs          window.noodle, everything a page can ask for
app/main/                store (saving), assets (where modules are kept), menu, paths
app/main/library.cjs     the modules on disk: adding, copying files in, saving, removing
app/main/chatgpt.cjs     Sign in with ChatGPT, and asking on the student's plan
app/main/claude.cjs, app/addon/   the private socket and the extension the Claude app uses to reach it
app/setup/               guide.md is what an AI is told; downloading.md is the student's download guide; fetching.md is what an AI is asked when it downloads the files
app/js/setup/            steps.js cuts the work into parts and checks replies, engine.js runs them, crop.js cuts out questions, service.js joins it to the app
app/js/setup/mac/        sets up a module with the free model: reading, matching, writing (its prompts), maker, runner (two passes: set up, then check in the background), checks, answering (one worked answer, every part of it), games (payoff tables, solved exactly), sums (finds sums that don't come out), reckon (puts the right number in and has the model carry on), listings (the code under a quiz question), finals (working for official answers that have none), typed (2^10 and sqrt(x) put into LaTeX)
app/js/setup/pace.js     how long setting up has left
app/js/setup/code.js     program code on a page, kept as it is laid out
app/js/setup/formulas.js matrices, fractions, sums and integrals put back together from a PDF's scraps
app/js/setup/reader.js, app/js/scans.js   reads scanned pages and turns them into lines and Markdown
app/js/checked.js        what was looked at before it was checked, and what turned out wrong
app/main/background.cjs  lets the student's own questions go ahead of setting up
app/main/paper.cjs       makes a PDF of scanned pictures
app/main/online.cjs      talks to Gemini, OpenAI or Claude and keeps the student's keys; connectors/ has what differs
app/main/model.cjs       downloads the free model and looks after its files
app/main/engine.cjs      runs the free model on the Mac, with llama.cpp's server
app/main/lectures.cjs    the lecture player: the video view and the card view
app/main/lecture-*.cjs   allowed sites and links, transcript, card position, reading the video
app/main/listening.cjs   the microphone: asks for it, runs the speech helper; js/listen.js and recorder.js record, and pick course words for it to expect
native/listen.swift      the speech helper: sound in, text out, with Apple's own speech recognition
app/main/scanning.cjs    runs the scan helper, for handwriting and printed pages; js/scan.js has handwriting read, one page after another
native/scan.swift        the scan helper: opens the iPhone's scanner, straightens a photo, or reads print
app/main/asking.cjs      who a page may ask: only the main page may ask a company
app/card.html, app/js/card.js   the assistant's card over a lecture
app/js/lecture-context.js       which parts of a transcript go with a question
app/js/model.js          the free model's state, for both pages
app/js/start.js          opens main.js, or says why it couldn't
app/js/main.js           moves between screens
app/js/views/            one file per screen, lecture.js too; panels.js is the main menu's panels, documents.js draws notes, questions and whole files
app/js/pdf.js, book.js   draws PDF pages and crops; links page numbers on contents and index pages
app/js/course.js         reads the text files kept with a module
app/js/questions.js      a question's text and answers, and the copy buttons; markdown.js displays them
app/js/quiz.js           reads a subtopic's quiz; views/quiz.js shows it
app/js/lectures.js       reads a module's lectures.json and groups it by week
app/js/tutor.js          what the assistant is told: instructions, the question or page, the conversation
app/js/chat.js           keeps each conversation; views/ask.js shows it, and stream.js paces a reply as it arrives
app/js/sure.js           works out the sums in the free model's replies as they arrive, and has it carry on from the right number
app/js/progress.js       ticks, skips, questions done, question labels, confidence, exam dates
app/js/activity.js       what was ticked on each day, for the grid on the main menu
app/js/refs.js, places.js   saved pointers (recent, pins); tabs, scroll, open answers and Continue
app/js/suggest.js        what to revisit, the question of the day, exam pace
app/js/plan.js           today's plan: what fits in the time there is
app/js/paper.js          a past paper put back together from its questions, its time, rules and marks
app/js/exam.js           sitting a past paper: the clock, handing in, marking, the results; views/exam.js and working.js show it
app/js/marking.js        what whoever marks is told, and the marks read from the reply
app/js/another.js        more like this: writes a question and checks its answer before it is shown; views/another.js shows it
app/js/noodle.js         the noodle that shows progress, and the logo
app/js/motion.js, sound.js      moving between screens, counting numbers, the sliding bar, and small sounds
app/js/views/pop.js      what shows when a subtopic is done
app/js/dom.js, widgets.js, tabs.js, modules.js, dates.js, settings.js   shared pieces
scripts/                 new-module, move-modules, page, check-modules, lectures, get-engine, build-listen, build-scan, build-mac, install
```

## Rules

- Never change an existing `id` in a `module.json`. Progress is saved against them. When setup replaces a stand-in topic, `carry` moves its ticks.
- Setup never writes answers for work marked To hand in.
- Noodle never touches a Claude account. Claude connects to Noodle, not the other way round.
- The ChatGPT sign-in is used only to set up modules. OpenAI's sample kit has a non-commercial licence, so don't copy its code or images here.
- Never overwrite, rename or delete the student's own files. `progress.json` is theirs.
- Lecture material (transcript, pictures of the video) never goes to an online AI company, is never written to disk, and never goes into this repo. The university is reported to forbid putting recordings into AI platforms. Only the model on the Mac sees it, and `main/asking.cjs` enforces that.
- What is said to the microphone stays on the Mac and is never written to disk.
- Scanned handwriting is never written to disk. It goes only to whoever answers. Printed pages scanned as a file for a module are kept with it, like any other file. What was read is always shown before it is checked, because handwriting gets misread.
- The lecture video view gets no preload and stays on the allowed sites in `lecture-links.cjs`.
- API keys belong to the student. Each lives encrypted in `gemini-key`, `openai-key` or `claude-key` beside `progress.json`, never in code, logs, commits or the page, and only ever goes to its own company.
- To try the assistant without a key, point `NOODLE_GEMINI`, `NOODLE_OPENAI` or `NOODLE_CLAUDE` at a stand-in server. For Sign in with ChatGPT, run `node test/lib/fake-openai.js` and set `NOODLE_CHATGPT` to its address. For the free model, run `node scripts/get-engine.js` on a Mac and set `NOODLE_ENGINE` to `build/engine/llama-server`. For the microphone, run `node scripts/build-listen.js` and set `NOODLE_LISTEN` to `build/listen`. The built app ignores all of these.
- The small model needs its own instructions: `CHECKING` in tutor.js, and the ones in marking.js and another.js. Try any change to them on real working, right and wrong, before shipping it.
- Don't merge code from anyone else without an agreement that lets the owner relicense it.
- Pure logic goes in its own file with a test. Commit in small steps.
