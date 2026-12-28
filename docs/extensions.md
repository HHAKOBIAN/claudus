# Make a Flottille extension

An extension is a folder with a `flottille.json` file. It can add any of these:

- **themes**: colors for the whole app
- **commands**: prompts you use often, listed under "Commands and files"
- **templates**: starting points in the New agent window
- **panels**: small web pages next to Files and Changes

There is nothing to build or compile. Commands, templates and themes need no code at all.

## Start

1. Open **Extensions**, then **Make your own**.
2. Give it a name and choose what to start with. You can also describe what it should do and let Claude build it.
3. Edit the files and save. Flottille reloads the extension each time you save.

The files are in Flottille's data folder, under `extensions/<id>/`. **Extensions**, **Installed**, **Edit** opens them.

## flottille.json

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
  "panels": []
}
```

| Field | Needed | What it is |
| :- | :- | :- |
| `id` | yes | 2 to 50 lowercase letters, digits or dashes, starting with a letter. The folder has the same name. |
| `name` | yes | Shown in lists, at most 60 characters |
| `version` | yes | Any text, such as `1.0.0` |
| `description` | no | One sentence, at most 300 characters |
| `author` | no | Your name |
| `permissions` | no | What its panels may do, see [Permissions](#permissions) |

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
| `new-agent` | Opens the New agent window with the text filled in |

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
  { "name": "Forest", "type": "dark", "colors": { "window": "#0a100d", "panel": "#131b17", "accent": "#5cc8a0" } }
]
```

`type` is `dark` or `light`. Colors you leave out come from the built-in theme of that type. Write each as `#rrggbb`.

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

The new theme is under **Settings**, **Theme**.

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
    <script src="/flottille.js"></script>
    <link rel="stylesheet" href="/flottille.css" />
  </head>
  <body>
    <ul id="list"></ul>
    <script>
      flottille.on('agents', (agents) => {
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

Flottille provides both files, so don't create them:

- `/flottille.js` gives the page the `flottille` object described below. It also sets the theme colors as CSS variables: `var(--panel)`, `var(--text)`, `var(--accent)` and so on, plus `var(--on-accent)` for text on the accent color.
- `/flottille.css` is optional. It styles text, buttons and fields like the rest of the app. `class="primary"` makes a main button, `class="dim"` makes text less prominent.

Your own scripts, styles and images load with a relative address, such as `<script src="panel.js"></script>`.

Panels are narrow, often around 260 pixels. Put names of files and agents on the page with `textContent`, not `innerHTML`: they can contain anything.

### What a panel can do

Every call returns a promise. It fails with a clear message if something is not allowed or not possible.

| Call | Permission | What it does |
| :- | :- | :- |
| `flottille.agents()` | `agents` | List of `{ id, name, group, folder, waitingFor, startedAt }`. `group` is `needs`, `working`, `ready` or `ended`. |
| `flottille.changes()` | `files` | `{ folder, branch, files }` of the folder on screen. Each file has `path`, `status` (`M` edited, `A` or `?` new, `D` deleted), `added` and `removed`. |
| `flottille.files()` | `files` | Paths of all files in that folder, without those git ignores |
| `flottille.readFile(path)` | `files` | The text of one file |
| `flottille.openFile(path, { diff })` | `files` | Opens it in the editor. `diff: true` shows its changes. |
| `flottille.type(text)` | `type` | Adds text to the message of the conversation on screen, without sending it |
| `flottille.newAgent({ prompt, name, model, effort, permissionMode })` | `type` | Opens the New agent window, filled in |
| `flottille.openLink(url)` | `network` | Opens an https link in the browser |
| `flottille.load()`, `flottille.save(value)` | none | Reads and keeps one JSON value for this extension, at most 1 MB. `load` gives `null` the first time. |
| `flottille.toast(text)` | none | Shows a short message at the bottom |
| `flottille.on(event, fn)` | same as the call | Runs `fn` now and after each change. Events: `agents`, `changes`. With `theme`, `fn` runs only when the theme changes. |

A panel can't send a message or start an agent. The person always does that, so no extension can spend someone's plan or give Claude orders by itself.

### Permissions

People see these before they install:

| Permission | What they read |
| :- | :- |
| `agents` | See your agents: their names, folders and status |
| `files` | Read the files and changes of the folder on screen |
| `type` | Write text for Claude, which you still send yourself |
| `network` | Connect to the internet |

Ask only for what you use. If a new version asks for more, it stays off until the person agrees.

A panel runs in a closed frame. It has no access to Node, to the disk or to other panels. Without `network` it can't load or send anything over the internet, so libraries must be in the folder. With `network`, only `https` addresses work, and scripts still have to be in the folder. `localStorage` and cookies don't work: use `flottille.save`.

To look for errors, use **View**, **Toggle Developer Tools**.

## Share it

Put the folder in a public git repository, with `flottille.json` at the top. Others open **Extensions**, **Add**, and enter the link, such as `github.com/you/release-helper`. **Update** downloads the newest version.

You can also send the folder itself: **Add**, **Choose folder**.

## Examples

Flottille's repository has three in `examples/extensions`:

- `extra-themes`: themes only
- `everyday-prompts`: commands and templates
- `review-checklist`: a panel that lists changed files, remembers which you reviewed, and writes a question for Claude
