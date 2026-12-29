/** The way Anthropic recommends: https://code.claude.com/docs/en/setup */
export const installCommand = (platform: string): string =>
  platform === 'win32' ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash'
