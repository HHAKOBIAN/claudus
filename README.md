# Flottille

A code editor for running several Claude Code agents at once. Agents on the left, the conversation in the middle, the agent's files on the right, a terminal underneath.

![Flottille](docs/screenshot.png)

Early version (0.1). Flottille runs the Claude Code you already have. It is not made or endorsed by Anthropic.

## Run it

You need Node 22 or later, git, and [Claude Code](https://code.claude.com/docs).

```bash
git clone https://github.com/HHAKOBIAN/flottille.git
cd flottille
npm install
npm run dev
```

On Linux, `npm install` compiles the terminal module, so it also needs Python, make and a C++ compiler. On Windows, Claude Code must be the native install (`claude.exe`).

`npm run dist` builds an installer for the system you run it on. It is not signed.

## What it does

**Agents**
- Lists every background agent, with those waiting for you first, and notifies you when one needs an answer.
- Starts new ones from a description or a template.

**Conversation**
- Messages on top, one input line at the bottom. Type `/` for commands and `@` for files, or paste an image.
- Only what you add goes with a message. The file open in the editor is never sent by itself.
- Shows the model, the mode, how full the context is, and your 5-hour and weekly limits if your plan has them.
- When an agent asks something, Claude Code's own question appears under the messages. One button shows its full screen, so everything Claude Code can do works.

**Files and git**
- Shows the files and changes of the worktree that agent is editing.
- Says in plain words where the repository stands: uncommitted changes, commits to push or pull, conflicts. **Check** asks the remote what is new and changes nothing on your computer.
- Never overwrites an agent's edit. If a file changed on disk while you were editing, it asks which version to keep.

**Yours to change**
- Themes, text size, and [extensions](docs/extensions.md): commands, agent templates, themes and panels. Install them from a link, make your own, or let Claude build one.
- **Tune up** gathers the checks that make Claude Code cheaper and better, such as `/doctor prompt-audit`, `/context` and `/skill-doctor`.

| Action | macOS | Linux and Windows |
| :- | :- | :- |
| Commands, files and settings | ⌘K | Ctrl+Shift+K |
| New agent | ⌘N | Ctrl+Shift+N |
| Next agent that needs you | ⌘J | Ctrl+Shift+J |
| Go to file | ⌘P | Ctrl+Shift+P |
| Add selected lines to the message | ⌘L | Ctrl+Shift+L |
| Save | ⌘S | Ctrl+S |
| Terminal | Ctrl+` | Ctrl+` |

**Help** in the app lists the rest.

## Limits

- Sessions open in another terminal can be read, but you can't write to them until you type `/background` there.
- Nothing is sent while an agent is waiting for a decision, because Enter would answer it.
- Agent view is a research preview, and the format of Claude Code's conversation files is not a stable interface. If an update breaks the message view, the terminal button still works.
- The context percentage and the figures that update while Claude works need an agent started in Flottille. For others you see the number of tokens.
- No language servers beyond Monaco's built-in ones.

## Your account

Flottille never sees your Claude login. **Sign in**, **Switch account** and **Sign out** run Claude Code's own `claude auth` commands, so they apply to your terminal and other editors too.

## How it is built

Electron, Vue, Monaco, xterm.js and node-pty.

- `src/main`: runs `claude`, git and terminals. File access is limited to folders of your agents and folders you open (`roots.ts`). Extension panels are served with rules that match their permissions (`extensions.ts`).
- `src/preload`: the only calls the interface can make.
- `src/renderer`: the interface. `chat.ts` sends messages, `bridge.ts` answers extension panels.
- `src/shared`: everything that needs no window, such as reading conversations, git status and extension files.
- `examples/extensions`: the extensions included with the app.

`npm test` runs the unit tests. `npm run e2e` drives the real app with a stand-in for Claude Code, on macOS and Linux. On a Linux machine without a screen, use `xvfb-run -a npm run e2e`. To run one part: `npm run e2e -- files`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems as described in [SECURITY.md](SECURITY.md).

## License

MIT. Bundled fonts (JetBrains Mono and Inter) use the SIL Open Font License. See `licenses/`.
