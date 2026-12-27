// Anthropic's quick, light model, over the Messages API. Current models: https://platform.claude.com/docs/en/about-claude/models/overview
const MODEL = 'claude-haiku-5-5';

const part = (p) => (p.image ? { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.image } } : { type: 'text', text: p.text });

// An error sent inside the stream.
const FAILED = { overloaded_error: 'busy', api_error: 'busy', timeout_error: 'busy', rate_limit_error: 'limit', billing_error: 'credit' };

module.exports = {
  base: 'https://api.anthropic.com/v1',
  headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21' }),
  check: `/models/${MODEL}`,
  ask: ({ system, messages }) => ({
    path: '/messages',
    body: {
      model: MODEL,
      max_tokens: 4096,
      system,
      messages: messages.map((m) => ({ role: m.role, content: m.parts.map(part) })),
      stream: true,
      output_config: { effort: 'low' },
    },
  }),
  read(event) {
    if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') return { text: event.delta.text };
    if (event.type === 'error') return { end: FAILED[event.error?.type] || 'cut' };
    const why = event.type === 'message_delta' && event.delta?.stop_reason;
    return why ? { end: { end_turn: 'ok', max_tokens: 'long' }[why] || 'cut' } : {};
  },
  // An empty account can come as an ordinary 400 that only the message tells apart.
  whyNot: (status, text) => (status === 400 && /credit balance/i.test(text) ? 'credit' : null),
};
