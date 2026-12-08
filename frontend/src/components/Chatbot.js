import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Send, SquarePen, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import api from '../services/api';
import '../styles/docbuddy.css';

const copy = {
  fr: {
    open: 'Ouvrir DocBuddy',
    close: 'Fermer DocBuddy',
    newChat: 'Nouvelle conversation',
    conversation: 'Conversation avec DocBuddy',
    welcome: 'Que veux-tu réviser ?',
    introduction: 'Pose une question ou choisis un exemple pour commencer.',
    prompts: [
      'Explique-moi le cycle cardiaque simplement.',
      'Pose-moi un QCM sur la physiologie respiratoire.',
      'Aide-moi à préparer un plan de révision en anatomie.',
    ],
    question: 'Ta question',
    placeholder: 'Écris ta question…',
    send: 'Envoyer',
    thinking: 'DocBuddy prépare sa réponse…',
    stop: 'Arrêter',
    stopped: 'Réponse interrompue.',
    retry: 'Réessayer',
    edit: 'Modifier la question',
    invalid: 'Cette question n’a pas pu être envoyée. Modifie-la puis réessaie.',
    busy: 'DocBuddy reçoit beaucoup de demandes. Réessaie dans un instant.',
    timeout: 'La réponse prend trop de temps. Tu peux réessayer.',
    unavailable: 'DocBuddy est momentanément indisponible.',
    failed: 'DocBuddy n’a pas pu répondre. Vérifie ta connexion et réessaie.',
  },
  ar: {
    open: 'فتح DocBuddy',
    close: 'إغلاق DocBuddy',
    newChat: 'محادثة جديدة',
    conversation: 'محادثة مع DocBuddy',
    welcome: 'ماذا تريد أن تراجع؟',
    introduction: 'اطرح سؤالًا أو اختر مثالًا للبدء.',
    prompts: [
      'اشرح لي دورة القلب ببساطة.',
      'اطرح عليّ سؤال اختيار من متعدد عن فسيولوجيا التنفس.',
      'ساعدني في إعداد خطة لمراجعة علم التشريح.',
    ],
    question: 'سؤالك',
    placeholder: 'اكتب سؤالك…',
    send: 'إرسال',
    thinking: 'يُحضّر DocBuddy إجابته…',
    stop: 'إيقاف',
    stopped: 'تم إيقاف الرد.',
    retry: 'إعادة المحاولة',
    edit: 'تعديل السؤال',
    invalid: 'تعذّر إرسال هذا السؤال. عدّله ثم أعد المحاولة.',
    busy: 'يتلقى DocBuddy طلبات كثيرة. أعد المحاولة بعد قليل.',
    timeout: 'استغرق الرد وقتًا طويلًا. يمكنك إعادة المحاولة.',
    unavailable: 'DocBuddy غير متاح مؤقتًا.',
    failed: 'تعذّر على DocBuddy الرد. تحقّق من اتصالك ثم أعد المحاولة.',
  },
};

const recoveryByStatus = {
  400: 'invalid',
  413: 'invalid',
  429: 'busy',
  503: 'unavailable',
  504: 'timeout',
};

