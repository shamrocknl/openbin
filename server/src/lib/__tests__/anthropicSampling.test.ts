import { generateText } from 'ai';
import { describe, expect, it } from 'vitest';
import { createSdkModel } from '../sdkProviderFactory.js';

function recordingFetch(bodies: Array<Record<string, unknown>>): typeof fetch {
  return (async (_url: unknown, init?: { body?: string }) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(
      JSON.stringify({
        id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5',
        content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;
}

describe('Anthropic models never get sampling parameters', () => {
  it('drops temperature and top_p from the request', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const model = createSdkModel(
      { provider: 'anthropic', apiKey: 'k', model: 'claude-sonnet-5-5', endpointUrl: null } as never,
      recordingFetch(bodies),
    );
    const out = await generateText({ model, prompt: 'hi', temperature: 0.2, topP: 0.9 });
    expect(out.text).toBe('ok');
    expect(bodies[0]).not.toHaveProperty('temperature');
    expect(bodies[0]).not.toHaveProperty('top_p');
  });

  it('keeps temperature for other providers', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const model = createSdkModel(
      { provider: 'openai-compatible', apiKey: 'k', model: 'm', endpointUrl: 'http://localhost:1/v1' } as never,
      (async (_u: unknown, init?: { body?: string }) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ id: '1', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
    );
    await generateText({ model, prompt: 'hi', temperature: 0.2 });
    expect(bodies[0].temperature).toBe(0.2);
  });
});

describe('Anthropic structured output', () => {
  it('uses native output_config.format and never forces a tool', async () => {
    const { generateObject } = await import('ai');
    const { z } = await import('zod');
    const bodies: Array<Record<string, unknown>> = [];
    const f = (async (_u: unknown, init?: { body?: string }) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({
          id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5',
          content: [{ type: 'text', text: '{"name":"x"}' }], stop_reason: 'end_turn',
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;
    const model = createSdkModel({ provider: 'anthropic', apiKey: 'k', model: 'claude-sonnet-5-5', endpointUrl: null } as never, f);
    await generateObject({ model, prompt: 'hi', schema: z.object({ name: z.string() }) });
    expect(bodies[0]).not.toHaveProperty('tool_choice');
    expect(JSON.stringify(bodies[0])).toContain('json_schema');
  });
});
