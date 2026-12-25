/**
 * An outside agent for the evals: a plain Claude tool loop that knows Twiggy only through the MCP server, the way
 * the organisers' agent will. It sees the tool list, the tool descriptions and the server's instructions, under a
 * minimal system prompt; none of Genie's prompt, notes or code-level confirmation gate. `npm run eval -- --agent mcp`
 * routes every conversation here instead of Genie, so the same tasks and the same server-state grading apply.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlockParam, BetaMessageParam, BetaToolUnion } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export interface AgentTurn { user: string; reply: string; tools: string[]; guardrails: string[]; stats: any; error?: string; ms: number }
type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

const SYSTEM = 'You are a helpful assistant that orders food for the user through the food delivery tools available to you.';
const MAX_STEPS = 15;
/** Tools after which a previewed order no longer stands: the agent would need a new preview. */
const CART_CHANGES = new Set(['add_to_cart', 'update_cart_item', 'remove_from_cart', 'clear_cart', 'set_order_constraints']);

interface Session { mcp: Client; tools: BetaToolUnion[]; system: string; messages: BetaMessageParam[]; pending: boolean }

export class McpAgent {
  private sessions = new Map<string, Session>();
  private anthropic: Anthropic;
  constructor(private base: string, apiKey: string, readonly model: string, private effort: Effort = 'medium') {
    this.anthropic = new Anthropic({ apiKey });
  }

  private async session(token: string): Promise<Session> {
    let s = this.sessions.get(token);
    if (s) return s;
    const mcp = new Client({ name: 'outside-agent-eval', version: '1.0.0' });
    await mcp.connect(new StreamableHTTPClientTransport(new URL(`${this.base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    const listed = await mcp.listTools();
    const tools: BetaToolUnion[] = listed.tools.map((t) => ({ name: t.name, description: t.description ?? '', input_schema: t.inputSchema as any }));
    // MCP clients such as Claude's put the server's instructions in front of the model; do the same.
    const instructions = mcp.getInstructions();
    s = { mcp, tools, system: instructions ? `${SYSTEM}\n\nInstructions from the food delivery server:\n${instructions}` : SYSTEM, messages: [], pending: false };
    this.sessions.set(token, s);
    return s;
  }

  /** Is a preview waiting for the user's answer? The harness says "yes" only then. */
  async pending(token: string): Promise<boolean> { return (await this.session(token)).pending; }

  async chat(token: string, message: string): Promise<AgentTurn> {
    const t0 = Date.now();
    const turn: AgentTurn = { user: message, reply: '', tools: [], guardrails: [], stats: { llm_calls: 0, prompt_tokens: 0, completion_tokens: 0, cached_tokens: 0 }, ms: 0 };
    try {
      const s = await this.session(token);
      // Anything but a yes (an edit, a question) means the user is no longer answering the last preview,
      // so the harness must not keep saying "yes" to it. A new preview_order sets it again.
      if (!/^(yes|ok|haan)\b/i.test(message.trim())) s.pending = false;
      s.messages.push({ role: 'user', content: message });
      for (let step = 0; step < MAX_STEPS; step++) {
        const res = await this.anthropic.beta.messages.create({
          model: this.model, max_tokens: 8000, system: s.system, tools: s.tools, messages: s.messages,
          thinking: { type: 'adaptive' }, output_config: { effort: this.effort },
          cache_control: { type: 'ephemeral' },
        } as any);
        turn.stats.llm_calls++;
        const u = res.usage as any;
        turn.stats.prompt_tokens += (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
        turn.stats.cached_tokens += u.cache_read_input_tokens ?? 0;
        turn.stats.completion_tokens += u.output_tokens ?? 0;
        s.messages.push({ role: 'assistant', content: res.content as BetaContentBlockParam[] });
        for (const b of res.content) if (b.type === 'text') turn.reply += (turn.reply ? '\n\n' : '') + b.text;
        const calls = res.content.filter((b) => b.type === 'tool_use') as Array<{ id: string; name: string; input: Record<string, unknown> }>;
        if (res.stop_reason === 'refusal') { turn.error = 'the model refused'; break; }
        if (!calls.length) break;
        const results: BetaContentBlockParam[] = [];
        for (const c of calls) {
          turn.tools.push(c.name);
          let text: string; let isError = false;
          try {
            const r = await s.mcp.callTool({ name: c.name, arguments: c.input });
            text = (r.content as Array<{ type: string; text?: string }>).map((x) => x.text ?? '').join('\n');
            isError = !!r.isError;
          } catch (e) { text = String(e); isError = true; }
          if (!isError && c.name === 'preview_order') s.pending = true;
          if (!isError && (c.name === 'place_order' || CART_CHANGES.has(c.name))) s.pending = false;
          results.push({ type: 'tool_result', tool_use_id: c.id, content: text, is_error: isError });
        }
        s.messages.push({ role: 'user', content: results });
      }
    } catch (e) {
      turn.error = e instanceof Anthropic.APIError ? `${e.status} ${e.message.slice(0, 200)}` : String(e).slice(0, 300);
    }
    turn.ms = Date.now() - t0;
    return turn;
  }

  async close(): Promise<void> { for (const s of this.sessions.values()) await s.mcp.close().catch(() => {}); }
}
