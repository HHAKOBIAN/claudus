# Tools, skills and services for Claude

**Extensions** in Claudus offers a short list of tools and skills for Claude Code. This page says how something gets on it and what "checked" means.

## What you get

- A **skill** is text that Claude reads. Claudus contains an unchanged copy of each one, in [catalog/](../catalog). You get exactly the text that was read, also when its maker changes it later. A test fails if a file differs.
- A **tool** is a program or a website that Claude can use. Its version is fixed. A newer one only comes with a newer Claudus, after another look.

Claudus writes the list to its data folder and gives it to Claude Code as a plugin marketplace named `claudus`. That happens when you add the first item, not before. Claude Code does the rest, so everything also appears in `/plugin` there, and works without Claudus.

## What you have already

Before Claudus offers something, it looks for it in the places Claude Code uses: your own skills and servers, those of the open project, your other plugins, and the skills of the claude.ai account you are signed in to. What works in every project is marked **You have this**, with where it comes from. What only the open project has can still be added for all of them.

Only names are compared. The settings of your servers, which can contain keys, are not passed on to the window.

## What was checked

For a skill: every file was read from start to end, also the programs in it. (For Excel files, the 39 schema files were only checked for being plain schemas.) It is only listed if

- it has a license that allows copying,
- it has no hooks, servers or other parts that start without being asked,
- it does not let Claude run every command, or edit files, without asking you,
- it does not tell Claude to install things that nobody looked at.

For a tool: who makes it, what it starts, what it sends and where, which options turn that off, and that it works with Claude Code. Not every line of its code was read.

This is a careful look, not a guarantee. The reading was done with Claude. A tool such as a browser shows Claude pages from the internet, and a page can contain text that tries to give Claude orders. Keep an eye on what Claude does, and don't let it work on pages you don't trust with anything it may not touch.

## Services

**Services** in Extensions connects Claude with what you use on the internet, with your own sign-in. Claude Code does the work: it connects, keeps the sign-in and uses the service. Claudus tells it which one, opens the page to sign in, and shows how it stands. You can do the same with `claude mcp` in a terminal, and what you connected there is in the list too.

There are two ways, because of what the makers allow:

| How | Which | Where the sign-in is kept |
| :- | :- | :- |
| Right from Claudus | Stripe, Notion, Linear, Jira and Confluence, Sentry, Figma, Vercel, Supabase, Cloudflare, Airtable, Todoist | On your computer, by Claude Code: on a Mac in the keychain, otherwise in its own folder |
| On claude.ai | Gmail, Google Calendar, Google Drive, Slack | In your claude.ai account |

Google and Slack only let in apps they know. Claude is one of them, so these are connected on claude.ai, and need a sign-in with a Claude account. With an API key they are not available.

- **Claudus never sees your sign-in.** The page always opens in your browser, never in a tab of Claudus.
- **Nothing is asked before you open Services.** Then Claude Code knocks at each service you have, to see whether it answers.
- **The window only gets the name, the state and the host of each one.** An address can contain a key, so the rest stays out.
- **If you cancel or the service refuses, nothing stays behind.**
- **Claude asks before it uses one**, unless you allowed that step or chose that it asks less. What a service sends, such as a mail, was often written by other people, and can contain text that tries to give Claude orders. Look at what Claude wants to do before you allow it.

Each service was looked up in the documentation of its maker, and its page to sign in was reached with Claude Code. Claudus has no part in what a service does with your data: the rules of its maker apply.

**Another one** takes the address of any other service ("MCP server"). It has to begin with `https://`. Nobody looked at those, so only connect what you trust. To let Claude only read in Supabase, for example, use `https://mcp.supabase.com/mcp?read_only=true`.

## Looked at and left out

| Name | Why |
| :- | :- |
| `skill-creator` | Ends any program that uses port 3117 without asking, and its tests can start hundreds of Claude sessions |
| `pr-review-toolkit` | Lets every shell command run without asking while it works, and edits code without being told to |
| `claude-code-setup` | Harmless itself, but sends people to tools nobody looked at and suggests to stop asking before edits |
| `claude-md-management` | Good, but Claude Code keeps names that start with "claude-" for Anthropic's own list. **Tune up** has a check for CLAUDE.md |
| `docx`, `pptx` | Good for Word and PowerPoint, but need LibreOffice, Node.js and more, and important parts don't work on Windows |

They are all by Anthropic, and fine if you know what they do. To add one, send `/plugin` on Claude Code's own screen.

## Suggest one

Open an issue with a link and what you use it for. To add one yourself, put the skill in `catalog/<name>`, or describe the tool in `src/shared/catalog.ts`, and add what you read to the test in `test/unit.test.ts`.
