# Known issues

A review of the code at version 1.10, lectures included. Nothing was tried against a real Echo360 page or the real model. Names of files and functions are given so each point can be checked. Remove a point once it is fixed.

## Strengths

- Logic is separated from screens and takes its dependencies as arguments, so most of it is tested without Electron.
- Saving is careful: temporary file, rename, backup.
- The page has no internet and no Node. Keys never reach it.
- Downloads are resumable and checked by SHA-256. The engine release is pinned.
- Third-party pages get no preload, an allowlist and no downloads.
- The rule that recordings stay on the Mac is enforced in the main process, and tested.
- Few dependencies and no build step.

## Matters most

**1. A half-typed question is lost when you leave a lecture.**
Evidence: `card.js` sends the draft with `keep()`, which runs only from `chat.watch`. Typing sets `chat.draft` in `views/ask.js` without telling the watchers. `keep()` also waits 300 ms, so the last of a reply can be missed.
Why it matters: Settings, Back or the next lecture throws away what was typed, though the code means to keep it.
Fix: call `keep()` on the box's `input` too, and send at once on `pagehide`.

**2. The page zoom shortcuts throw on the lecture screen.**
Evidence: `command()` in `main.js` runs `screen.commands?.zoom()`. `lectureView` returns `commands` with `next` and `previous` but no `zoom`, so the call is a `TypeError`. The zoom setting is saved first.
Why it matters: ⌘= or ⌘- over a lecture changes the size of PDF pages unseen, and logs an error.
Fix: `screen.commands?.zoom?.()`, and leave the setting alone on screens without pages.

**3. Opening Settings reloads the lecture.**
Evidence: `draw()` calls the lecture view's `destroy()`, which calls `lectureClose()`. Back builds the view again and `lectures.open()` loads the page afresh, with the card closed. The card's own **Settings** button does this.
Why it matters: the student can lose their place in the recording, unless Echo360 remembers it.
Fix: hide the views while Settings is up, or remember the time.

**4. Question ids are not checked for repeats.**
Evidence: `problems()` in `scripts/check-modules.js` calls `unique()` for topics and subtopics only. Adding a question twice to a module gives no problem. `docs/adding-a-module.md` says repeated ids are found.
Why it matters: the id keys ticks (`progress.json`) and the question's text file. The current modules have no repeats.
Fix: a second set of question ids per module in `problems()`, with a test.

**5. New course files are not seen until a restart.**
Evidence: `courseText()` in `app/js/course.js` keeps every successful read, and `open()` in `app/js/pdf.js` keeps every PDF. `install()` in `main.js` clears neither.
Why it matters: after "Check for new files" says "Up to date", corrected answers, quizzes, lectures and PDFs still show the old version. Missing files are retried, changed ones are not.
Fix: empty both caches after a successful pull, or reload the page.

## Worth fixing

**6. A damaged `progress.json` with no good backup is replaced.**
Evidence: `createStore()` in `store.cjs` starts from `{}` when both reads fail, and the next `flush()` renames over the damaged file. Confirmed with a test file.
Why it matters: rare, but it is the student's only copy, and it might have been repairable.
Fix: when the file exists but does not parse, rename it aside before the first write, and say so.

**7. Running from source uses the real progress file.**
Evidence: `app/main.cjs` changes `userData` only when `NOODLE_DATA` is set, and `productName` gives a source run the same folder as the installed app.
Why it matters: an agent trying a change on the student's Mac can alter real ticks and places.
Fix: when not packaged and `NOODLE_DATA` is unset, use a separate folder.

**8. A failure at startup leaves a blank window.**
Evidence: `app/js/main.js` uses top-level `await` with no `catch`. A module file with a syntax error rejects `loadModules()`.
Why it matters: no message, and nothing to press.
Fix: catch and show the error.

**9. The card page gets the whole of `window.noodle`.**
Evidence: `createLecturePlayer()` gives it `preload.cjs`. `ai:key`, `model:get`, `model:remove` and `assets:install` answer either page.
Why it matters: low, as it only loads our page, and it can neither save nor ask a company.
Fix: a smaller preload for the card.

