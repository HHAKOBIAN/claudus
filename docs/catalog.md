# Tools and skills for Claude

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
