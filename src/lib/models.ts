const WORDS: Record<string, string> = {
  gpt: 'GPT',
  glm: 'GLM',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  kimi: 'Kimi',
  minimax: 'MiniMax',
  mimo: 'MiMo',
  llama: 'Llama',
  claude: 'Claude',
}

/**
 * Short readable name for a model id: the provider prefix is dropped and
 * version pairs read as decimals. `opencode-go/deepseek-v4.1-flash` becomes
 * `DeepSeek V4.1 Flash`, `claude-haiku-5-5` becomes `Claude Haiku 5.5`.
 */
export function displayModelName(id: string): string {
  const base = id.split('/').pop() ?? id
  const text = base.replace(/(\d)-(\d)/g, '$1.$2')

  return text
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase()
      if (WORDS[lower]) return WORDS[lower]
      if (/^v\d/.test(lower)) return `V${lower.slice(1)}`
      if (/^\d/.test(lower)) return lower.toUpperCase()
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}
