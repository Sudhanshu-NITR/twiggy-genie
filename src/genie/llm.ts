/** Minimal OpenAI-compatible chat client with streaming and tool calls. Works with Gemini, Groq, OpenRouter and OpenAI endpoints. */
import { config } from '../config.js';
import { AppError } from '../domain/errors.js';

/**
 * Providers may attach their own fields to a tool call (Gemini 3 puts a thought signature there) and require them
 * back unchanged in the next request, so anything besides id/type/function is kept as received.
 */
export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string }; [extra: string]: unknown }
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}
export interface ToolDef { type: 'function'; function: { name: string; description: string; parameters: unknown } }
export interface LlmRequest {
  messages: ChatMessage[];
  tools?: ToolDef[];
  toolChoice?: 'auto' | 'none';
  onText?: (delta: string) => void;
  signal?: AbortSignal;
}
export interface LlmResponse { content: string; toolCalls: ToolCall[]; usage: { promptTokens: number; completionTokens: number; cachedTokens?: number } }
export interface LlmClient { readonly model: string; chat(req: LlmRequest): Promise<LlmResponse> }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Extra tool-call fields can arrive split across stream chunks; objects are merged, strings concatenated. */
function mergeExtra(a: unknown, b: unknown): unknown {
  if (a === b) return a; // a provider repeating the same value in each chunk must not double it
  if (typeof a === 'string' && typeof b === 'string') return a + b;
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
    for (const [k, v] of Object.entries(b as Record<string, unknown>)) out[k] = k in out ? mergeExtra(out[k], v) : v;
    return out;
  }
  return b;
}

/**
 * Gemini 3 rejects a request whose history has a function call without a thought signature. Calls that our own code
 * puts into the history (placing the order after the user's yes) get Google's documented placeholder instead.
 */
export function injectedCallExtras(): Record<string, unknown> {
  return config.llm.provider === 'gemini' ? { extra_content: { google: { thought_signature: 'skip_thought_signature_validator' } } } : {};
}

/** The agent sends the static prompt and the live state as two system messages (Claude caches the first); here they are joined. */
function mergeLeadingSystem(messages: ChatMessage[]): ChatMessage[] {
  let n = 0;
  while (messages[n]?.role === 'system') n++;
  if (n < 2) return messages;
  return [{ role: 'system', content: messages.slice(0, n).map((m) => m.content ?? '').join('\n\n') }, ...messages.slice(n)];
}

export class OpenAiCompatibleClient implements LlmClient {
  constructor(private opts: { baseUrl: string; apiKey: string; model: string; temperature?: number } = config.llm) {}
  get model(): string { return this.opts.model; }

  async chat(req: LlmRequest): Promise<LlmResponse> {
    if (!this.opts.apiKey) {
      throw new AppError('LLM_UNAVAILABLE', 'Genie has no LLM key configured.', 'Set ANTHROPIC_API_KEY, GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY or LLM_API_KEY + LLM_BASE_URL + LLM_MODEL.');
    }
    const body = JSON.stringify({
      model: this.opts.model,
      messages: mergeLeadingSystem(req.messages),
      temperature: this.opts.temperature ?? 0.2,
      stream: true,
      stream_options: { include_usage: true },
      // Tools are always declared so earlier tool calls in the history stay valid; 'none' only forbids new calls.
      ...(req.tools?.length ? { tools: req.tools, tool_choice: req.toolChoice ?? 'auto' } : {}),
    });
    let lastError = '';
    for (let attempt = 0; attempt < 4; attempt++) {
      let streamed = false;
      try {
        const res = await fetch(`${this.opts.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${this.opts.apiKey}` },
          body,
          signal: req.signal ?? AbortSignal.timeout(90_000),
        });
        if (res.status === 429 || res.status >= 500) {
          lastError = `${res.status} ${(await res.text()).slice(0, 300)}`;
          const retryAfter = Number(res.headers.get('retry-after'));
          await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * 2 ** attempt, 20_000));
          continue;
        }
        if (!res.ok || !res.body) throw new AppError('LLM_UNAVAILABLE', `LLM request failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
        return await this.readStream(res.body, (d) => { streamed = true; req.onText?.(d); });
      } catch (e) {
        if (e instanceof AppError || streamed || req.signal?.aborted) throw e;
        lastError = String(e);
        await sleep(1000 * 2 ** attempt);
      }
    }
    throw new AppError('LLM_UNAVAILABLE', `The language model is unavailable right now (${lastError.slice(0, 200)}).`, 'Try again in a moment.');
  }

  private async readStream(stream: ReadableStream<Uint8Array>, onText: (d: string) => void): Promise<LlmResponse> {
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    const calls: ToolCall[] = [];
    const usage = { promptTokens: 0, completionTokens: 0 };
    const handle = (line: string) => {
      if (!line.startsWith('data:')) return;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') return;
      let chunk: any;
      try { chunk = JSON.parse(data); } catch { return; }
      if (chunk.error) throw new AppError('LLM_UNAVAILABLE', `LLM error: ${JSON.stringify(chunk.error).slice(0, 300)}`);
      if (chunk.usage) {
        usage.promptTokens = chunk.usage.prompt_tokens ?? usage.promptTokens;
        usage.completionTokens = chunk.usage.completion_tokens ?? usage.completionTokens;
      }
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) return;
      if (typeof delta.content === 'string' && delta.content) { content += delta.content; onText(delta.content); }
      for (const tc of delta.tool_calls ?? []) {
        // Providers differ: some stream arguments in pieces by index, some send whole calls without an index.
        let slot = typeof tc.index === 'number' ? calls[tc.index] : tc.id ? calls.find((c) => c.id === tc.id) : calls[calls.length - 1];
        if (!slot || (typeof tc.index !== 'number' && tc.id && slot.id !== tc.id)) {
          slot = { id: tc.id ?? `call_${calls.length}_${Date.now()}`, type: 'function', function: { name: '', arguments: '' } };
          if (typeof tc.index === 'number') calls[tc.index] = slot; else calls.push(slot);
        }
        if (tc.id) slot.id = tc.id;
        for (const [k, v] of Object.entries(tc)) if (!['index', 'id', 'type', 'function'].includes(k) && v != null) slot[k] = mergeExtra(slot[k], v);
        if (tc.function?.name) slot.function.name = tc.function.name;
        if (typeof tc.function?.arguments === 'string') slot.function.arguments += tc.function.arguments;
      }
    };
    for await (const part of stream as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(part, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        handle(buffer.slice(0, nl).trim());
        buffer = buffer.slice(nl + 1);
      }
    }
    if (buffer.trim()) handle(buffer.trim());
    return { content, toolCalls: calls.filter(Boolean).filter((c) => c.function.name), usage };
  }
}
