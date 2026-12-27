// Google's quick, light model. If it is ever retired, take the current Flash-Lite from https://ai.google.dev/gemini-api/docs/models
const MODEL = 'gemini-3.5-flash-lite';

const part = (p) => (p.image ? { inlineData: { mimeType: 'image/jpeg', data: p.image } } : { text: p.text });

module.exports = {
  base: 'https://generativelanguage.googleapis.com/v1beta',
  headers: (key) => ({ 'x-goog-api-key': key }),
  check: `/models/${MODEL}`,
  ask: ({ system, messages }) => ({
    path: `/models/${MODEL}:streamGenerateContent?alt=sse`,
    body: {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: m.parts.map(part) })),
      generationConfig: { maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: 'low' } },
      // Newer Google projects keep requests unless told not to.
      store: false,
    },
  }),
  read(event) {
    const reply = event.candidates?.[0];
    const text = (reply?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
    const why = reply?.finishReason || (event.promptFeedback?.blockReason && 'BLOCKED');
    return { text, end: why && ({ STOP: 'ok', MAX_TOKENS: 'long' }[why] || 'cut') };
  },
  // Google answers a wrong key with 400. Used-up prepaid credit has come as both 402 and 429.
  whyNot(status, text) {
    if (/API_KEY_INVALID|API key/i.test(text)) return 'key';
    if (status === 429 && /credits are depleted/i.test(text)) return 'credit';
    return null;
  },
};
