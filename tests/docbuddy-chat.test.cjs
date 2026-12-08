const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const backendRequire = createRequire(path.resolve(__dirname, '../backend/package.json'));
const express = backendRequire('express');

const startChat = async (t, options) => {
  const { createDocBuddyChatHandler } = await import('../backend/src/routes/docBuddyChat.js');
  const { createJsonBodyParser } = await import('../backend/src/middleware/requestBody.js');
  const app = express();
  const logs = [];
  app.use(createJsonBodyParser());
  app.post('/api/ai/chat', createDocBuddyChatHandler({
    apiKey: 'local-test-key',
    logError: (...message) => logs.push(message),
    ...options,
  }));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));

  return {
    logs,
    send: (body, signal) => fetch(`http://127.0.0.1:${server.address().port}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    }),
  };
};

const expectFailure = async (response, status, code) => {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['code', 'error']);
  assert.equal(body.code, code);
  assert.equal(typeof body.error, 'string');
  return body;
};

const waitForAbort = signal => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});

test('public DocBuddy endpoint keeps the response contract and forwards only bounded chat turns', async t => {
  const providerCalls = [];
  const { send } = await startChat(t, {
    apiKey: ' local-test-key ',
    model: ' local-model ',
    fetchCompletion: async (url, options) => {
      providerCalls.push({ url, options });
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Révisons le cœur. مراجعة القلب.' } }] });
    },
  });

  const conversationHistory = ['omitted', ...Array.from({ length: 11 }, (_, i) => `Tour ${i + 1}`), ` ${'a'.repeat(5001)} `]
    .map((content, i) => ({ role: i % 2 ? 'user' : 'assistant', content, ignored: 'unused' }));
  const response = await send({ message: '  Explique le cœur.  ', conversationHistory });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await response.json(), {
    response: 'Révisons le cœur. مراجعة القلب.', provider: 'groq', model: 'local-model',
  });

  assert.equal(providerCalls.length, 1);
  const [{ url, options }] = providerCalls;
  assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(options.headers.Authorization, 'Bearer local-test-key');
  const completion = JSON.parse(options.body);
  assert.equal(completion.model, 'local-model');
  assert.equal(completion.max_completion_tokens, 2400);
  assert.equal(completion.max_tokens, undefined);
  assert.equal(completion.messages.length, 14);
  assert.equal(completion.messages[0].role, 'system');
  assert.deepEqual(completion.messages[1], { role: 'user', content: 'Tour 1' });
  assert.deepEqual(completion.messages.at(-2), { role: 'assistant', content: 'a'.repeat(5000) });
  assert.deepEqual(completion.messages.at(-1), { role: 'user', content: 'Explique le cœur.' });
});

test('a provider length finish returns the available answer and marks it as truncated', async t => {
  const partialAnswer = '## Comparaison\n\n| Région | Rôle |\n| --- | --- |\n| Cortex |';
  const { send } = await startChat(t, {
    fetchCompletion: async () => Response.json({ choices: [{
      finish_reason: 'length',
      message: { content: partialAnswer, reasoning: 'provider-only' },
    }] }),
  });

  const response = await send({ message: 'Aide-moi à réviser.' });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    response: partialAnswer, provider: 'groq', model: 'openai/gpt-oss-20b', truncated: true,
  });
});

test('invalid input fails before contacting the provider', async t => {
  let providerCalls = 0;
  const { send } = await startChat(t, {
    fetchCompletion: async () => { providerCalls += 1; },
  });

  for (const body of [
    {},
    { message: '   ' },
    { message: 'x'.repeat(1001) },
    { message: 'Question', conversationHistory: {} },
    { message: 'Question', conversationHistory: [{ role: 'system', content: 'extrait local' }] },
    { message: 'Question', conversationHistory: [{ role: 'user', content: ['Question'] }] },
  ]) {
    await expectFailure(await send(body), 400, 'INVALID_REQUEST');
  }
  assert.equal(providerCalls, 0);
});

test('unavailable configuration and provider errors return stable, sanitized failures', async t => {
  const unavailable = await startChat(t, {
    apiKey: '   ',
    fetchCompletion: async () => assert.fail('outbound fetch without configuration'),
  });
  await expectFailure(await unavailable.send({ message: 'Question' }), 503, 'UNAVAILABLE');

  const privateProviderDetail = 'synthetic-only-provider-detail';
  const cases = [
    { response: () => new Response(privateProviderDetail, { status: 429 }), status: 429, code: 'RATE_LIMITED' },
    { response: () => new Response(privateProviderDetail, { status: 503 }), status: 503, code: 'UNAVAILABLE' },
    { response: () => new Response(privateProviderDetail, { status: 500 }), status: 502, code: 'UPSTREAM_ERROR' },
    { response: () => new Response(privateProviderDetail), status: 502, code: 'UPSTREAM_ERROR' },
    { response: () => Response.json({ choices: [{ message: { content: '  ' } }] }), status: 502, code: 'UPSTREAM_ERROR' },
    { response: () => { throw new Error(privateProviderDetail); }, status: 502, code: 'UPSTREAM_ERROR' },
  ];

  const replies = [...cases];
  const { send, logs } = await startChat(t, {
    fetchCompletion: async () => replies.shift().response(),
  });
  for (const { status, code } of cases) {
    const body = await expectFailure(await send({ message: 'Question' }), status, code);
    assert.ok(!JSON.stringify(body).includes(privateProviderDetail));
  }
  assert.ok(logs.length > 0);
  assert.ok(!JSON.stringify(logs).includes(privateProviderDetail));
});

test('deadline also bounds a slow response body', { timeout: 5000 }, async t => {
  let upstreamSignal;
  const { send } = await startChat(t, {
    timeoutMs: 20,
    fetchCompletion: async (_url, { signal }) => {
      upstreamSignal = signal;
      return { ok: true, json: () => waitForAbort(signal) };
    },
  });
  await expectFailure(await send({ message: 'Question' }), 504, 'TIMEOUT');
  assert.equal(upstreamSignal.aborted, true);
});

test('disconnecting the browser cancels the provider request', { timeout: 5000 }, async t => {
  let markStarted;
  let markAborted;
  const upstreamStarted = new Promise(resolve => { markStarted = resolve; });
  const upstreamAborted = new Promise(resolve => { markAborted = resolve; });
  const { send, logs } = await startChat(t, {
    fetchCompletion: (_url, { signal }) => {
      signal.addEventListener('abort', markAborted, { once: true });
      markStarted();
      return waitForAbort(signal);
    },
  });

  const controller = new AbortController();
  const clientRequest = assert.rejects(send({ message: 'Question' }, controller.signal), { name: 'AbortError' });
  await upstreamStarted;
  controller.abort();
  await Promise.all([clientRequest, upstreamAborted]);
  assert.deepEqual(logs, []);
});