**10. Following a link to another lesson keeps the old title.**
Evidence: `arrive()` in `lectures.cjs` takes the new lesson's id but leaves `lecture.title`, `lecture.about` and `lecture.wanted`, under which `keepChat()` files the chat.
Why it matters: the model is told one lecture's title and topics with another's transcript and picture, and the chat is kept under the first.
Fix: when the lesson changes, clear `about` and the title, and key the chat by `lecture.lesson.id`.

**11. A pin past the fiftieth does nothing.**
Evidence: `createRefs().add` in `refs.js` appends, then keeps the first 50.
Why it matters: rare, and silent.
Fix: drop the oldest, or say the list is full.

**12. The next lecture always starts with the card closed.**
Evidence: `open()` in `lectures.cjs` sets `open: false` each time. Its size and place are kept, whether it was open is not.
Why it matters: moving on with the card open means opening it again.
Fix: remember `open` for the run, if the student wants that.

**13. "Next subtopic" in the menu also moves between lectures.**
Evidence: `menu.cjs` names the items Next and Previous subtopic. `lectureView` answers `next` and `previous`.
Why it matters: the shortcut works, but the label is wrong there.
Fix: label them Next and Previous.

**14. A very long message gets the wrong error.**
Evidence: `ask()` in `engine.cjs` returns `long` on a 400, meaning it no longer fits. `problem()` in `tutor.js` words `long` as "That reply ran too long and was cut short." The boxes have no length limit, and `lecture-context.js` does not count the title or topics.
Why it matters: the student is not told to shorten the message.
Fix: a separate reason for "too much to read".

## Duplicated or confusing

- **Two searches for course files.** `app/main/assets.cjs` takes the first folder with files in it and follows `NOODLE_DATA`. `scripts/lib/assets.js` takes the first that exists and always looks in the Mac's usual folder. A mistyped `NOODLE_ASSETS` makes `check`, `page` and `new-module` quietly use another folder, while `scripts/lectures.js` uses the typed one.
- **The lesson address rule is written three times**: `canOpen()` in `lecture-links.cjs`, `lessonLink()` in `check-modules.js`, `LESSON` in `scripts/lib/lectures.js`.
- **Two `tutor` objects.** `main.js` and `card.js` each build one for `askBox`. A new method it needs goes in both.
- **The same stream loop twice**: `ask()` in `online.cjs` and in `engine.cjs`.
- **The same hash twice**: `mix()` in `quiz.js` and `scramble()` in `suggest.js`.
- **`views/module.js` loads all modules and lectures when imported**, apart from the load in `main.js`.
- **`goal` in module files is never shown.** No code in `app/` reads it.
- **The dark background colour is typed into** `main.cjs` and `lectures.cjs`, apart from `themes.css`.

## Missing tests

| Not tested | Why it matters |
| --- | --- |
| `app/main.cjs`: `handleLectures()` sender lists, the `store:set` rule, `serve()` | The security checks are here |
| `preload.cjs` against the handlers' channel names | A typo only shows when pressed |
| `lectures.cjs`: `now()`, fetching the transcript, `dragCard()`, fullscreen, `reload()` | `now()` is what the assistant sees, and only its parsers are tested |
| `card.js` (`restore()`, `keep()`, dragging), `views/lecture.js`, `model.js` | See 1 and 2 |
| `app/js/views/`, `pane.js` scroll keeping, `pdf.js` | Most of the app's behaviour. A small smoke test that opens each screen would catch crashes. |
| Question ids in `check-modules.js` | See 4 |
| `install.sh`, `build-mac.js` | Run only by hand, on a Mac |

There is no CI, so tests run only when someone runs them.

## Smaller risks

- `install.sh` checks that the downloaded app's ad-hoc signature is intact, not who made it. It trusts the GitHub release.
- The lecture allowlist covers the page itself and its redirects, not frames or requests inside it.
- `lectures.json` depends on Echo360 addresses, and the transcript on an interface Echo360 does not document. Expect either to change.
- The character budget in `lecture-context.js` assumes at least 2.5 characters a token. It has not been measured on the real model with dense maths.
