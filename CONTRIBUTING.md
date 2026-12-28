# Contributing

Bug reports, ideas and pull requests are welcome. For anything large, open an issue first so nobody works for nothing.

You may not need to change the app at all: themes, commands, agent templates and panels can be [extensions](docs/extensions.md).

## Set up

You need Node 22 or later and git. Tests don't need Claude Code or an account.

```bash
npm install
npm run dev
```

Before you open a pull request:

```bash
npm run typecheck
npm test
npm run e2e
```

`npm run e2e` opens real windows for about 20 seconds. They ignore your mouse and keyboard. If a step fails, it prints where the screenshot is.

## What to keep in mind

- **The person decides.** Nothing is sent to Claude, and no agent is started, without someone pressing Enter or a button. No file is attached unless it was chosen.
- **No logins.** Claudus never reads or stores Claude credentials. Signing in happens in Claude Code itself.
- **Plain words.** Say what happens and what to do next. "2 commits to pull" is better than "behind by 2".
- **The interface has no direct access.** File, git and process work belongs in `src/main`, and paths go through `roots.ts`.
- **Extensions stay in their frame.** A new call in `bridge.ts` needs a permission that people understand before they install.
- **Few dependencies.** Explain in the pull request why a new one is worth it.

The icon is drawn in `build/icon.svg`. The `.png` and `.icns` next to it are made from it.

If you change how Claudus talks to Claude Code, try it once with the real one too. The stand-in in `test/fake-claude.mjs` only knows what we taught it.
