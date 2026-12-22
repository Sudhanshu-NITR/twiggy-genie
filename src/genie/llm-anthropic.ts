/**
 * Claude client on the official Anthropic SDK. It implements the same LlmClient interface as the OpenAI-compatible
 * client, converting the agent's OpenAI-style history to Messages API blocks on each call.
 */
import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaContentBlock, BetaContentBlockParam, BetaMessageParam, BetaTextBlockParam, BetaToolUnion, MessageCreateParamsStreaming,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { config } from '../config.js';
import { AppError } from '../domain/errors.js';
import type { ChatMessage, LlmClient, LlmRequest, LlmResponse, ToolCall, ToolDef } from './llm.js';

/** Key on the first tool call of a turn that holds the assistant's original content blocks (thinking included). */
const REPLAY = 'anthropic_content';
type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AnthropicOptions { apiKey?: string; model: string; effort?: Effort; maxTokens?: number; client?: Anthropic }

/** Thinking setup per model family. Haiku and Sonnet run with thinking off (fast chat); Opus and Fable cannot turn it off. */
export function thinkingFor(model: string, effort: Effort): Pick<MessageCreateParamsStreaming, 'thinking' | 'output_config' | 'betas' | 'fallbacks'> {
  const output_config = { effort };
  if (/haiku/.test(model)) return { thinking: { type: 'disabled' }, output_config: { effort: effort === 'xhigh' || effort === 'max' ? 'high' : effort } };
  if (/sonnet-5-5/.test(model)) return { thinking: { type: 'between_tools' }, output_config: { effort: effort === 'xhigh' || effort === 'max' ? 'high' : effort } };
  return {
    // The system prompt carries live state and earlier tool results get shortened, so thinking blocks from earlier
    // turns no longer match their prefix: drop them instead of failing the request.
    thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
    output_config,
    betas: ['thinking-binding-controls-2026-08-01', 'server-side-fallback-2026-07-01'],
    // On a safety refusal the API retries on a model picked for the refusal category.
    fallbacks: 'default',
  };
}

export function toAnthropicTools(tools: ToolDef[] = []): BetaToolUnion[] {
  return tools.map((t) => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: t.function.parameters as { type: 'object'; [k: string]: unknown },
    // Inputs stream as generated; the agent validates every input with the tool's zod schema before running it.
    eager_input_streaming: true,
  }));
}

function parseArgs(s: string): Record<string, unknown> {
  try { const v = s ? JSON.parse(s) : {}; return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

/**
 * OpenAI-style history to Messages API shape. Leading system messages become system blocks; the first is cached
 * (static prompt), later ones (live state) stay after the breakpoint. Tool results of one step share a user message.
 */
export function toAnthropicMessages(messages: ChatMessage[]): { system: BetaTextBlockParam[]; messages: BetaMessageParam[] } {
  const system: BetaTextBlockParam[] = [];
  const out: BetaMessageParam[] = [];
  const push = (role: 'user' | 'assistant', blocks: BetaContentBlockParam[]) => {
    const last = out[out.length - 1];
    if (last && last.role === role && Array.isArray(last.content)) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === 'system') {
      if (m.content) system.push({ type: 'text', text: m.content });
    } else if (m.role === 'user') {
      if (m.content) push('user', [{ type: 'text', text: m.content }]);
    } else if (m.role === 'tool') {
      push('user', [{ type: 'tool_result', tool_use_id: m.tool_call_id ?? '', content: m.content ?? '' }]);
    } else {
      const replay = m.tool_calls?.[0]?.[REPLAY] as BetaContentBlockParam[] | undefined;
      if (replay) { push('assistant', replay); continue; } // unchanged, so thinking blocks stay valid
      const blocks: BetaContentBlockParam[] = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const c of m.tool_calls ?? []) blocks.push({ type: 'tool_use', id: c.id, name: c.function.name, input: parseArgs(c.function.arguments) });
      if (blocks.length) push('assistant', blocks);
    }
  }
  if (system[0]) system[0].cache_control = { type: 'ephemeral' };
  if (out[0]?.role !== 'user') out.unshift({ role: 'user', content: [{ type: 'text', text: '(conversation start)' }] });
  return { system, messages: out };
}

/** Response blocks to the agent's shape. The full content rides on the first tool call so it can be replayed verbatim. */
export function fromAnthropicContent(content: BetaContentBlock[]): { text: string; toolCalls: ToolCall[] } {
  const text = content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const toolCalls: ToolCall[] = content.flatMap((b) => (b.type === 'tool_use'
    ? [{ id: b.id, type: 'function' as const, function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }]
    : []));
  if (toolCalls[0] && content.some((b) => b.type === 'thinking' || b.type === 'redacted_thinking')) toolCalls[0][REPLAY] = content;
  return { text, toolCalls };
}

export class AnthropicClient implements LlmClient {
  private client: Anthropic | undefined;
  constructor(private opts: AnthropicOptions = { apiKey: config.llm.apiKey, model: config.llm.model, effort: config.llm.effort }) {
    this.client = opts.client;
  }
  get model(): string { return this.opts.model; }

  async chat(req: LlmRequest): Promise<LlmResponse> {
    if (!this.client && !this.opts.apiKey) throw new AppError('LLM_UNAVAILABLE', 'Genie has no LLM key configured.', 'Set ANTHROPIC_API_KEY in .env.');
    this.client ??= new Anthropic({ apiKey: this.opts.apiKey, maxRetries: 3 });
    const { system, messages } = toAnthropicMessages(req.messages);
    const params: MessageCreateParamsStreaming = {
      model: this.opts.model,
      max_tokens: this.opts.maxTokens ?? 4096,
      system,
      messages,
      // Tools stay declared so earlier tool_use blocks remain valid; 'none' only forbids new calls.
      ...(req.tools?.length ? { tools: toAnthropicTools(req.tools), tool_choice: { type: req.toolChoice === 'none' ? 'none' : 'auto' } } : {}),
      ...thinkingFor(this.opts.model, this.opts.effort ?? 'low'),
      stream: true,
    };
    let final;
    try {
      const stream = this.client.beta.messages.stream(params, { signal: req.signal ?? AbortSignal.timeout(120_000) });
      stream.on('text', (d) => { if (d) req.onText?.(d); });
      final = await stream.finalMessage();
    } catch (e) {
      if (e instanceof Anthropic.APIError) {
        const body = e.error && typeof e.error === 'object' ? JSON.stringify(e.error).slice(0, 300) : e.message.slice(0, 300);
        throw new AppError('LLM_UNAVAILABLE', `The language model is unavailable right now (${e.status ?? 'network'} ${body}).`, 'Try again in a moment.');
      }
      throw e;
    }
    const { text, toolCalls } = fromAnthropicContent(final.content);
    if (final.stop_reason === 'refusal') {
      throw new AppError('LLM_UNAVAILABLE', 'The model declined to answer this message.', 'Rephrase the request and try again.');
    }
    if (final.stop_reason === 'max_tokens' && toolCalls.length) {
      throw new AppError('LLM_UNAVAILABLE', 'The model ran out of output tokens in the middle of a tool call.', 'Try again in a moment.');
    }
    const u = final.usage;
    return {
      content: text,
      toolCalls,
      usage: {
        promptTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
        completionTokens: u.output_tokens ?? 0,
        cachedTokens: u.cache_read_input_tokens ?? 0,
      },
    };
  }
}
