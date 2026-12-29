/** Commands and scripts in an answer: what can be copied, saved and run. */

type Shell = 'sh' | 'powershell'
export interface Snippet {
  /** commands: lines as one types them in a terminal. script: a program of its own, which is also worth keeping as a file. */
  kind: 'commands' | 'script'
  /** What runs it: a shell, or for a script the program its first line names. */
  runs: Shell | 'bash' | 'zsh' | 'python3' | 'node' | 'ruby' | 'perl' | 'php'
  /** Without the "$" that some examples show in front of each command. */
  text: string
  /** For saving it. */
  file: string
}

const SH = ['bash', 'sh', 'zsh', 'shell', 'shellscript', 'console', 'shell-session', 'shellsession', 'terminal']
const PS = ['powershell', 'pwsh', 'ps1', 'ps']
const ENDS = { sh: 'sh', bash: 'sh', zsh: 'zsh', powershell: 'ps1', python3: 'py', node: 'mjs', ruby: 'rb', perl: 'pl', php: 'php' } as const
/** Programs that people type into a terminal. Anything else in an answer is more likely a name. */
const PROGRAMS = new Set(('git gh glab npm npx pnpm pnpx yarn bun bunx node deno corepack nvm fnm volta tsc vite python python3 pip pip3 pipx uv uvx poetry conda brew apt apt-get dnf yum pacman snap flatpak ' +
  'winget choco scoop docker docker-compose podman kubectl helm terraform ansible-playbook cargo rustc rustup go java javac mvn gradle make cmake ssh ssh-keygen ssh-copy-id scp rsync curl wget ls cat cp mv rm mkdir touch chmod chown ln ' +
  'tar zip unzip grep rg sed awk find ps kill pkill killall lsof du df tail head less echo export source php composer ruby bundle gem rails rake dotnet swift xcodebuild xcrun xcode-select pod flutter dart adb aws gcloud az cf wrangler ' +
  'vercel netlify claude ollama systemctl journalctl service nginx certbot psql pg_dump mysql sqlite3 redis-cli mongosh openssl ffmpeg xattr defaults launchctl sudo cd irm iwr setx').split(' '))
const PROMPT = /^\s*(?:[$%]|PS [^>\n]*>|❯)\s+/

/** "git status" is one, "git" alone and "price.ts" are not. */
export function isCommand(text: string): boolean {
  const [first, ...rest] = text.trim().replace(PROMPT, '').split(/\s+/)
  if (text.includes('\n')) return false
  // A path alone is a file, unless it can only be a script.
  if (!rest.length) return /^\.{1,2}\/[\w./-]+\.(?:sh|bash|ps1)$/.test(first)
  // Settings for this one command can come first: "PORT=3000 npm start".
  const at = [first, ...rest].findIndex((w) => !/^[A-Z_][A-Z0-9_]*=/.test(w))
  const word = [first, ...rest][at] ?? ''
  if (word === 'cd' && !/&&|;/.test(text)) return false
  return PROGRAMS.has(word) || /^(?:\.{1,2}|~)\/[\w./-]+$/.test(word)
}

/** Letters that are not shown, or that turn the order of the others around. What is on screen would not be what runs. */
export const hidden = (text: string): boolean => /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/.test(text)

/** Something the person has to fill in: "<your name>", "YOUR_TOKEN". */
export const gap = (text: string): string => /<[A-Za-z][\w .:-]*>|\b(?:YOUR|MY)_[A-Z0-9_]+\b/.exec(text)?.[0] ?? ''

