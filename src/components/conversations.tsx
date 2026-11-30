'use client';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MessageCircle, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import type { Chat } from '@/lib/types';
import { PageHeader, Loading, EmptyState, Notice, SearchField } from './ui';
import ConversationThread from './conversation-thread';

const controlLabels = { ai: 'IA', waiting: 'Aguardando atendente', human: 'Com atendente' };
export default function Conversations() {
  const [chats, setChats] = useState<Chat[]>([]),
    [selected, setSelected] = useState<Chat | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'),
    [retry, setRetry] = useState(0),
    [next, setNext] = useState<string | null>(null),
    [moreLoading, setMoreLoading] = useState(false);
  const notificationChat = useSearchParams().get('chat');
  useEffect(() => {
    if (!notificationChat || !/^\d+$/.test(notificationChat)) return;
    const controller = new AbortController();
    api<Chat>(`chats/${notificationChat}/`, { signal: controller.signal })
      .then((chat) => {
        if (!controller.signal.aborted) setSelected(chat);
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : 'Não foi possível abrir a conversa.');
      });
    return () => controller.abort();
  }, [notificationChat]);
  useEffect(() => {
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>,
      controller: AbortController | null = null,
      first = true;
    const query = new URLSearchParams({ search, ...(filter === 'all' ? {} : { control: filter }) });
    const path = `chats/?${query}`;
    let firstPageIds = new Set<number>();
    async function refresh() {
      if (cancelled || controller) return;
      clearTimeout(timer);
      if (document.hidden) {
        timer = setTimeout(refresh, 30000);
        return;
      }
      controller = new AbortController();
      try {
        const result = await api<{ results: Chat[]; next: string | null }>(path, {
          signal: controller.signal,
        });
        if (cancelled) return;
        const previousPageIds = firstPageIds;
        firstPageIds = new Set(result.results.map((chat) => chat.id));
        setChats((current) => {
          const incoming = new Map(result.results.map((chat) => [chat.id, chat]));
          // Keep older pages already opened while refreshing the most recent page.
          return [
            ...result.results,
            ...current.filter((chat) => !incoming.has(chat.id) && !previousPageIds.has(chat.id)),
          ];
        });
        if (first) {
          setNext(result.next);
          first = false;
        }
        setError('');
      } catch (err) {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Não foi possível atualizar as conversas.');
      } finally {
        controller = null;
        if (!cancelled) {
          setLoading(false);
          timer = setTimeout(refresh, 10000);
        }
      }
    }
    setChats([]);
    setNext(null);
    setLoading(true);
    timer = setTimeout(refresh, search ? 250 : 0);
    const wake = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', wake);
    };
  }, [search, filter, retry]);
  const updateChat = useCallback(
    (chat: Chat) =>
      setChats((current) => current.map((item) => (item.id === chat.id ? chat : item))),
    [],
  );
  async function more() {
    if (!next || moreLoading) return;
    setMoreLoading(true);
    try {
      const url = new URL(next, 'http://api.local');
      const path = url.pathname.split('/api/v1/')[1];
      if (!path) throw new Error('Não foi possível carregar mais conversas.');
      const result = await api<{ results: Chat[]; next: string | null }>(path + url.search);
      setChats((current) => {
        const map = new Map([...current, ...result.results].map((chat) => [chat.id, chat]));
        return [...map.values()];
      });
      setNext(result.next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar.');
    } finally {
      setMoreLoading(false);
    }
  }
  return (
    <>
      <PageHeader
        eyebrow="CADA CONVERSA IMPORTA"
        title="Conexões que ficam."
        description="Acompanhe a IA e assuma o atendimento quando seu cliente precisar de você."
      />
      {error && <Notice error message={error} />}
      <section className={`panel conversations-layout ${selected ? 'has-selected' : ''}`}>
        <aside className="conversation-list">
          <div className="conversation-search">
            <SearchField value={search} onChange={setSearch} placeholder="Buscar cliente…" />
            <label className="sr-only" htmlFor="conversation-filter">
              Filtrar atendimento
            </label>
            <select
              id="conversation-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">Todos os atendimentos</option>
              <option value="waiting">Aguardando atendente</option>
              <option value="human">Atendimento humano</option>
              <option value="ai">IA atendendo</option>
            </select>
          </div>
          {loading ? (
            <Loading />
          ) : !chats.length ? (
            <EmptyState
              icon={MessageCircle}
              title={error ? 'Vamos tentar novamente?' : 'Tudo começa com um oi.'}
              description={
                error ||
                (search || filter !== 'all'
                  ? 'Nenhuma conversa encontrada com esses filtros.'
                  : 'As conversas do seu WhatsApp conectado aparecerão aqui.')
              }
            />
          ) : (
            chats
              .filter((chat) => filter === 'all' || chat.control_status === filter)
              .map((chat) => (
                <button
                  className={`conversation-item ${selected?.id === chat.id ? 'selected' : ''}`}
                  key={chat.id}
                  onClick={() => setSelected(chat)}
                >
                  <span className="contact-avatar">{chat.client_name.slice(0, 1)}</span>
                  <span>
                    <strong>{chat.client_name}</strong>
                    <small>{chat.last_message?.content || 'Sem mensagens'}</small>
                    <span className={`conversation-list-status state-${chat.control_status}`}>
                      {controlLabels[chat.control_status]}
                    </span>
                  </span>
                </button>
              ))
          )}
          {error && (
            <button className="text-link" onClick={() => setRetry((value) => value + 1)}>
              <RefreshCw size={15} />
              Tentar novamente
            </button>
          )}
          {next && (
            <button
              className="text-link conversation-load-older"
              disabled={moreLoading}
              onClick={more}
            >
              {moreLoading ? 'Carregando…' : 'Ver mais conversas'}
            </button>
          )}
        </aside>
        <div className="conversation-detail">
          {selected ? (
            <ConversationThread
              key={selected.id}
              initial={selected}
              onBack={() => setSelected(null)}
              onChange={updateChat}
            />
          ) : (
            <EmptyState
              icon={MessageCircle}
              title="Uma conversa de cada vez."
              description="Selecione uma conversa para acompanhar a IA ou assumir o atendimento."
            />
          )}
        </div>
      </section>
    </>
  );
}
