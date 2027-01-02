# Using Noodle

Everything Noodle does, and how to get your modules into it. To install it, see the [README](../README.md#install).

## Add a module

1. Press **Add a module** and say how you'll get its files. Noodle walks you through each way:
   - **I already have my files**: drop in the folder, zips or PDFs.
   - **I'll download them myself**: steps for Moodle, Canvas, Blackboard and ordinary web pages ([here too](../app/setup/downloading.md)). Noodle can show what's new in your Downloads so you can add it in one press.
   - **Scan pages**: for a textbook, a handout or a past paper on paper. Scan it with your iPhone or choose photos, a page or an opening at a time, and name it. Noodle makes one PDF of it and reads the print, formulas included if you set up with This Mac. From then on it's like any other file, and you always see the real page.
   - **I'll use AI to download them**: Claude or ChatGPT goes through your module's page in Chrome, where you're signed in, and downloads everything. [This is what it's asked to do](../app/setup/fetching.md). Claude needs a paid plan for this.
2. Noodle copies the files, works out which are notes, sheets, solutions and past papers, and makes a topic of each lecture. You can study from there without any AI.
3. To have the topics split up, every question filed under its subtopic, and answers and quizzes written, choose how under **Set up with AI**:

| | How it works | You need |
| --- | --- | --- |
| **This Mac** | Press Start and leave it, plugged in. It can take hours. It asks you about any question it can't place. | The free model, and 0.6 GB more. Scanned pages need its 0.7 GB picture part too |
| **Claude** | Add Noodle to the Claude app once, then ask Claude to set up the module. It works through it by itself. | The Claude app for Mac |
| **ChatGPT** | Sign in from Noodle and press Start. | ChatGPT Plus or Pro |
| **Copy and paste** | Copy a prompt into any AI, and paste its reply back. A few rounds for each module. | Any AI chat |

The last three get [the same instructions](../app/setup/guide.md), and Noodle checks every reply before it uses it: missed pages and questions, broken maths and quizzes with two right answers all go back to be put right. It can't check that an answer is true, so look at anything that seems wrong.

With **This Mac**, nothing leaves your Mac. It's a small model, so it makes more mistakes. You can use the module as soon as everything is written. At first its quizzes and answers say **Not checked yet**, and it checks them in the background, starting with the subtopic you have open. It replaces quiz questions it finds wrong, puts answers right, and lists what it couldn't settle under **Worth checking**. If you'd already answered a question that was wrong, it tells you and doesn't count it. Press **Pause** on the module's page if you need your Mac's full speed. It carries on by itself after you close Noodle or your Mac sleeps. A bar shows how far it has got and about how long is left, going by how fast your Mac is.

The others send the files you added to that company. Check your university allows it. Work you mark **To hand in** never gets answers.

## What it does

- **Main menu**: **Continue** goes back to where you stopped, with the same tabs, page and open answers, or on to the next subtopic if you finished that one. Under it is each module, with its progress and the days left until its exam. Below them is a shelf that shows one of these at a time, and you choose which in Settings:
  - **Revisit**: questions you've labelled **Shaky** or **Needs revisiting**, then subtopics rated 1 or 2, then ticked ones with questions left.
  - **Question of the day**: one from a subtopic you've ticked, the same all day.
  - **Today's plan**: say how many minutes you have, and it picks what to do from your exam dates, what isn't ticked, and what was shaky or lost you marks. The plan stays for the day.
  - **Activity**: a square for each day of the last six months, beside the shelf, stronger the more you ticked.
  - **Pinned** and **Recent**: press the pin on any subtopic or file to keep it here.
  - **Note**: a box for things to ask or look up. It saves as you type.
