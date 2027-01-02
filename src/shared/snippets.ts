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
  'tar zip unzip which grep rg sed awk find ps kill pkill killall lsof du df tail head less echo export source php composer ruby bundle gem rails rake dotnet swift xcodebuild xcrun xcode-select pod flutter dart adb aws gcloud az cf wrangler ' +
  'vercel netlify claude ollama stripe firebase supabase heroku flyctl railway doctl hcloud tailscale fastlane playwright turbo nx systemctl journalctl service nginx certbot psql pg_dump mysql sqlite3 redis-cli mongosh openssl ffmpeg xattr defaults launchctl sudo cd irm iwr setx').split(' '))
const PROMPT = /^\s*(?:[$%]|PS [^>\n]*>|❯)\s+/

/** In Claude Code, "! aws login" is how a person runs a command, so Claude asks for one like that. */
const BANG = /^\s*!\s*(?=[\w./~])/

/** "git status" is one, "git" alone and "price.ts" are not. */
export function isCommand(text: string): boolean {
  const line = text.trim().replace(PROMPT, '')
  const [first, ...rest] = line.replace(BANG, '').split(/\s+/)
  if (text.includes('\n')) return false
  // A path alone is a file, unless it can only be a script.
  if (!rest.length) return /^\.{1,2}\/[\w./-]+\.(?:sh|bash|ps1)$/.test(first)
  // Settings for this one command can come first: "PORT=3000 npm start".
  const at = [first, ...rest].findIndex((w) => !/^[A-Z_][A-Z0-9_]*=/.test(w))
  const word = [first, ...rest][at] ?? ''
  if (word === 'cd' && !/&&|;/.test(text)) return false
  // With the "!" and a space, it can be any program.
  return PROGRAMS.has(word) || /^(?:\.{1,2}|~)\/[\w./-]+$/.test(word) || (/^! /.test(line) && word === first && /^[a-z][\w.+-]*$/.test(word))
}

const words = (s: string): Set<string> => new Set(s.split(' '))
/** Right before a "!", these say that a command follows. In French, a "!" with a space before it can also end a sentence. */
const LEADS = words('run running type typing enter execute executing try use using do paste start command with via or and then ' +
  'exécuter exécutez exécute executer executez lancer lancez lance taper tapez tape faire faites fais utiliser utilisez commande avec et ou puis ' +
  'ausführen führe tippe befehl mit ejecuta ejecutar ejecute escribe comando con')
/** A command in a sentence ends before one of these. None of them is a usual part of one. */
const ENDS_AT = words('and or then to so but in on at by for from with as if when once while until before after because since again now first here there please yourself manually locally ' +
  'the this that it is which who you your we a an – — et ou puis pour dans sur avec afin avant après depuis si quand ensuite maintenant ici vous-même toi-même le la les ce cette qui ' +
  'und oder dann um im auf mit damit bevor nachdem wenn bitte y o luego para en con antes después')

/**
 * Cuts a sentence at the commands in it that have a "!" but are not written as code: "Can you run ! aws login and sign in?"
 * Every second part is one. goesOn: something else follows this text, so a command that reaches its end may miss a part.
 */
export function atCommands(text: string, goesOn = false): string[] {
  const out = ['']
  let from = 0
  for (const m of text.matchAll(/(?<![^\s("'“«])!\s?(?=[\w./~])/g)) {
    if (m.index < from) continue
    const before = text.slice(from, m.index)
    const lead = /([\p{L}-]+)[:,]?\s*$/u.exec(before)?.[1].toLowerCase() ?? ''
    const apart = /\s{2}$/.test(before)
    if (before.trim() && !apart && !/[("'“«:\n]\s*$/.test(before) && !LEADS.has(lead)) continue
    const rest = text.slice(m.index + m[0].length)
    // With more space on both sides, nobody has to guess where it ends.
    const command = (apart && /^(?:\S+ )*\S+(?= {2})/.exec(rest)?.[0]) || upTo(rest)
    const end = m.index + m[0].length + command.length
    if ((goesOn && end === text.trimEnd().length) || !isCommand(`! ${command}`)) continue
    out[out.length - 1] += text.slice(from, m.index)
    out.push(text.slice(m.index, end), '')
    from = end
  }
  out[out.length - 1] += text.slice(from)
  return out
}
/** The words that belong to the command at the start of this text. */
function upTo(text: string): string {
  let end = 0
  for (const m of text.matchAll(/(?:"[^"\n]*"|'[^'\n]*'|[^\s"'“”«»])+/g)) {
    const word = m[0]
    // Only single spaces are inside of a command.
    if (end && (m.index !== end + 1 || text[end] !== ' ')) break
    // "npm i" goes on, "I" does not.
    if ((ENDS_AT.has(word.toLowerCase().replace(/[.,;:!?…]+$/, '')) && (end || !PROGRAMS.has(word))) || word === 'I' || word.startsWith('(')) break
    const bare = word.replace(/[,;:!?…]+$/, '').replace(/(?<=[^.])\.+$/, '').replace(/^([^(]*)\).*$/, '$1')
    if (bare) end = m.index + bare.length
    if (bare !== word) break
  }
  return text.slice(0, end)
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
  const given = code.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '')
  if (!given) return undefined
  // In a script, a "!" turns the result of a line around. In front of each line, it is the one of Claude Code.
  const all = given.split('\n').every((l) => !l.trim() || (BANG.test(l) && isCommand(l))) ? given.split('\n').map((l) => l.replace(BANG, '')).join('\n') : given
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
