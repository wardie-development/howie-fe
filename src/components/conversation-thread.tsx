'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  Clock3,
  Info,
  LoaderCircle,
  RotateCcw,
  Send,
  UserRound,
  WifiOff,
} from 'lucide-react';
import { ApiError, api, dateTime } from '@/lib/api';
import type { Chat, Message } from '@/lib/types';
import { Modal, Notice } from './ui';
import { useProfile } from './portal-shell';
import ConversationTemplateDialog from './conversation-templates';

type Sync = {
  chat: Chat;
  messages: Message[];
  deliveries: Message[];
  removed_ids?: number[];
  cursor: number;
  has_more: boolean;
};
const labels = { ai: 'IA atendendo', waiting: 'Aguardando atendente', human: 'Atendimento humano' };
const pending = (message: Message) =>
  ['pending', 'sending'].includes(message.delivery_status || '');
const deliveryLabels: Record<string, string> = {
  pending: 'Na fila',
  sending: 'Enviando',
  sent: 'Enviada',
  delivered: 'Entregue',
  read: 'Lida',
  failed: 'Falha no envio',
  uncertain: 'Entrega sem confirmação',
};

export default function ConversationThread({
  initial,
  onBack,
  onChange,
}: {
  initial: Chat;
  onBack: () => void;
  onChange: (chat: Chat) => void;
}) {
  const { user } = useProfile();
  const [chat, setChat] = useState(initial),
    [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true),
    [offline, setOffline] = useState(false),
    [error, setError] = useState('');
  const [draft, setDraft] = useState(''),
    [sending, setSending] = useState(false),
    [unresolved, setUnresolved] = useState(false),
    [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<'reset' | 'release' | 'takeover' | 'templates' | null>(null);
  const [hasOlder, setHasOlder] = useState(false),
    [olderLoading, setOlderLoading] = useState(false),
    [now, setNow] = useState(Date.now());
  const cursor = useRef(0),
    refreshRef = useRef<() => void>(() => {}),
    scroller = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true),
    alive = useRef(true),
    failedSeen = useRef(new Set<number>());
  const submitted = useRef<{ id: string; text: string; messageId?: number } | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const updateChat = useCallback((value: Chat) => {
    setChat(value);
    onChangeRef.current(value);
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>,
      controller: AbortController | null = null,
      failures = 0;
    async function refresh() {
      if (cancelled || controller) return;
      clearTimeout(timer);
      if (document.hidden) {
        timer = setTimeout(refresh, 30000);
        return;
      }
      controller = new AbortController();
      try {
        const first = cursor.current === 0;
        const data = await api<Sync>(`chats/${initial.id}/sync/?after=${cursor.current}`, {
          signal: controller.signal,
        });
        if (cancelled) return;
        updateChat(data.chat);
        cursor.current = data.cursor;
        if (first) setHasOlder(data.has_more);
        setMessages((current) => {
          const entries = new Map(current.map((message) => [message.id, message]));
          data.messages.forEach((message) => entries.set(message.id, message));
          data.deliveries.forEach((message) => {
            if (entries.has(message.id)) entries.set(message.id, message);
          });
          data.removed_ids?.forEach((id) => entries.delete(id));
          return [...entries.values()].sort((a, b) => a.id - b.id);
        });
        for (const message of data.deliveries) {
          if (
            submitted.current &&
            (submitted.current.messageId === message.id ||
              submitted.current.id === message.request_id)
          ) {
            submitted.current.messageId = message.id;
            setUnresolved(false);
            if (pending(message)) {
              setSending(true);
              continue;
            }
            const text = submitted.current.text;
            if (!['failed', 'uncertain'].includes(message.delivery_status || ''))
              setDraft((value) => (value.trim() === text ? '' : value));
            submitted.current = null;
            setSending(false);
            setUnresolved(false);
          }
          if (
            ['failed', 'uncertain'].includes(message.delivery_status || '') &&
            !failedSeen.current.has(message.id)
          ) {
            failedSeen.current.add(message.id);
            setError(message.delivery_error || 'Não foi possível confirmar a entrega da mensagem.');
          }
        }
        failures = 0;
        setOffline(false);
        setNow(Date.now());
        timer = setTimeout(refresh, data.has_more && !first ? 100 : 3000);
      } catch {
        if (cancelled) return;
        failures += 1;
        setOffline(true);
        timer = setTimeout(refresh, Math.min(30000, 3000 * 2 ** failures));
      } finally {
        controller = null;
        if (!cancelled) setLoading(false);
      }
    }
    const wake = () => {
      if (!document.hidden) void refresh();
    };
    refreshRef.current = wake;
    void refresh();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, [initial.id, updateChat]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (nearBottom.current && scroller.current)
      scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [messages]);

  const mine = chat.control_status === 'human' && chat.assigned_to === user.id;
  const hasPending = messages.some(pending);
  const expires = chat.service_window.expires_at ? Date.parse(chat.service_window.expires_at) : 0;
  const windowOpen = chat.service_window.open && expires > now;
  const minutes = Math.max(1, Math.ceil((expires - now) / 60000));
  const timeLeft =
    minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}min` : `${minutes}min`;

  async function control(action: 'assume' | 'release' | 'reset', takeover = false) {
    if (busy || sending || hasPending) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<Chat>(`chats/${chat.id}/${action}/`, {
        method: 'POST',
        body: JSON.stringify({ takeover, revision: chat.control_revision }),
      });
      if (!alive.current) return;
      if (action !== 'reset') updateChat(result);
      setModal(null);
      refreshRef.current();
    } catch (err) {
      if (alive.current) {
        setError(err instanceof Error ? err.message : 'Não foi possível alterar o atendimento.');
        refreshRef.current();
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function send() {
    if (sending || busy || hasPending || !mine || !windowOpen || !draft.trim()) return;
    const attempt = submitted.current || { id: crypto.randomUUID(), text: draft.trim() };
    submitted.current = attempt;
    setSending(true);
    setError('');
    nearBottom.current = true;
    try {
      const result = await api<Message>(`chats/${chat.id}/reply/`, {
        method: 'POST',
        body: JSON.stringify({ request_id: attempt.id, kind: 'text', text: attempt.text }),
      });
      if (!alive.current) return;
      attempt.messageId = result.id;
      setUnresolved(false);
      setMessages((current) =>
        [...current.filter((item) => item.id !== result.id), result].sort((a, b) => a.id - b.id),
      );
      if (!pending(result)) {
        if (!['failed', 'uncertain'].includes(result.delivery_status || ''))
          setDraft((value) => (value.trim() === attempt.text ? '' : value));
        else setError(result.delivery_error);
        submitted.current = null;
        setSending(false);
      }
      refreshRef.current();
    } catch (err) {
      if (!alive.current) return;
      setError(
        err instanceof Error
          ? err.message
          : 'Falha na conexão. Tente novamente para verificar o mesmo envio.',
      );
      // Reuse the request ID if the response was lost after the server accepted it.
      if (err instanceof ApiError && err.status < 500) {
        submitted.current = null;
        setUnresolved(false);
      } else setUnresolved(true);
      setSending(false);
      refreshRef.current();
    }
  }
  async function older() {
    if (olderLoading || !messages.length) return;
    setOlderLoading(true);
    const element = scroller.current,
      height = element?.scrollHeight || 0;
    try {
      const data = await api<Sync>(`chats/${chat.id}/sync/?before=${messages[0].id}`);
      if (!alive.current) return;
      nearBottom.current = false;
      setMessages((current) => {
        const map = new Map([...data.messages, ...current].map((item) => [item.id, item]));
        return [...map.values()].sort((a, b) => a.id - b.id);
      });
      setHasOlder(data.has_more);
      requestAnimationFrame(() => {
        if (element) element.scrollTop += element.scrollHeight - height;
      });
    } catch (err) {
      if (alive.current)
        setError(err instanceof Error ? err.message : 'Não foi possível carregar o histórico.');
    } finally {
      if (alive.current) setOlderLoading(false);
    }
  }
  return (
    <>
      <div className="conversation-detail-head">
        <button
          className="icon-button mobile-only"
          aria-label="Voltar para conversas"
          onClick={onBack}
        >
          <ArrowLeft size={18} />
        </button>
        <span className="contact-avatar">{chat.client_name.slice(0, 1)}</span>
        <div className="conversation-contact">
          <strong>{chat.client_name}</strong>
          <small>
            {chat.client_phone} · {chat.agent_name}
          </small>
        </div>
        <button
          className="icon-button"
          title="Reiniciar contexto da IA"
          aria-label="Reiniciar contexto da IA"
          disabled={busy || sending || hasPending || unresolved}
          onClick={() => setModal('reset')}
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <div className="conversation-control-bar">
        <span className={`conversation-control-state state-${chat.control_status}`}>
          {chat.control_status === 'ai' ? <Bot size={17} /> : <UserRound size={17} />}
          <span>
            {labels[chat.control_status]}
            {chat.control_status === 'human' && (
              <small>
                {mine ? 'Com você' : chat.assigned_to_name || 'Responsável indisponível'}
              </small>
            )}
          </span>
        </span>
        {mine ? (
          <button
            className="button secondary small"
            disabled={busy || sending || hasPending || unresolved}
            onClick={() => setModal('release')}
          >
            <Bot size={15} /> Devolver para IA
          </button>
        ) : (
          <button
            className="button primary small"
            disabled={busy || sending || hasPending || unresolved}
            onClick={() =>
              chat.assigned_to && chat.assigned_to !== user.id
                ? setModal('takeover')
                : control('assume')
            }
          >
            <UserRound size={15} />
            {chat.control_status === 'human' ? 'Assumir atendimento' : 'Assumir controle'}
          </button>
        )}
      </div>
      <div className={`conversation-window ${windowOpen ? '' : 'closed'}`}>
        <Clock3 size={14} />
        <span>
          {windowOpen
            ? `Você pode responder por mais ${timeLeft}`
            : 'Prazo para respostas livres encerrado'}
        </span>
        <span className="window-help">
          <button
            className="icon-button"
            aria-label="Como funciona o prazo do WhatsApp"
            aria-describedby={`window-help-${chat.id}`}
          >
            <Info size={15} />
          </button>
          <span className="window-tooltip" role="tooltip" id={`window-help-${chat.id}`}>
            O WhatsApp permite respostas livres por até 24 horas após a última mensagem do cliente.
            Depois desse prazo, envie um modelo aprovado para convidá-lo a retomar a conversa.
            Quando ele responder, você poderá escrever normalmente.
          </span>
        </span>
      </div>
      {offline && (
        <div className="conversation-connection" role="status">
          <WifiOff size={14} />
          Atualização interrompida. Tentando reconectar…
          <button className="text-link" onClick={() => refreshRef.current()}>
            Atualizar
          </button>
        </div>
      )}
      {error && (
        <div className="conversation-feedback">
          <Notice error message={error} />
        </div>
      )}
      <div
        className="conversation-messages"
        ref={scroller}
        role="log"
        aria-label={`Mensagens de ${chat.client_name}`}
        aria-live="polite"
        onScroll={() => {
          const el = scroller.current;
          if (el) nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        }}
      >
        {loading && (
          <div className="conversation-fetching" role="status">
            <LoaderCircle className="spin" size={22} /> Carregando conversa…
          </div>
        )}
        {hasOlder && (
          <button
            className="text-link conversation-load-older"
            onClick={older}
            disabled={olderLoading}
          >
            {olderLoading ? 'Carregando…' : 'Ver mensagens anteriores'}
          </button>
        )}
        {messages.map((message) => (
          <article
            key={message.id}
            className={`history-message role-${message.role} ${message.source === 'human' ? 'from-human' : ''}`}
          >
            <span>
              {message.source === 'human'
                ? message.sender_name || 'Atendente'
                : message.role === 'assistant'
                  ? 'Agente de IA'
                  : message.role === 'system'
                    ? 'Sistema'
                    : chat.client_name}
            </span>
            <p>{message.content}</p>
            <small>
              {dateTime(message.created_at)}
              {message.delivery_status && (
                <span className={`message-delivery delivery-${message.delivery_status}`}>
                  {message.delivery_status === 'read' || message.delivery_status === 'delivered' ? (
                    <CheckCheck size={13} />
                  ) : message.delivery_status === 'sent' ? (
                    <Check size={13} />
                  ) : pending(message) ? (
                    <LoaderCircle size={12} className="spin" />
                  ) : null}
                  {deliveryLabels[message.delivery_status] || message.delivery_status}
                </span>
              )}
            </small>
            {message.delivery_error && (
              <p className="message-delivery-error">{message.delivery_error}</p>
            )}
          </article>
        ))}
      </div>
      {!mine ? (
        <div className="conversation-readonly">
          <UserRound size={16} />
          <span>
            {chat.control_status === 'waiting'
              ? 'O cliente está aguardando. Assuma o atendimento para responder.'
              : chat.control_status === 'human'
                ? `${chat.assigned_to_name || 'Outro atendente'} está responsável por esta conversa.`
                : 'A IA está atendendo. Assuma o controle para responder por aqui.'}
          </span>
        </div>
      ) : !windowOpen ? (
        <div className="conversation-expired">
          <strong>O prazo para responder encerrou.</strong>
          <p>Envie um modelo aprovado e aguarde a resposta do cliente para continuar.</p>
          <button
            className="button primary small"
            disabled={sending || hasPending}
            onClick={() => {
              setError('');
              setModal('templates');
            }}
          >
            Solicitar retomada
          </button>
          {draft && (
            <small>Seu rascunho está salvo nesta conversa enquanto o painel estiver aberto.</small>
          )}
        </div>
      ) : (
        <form
          className="conversation-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <label className="sr-only" htmlFor={`reply-${chat.id}`}>
            Mensagem para o cliente
          </label>
          <textarea
            id={`reply-${chat.id}`}
            value={draft}
            maxLength={4096}
            rows={2}
            disabled={sending || hasPending || busy || unresolved}
            placeholder="Escreva sua resposta…"
            onChange={(event) => {
              setDraft(event.target.value);
              submitted.current = null;
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <div className="conversation-composer-footer">
            <small>
              {sending || hasPending
                ? 'Enviando pelo WhatsApp…'
                : 'Sua resposta será enviada pelo WhatsApp.'}
            </small>
            <button
              className="button primary small"
              type="submit"
              disabled={sending || hasPending || busy || !draft.trim()}
            >
              {sending || hasPending ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Send size={17} />
              )}
              {unresolved ? 'Verificar envio' : 'Enviar'}
            </button>
          </div>
        </form>
      )}
      {modal === 'templates' && (
        <ConversationTemplateDialog
          chatId={chat.id}
          onClose={() => setModal(null)}
          onSent={(message) => {
            setMessages((current) =>
              [...current.filter((item) => item.id !== message.id), message].sort(
                (a, b) => a.id - b.id,
              ),
            );
            setModal(null);
            refreshRef.current();
          }}
        />
      )}
      {modal && modal !== 'templates' && (
        <Modal
          title={
            modal === 'release'
              ? 'Devolver atendimento para a IA?'
              : modal === 'takeover'
                ? 'Transferir atendimento para você?'
                : 'Começar um novo contexto?'
          }
          description={
            modal === 'release'
              ? 'A IA responderá às próximas mensagens do cliente usando o histórico recente, incluindo suas respostas.'
              : modal === 'takeover'
                ? `${chat.assigned_to_name || 'Outro atendente'} está atendendo. Ao confirmar, você passa a ser responsável por esta conversa.`
                : 'O agente passará a usar um novo contexto. O histórico e os agendamentos continuam disponíveis.'
          }
          onClose={() => !busy && setModal(null)}
        >
          <div className="modal-footer">
            <button className="button secondary" disabled={busy} onClick={() => setModal(null)}>
              Voltar
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                control(
                  modal === 'release' ? 'release' : modal === 'takeover' ? 'assume' : 'reset',
                  modal === 'takeover',
                )
              }
            >
              {busy && <LoaderCircle className="spin" size={16} />}
              {modal === 'release'
                ? 'Devolver para IA'
                : modal === 'takeover'
                  ? 'Assumir atendimento'
                  : 'Reiniciar contexto'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
