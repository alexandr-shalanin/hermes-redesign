import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import deepseek from '@lobehub/icons-static-svg/icons/deepseek-color.svg'
import openai from '@lobehub/icons-static-svg/icons/openai.svg'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import qwen from '@lobehub/icons-static-svg/icons/qwen-color.svg'
import mistral from '@lobehub/icons-static-svg/icons/mistral-color.svg'
import grok from '@lobehub/icons-static-svg/icons/grok.svg'
import meta from '@lobehub/icons-static-svg/icons/meta-color.svg'
import kimi from '@lobehub/icons-static-svg/icons/kimi-color.svg'
import zhipu from '@lobehub/icons-static-svg/icons/zhipu-color.svg'
import opencode from '@lobehub/icons-static-svg/icons/opencode.svg'
import minimax from '@lobehub/icons-static-svg/icons/minimax-color.svg'
import type { ChatModel } from './data'

const brands = [
  [/deepseek/i, deepseek, 'DeepSeek'], [/claude|anthropic/i, claude, 'Anthropic'],
  [/gemini|gemma|google/i, gemini, 'Google'], [/gpt|openai|\bo[134]\b/i, openai, 'OpenAI'],
  [/qwen|alibaba/i, qwen, 'Qwen'], [/mistral|codestral/i, mistral, 'Mistral'],
  [/grok|xai/i, grok, 'xAI'], [/llama|meta-llama/i, meta, 'Meta'],
  [/kimi|moonshot/i, kimi, 'Moonshot'], [/glm|zhipu/i, zhipu, 'Zhipu'],
  [/minimax/i, minimax, 'MiniMax'], [/opencode/i, opencode, 'OpenCode'],
] as const

export function ModelMark({ model }: { model?: ChatModel }) {
  if (!model) return null
  const brand = brands.find(([pattern]) => pattern.test(model.id.split('/').at(-1) ?? model.id))
    ?? brands.find(([pattern]) => pattern.test(model.provider || ''))
  if (!brand) return null
  const [, src, name] = brand
  return <img className="model-mark" src={src} width={16} height={16}
    alt={name} title={name + ' · ' + (model.label || model.id)} />
}
