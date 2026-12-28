/**
 * Claude Code commands offered in the palette and the Tune-up panel.
 * Source: https://code.claude.com/docs/en/commands
 *
 * tokens: the command makes Claude do work, so it counts against usage.
 * args:   the command needs text after it, so it is typed but not sent.
 */
export interface Command {
  name: string
  about: string
  group: string
  tokens?: boolean
  args?: boolean
}

const g = (group: string, list: Omit<Command, 'group'>[]): Command[] => list.map((c) => ({ ...c, group }))

export const COMMANDS: Command[] = [
  ...g('Tune up', [
    { name: '/doctor prompt-audit', about: 'Audit your CLAUDE.md and other instructions', tokens: true },
    { name: '/doctor', about: 'Check installation, settings, extensions and CLAUDE.md', tokens: true },
    { name: '/context all', about: 'See what fills the context window, item by item' },
    { name: '/usage', about: 'Session cost, plan limits and activity' },
    { name: '/skill-doctor', about: 'What each skill costs in context and how often it is used' },
    { name: '/fewer-permission-prompts', about: 'Build an allowlist from your past sessions', tokens: true },
    { name: '/insights', about: 'Report on how you use Claude Code and where it goes wrong', tokens: true }
  ]),
  ...g('Context', [
    { name: '/compact', about: 'Summarize the conversation to free context', tokens: true },
    { name: '/clear', about: 'Start a new conversation with empty context' },
    { name: '/rewind', about: 'Go back to an earlier point in the chat or code' },
    { name: '/autocompact', about: 'Choose how full context gets before compacting', args: true },
    { name: '/btw', about: 'Ask a side question without adding to the conversation', args: true, tokens: true },
    { name: '/recap', about: 'One-line summary of this session', tokens: true },
    { name: '/export', about: 'Export the conversation as text' }
  ]),
  ...g('Model', [
    { name: '/model', about: 'Switch model' },
    { name: '/effort', about: 'Set how hard Claude thinks', args: true },
    { name: '/fast', about: 'Toggle fast mode' },
    { name: '/output-style', about: 'Change how Claude writes its answers' }
  ]),
  ...g('Plan and build', [
    { name: '/plan', about: 'Write a plan before starting the work' },
    { name: '/goal', about: 'Keep working until a condition is met', args: true, tokens: true },
    { name: '/loop', about: 'Repeat a prompt while the session stays open', args: true, tokens: true },
    { name: '/batch', about: 'Split a large change across parallel agents', args: true, tokens: true },
    { name: '/fork', about: 'Copy this conversation into a new background agent' },
    { name: '/subtask', about: 'Give a side task to a background subagent', args: true, tokens: true },
    { name: '/tasks', about: 'See background work in this session' },
    { name: '/run', about: "Launch your project's app to see a change working", tokens: true }
  ]),
  ...g('Review and ship', [
    { name: '/code-review', about: 'Review the current diff for bugs', tokens: true },
    { name: '/security-review', about: 'Look for vulnerabilities in this branch', tokens: true },
    { name: '/simplify', about: 'Clean up the changed code', tokens: true },
    { name: '/ship', about: 'Commit, push, open a pull request and watch it', tokens: true },
    { name: '/diff', about: 'Review working tree changes in the conversation' }
  ]),
  ...g('Project setup', [
    { name: '/init', about: 'Create a CLAUDE.md for this project', tokens: true },
    { name: '/memory', about: 'Edit CLAUDE.md files and auto memory' },
    { name: '/permissions', about: 'Manage allow, ask and deny rules' },
    { name: '/mcp', about: 'Manage MCP servers' },
    { name: '/hooks', about: 'View hooks' },
    { name: '/skills', about: 'List skills and turn them on or off' },
    { name: '/plugin', about: 'Manage plugins' },
    { name: '/reload-plugins --force', about: 'Use tools and skills you just added in this conversation too' },
    { name: '/sandbox', about: 'Toggle sandbox mode' }
  ]),
  ...g('Session', [
    { name: '/rename', about: 'Rename this session' },
    { name: '/add-dir', about: 'Let Claude access another directory', args: true },
    { name: '/status', about: 'Version, model, account and connectivity' },
    { name: '/config', about: 'Open settings' },
    { name: '/debug', about: 'Turn on debug logging and troubleshoot', tokens: true },
    { name: '/help', about: 'All commands' }
  ])
]

export const TUNE_UP = COMMANDS.filter((c) => c.group === 'Tune up')