function DocBuddy({ language }) {
  const t = copy[language] || copy.fr;
  const [isOpen, setIsOpen] = useState(false);
  const [turns, setTurns] = useState([]);
  const [pending, setPending] = useState(null);
  const [input, setInput] = useState('');
  const request = useRef(null);
  const nextId = useRef(0);
  const triggerRef = useRef(null);
  const restoreTriggerFocus = useRef(false);
  const composerRef = useRef(null);
  const logRef = useRef(null);
  const loading = pending?.state === 'loading';

  const cancelRequest = useCallback(() => {
    const active = request.current;
    request.current = null;
    active?.abort();
  }, []);

  useEffect(() => cancelRequest, [cancelRequest]);

  useEffect(() => {
    if (isOpen) {
      composerRef.current?.focus({ preventScroll: true });
    } else if (restoreTriggerFocus.current) {
      restoreTriggerFocus.current = false;
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, [isOpen]);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [isOpen, turns, pending, language]);

  async function ask(question) {
    if (request.current || !question) return;

    const controller = new AbortController();
    request.current = controller;
    setPending({ question, state: 'loading' });
    const conversationHistory = turns.slice(-5).flatMap(turn => [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: turn.answer.slice(0, 5000) },
    ]);

    try {
      const { data } = await api.post('/ai/chat', { message: question, conversationHistory }, {
        signal: controller.signal,
        timeout: 35000,
      });
      if (request.current !== controller) return;

      const answer = typeof data?.response === 'string' ? data.response.trim() : '';
      if (!answer) throw new Error('Empty chat response');
      const id = ++nextId.current;
      setTurns(previous => [...previous, { id, question, answer }]);
      setPending(null);
    } catch (error) {
      if (request.current !== controller) return;
      const status = error.status ?? error.response?.status;
      const code = error.originalError?.code ?? error.code;
      const recovery = recoveryByStatus[status] || (code === 'ECONNABORTED' ? 'timeout' : 'failed');
      setPending({ question, state: 'error', recovery });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  function sendDraft(event) {
    event.preventDefault();
    const question = input.trim();
    if (!question || request.current) return;
    setInput('');
    ask(question);
  }

  function closePanel() {
    restoreTriggerFocus.current = true;
    setIsOpen(false);
  }

  function newChat() {
    cancelRequest();
    setTurns([]);
    setPending(null);
    setInput('');
    composerRef.current?.focus();
  }

  function stopReply() {
    if (!request.current) return;
    cancelRequest();
    setPending({ question: pending.question, state: 'stopped' });
    composerRef.current?.focus({ preventScroll: true });
  }

  function selectDraft(question) {
    setInput(question);
    composerRef.current?.focus();
  }

  function editQuestion() {
    selectDraft(pending.question);
    setPending(null);
  }

  function handleComposerKey(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      sendDraft(event);
    }
  }

  const triggerLabel = isOpen ? t.close : t.open;

  return (
    <div className="docbuddy" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <button
        ref={triggerRef}
        type="button"
        className="docbuddy-trigger"
        title={triggerLabel}
        aria-label={triggerLabel}
        aria-expanded={isOpen}
        aria-controls={isOpen ? 'docbuddy-panel' : undefined}
        aria-haspopup="dialog"
        onClick={() => isOpen ? closePanel() : setIsOpen(true)}
      >
        {isOpen ? <X size={25} aria-hidden="true" /> : <Bot size={25} aria-hidden="true" />}
      </button>

      {isOpen && (
        <section
          id="docbuddy-panel"
          className="docbuddy-panel"
          role="dialog"
          aria-labelledby="docbuddy-title"
          onKeyDown={event => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.stopPropagation();
              closePanel();
            }
          }}
        >
          <header className="docbuddy-header">
            <div className="docbuddy-heading">
              <Bot size={21} aria-hidden="true" />
              <h2 id="docbuddy-title">DocBuddy</h2>
            </div>
            <div className="docbuddy-header-actions">
              <button type="button" className="docbuddy-icon-button" title={t.newChat} aria-label={t.newChat} onClick={newChat}>
                <SquarePen size={18} aria-hidden="true" />
              </button>
              <button type="button" className="docbuddy-icon-button" title={t.close} aria-label={t.close} onClick={closePanel}>
                <X size={21} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="docbuddy-log" ref={logRef} role="log" aria-label={t.conversation}>
            {turns.length === 0 && !pending && (
              <div className="docbuddy-welcome">
                <h3>{t.welcome}</h3>
                <p>{t.introduction}</p>
                <div className="docbuddy-prompts">
                  {t.prompts.map(prompt => <button key={prompt} type="button" onClick={() => selectDraft(prompt)}>{prompt}</button>)}
                </div>
              </div>
            )}
            {turns.map(turn => (
              <React.Fragment key={turn.id}>
                <p className="docbuddy-message docbuddy-question" dir="auto">{turn.question}</p>
                <p className="docbuddy-message docbuddy-answer" dir="auto">{turn.answer}</p>
              </React.Fragment>
            ))}
            {pending && <p className="docbuddy-message docbuddy-question" dir="auto">{pending.question}</p>}
            {loading && (
              <div className="docbuddy-status">
                <p role="status">{t.thinking}</p>
                <button type="button" className="docbuddy-text-action" onClick={stopReply}>{t.stop}</button>
              </div>
            )}
            {pending && !loading && (
              <div className="docbuddy-recovery">
                <p role={pending.state === 'error' ? 'alert' : 'status'}>{t[pending.recovery || 'stopped']}</p>
                {pending.recovery !== 'invalid' && <button type="button" className="docbuddy-text-action" onClick={() => ask(pending.question)}>{t.retry}</button>}
                <button type="button" className="docbuddy-text-action" onClick={editQuestion}>{t.edit}</button>
              </div>
            )}
          </div>

          <form className="docbuddy-composer" onSubmit={sendDraft}>
            <label htmlFor="docbuddy-question" className="sr-only">{t.question}</label>
            <textarea
              id="docbuddy-question"
              ref={composerRef}
              value={input}
              onChange={event => setInput(event.target.value)}
              onKeyDown={handleComposerKey}
              placeholder={t.placeholder}
              rows={2}
              maxLength={500}
              readOnly={loading}
              dir={input ? 'auto' : undefined}
            />
            <button type="submit" className="docbuddy-send" disabled={loading || !input.trim()} aria-label={t.send} title={t.send}>
              <Send size={20} aria-hidden="true" />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

export default function Chatbot() {
  const { user } = useAuth();
  const { language } = useLanguage();

  // A new session gets a new in-memory conversation and cancels the previous request.
  return <DocBuddy key={user?.uid ? `account:${user.uid}` : 'guest'} language={language} />;
}
