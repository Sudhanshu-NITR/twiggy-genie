/** Minimal OpenAI-compatible chat client with streaming and tool calls. Works with Gemini, Groq, OpenRouter and OpenAI endpoints. */
import { config } from '../config.js';
import { AppError } from '../domain/errors.js';

export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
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
export interface LlmResponse { content: string; toolCalls: ToolCall[]; usage: { promptTokens: number; completionTokens: number } }
export interface LlmClient { readonly model: string; chat(req: LlmRequest): Promise<LlmResponse> }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class OpenAiCompatibleClient implements LlmClient {
  constructor(private opts: { baseUrl: string; apiKey: string; model: string; temperature?: number } = config.llm) {}
  get model(): string { return this.opts.model; }

  async chat(req: LlmRequest): Promise<LlmResponse> {
    if (!this.opts.apiKey) {
      throw new AppError('LLM_UNAVAILABLE', 'Genie has no LLM key configured.', 'Set GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY or LLM_API_KEY + LLM_BASE_URL + LLM_MODEL.');
    }
    const body = JSON.stringify({
      model: this.opts.model,
      messages: req.messages,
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
