import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { AnthropicClient, fromAnthropicContent, thinkingFor, toAnthropicMessages } from '../src/genie/llm-anthropic.js';
import type { ChatMessage } from '../src/genie/llm.js';

describe('Claude message conversion', () => {
  const history: ChatMessage[] = [
    { role: 'system', content: 'STATIC PROMPT' },
    { role: 'system', content: 'STATE cart empty' },
    { role: 'user', content: 'paneer please' },
    { role: 'assistant', content: 'Looking.', tool_calls: [
      { id: 't1', type: 'function', function: { name: 'search_restaurants', arguments: '{"query":"paneer"}' } },
      { id: 't2', type: 'function', function: { name: 'view_cart', arguments: '' } },
    ] },
    { role: 'tool', tool_call_id: 't1', content: '{"results":[]}' },
    { role: 'tool', tool_call_id: 't2', content: '{"items":[]}' },
    { role: 'assistant', content: 'Nothing found.' },
  ];

  it('splits system blocks, caches only the static one, and groups tool results of a step', () => {
    const { system, messages } = toAnthropicMessages(history);
    expect(system).toEqual([
      { type: 'text', text: 'STATIC PROMPT', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 'STATE cart empty' },
    ]);
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(messages[1]!.content).toEqual([
      { type: 'text', text: 'Looking.' },
      { type: 'tool_use', id: 't1', name: 'search_restaurants', input: { query: 'paneer' } },
      { type: 'tool_use', id: 't2', name: 'view_cart', input: {} },
    ]);
    expect((messages[2]!.content as any[]).map((b) => [b.type, b.tool_use_id])).toEqual([['tool_result', 't1'], ['tool_result', 't2']]);
  });

  it('replays the original content (thinking included) unchanged', () => {
    const content: any[] = [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'tool_use', id: 'x', name: 'get_menu', input: { restaurant_id: 'R001' } },
    ];
    const { toolCalls } = fromAnthropicContent(content);
    expect(toolCalls[0]!.function).toEqual({ name: 'get_menu', arguments: '{"restaurant_id":"R001"}' });
    const { messages } = toAnthropicMessages([{ role: 'user', content: 'hi' }, { role: 'assistant', content: null, tool_calls: toolCalls }]);
    expect(messages[1]!.content).toBe(content);
  });

  it('thinks adaptively everywhere, with a server-side fallback only where the model has one', () => {
    expect(thinkingFor('claude-haiku-5-5', 'low')).toEqual({ thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } }, output_config: { effort: 'low' }, betas: ['thinking-binding-controls-2026-08-01'] });
    expect(thinkingFor('claude-opus-5-5', 'low')).toMatchObject({ thinking: { type: 'adaptive' }, fallbacks: 'default' });
  });
});

describe('AnthropicClient streaming', () => {
  const sse = (events: Array<[string, unknown]>) => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  const reply = sse([
    ['message_start', { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 90, cache_creation_input_tokens: 0 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Checking ' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'menus.' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_1', name: 'get_menu', input: {} } }],
    ['content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"restaurant_id":' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '"R001"}' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 1 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 20 } }],
    ['message_stop', { type: 'message_stop' }],
  ]);

  it('streams text, returns tool calls and counts cached prompt tokens', async () => {
    let sent: any;
    const fetch = async (_url: any, init: any) => {
      sent = JSON.parse(init.body);
      return new Response(reply, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    const client = new AnthropicClient({ model: 'claude-haiku-5-5', effort: 'low', client: new Anthropic({ apiKey: 'test', fetch: fetch as any, maxRetries: 0 }) });
    const deltas: string[] = [];
    const res = await client.chat({
      messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'menu of R001' }],
      tools: [{ type: 'function', function: { name: 'get_menu', description: 'Menu', parameters: { type: 'object', properties: {} } } }],
      onText: (d) => deltas.push(d),
    });
    expect(deltas.join('')).toBe('Checking menus.');
    expect(res.content).toBe('Checking menus.');
    expect(res.toolCalls).toEqual([{ id: 'toolu_1', type: 'function', function: { name: 'get_menu', arguments: '{"restaurant_id":"R001"}' } }]);
    expect(res.usage).toEqual({ promptTokens: 100, completionTokens: 20, cachedTokens: 90 });
    expect(sent).toMatchObject({ model: 'claude-haiku-5-5', stream: true, thinking: { type: 'adaptive' }, output_config: { effort: 'low' }, tool_choice: { type: 'auto' } });
    expect(sent.tools[0]).toMatchObject({ name: 'get_menu', eager_input_streaming: true });
  });

  it('maps API errors to LLM_UNAVAILABLE with the status', async () => {
    const fetch = async () => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }), { status: 400, headers: { 'content-type': 'application/json' } });
    const client = new AnthropicClient({ model: 'claude-haiku-5-5', client: new Anthropic({ apiKey: 'test', fetch: fetch as any, maxRetries: 0 }) });
    await expect(client.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE', message: expect.stringMatching(/400.*credit balance/) });
  });
});
