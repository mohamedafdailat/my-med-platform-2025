const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MAX_QUESTION_LENGTH = 1000;
const MAX_HISTORY_LENGTH = 12;
const MAX_HISTORY_ENTRY_LENGTH = 5000;
const MAX_COMPLETION_TOKENS = 2400;

const systemMessage = {
  role: 'system',
  content: [
    'Tu es DocBuddy, un assistant médical amical et pédagogique pour les étudiants en médecine.',
    "Réponds en français ou en arabe selon la langue de l’utilisateur.",
    'Sois clair, utile, encourageant et prudent. Ne donne jamais de diagnostic médical définitif.',
    'Commence par l’essentiel. Structure les explications longues avec des titres courts et des listes Markdown. Réserve les tableaux courts aux comparaisons utiles.',
  ].join(' '),
};

const failures = {
  INVALID_REQUEST: { status: 400, error: 'La question ou son historique est invalide.' },
  RATE_LIMITED: { status: 429, error: 'DocBuddy reçoit trop de demandes. Réessayez dans un instant.' },
  UNAVAILABLE: { status: 503, error: 'DocBuddy est momentanément indisponible.' },
  TIMEOUT: { status: 504, error: 'DocBuddy a mis trop de temps à répondre.' },
  UPSTREAM_ERROR: { status: 502, error: 'DocBuddy n’a pas pu générer de réponse.' },
};

const providerFailures = {
  401: 'UNAVAILABLE',
  403: 'UNAVAILABLE',
  408: 'TIMEOUT',
  429: 'RATE_LIMITED',
  503: 'UNAVAILABLE',
  504: 'TIMEOUT',
};

const trimmedText = value => typeof value === 'string' ? value.trim() : '';

const sendFailure = (res, code) => {
  const { status, error } = failures[code];
  return res.status(status).json({ error, code });
};

export const createDocBuddyChatHandler = ({
  apiKey,
  model,
  fetchCompletion = globalThis.fetch,
  timeoutMs = 30_000,
  logError = console.error,
}) => {
  const groqKey = trimmedText(apiKey);
  const groqModel = trimmedText(model) || 'openai/gpt-oss-20b';

  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const { message, conversationHistory = [] } = req.body || {};
    const question = trimmedText(message);

    if (!question || question.length > MAX_QUESTION_LENGTH || !Array.isArray(conversationHistory)) {
      return sendFailure(res, 'INVALID_REQUEST');
    }

    const messages = [systemMessage];
    for (const entry of conversationHistory.slice(-MAX_HISTORY_LENGTH)) {
      const content = trimmedText(entry?.content);
      if (!content || !['user', 'assistant'].includes(entry?.role)) {
        return sendFailure(res, 'INVALID_REQUEST');
      }
      messages.push({ role: entry.role, content: content.slice(0, MAX_HISTORY_ENTRY_LENGTH) });
    }
    messages.push({ role: 'user', content: question });

    if (!groqKey) return sendFailure(res, 'UNAVAILABLE');

    const controller = new AbortController();
    let timedOut = false;
    const abortOnDisconnect = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.once('close', abortOnDisconnect);
    const deadline = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const upstream = await fetchCompletion(GROQ_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: groqModel,
          messages,
          temperature: 0.75,
          max_completion_tokens: MAX_COMPLETION_TOKENS,
        }),
        signal: controller.signal,
      });

      controller.signal.throwIfAborted();
      if (!upstream.ok) {
        upstream.body?.cancel().catch(() => {});
        logError('DocBuddy provider returned an error status.', upstream.status);
        return sendFailure(res, providerFailures[upstream.status] || 'UPSTREAM_ERROR');
      }

      const result = await upstream.json();
      controller.signal.throwIfAborted();
      const choice = result?.choices?.[0];
      const response = choice?.message?.content;
      if (!trimmedText(response)) {
        logError('DocBuddy provider returned an empty response.');
        return sendFailure(res, 'UPSTREAM_ERROR');
      }

      return res.json({
        response,
        provider: 'groq',
        model: groqModel,
        ...(choice.finish_reason === 'length' && { truncated: true }),
      });
    } catch {
      if (res.destroyed) return;
      if (timedOut) return sendFailure(res, 'TIMEOUT');
      logError('DocBuddy provider request failed.');
      return sendFailure(res, 'UPSTREAM_ERROR');
    } finally {
      clearTimeout(deadline);
      res.removeListener('close', abortOnDisconnect);
    }
  };
};
