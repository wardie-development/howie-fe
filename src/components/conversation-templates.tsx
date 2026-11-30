'use client';
import { useEffect, useRef, useState } from 'react';
import { FileText, LoaderCircle, RefreshCw, Send } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import type { Message } from '@/lib/types';
import { Modal, Notice } from './ui';

type Section = { type: string; text: string; variables: string[] };
type Template = {
  id: string;
  name: string;
  language: string;
  sections: Section[];
  buttons: string[];
};
export default function ConversationTemplateDialog({
  chatId,
  onClose,
  onSent,
}: {
  chatId: number;
  onClose: () => void;
  onSent: (message: Message) => void;
}) {
  const [templates, setTemplates] = useState<Template[]>([]),
    [selected, setSelected] = useState('');
  const [values, setValues] = useState<Record<string, string>>({}),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const attempt = useRef<{ id: string; body: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api<{ results: Template[] }>(`chats/${chatId}/templates/`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setTemplates(data.results);
          setSelected(data.results[0]?.id || '');
          setValues({});
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : 'Não foi possível buscar os modelos.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [chatId, retry]);
  const template = templates.find((item) => item.id === selected);
  const fields =
    template?.sections.flatMap((section) =>
      section.variables.map((key) => ({
        id: `${section.type}.${key}`,
        key,
        section: section.type,
      })),
    ) || [];
  const valid = !!template && fields.every((field) => values[field.id]?.trim());
  async function send() {
    if (busy || !valid) return;
    setBusy(true);
    setError('');
    const request = attempt.current || { id: crypto.randomUUID(), body: '' };
    if (!request.body)
      request.body = JSON.stringify({
        request_id: request.id,
        kind: 'template',
        template_id: selected,
        variables: values,
      });
    attempt.current = request;
    try {
      onSent(await api<Message>(`chats/${chatId}/reply/`, { method: 'POST', body: request.body }));
    } catch (err) {
      if (err instanceof ApiError && err.status < 500) attempt.current = null;
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível confirmar o envio. Tente novamente para verificar o mesmo envio.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Solicitar retomada da conversa"
      description="Escolha um modelo aprovado pelo WhatsApp e confira a mensagem antes de enviar. O cliente precisa responder para liberar as respostas livres."
      onClose={() => !busy && onClose()}
    >
      {error && <Notice error message={error} />}
      {loading ? (
        <div className="loading-state" role="status">
          <LoaderCircle className="spin" size={22} /> Buscando modelos aprovados…
        </div>
      ) : !templates.length ? (
        <div className="template-empty">
          <FileText size={30} />
          <strong>Nenhum modelo de texto disponível.</strong>
          <p>
            Crie um modelo no WhatsApp Manager da empresa e aguarde a aprovação da Meta. Aqui
            aparecem os modelos aprovados de texto com variáveis de texto e botões estáticos.
          </p>
          <button className="button secondary small" onClick={() => setRetry((value) => value + 1)}>
            <RefreshCw size={15} />
            Atualizar modelos
          </button>
        </div>
      ) : (
        <div className="conversation-template-form">
          <label htmlFor="conversation-template">Modelo aprovado</label>
          <select
            id="conversation-template"
            value={selected}
            disabled={busy || !!attempt.current}
            onChange={(event) => {
              setSelected(event.target.value);
              setValues({});
              attempt.current = null;
            }}
          >
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.language}
              </option>
            ))}
          </select>
          {fields.map((field) => (
            <label className="template-variable" key={field.id}>
              <span>
                {field.section === 'header' ? 'Cabeçalho' : 'Mensagem'} · {field.key}
              </span>
              <input
                value={values[field.id] || ''}
                maxLength={500}
                disabled={busy || !!attempt.current}
                placeholder={`Preencha ${field.key}`}
                onChange={(event) => {
                  setValues((current) => ({ ...current, [field.id]: event.target.value }));
                  attempt.current = null;
                }}
              />
            </label>
          ))}
          <div className="template-message-preview">
            <small>Prévia da mensagem</small>
            {template?.sections.map((section) => (
              <p key={section.type}>
                {section.text.replace(
                  /{{\s*([a-zA-Z_][a-zA-Z_0-9]*|[1-9][0-9]*)\s*}}/g,
                  (_, key: string) => values[`${section.type}.${key}`] || `[${key}]`,
                )}
              </p>
            ))}
            {template?.buttons.map((text) => (
              <span className="template-preview-button" key={text}>
                {text}
              </span>
            ))}
          </div>
          <p className="template-send-note">
            Envie apenas mensagens esperadas pelo cliente. O envio pode ter cobrança da Meta
            conforme o modelo.
          </p>
        </div>
      )}
      <div className="modal-footer">
        <button className="button secondary" disabled={busy} onClick={onClose}>
          Voltar
        </button>
        <button className="button primary" disabled={busy || loading || !valid} onClick={send}>
          {busy ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />}Enviar modelo
        </button>
      </div>
    </Modal>
  );
}