/** An example can show what a command prints. Then only the lines with a "$" are typed. */
function typed(text: string): string {
  const lines = text.split('\n')
  if (!lines.some((l) => PROMPT.test(l))) return text
  const out: string[] = []
  let goesOn = false
  for (const l of lines) {
    if (PROMPT.test(l) || goesOn) out.push(goesOn ? l : l.replace(PROMPT, ''))
    goesOn = (PROMPT.test(l) || goesOn) && /[\\`]$/.test(l)
  }
  return out.join('\n')
}

/** Reads a block of code. Undefined when it is not for a terminal. */
export function snippetOf(code: string, lang: string): Snippet | undefined {
  const all = code.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '')
  if (!all) return undefined
  const program = /^#!\s*(?:\S*\/env\s+(?:-S\s+)?|\S*\/)([a-z]+)[\d.]*\b/.exec(all)?.[1]
  const lines = all.split('\n').filter((l) => l.trim() && !/^\s*#(?!!)/.test(l))
  let runs: Snippet['runs'] | undefined
  if (program) runs = ({ sh: 'sh', dash: 'sh', bash: 'bash', zsh: 'zsh', python: 'python3', node: 'node', ruby: 'ruby', perl: 'perl', php: 'php', pwsh: 'powershell' } as const)[program]
  else if (SH.includes(lang)) runs = 'sh'
  else if (PS.includes(lang)) runs = 'powershell'
  else if (/^(?:python|python3|py)$/.test(lang) && /^if __name__ == ['"]__main__['"]:/m.test(all)) runs = 'python3'
  // Without a language it can be anything, such as what a program printed.
  else if (!lang && lines.length && lines.every(isCommand)) runs = 'sh'
  if (!runs) return undefined
  const text = program ? all : typed(all)
  if (!text.trim() || lines.every((l) => !l.trim())) return undefined
  const long = /^\s*(?:set -[a-z]|function\s|[\w-]+\s*\(\)\s*\{|(?:if|for|while|until|case)\s.*(?:;\s*(?:then|do)|\sin)?$|param\s*\(|foreach\s*\()/m
  const kind = program || runs === 'python3' || lines.length > 8 || long.test(text) ? 'script' : 'commands'
  // Many answers write the name of the file in its first lines.
  const named = /^(?:#!.*\n)?\s*#\s*(?:\S*\/)?([\w-][\w.-]*\.(?:sh|bash|zsh|ps1|py|m?js|rb|pl|php))\b/.exec(all)?.[1]
  return { kind, runs, text, file: named ?? `${kind === 'script' ? 'script' : 'commands'}.${ENDS[runs]}` }
}

/** One word for a shell on Mac and Linux, whatever is in it. */
export const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`

/** What runs it, for a shell on Mac and Linux. Nothing is written to a file. */
export function commandLine({ runs, text }: Pick<Snippet, 'runs' | 'text'>): string {
  // As in a terminal of one's own, so that the programs are found.
  if (runs === 'sh') return `bash -lc ${quoted(text)}`
  if (runs === 'bash' || runs === 'zsh') return `${runs} -lc ${quoted(text)}`
  if (runs === 'powershell') return `pwsh -NoProfile -Command ${quoted(text)}`
  return `${runs} ${{ python3: '-c', node: '--input-type=module -e', ruby: '-e', perl: '-e', php: '-r' }[runs]} ${quoted(runs === 'php' ? text.replace(/^(?:#!.*\n)?\s*<\?php/, '') : text)}`
}

// ---- Servers ----

const GIT = /(?:^|\.)(?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|sr\.ht|azure\.com)$/i
export const isServer = (name: unknown): name is string => typeof name === 'string' && /^\w[\w.@-]*$/.test(name) && name.length < 200

/** The names in the settings of ssh, without patterns and without the places where only git goes. */
export function sshHosts(config: string): string[] {
  const out: string[] = []
  let names: string[] = []
  const done = (): void => { out.push(...names); names = [] }
  for (const line of config.split(/\r?\n/)) {
    const [, key, value] = /^\s*(\w+)(?:\s*=\s*|\s+)(.*?)\s*$/.exec(line) ?? []
    if (!key) continue
    if (/^host$/i.test(key)) {
      done()
      names = value.replaceAll('"', '').split(/\s+/).filter((n) => isServer(n) && !GIT.test(n))
    } else if (/^match$/i.test(key)) done()
    else if ((/^hostname$/i.test(key) && GIT.test(value)) || (/^user$/i.test(key) && value === 'git')) names = []
  }
  done()
  return [...new Set(out)]
}
