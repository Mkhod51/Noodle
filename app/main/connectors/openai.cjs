// OpenAI's quick, light model, over the Responses API. Current models: https://developers.openai.com/api/docs/models
const MODEL = 'gpt-6-luna';

const part = (p) => (p.image ? { type: 'input_image', image_url: `data:image/jpeg;base64,${p.image}` } : { type: 'input_text', text: p.text });

// An error sent inside the stream.
function failed(error) {
  const code = `${error?.type} ${error?.code}`;
  if (/server_error|overloaded|service_unavailable|slow_down/.test(code)) return 'busy';
  if (/(spend|usage)_limit|rate_limit/.test(code)) return 'limit';
  return /insufficient_quota|credit_balance/.test(code) ? 'credit' : 'cut';
}

module.exports = {
  base: 'https://api.openai.com/v1',
  headers: (key) => ({ authorization: `Bearer ${key}` }),
  check: `/models/${MODEL}`,
  ask: ({ system, messages }) => ({
    path: '/responses',
    body: {
      model: MODEL,
      instructions: system,
      // An earlier reply goes back as plain text: the list form also wants the id OpenAI gave it.
      input: messages.map((m) => ({ role: m.role, content: m.role === 'assistant' ? m.parts.map((p) => p.text).join('') : m.parts.map(part) })),
      stream: true,
      store: false,
      max_output_tokens: 4096,
      reasoning: { effort: 'low' },
    },
  }),
  read(event) {
    switch (event.type) {
      case 'response.output_text.delta': return { text: event.delta };
      case 'response.refusal.delta': return { end: 'cut' };
      case 'response.completed': return { end: 'ok' };
      case 'response.incomplete': return { end: event.response?.incomplete_details?.reason === 'max_output_tokens' ? 'long' : 'cut' };
      case 'response.failed': return { end: failed(event.response?.error) };
      // Documented flat, but also seen nested.
      case 'error': return { end: failed(event.error || { code: event.code }) };
      default: return {};
    }
  },
  whyNot(status, text) {
    // A spending limit the student set is not an empty account.
    if (status === 429 && /insufficient_quota|credit_balance_exhausted/.test(text) && !/(spend|usage)_limit/.test(text)) return 'credit';
    if (status === 403 && /country, region/i.test(text)) return 'other';
    return null;
  },
  // A restricted key may be barred from looking the model up and still be allowed to ask it.
  usable: (status, text) => (status === 401 || status === 403) && /Missing scopes/i.test(text) && !/model\.request|api\.responses\.write/.test(text),
};
