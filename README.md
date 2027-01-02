<img src="build/icon.svg" width="72" alt="">

# Claudus

**A desktop editor for Claude Code.** See what Claude Code does, and work faster with it: follow each step, agent and subagent, check every change, answer questions right away, and start the next task meanwhile. Claudus is a free, open-source app with a graphical interface (GUI) for Claude Code on macOS, Windows and Linux.

![Claudus](docs/screenshot.png)

Early version (0.1). Claudus runs the Claude Code you already have. It is an independent project, not made or endorsed by Anthropic.

## Install

You need git and [Claude Code](https://code.claude.com/docs). If Claude Code is missing, the setup guide installs it with Anthropic's own installer. On Windows, it must be the native install (`claude.exe`).

Download the file for your system from [the latest release](https://github.com/HHAKOBIAN/claudus/releases/latest):

| System | File |
| :- | :- |
| Mac with an M chip | `Claudus-mac-arm64.dmg` |
| Mac with an Intel chip | `Claudus-mac-x64.dmg` |
| Windows | `Claudus-windows-setup.exe` |
| Debian, Ubuntu | `Claudus-linux-amd64.deb` (ARM: `Claudus-linux-arm64.deb`) |
| Other Linux | `Claudus-linux-x86_64.AppImage` (ARM: `Claudus-linux-arm64.AppImage`) |

The first time you open it:

- **Mac:** macOS asks whether you want to open an app from the internet. Choose **Open**. Claudus is signed by HAKOBI-TECH LTD and checked by Apple.
- **Windows:** the installer is not signed yet, so Windows shows a warning. Choose **More info**, then **Run anyway**.

`SHA256SUMS` in the release lets you check that a download is complete and unchanged.

### Setup guide

A new install starts with a short guide: get Claude Code and sign in, pick the look, choose where files open, which browser links open in, how chats work and whether Claude should know what is said in your videos, add tools and skills, and open your project. Every step has a choice already, so you can skip any of them.

At the end it offers to let Claude check how you use it. That runs Claude Code's `/doctor` in a new chat, which looks at your setup, says what you could do better, and asks before it changes anything. The guide can be opened again from **Settings** or **Help**, and everything in it can be changed there too.

### Updates

When there is a newer version, a button for it appears at the top of the window. Click **Update**, and after the download **Restart to update**. Your agents keep working meanwhile. On Debian and Ubuntu, the system asks for your password, because it installs a package.

Claudus asks GitHub for the newest version when it starts and every six hours. You can turn that off in the settings, and look yourself with **Check for Updates…** in the menu. Nothing is downloaded or installed until you click. Each download is compared with the checksum of the release, and on a Mac it must also be signed by the same company.

Versions before 0.1.3 can't do this yet. Install the newest one over them, your settings and chats stay.

## What it does

**Follow the work**
- Every step while it happens: what Claude reads, edits and runs, what its commands print, and how far it is with its tasks.
- **A progress bar for each task that is running**, with the count ("3 of 7 branches"), the time it took so far and the current step. One line above the message box says how many tasks are done, a click shows all of them.
- **The list says what each agent is doing**: the task it is on with how far it is ("Test currencies, 5 of 8"), the command it runs, or what it asks you. A chat counts as ready once its subagents are done too.
- **You hear when an agent has finished or failed**, with the first line of its answer. Answers you have not read yet stay marked in the list, also those that came while Claudus was closed. ⌘J (Ctrl+Shift+J) goes to the next one.
- The eye button chooses how much you see: only final answers, short steps or everything, with or without reasoning.
- The agents of the project you have open come first. Those of your other projects are listed under them.
- Subagents appear under the agent that started them. Open one to read what it did.
- Pick the model by its version, set the effort on a slider, and switch Ultracode on or off, also in a chat that is running.
- Shows the mode, how full the context is, and your 5-hour and weekly limits if your plan has them.
- `/context all` becomes an overview: what fills the context, what each part is, and what you can do about it. The text of Claude Code is one click away.

**Run what Claude built**
- **Run** starts the project on screen, and turns into **Stop** while it runs. The arrow next to it has build, test, checks and the project's other scripts. Each one shows the command it runs, and nothing runs until you click.
- It knows JavaScript and TypeScript (npm, pnpm, Yarn, Bun), Python (Django, FastAPI, Flask), Java and Kotlin (Gradle, Maven, Spring Boot, Android), C# (.NET), Go, Rust, PHP (Laravel), Ruby (Rails), Flutter, Swift, C and C++ (CMake, Make) and Docker Compose, also when a project has several parts.
- Missing packages are installed first, for example in a fresh worktree. If a program such as Go is missing, it says so and where to get it.
- When a server is up, one click opens it in a tab next to the chat, or in your browser. When something fails, one click puts the output into your message to Claude.

**Use what Claude answers**
- Links open in the browser you chose. The list shows which of your browsers has the Claude extension.
- **Web pages open in a tab next to the chat**, if you want: right-click a link and choose **Open in a tab here**, click the globe next to the tabs, or choose Claudus as the browser for links. Your own site on localhost works too. You have back, forward, reload, an address bar and a search in the page, you stay signed in, and the tabs are there again after a restart. Select text on a page and add it to your message with a right click. [How this stays safe](#web-pages-in-claudus)
- Click a command in an answer to copy or run it. You see all of it first, and can change it.
- Commands, paths and links in Claude's questions work the same way, so you can run what it asks about before you answer.
- Scripts can be copied, downloaded or run.
- If your SSH settings (`~/.ssh/config`) have servers, you choose where it runs: on this computer or on one of them.
- Click a path to copy it, show it in Finder, Explorer or your file manager, or open it here. In the lists of files, folders and chats, a right click does the same.
- **Pictures, PDFs and pages open in a tab next to the chat.** Zoom and move pictures, and page through PDFs. Pages that Claude made, also the ones it published as artifacts, run there. They get nothing from the internet until you allow it, and see only their own folder.
- **Markdown files open formatted, or as text.** Switch between the two at the top. The formatted view follows what Claude writes, its links open the files they point to, and nothing in it runs by itself. Pictures from the internet stay links.
- Files that Claude made for you, such as a PDF or a table, are under its answer, also when they are in a temporary folder. **Save a copy…** puts one where you want it.

**Check and commit**
- The files and changes of the worktree Claude is editing. Select code and ask Claude to explain, fix or test it.
- **Work that Claude has committed already stays in sight.** Changes says how many files were committed since the chat began, and shows them with one click, also after a push.
- You choose where a file opens: as a **tab** in the same window as the chat, **split** with the chat under it, **side by side**, or **large**, over the chat and the list of agents. The button at the right of the tabs changes it at any time.
- Says in plain words where the repository stands, with the button that helps: commit, push, pull, publish, merge.
- Commits only the files you choose. Claude can write the message if you ask.
- Never force-pushes. Changes you throw away go to the trash.
- Never overwrites Claude's edit. If a file changed on disk while you were editing, it asks which version to keep.

**Format and check code**
- **Uses what your project already has:** ESLint, Prettier, Biome, Ruff, Black, rustfmt and gofmt, with the versions and settings of the project. If it has none, one click asks Claude to add them.
- **Problems are marked while you type**, with the message at the end of the line. Fix one, fix everything the tool can solve, or put them into your message to Claude.
- **Changes counts the problems in the files Claude edited**, before you commit.
- **Format** puts a file in the shape your project wants. **Format when I save** does it each time, and is off at first.
- These settings can run code, so Claudus asks once for each project and runs nothing before that.

**Easier to read**
- Each pair of brackets has its own color, the function you are in stays at the top, and TODO and FIXME are marked.
- Behind the line with the cursor: who changed it last, when and why, from git.
- A small map of the file, off at first. Each of these has a switch under **Settings**, **Code**.

**Lose less time**
- Each chat works in the background, so you can start the next task meanwhile. Chats that wait for you come first, and you get a notification.
- When Claude asks something, the answers are buttons in the chat, with the one it recommends marked. Pick one, several, or write your own. Permissions and plans work the same way, and Claude Code's own screen stays one click away, so everything it can do works.
- **A window for each project.** When you open a folder, choose whether it gets its own window, and whether its list shows only the agents and subagents of that project or those of all. Windows share your settings, and open again at the next start.
- **New chat** opens an empty chat. Type `/` for commands and `@` for files. Drop files, images and videos anywhere on the chat, or paste them. Only what you add goes with a message, never the file that happens to be open.
- **Show Claude a video**, for example a recording of a bug. Claude can't watch videos, so Claudus reads it on your computer and sends up to 24 pictures of the moments where something changes, each with its time. The tag in the message says how many tokens that takes. MP4, MOV and WebM usually work.
- **Explain it in the video.** Claudus can also write down what is said, so Claude knows what you mean while you show it. Choose the languages you speak, and Claudus suggests a language model that fits them. [Whisper](https://github.com/ggml-org/whisper.cpp) is included and runs on your computer: the sound stays there, and only the text goes to Claude. The language model (190 MB to 1.1 GB) comes from huggingface.co, once, when you click **Download**. You can read it before you send it, or leave it out.
- When a chat is ready and you are done with it, **Mark as ended** takes it out of the way. The conversation is kept, and your next message starts it again. A chat that is open in a terminal or another editor is only moved in the list.
- Before a big task that splits into independent parts, Claude asks whether subagents should share the work. That is faster and uses more of your plan, so you see how much of it is used already. Small tasks start right away.
- Earlier chats can be opened and continued. A chat that is open in a terminal or another editor continues in a copy.
- **What you have not sent is kept**, for each chat and each commit message, also when Claudus closes or restarts for an update. A pencil in the list shows where something is waiting.
- **Find in this chat** (⌘F, Ctrl+F) goes from one match to the next, newest first. It also looks in folded steps and in what commands printed, and opens them for you.
- **Search in all chats** finds what you or Claude said, in every project, also in chats that ended long ago. You see each match with what was said around it, and one click opens the chat at that message. Put words in quotes to find them exactly like that. It all stays on your computer, and nothing is stored a second time.
- **What each chat used** shows which chats use up your plan: in these 5 hours, this week or longer, by chat, subagent and model, and whether it went into new text, answers, or reading a long chat again. The dollars are what the same work costs at Anthropic's API prices.
- **Opus + Sonnet** is one of the models to choose from: Opus writes the plan, and Sonnet does the work once you approve it. That costs less than Opus alone. It is Claude Code's own `opusplan`, which its list does not show.
- **Several Claude accounts side by side**, such as one for work and one of your own. Choose the account when you start a chat, and see the limits of the one you are using. All chats are in one list, with the account next to them. [More about it](#your-account)
- **Remote control** is on for new chats, so you can follow and answer them on claude.ai or your phone. One click turns it off. While it is on, the conversation is also stored on Anthropic's servers.
- **Tune up** gathers the checks that make Claude Code cheaper and better, such as `/doctor prompt-audit`, `/context` and `/skill-doctor`.

**More for Claude to work with**
- **Connect your services with one click**: Gmail, Google Calendar, Google Drive, Slack, Stripe, Notion, Linear, Jira and Confluence, Sentry, Figma, Vercel, Supabase, Cloudflare, Airtable and Todoist. Press **Connect** under **Extensions**, **Services**, sign in on the page that opens, and Claude can use it in every new chat. You see what Claude can do there, with examples to start from. Others work with their address. [How your sign-in stays safe](docs/catalog.md#services)
- **Extensions** offers tools and skills for Claude, each with examples to start from: a browser to try out your site (Playwright), speed and errors of a page (Chrome DevTools), current documentation (Context7), and skills by Anthropic. You see what each one runs and sends before you add it. What you have already is marked with where it comes from, such as your claude.ai account or another plugin. [How they are chosen](docs/catalog.md)
- It also shows which programs are missing on your computer, such as Node.js, and lets Claude install them if you want.

**Yours to change**
- **Everything has a shortcut**, also each model, the effort and when Claude asks you. Change any of them under **Settings**, **Shortcuts**: click it and press the keys you want. Claudus says when keys are taken or belong to your system. Claude Code's commands and what extensions add can have one too.
- Shortcuts go by the letters on your keyboard, so they also work on a French or a Russian one.
- Settings are in tabs: general, look, code, chat, new chats, accounts, shortcuts, videos and updates. The search at the top finds them too.
- **Themes in the colors of your stack**: 21 languages and 11 frameworks in the colors of their logos, dark and light. Choose **Project** under **Settings**, **Look**, and each project gets the colors of what it is made with, so you see at once where you are. Dracula, Nord, Catppuccin, Tokyo Night, Gruvbox, Solarized and more are there too.
- **Your VS Code theme** comes along with one click, also from Cursor, Windsurf and VSCodium. Claudus finds the themes that are on your computer.
- **Little office**, next to Files and Changes: every agent is a person at a desk, with a room for each project. Who needs you turns around and raises a hand, and the cat keeps company. Click someone to open the chat. One switch turns it off.
- **The office in 3D**: subagents come in and sit down at the round table of their agent. The agent brings them their task, and they bring back what they found. Who needs you stands in front of your desk, and new answers lie on it. Drag to turn it, scroll to come closer, and make the panel large with ⌥⇧⌘E.
- **Your own character in the office**: choose how you look and take your chair. An agent that brings you an answer has a coffee with you, until someone needs you. Click the floor to walk there, or the coffee machine, the sofa, the table tennis or the cat.
- **A reminder to take a break**, if you want one: after 50 minutes at the screen, or 25, 45, 60 or 90. It suggests something that fits the time of the day, such as a stretch, a short walk or lunch, and your character does it too. Five minutes away from the keyboard count as a break. Claudus only asks the system how long ago you last used the keyboard or the mouse, and that stays on your computer.
- Text size, defaults for new chats, and [extensions](docs/extensions.md): commands, chat templates, themes and panels. Install them from a link, make your own, or let Claude build one. From a theme or a panel, one click leads to the page of its extension, with its settings.

| Action | macOS | Linux and Windows |
| :- | :- | :- |
| Commands, files, chats and settings | ⌘K | Ctrl+Shift+K |
| New chat | ⌘N | Ctrl+Shift+N |
| Find in this chat | ⌘F | Ctrl+F |
| Search in all chats | ⇧⌘F | Ctrl+Shift+F |
| Next agent that needs you, or new answer | ⌘J | Ctrl+Shift+J |
| Chat 1 to 9 of the list | ⌘1 to ⌘9 | Ctrl+1 to Ctrl+9 |
| Go to the message | ⌘Esc | Alt+M |
| Add selected lines to the message | ⌘L | Ctrl+Shift+L |
| Choose the model | ⇧⌘I | Ctrl+Shift+I |
| Use one model right away | ⌥⌘1, ⌥⌘2… | Alt+1, Alt+2… |
| More or less effort | ⌥⌘↑, ⌥⌘↓ | Alt+↑, Alt+↓ |
| Ultracode on or off | ⌥⌘U | Alt+U |
| Choose when Claude asks you | ⇧⌘M | Ctrl+Shift+M |
| Choose the account for a new chat | ⌥⌘A | Alt+A |
| See what each chat used | ⌥⇧⌘U | Alt+Shift+S |
| Stop the answer | ⌘. or Esc | Ctrl+Shift+. or Esc |
| Review the changes | ⇧⌘D | Ctrl+Shift+D |
| Commit | ⇧⌘K | Alt+K |
| Format the file | ⌥⇧⌘F | Alt+Shift+F |
| Next or previous problem | F8, ⇧F8 | F8, Shift+F8 |
| Ways to fix the problem here | ⌥⌘. | Alt+. |
| Fix all that can be fixed | ⌥⇧⌘X | Alt+Shift+X |
| Who changed a line, on or off | ⌥⌘G | Alt+G |
| Next tab (chat and files) | Ctrl+Tab | Ctrl+Tab |
| Open a web page | ⌘T | Alt+I |
| Go to the address of the page | ⌥⇧⌘G | Alt+Shift+G |
| Back, forward | ⌘[, ⌘] | Alt+←, Alt+→ |
| Little office | ⌥⇧⌘D | Alt+Shift+D |
| Make the panel of an extension large, or small again | ⌥⇧⌘E | Alt+Z |
| Connect a service | ⌥⌘S | Alt+S |
| Take a break, or end it | ⌥⌘B | Alt+Shift+K |
| Terminal | Ctrl+` | Ctrl+` |
| Run the project | ⌘R | Ctrl+Shift+R |
| Next part of the window | F6 | F6 |
| All shortcuts | ⌥⌘, | Alt+, |

Hold ⌘ (Ctrl on Linux and Windows) to see the numbers of the chats. In a menu, press the number of what you want.

## Limits

- A chat open in another terminal can be read here. A message you send goes on in a copy, unless you type `/background` there first.
- Reasoning is a summary written by Claude Code, and only in chats started while the switch is on.
- While an agent waits for a decision, the question takes the place of the message box. A click or a number key answers it. If Claudus can't read a question, it shows Claude Code's own screen instead.
- New chats are told to ask with answers to choose from, to offer subagents for big tasks, to count the steps of their tasks, and to write down where a file for you is. You can turn off the first two in the settings, and the counting with the task list, under the eye button. Whether a task is big enough for subagents is Claude's own judgment.
- A progress bar shows what Claude counted, not when it will be finished. It can go back when there turns out to be more to do. Chats that were not started in Claudus don't count, so their bar only shows that work is going on, with the time and the number of steps.
- Whisper writes words down wrong now and then, above all names and technical terms, and in some languages, such as Armenian or Persian, often. Claude is told so. One video should have one language. Of videos longer than an hour, the first hour is written down. On a Mac with an M chip it takes a few seconds for a short video. Other computers need longer, with the two larger language models sometimes longer than the video lasts.
- A published page opens here as long as its file is on this computer. After that, a button opens it on claude.ai.
- A path in an answer can be clicked when it exists on this computer. Paths on network shares are left alone, because looking at one would contact that server.
- Agent view is a research preview, and the format of Claude Code's conversation files is not a stable interface. If an update breaks the message view, the terminal button still works.
- Claudus only says that an agent has finished when it worked for a minute or longer, and only when you are not looking at its project. Failures are always said. Only agents that run in the background are marked and reported, not chats that are open in a terminal or another editor.
- "Since this chat began" compares with the last commit from before the chat. In a folder that several chats share, it also shows what the others committed.
- Unsent messages are kept for 60 days, with their files and images. A video has to be added again after a restart.
- Search in all chats looks at what was said, not at the output of steps or the work of subagents. It finds the chats that Claude Code still has: it deletes old ones after 30 days, unless you set `cleanupPeriodDays` in its settings to more.
- What each chat used is counted from the chats on this computer. Small requests that Claude Code makes in the background are not in them, and neither is what you use on claude.ai or on another computer. How the plan limits weigh each model is not public, so the shares go by the API prices.
- Claude Code does not say that a chat has Opus + Sonnet, only which of the two is at work. If you choose it on Claude Code's own screen, Claudus shows that model instead.
- The context percentage and the figures that update while Claude works need an agent started in Claudus. For others you see the number of tokens.
- A connector you added on claude.ai itself, such as Context7, is not recognized as something you have already.
- ESLint, Prettier and the other tools must be part of the project or installed on your computer. Claudus brings none. Yarn's Plug'n'Play is not supported.
- Once you allow the tools of a project, their settings also run after Claude changed them. You can take that back under **Settings**, **Code**.
- Biome only checks what is saved. Changes checks up to 300 files, none of them larger than 1 MB.
- No language servers beyond Monaco's built-in ones, so completion and "go to definition" don't work across files. Extensions of VS Code don't run here.

## Your account

Claudus never sees your Claude login. **Sign in**, **Switch account** and **Sign out** run Claude Code's own `claude auth` commands, so they apply to your terminal and other editors too.

### Several accounts

Under **Settings**, **Accounts**, add another account and sign in to it. With one account, nothing in the window changes.

- Each account has its own sign-in, limits, chats, tools and settings, in a folder of its own such as `~/.claude-work`. This is [Claude Code's own way](https://code.claude.com/docs/en/authentication#log-in-with-multiple-accounts) to keep accounts apart (`CLAUDE_CONFIG_DIR`). Claudus only says which folder to use, and never reads or copies a sign-in.
- A new chat uses the account you had last in that project. You can choose another one under the message box. A chat stays with its account.
- When you add an account, it can follow your own `CLAUDE.md` and rules too, and get the tools and skills you have from Extensions. Your other settings, your own skills and your MCP servers stay with the account they were made for. What is in a project counts for every account.
- Claude Code asks once per account whether you trust a project.
- Claudus never changes the account by itself, also not when a limit is reached.
- Your terminal and other editors keep using the first account. To use another one there, on a Mac or Linux, start `CLAUDE_CONFIG_DIR=~/.claude-work claude`.
- An account you take off the list keeps its folder, with its chats and its sign-in.
- On a Mac this needs Claude Code 2.1.326 or newer. Two sign-ins with Anthropic Console, which you pay by use, are not kept apart this way.

## Web pages in Claudus

Claudus can run commands and change files, so a website must never get hold of it. That is why a page in a tab is not a part of the window:

- Each page runs in a view of its own, in Chromium's sandbox, without Node.js and without any code of Claudus in it. There is nothing in the page through which it could ask Claudus for something.
- Cookies and sign-ins of websites have a store of their own, apart from Claudus. **Settings**, **General**, **Forget what websites stored** empties it.
- Pages get no camera, microphone, location, notifications or USB devices, can't start other programs, and can't download files. A click opens a download in your browser instead.
- Pages go to `http` and `https` addresses only, never to files on your computer. A new tab opens only after you clicked or typed in the page. Otherwise Claudus asks you.
- A page with a wrong certificate stays closed, and your own certificates are not shown to websites.
- What a page says goes to Claude only when you add it to your message.
- What Claude writes, and the pages it makes, still can't show other websites inside them.

What is different from your browser: there are no warnings about known dangerous sites, no password manager and no extensions, and the address bar takes addresses, not searches. Some websites, Google among them, may refuse a sign-in here. A message box that a website opens does not say which site it comes from. The button at the right of the address bar opens the page in your browser.

## Build it yourself

You need Node 22.12 or later.

```bash
git clone https://github.com/HHAKOBIAN/claudus.git
cd claudus
npm install
npm run dev
```

On Linux, `npm install` compiles the terminal module, so it also needs Python, make and a C++ compiler. `npm run speech` builds Whisper, which needs CMake and a C++ compiler. Without it, Claudus works and only leaves out the sound of videos. `npm run dist` builds the installers for the system you run it on.

## How it is built

Electron, Vue, Monaco, xterm.js, node-pty and three.js.

- `src/main`: runs `claude`, git and terminals, keeps the windows (`windows.ts`), knows the folder of each Claude account (`accounts.ts`), writes down speech (`speech.ts`), knows when it is time for a break (`breaks.ts`), and installs updates (`updates.ts`). Web pages in tabs are views of their own, with their own storage and no preload script (`web.ts`). All conversations are read for the search and the usage in a thread of its own (`archive.worker.ts`). How each kind of project is started is in `src/shared/stacks.ts`. File access is limited to folders of your agents and folders you open (`roots.ts`). Extension panels are served with rules that match their permissions (`extensions.ts`).
- `src/preload`: the only calls the interface can make.
- `src/renderer`: the interface. `chat.ts` sends messages, `actions.ts` does what a shortcut or a menu item asks for, `video.ts` and `sound.ts` read videos, `bridge.ts` answers extension panels.
- `src/shared`: everything that needs no window, such as reading conversations, git status and extension files. `shortcuts.ts` has every shortcut with its usual keys.
- `examples/extensions`: the extensions included with the app.
- `catalog`: unchanged copies of the skills offered for Claude. `src/shared/catalog.ts` lists them and the tools.

`npm test` runs the unit tests. `npm run e2e` drives the real app with a stand-in for Claude Code, on macOS, Linux and Windows. On a Linux machine without a screen, use `xvfb-run -a npm run e2e`. To run one part: `npm run e2e -- files`. The part `speech` listens to a video with the real Whisper, once `npm run speech` and `node scripts/speech.mjs model` have been run. The part `claude` installs the real Claude Code from the setup guide, so it only runs on build machines. `test/update.mjs` lets an installed app replace itself with a newer one. Each release has to pass that before it is published.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems as described in [SECURITY.md](SECURITY.md).

## License

MIT. Bundled fonts (JetBrains Mono and Inter) use the SIL Open Font License. [Mediabunny](https://github.com/Vanilagy/mediabunny), which reads the sound of videos, is used unchanged under the MPL 2.0. See `licenses/`.