- **Module page**: every topic and subtopic, with ticks, questions done, a confidence rating from 1 to 4, how many subtopics a week will finish it by the exam, and the textbook, past papers, problem sets and notes. **Skip** leaves a subtopic for later: Noodle stops suggesting it, but it still counts as left to do, until you bring it back or tick it.
- **Lectures**: each module's recordings, by week. One opens in Echo360's own player, filling most of the window. Press **Ask** in the corner for a card with the study assistant. Drag it where you like, resize it or close it, and Noodle remembers where you had it. It knows what's being said and, once you have the model's picture part, what's on the screen. Only the free model on your Mac answers here, whoever answers elsewhere: the university is reported not to allow recordings on AI platforms. **Explain the last minute** and **Explain this slide** are one press. Recordings are only streamed, never saved.
- **Study**: two sides with a divider you can drag. Each side has tabs for Notes, Textbook, Questions and Quiz, and **+** opens any other file. The textbook's contents and index pages are clickable, and you can type a page number.
- **Questions**: cut straight from the papers. **Answer** drops down underneath. **Copy** gives you the question as text to paste anywhere, **Copy answer** the answer, and **Copy both** the two together. Answers from the course are marked Official. Label one **Shaky** or **Needs revisiting** and it waits under Revisit on the main menu, done or not, until you take the label off. If a subtopic has no questions, it says so.
- **Quiz**: three multiple choice questions on each subtopic, to check you understood it. Pick a choice to see if it's right and why.
- **Ask**: a study assistant, free on your Mac or using your own Gemini, OpenAI or Claude key. Under a question it already knows the question and its answer, so it can check your working or give you a hint without giving the answer away. Under a quiz question it gives hints until you pick, then explains the answer. Press the microphone to say your working instead of typing it. The button moves with your voice while it listens, and what you say is turned into text on your Mac (this needs macOS 26 or newer). It listens out for words from your module, to help it get the terms right. The speech bubble above notes and books asks about the page you're on, or the part you've highlighted. That chat sits under the pages or beside them: the button next to the bubble moves it.
- **Scan your working**: press the scan button under a question and your iPhone's scanner opens. Noodle reads the page, shows you what it read so you can fix it, then checks it. You can also paste or drop in a photo. Your Mac and iPhone need the same Apple Account, with Bluetooth and Wi-Fi on.
- **Sit a past paper**: on a module's page, when it has one. You get the questions, a clock with the paper's own time, and no answers or hints. Leaving the paper stops the clock. At the end you scan or type your working under each question, and Noodle estimates your marks and shows which topics lost them. It can be wrong, so you can change any mark, or mark the whole paper yourself. Your working is forgotten when Noodle closes. The marks are kept.
- **More like this**: under a question, this writes a fresh one of the same kind. You only see it once its answer has been worked out twice and come out the same, which can take a few minutes on your Mac.
- **Settings**: who answers in the assistant, exam dates, 15 colour themes, accent colours, lettering, how much things move, sounds, what the main menu shows, whether pages keep their own colours or match the theme, and your modules.

## The study assistant

It has two ways of answering. You choose in Settings:

- **On this Mac** (the default): a free model that Noodle downloads once, 2.7 GB. It works offline, and nothing you write leaves your Mac. Another 0.7 GB lets it see pages as pictures. It's good at telling whether your working is right, and weaker at explaining why.
- **Your own API key** for Gemini, OpenAI or Claude. It's checked with the company, then kept encrypted on your Mac. What you ask goes to that company with the question or page it's about, and nothing is sent until you press a button. Lectures are the exception: they never go to a company. ChatGPT Plus and Claude Pro can set up modules, but they don't cover the assistant, so an OpenAI or Claude key needs its own credit.

## Lecture recordings

Noodle plays recordings from Echo360. The first time you open one, sign in with your university account, inside Noodle. It stays signed in after that, until the university asks again.

To add a module's recordings, give Noodle a table of them (a markdown file with a link to each lecture):

```bash
npm run lectures -- CS258 path/to/table.md
```

The list is saved in the module's folder. See [Recipes](recipes.md#add-lectures-to-a-module).

## Exam dates

They start as a **placeholder**. Set the real ones in Settings or on a module's page.

## Where your things are

Everything of yours is in `~/Library/Application Support/Noodle`: modules in `assets`, one folder each, and progress in `progress.json`. Updating the app doesn't touch either.
