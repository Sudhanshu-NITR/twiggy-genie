import { beforeEach } from 'vitest';
import { resetClock } from '../src/clock.js';
import { initDb } from '../src/db/index.js';
import { createEvalUser } from '../src/services/auth.js';
import type { LlmClient, LlmRequest, LlmResponse, ToolCall } from '../src/genie/llm.js';

/** Fresh in-memory database, seeded from data/, before every test. */
export function freshDb(): void {
  beforeEach(() => { resetClock(); initDb(':memory:'); });
}

export const evalUser = (profile: Record<string, unknown> = {}) => createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', ...profile }).user;

let n = 0;
export const call = (name: string, args: Record<string, unknown> = {}): ToolCall => ({ id: `call_${++n}`, type: 'function', function: { name, arguments: JSON.stringify(args) } });

type Step = string | ToolCall[] | ((req: LlmRequest) => string | ToolCall[]);

/** A model that replays a script: each step is either text (ends the turn) or a list of tool calls. */
export class ScriptedLlm implements LlmClient {
  readonly model = 'scripted';
  requests: LlmRequest[] = [];
  constructor(private steps: Step[]) {}
  async chat(req: LlmRequest): Promise<LlmResponse> {
    this.requests.push(req);
    const step = this.steps.shift() ?? 'OK.';
    const out = typeof step === 'function' ? step(req) : step;
    const usage = { promptTokens: 100, completionTokens: 20 };
    if (typeof out === 'string') { req.onText?.(out); return { content: out, toolCalls: [], usage }; }
    return { content: '', toolCalls: out, usage };
  }
}
