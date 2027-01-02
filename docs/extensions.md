# Make a Claudus extension

An extension is a folder with a `claudus.json` file. It can add any of these:

- **themes**: colors for the whole app
- **commands**: prompts you use often, listed under "Commands and files"
- **templates**: starting points for a new chat
- **panels**: small web pages next to Files and Changes
- **settings**: a page where people set your extension up

There is nothing to build or compile. Commands, templates and themes need no code at all.

## Start

1. Open **Extensions**, then **Make your own**.
2. Give it a name and choose what to start with. You can also describe what it should do and let Claude build it.
3. Edit the files and save. Claudus reloads the extension each time you save.

The files are in Claudus's data folder, under `extensions/<id>/`. To open them: **Extensions**, **Yours**, the extension, **Edit**.

## claudus.json

```json
{
  "id": "release-helper",
  "name": "Release helper",
  "version": "1.0.0",
  "description": "Prepares a release and keeps a checklist.",
  "author": "Ada",
  "permissions": ["files"],
  "commands": [],
  "templates": [],
  "themes": [],
  "panels": [],
  "settings": "settings.html"
}
```

| Field | Needed | What it is |
| :- | :- | :- |
| `id` | yes | 2 to 50 lowercase letters, digits or dashes, starting with a letter. The folder has the same name. |
| `name` | yes | Shown in lists, at most 60 characters |
| `version` | yes | Any text, such as `1.0.0` |
| `description` | no | One sentence, at most 300 characters |
| `author` | no | Your name |
| `permissions` | no | What its pages may do, see [Permissions](#permissions) |
| `settings` | no | Its own settings page, see [Settings](#settings) |

If something is wrong in the file, **Extensions** says which field and why.

## Commands

```json
"commands": [
  { "title": "Explain the open file", "about": "What it does and what uses it", "text": "Explain @{file}. Don't change anything.", "run": "here" }
]
```

- `text` is what Claude gets. `{file}` becomes the file open in the editor, with the selected lines if there are any. Write `@{file}` to let Claude read it.
- `run` says what happens when someone picks the command:

| `run` | What happens |
| :- | :- |
| `here` | Sends the text to the conversation on screen. This is the default. |
| `type` | Adds the text to the message, so the person can finish it and send it |
| `new-agent` | Opens a new chat with the text filled in |

Text can have line breaks (`\n`) only with `new-agent`.

## Templates

```json
"templates": [
  {
    "title": "Fix a bug",
    "about": "Reproduce it first, then fix it",
    "prompt": "Fix this bug. First write a test that fails because of it.\n\nThe bug: ",
    "model": "opus",
    "effort": "high",
    "permissionMode": "plan"
  }
]
```

Only `title` and `prompt` are needed.

- `model`: `fable`, `opus`, `sonnet`, `haiku`
- `effort`: `low`, `medium`, `high`, `xhigh`, `max`
- `permissionMode`: `plan`, `manual`, `acceptEdits`, `auto`

## Themes

```json
"themes": [
  {
    "name": "Forest",
    "type": "dark",
    "for": ["Vue", "Nuxt"],
    "colors": { "window": "#0a100d", "panel": "#131b17", "accent": "#5cc8a0" },
    "code": { "keyword": "#5cc8a0", "string": "#e6c07b" }
  }
]
```

`type` is `dark` or `light`. Colors you leave out come from the built-in theme of that type. Write each as `#rrggbb`. An extension can have 60 themes.

| Color | Used for |
| :- | :- |
| `window` | The space between the panels |
| `panel` | Panels, editor and terminal background |
| `raised` | Windows, menus and buttons |
| `hover`, `selected`, `line` | Row under the mouse, chosen row, borders |
| `text`, `strong`, `dim`, `faint` | Normal text, titles, less important text, line numbers |
| `accent` | Main buttons, links and focus |
| `needs` | Agents that wait for you, and warnings |
| `red`, `green`, `yellow`, `blue`, `magenta`, `cyan`, `orange`, `violet` | Code, terminal and changes |

`code` is optional and colors the parts of code: `comment`, `keyword`, `string`, `escape`, `number`, `type`, `tag`, `attribute`, `name` and `punctuation`. What you leave out gets one of the colors above.

`for` is optional too. It names what a project has to be made with for this theme to fit. People who chose **Project** as their theme then get it in those projects. Use the names under the **Run** button, such as `Nuxt`, `Django` or `Spring Boot`, or a language: `TypeScript`, `JavaScript`, `Python`, `Go`, `Rust`, `Java`, `Kotlin`, `C#`, `C`, `C++`, `PHP`, `Ruby`, `Dart`, `Swift` or `HTML`. A theme for the framework wins over one for the language.

A dark and a light theme of your extension belong together when their names begin with the same word, such as `Forest` and `Forest light`. The switch between dark and light then goes from one to the other.

The new theme is under **Settings**, **Look**. There, people also find the way back to the page of your extension.

## Panels

```json
"permissions": ["agents"],
"panels": [{ "title": "Agents", "page": "panel.html" }]
```

`page` is an HTML file in the extension folder. `title` is the name of its tab, at most 24 characters. An extension can have 5 panels.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <script src="/claudus.js"></script>
    <link rel="stylesheet" href="/claudus.css" />
  </head>
  <body>
    <ul id="list"></ul>
    <script>
      claudus.on('agents', (agents) => {
        document.getElementById('list').replaceChildren(...agents.map((a) => {
          const li = document.createElement('li')
          li.textContent = a.name + ': ' + a.group
          return li
        }))
      })
    </script>
  </body>
</html>
```

Claudus provides both files, so don't create them:

- `/claudus.js` gives the page the `claudus` object described below. It also sets the theme colors as CSS variables: `var(--panel)`, `var(--text)`, `var(--accent)` and so on, plus `var(--on-accent)` for text on the accent color.
- `/claudus.css` is optional. It styles text, buttons and fields like the rest of the app. `class="primary"` makes a main button, `class="dim"` makes text less prominent.

Your own scripts, styles and images load with a relative address, such as `<script src="panel.js"></script>`.

Panels are narrow, often around 260 pixels, until someone makes them large with the button at the top. Put names of files and agents on the page with `textContent`, not `innerHTML`: they can contain anything.

### What a panel can do

Every call returns a promise. It fails with a clear message if something is not allowed or not possible.

| Call | Permission | What it does |
| :- | :- | :- |
| `claudus.agents()` | `agents` | List of `{ id, name, group, folder, waitingFor, startedAt, shown }`. `group` is `needs`, `working`, `ready` or `ended`. `shown` is false for an agent of another project while the list shows only this one, so leave it out too. With `activity`, each also has `doing` (a few words), `done` and `total` (its tasks, such as 5 of 8), `unread`, `failed`, `subagents`, a list of `{ id, parent, name, working }`, and `told`, the last message to one of them in this turn: `{ to, id }`, or null. |
| `claudus.openAgent(id, subagent)` | `agents` | Shows this chat, or one of its subagents |
| `claudus.changes()` | `files` | `{ folder, branch, files }` of the folder on screen. Each file has `path`, `status` (`M` edited, `A` or `?` new, `D` deleted), `added` and `removed`. |
| `claudus.files()` | `files` | Paths of all files in that folder, without those git ignores |
| `claudus.readFile(path)` | `files` | The text of one file |
| `claudus.openFile(path, { diff })` | `files` | Opens it in the editor. `diff: true` shows its changes. |
| `claudus.type(text)` | `type` | Adds text to the message of the conversation on screen, without sending it |
| `claudus.newAgent({ prompt, name, model, effort, permissionMode })` | `type` | Opens a new chat, filled in |
| `claudus.breaks()` | `breaks` | `{ every, since, due, on, until, ideas }`. `every` is the reminder in minutes, 0 for none. `due` is the break that is suggested now and `on` the one that is going on, each `{ id, title, text, minutes, does }` or null. `since` and `until` are times in milliseconds. `ideas` lists all breaks there are. |
| `claudus.takeBreak(id)`, `claudus.endBreak()` | `breaks` | Starts one of these breaks, without `id` the one that fits best now, and ends it |
| `claudus.remindBreaks(minutes)` | `breaks` | Sets the reminder: 0, 25, 45, 50, 60 or 90 |
| `claudus.openLink(url)` | `network` | Opens an https link in the browser |
| `claudus.load()`, `claudus.save(value)` | none | Reads and keeps one JSON value for this extension, at most 1 MB. `load` gives `null` the first time. |
| `claudus.toast(text)` | none | Shows a short message at the bottom |
| `claudus.on(event, fn)` | same as the call | Runs `fn` now and after each change. Events: `agents`, `changes`, `breaks`, and `saved`, when another page of your extension saved something. With `theme`, `fn` runs only when the theme changes. |

A panel can't send a message or start an agent. The person always does that, so no extension can spend someone's plan or give Claude orders by itself.

### Permissions

People see these before they install:

| Permission | What they read |
| :- | :- |
| `agents` | See your agents: their names, folders and status |
| `activity` | See what each agent is doing right now, and its subagents |
| `files` | Read the files and changes of the folder on screen |
| `type` | Write text for Claude, which you still send yourself |
| `breaks` | See when it is time for a break, start one, and set the reminder |
| `network` | Connect to the internet |

Ask only for what you use. If a new version asks for more, it stays off until the person agrees.

A panel runs in a closed frame. It has no access to Node, to the disk or to other panels. Without `network` it can't load or send anything over the internet, so libraries must be in the folder. With `network`, only `https` addresses work, and scripts still have to be in the folder. `localStorage` and cookies don't work: use `claudus.save`. A form can't be submitted: use the click of a button.

To look for errors, use **View**, **Toggle Developer Tools**.

## Settings

```json
"settings": "settings.html"
```

An HTML file in the extension folder, for what people can change about your extension. It opens with **Settings of this extension** on the extension's page. The button at the top right of your panel leads to that page, and so do your theme and your shortcuts in the settings of Claudus.

It works like a panel, with the same files and the same calls. Keep what people choose with `claudus.save`, and let your panel hear about it at once:

```js
claudus.on('saved', (value) => draw(value ?? {}))
```

`save` replaces the whole value. If the panel and the settings page both keep something, load it first and change only your part.

## Shortcuts

You don't have to do anything for this. Everyone can give your commands, templates, themes and panels a shortcut under **Settings**, **Shortcuts**. A shortcut belongs to the title, so it is lost when you change that. For a panel, it is the place in the list that counts.

## Share it

Put the folder in a public git repository, with `claudus.json` at the top. Others open **Extensions**, **Add**, and enter the link, such as `github.com/you/release-helper`. **Update** downloads the newest version.

You can also send the folder itself: **Add**, **Choose folder**.

## Examples

Claudus's repository has these in `examples/extensions`:

- `extra-themes`, `colorful-themes`: themes only
- `language-themes`, `framework-themes`: themes that also color code, and fit projects
- `well-known-themes`: Dracula, Nord, Catppuccin and others, with the licenses of their makers
- `everyday-prompts`: commands and templates
- `little-office`: a panel that draws every agent at a desk, in the colors of the theme, flat or in 3D. It is a part of Claudus and on from the start. **Edit a copy** on its page gives you one to change, and removing that brings the original back.
- `review-checklist`: a panel that lists changed files, remembers which you reviewed, and writes a question for Claude, with a settings page
