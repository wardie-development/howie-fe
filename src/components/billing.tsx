'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  Layers3,
  MessageCircle,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { api, money } from '@/lib/api';
import type {
  BillingSummary,
  BillingInvoice,
  BillingPlan,
  InvoiceDetail,
  InvoicePage,
} from '@/lib/billing-types';
import { EmptyState, ErrorState, Modal, PageHeader, useLoad } from './ui';
import './billing.css';

const date = (value: string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza' }).format(
    new Date(value.includes('T') ? value : value + 'T12:00:00-03:00'),
  );
const month = (value: string) =>
  new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Fortaleza',
  }).format(new Date(value.slice(0, 7) + '-01T12:00:00-03:00'));
const integer = (value: number) => value.toLocaleString('pt-BR');
const unitPrice = (value: string) =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(Number(value));
const labels: Record<string, string> = {
  open: 'Em aberto',
  paid: 'Paga',
  superseded: 'Substituída',
  canceled: 'Cancelada',
  refunded: 'Estornada',
  pending: 'Pendente',
  confirmed: 'Confirmado',
  failed: 'Recusado',
};

function Status({ invoice }: { invoice: BillingInvoice }) {
  const overdue = invoice.status === 'open' && invoice.overdue_days > 0;
  return (
    <span
      className={`status-pill ${invoice.status === 'paid' ? 'positive' : overdue ? 'negative' : 'neutral'}`}
    >
      <i />
      {overdue ? 'Vencida' : labels[invoice.status]}
    </span>
  );
}

function Skeleton() {
  return (
    <div className="billing-skeleton" role="status" aria-label="Carregando plano e faturas">
      <div />
      <div />
      <div />
      <span className="sr-only">Carregando plano e faturas…</span>
    </div>
  );
}

function UsageChart({ data }: { data: BillingSummary }) {
  const [range, setRange] = useState<'month' | 'week'>('month');
  const [selected, setSelected] = useState<string | null>(null);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' }).format(
    new Date(),
  );
  const past = data.usage.daily.filter((item) => item.date <= today);
  const points = range === 'week' ? past.slice(-7) : data.usage.daily;
  const max = Math.max(1, ...points.map((item) => item.quantity));
  const active = points.find((item) => item.date === selected);
  return (
    <section className="billing-card billing-usage">
      <div className="billing-card-head">
        <div>
          <span className="billing-overline">SEU AGENTE EM MOVIMENTO</span>
          <h2>Respostas ao longo do mês</h2>
        </div>
        <div className="billing-segment" aria-label="Período do gráfico">
          <button
            aria-pressed={range === 'week'}
            onClick={() => {
              setRange('week');
              setSelected(null);
            }}
          >
            7 dias
          </button>
          <button
            aria-pressed={range === 'month'}
            onClick={() => {
              setRange('month');
              setSelected(null);
            }}
          >
            Mês
          </button>
        </div>
      </div>
      <div className="billing-chart-reading" aria-live="polite">
        <strong>{integer(active ? active.quantity : data.usage.total)}</strong>
        <span>
          {active
            ? `respostas em ${date(active.date)}`
            : `respostas enviadas em ${month(data.period)}`}
        </span>
      </div>
      <div
        className="billing-bars"
        role="group"
        aria-label="Respostas por dia; selecione uma barra para ver os detalhes"
      >
        {points.map((item, index) => (
          <button
            key={item.date}
            className={`${item.date > today ? 'future' : ''} ${selected === item.date ? 'selected' : ''}`}
            aria-label={`${date(item.date)}: ${item.quantity} respostas${item.date > today ? ', data futura' : ''}`}
            aria-pressed={selected === item.date}
            title={`${date(item.date)} · ${integer(item.quantity)} respostas`}
            onClick={() => setSelected(selected === item.date ? null : item.date)}
            onFocus={() => setSelected(item.date)}
          >
            <span className="billing-bar-track">
              <span
                style={{
                  height: `${Math.max(2, (item.quantity / max) * 100)}%`,
                  animationDelay: `${Math.min(index, 12) * 20}ms`,
                }}
              />
            </span>
            <small>
              {points.length <= 7 || index % 5 === 0 || index === points.length - 1
                ? Number(item.date.slice(-2))
                : ''}
            </small>
          </button>
        ))}
      </div>
      <div className="billing-chart-footer">
        <span>
          <i />
          Respostas enviadas
        </span>
        <span>{month(data.period)}</span>
      </div>
      <details className="billing-explanation">
        <summary>
          <CircleHelp size={15} />O que entra na conta?
        </summary>
        <p>{data.billing_rule} A franquia é abatida antes de calcular o excedente.</p>
      </details>
    </section>
  );
}

function Score({ data }: { data: BillingSummary }) {
  const { score } = data;
  const circumference = 2 * Math.PI * 63;
  return (
    <section className="billing-card billing-score">
      <div className="billing-card-head">
        <div>
          <span className="billing-overline">SUA RELAÇÃO COM A BETTER</span>
          <h2>Histórico de pagamento</h2>
        </div>
        <ShieldCheck size={20} />
      </div>
      <div className="billing-score-ring">
        <svg
          viewBox="0 0 150 150"
          role="img"
          aria-label={`Score ${score.value} de ${score.maximum}`}
        >
          <circle className="billing-ring-base" cx="75" cy="75" r="63" />
          <circle
            className="billing-ring-value"
            cx="75"
            cy="75"
            r="63"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - score.value / score.maximum)}
          />
        </svg>
        <div>
          <strong>{integer(score.value)}</strong>
          <span>de {integer(score.maximum)} pontos</span>
        </div>
      </div>
      <p className="billing-score-caption">
        {score.has_history
          ? 'Cada pagamento constrói seu histórico.'
          : 'Seu histórico começa por aqui.'}
      </p>
      <div className="billing-score-rules">
        <span>
          <ArrowUpRight size={16} />
          <b>+{score.on_time_points}</b> por fatura paga em dia
        </span>
        <span>
          <ArrowDownLeft size={16} />
          <b>−{score.late_points_per_day}</b> por fatura/dia de atraso
        </span>
      </div>
      <details className="billing-explanation">
        <summary>Como funciona o score?</summary>
        <p>
          Indicador interno da sua relação com a Better, de 0 a 1.000. Não é uma avaliação de
          crédito externa e não suspende seu acesso automaticamente. As condições de cada fatura são
          preservadas.
        </p>
      </details>
    </section>
  );
}

function ScoreHistory({ data }: { data: BillingSummary }) {
  const chronological = [...data.score.events].reverse();
  const points = chronological
    .map(
      (event, i) =>
        `${10 + (i * 480) / Math.max(1, chronological.length - 1)},${90 - (event.score_after / 1000) * 75}`,
    )
    .join(' ');
  return (
    <section className="billing-card billing-score-history">
      <div className="billing-card-head">
        <div>
          <span className="billing-overline">TRANSPARÊNCIA EM CADA PONTO</span>
          <h2>Evolução do seu score</h2>
        </div>
        <TrendingUp size={20} />
      </div>
      {chronological.length > 1 && (
        <svg
          className="billing-score-sparkline"
          viewBox="0 0 500 100"
          role="img"
          aria-label="Evolução do score; valores disponíveis no histórico abaixo"
        >
          <path d="M10 90H490" stroke="var(--line)" fill="none" />
          <polyline
            points={points}
            fill="none"
            stroke="var(--blue)"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {chronological.map((event, i) => (
            <circle
              key={event.id}
              cx={10 + (i * 480) / Math.max(1, chronological.length - 1)}
              cy={90 - (event.score_after / 1000) * 75}
              r="3"
              fill="var(--blue)"
            >
              <title>
                {date(event.date)}: {event.score_after} pontos
              </title>
            </circle>
          ))}
        </svg>
      )}
      <div className="billing-score-events">
        {data.score.events.length ? (
          data.score.events.slice(0, 6).map((event) => (
            <div key={event.id}>
              <span className={`billing-event-icon ${event.delta < 0 ? 'loss' : ''}`}>
                {event.kind === 'initial' ? (
                  <Sparkles size={16} />
                ) : event.delta < 0 ? (
                  <ArrowDownLeft size={16} />
                ) : (
                  <Check size={16} />
                )}
              </span>
              <span>
                <strong>{event.description}</strong>
                <small>
                  {date(event.date)} · saldo {integer(event.score_after)} pontos
                </small>
              </span>
              <b className={event.delta < 0 ? 'billing-negative' : ''}>
                {event.kind === 'initial'
                  ? 'Início'
                  : event.delta === 0
                    ? '0'
                    : `${event.delta > 0 ? '+' : '−'}${Math.abs(event.delta)}`}
              </b>
            </div>
          ))
        ) : (
          <p className="billing-muted">Seus pagamentos e atualizações aparecerão aqui.</p>
        )}
      </div>
    </section>
  );
}

function PlanCard({ plan, scheduled = false }: { plan: BillingPlan; scheduled?: boolean }) {
  return (
    <section className="billing-card billing-plan-card">
      <div className="billing-card-head">
        <span className="billing-plan-icon">
          <Layers3 size={24} />
        </span>
        <span className="status-pill neutral">{scheduled ? 'Programado' : 'Seu plano'}</span>
      </div>
      <h2>{plan.name}</h2>
      <p className="billing-muted">
        {scheduled ? 'A partir de' : 'Contratado em'} {date(plan.starts_on)}
        {plan.ends_on ? ` · até ${date(plan.ends_on)}` : ''}
      </p>
      <div className="billing-plan-items">
        {plan.items.map((item) => (
          <div key={item.kind}>
            <div>
              <strong>{item.description}</strong>
              <small>
                {item.kind === 'monthly'
                  ? 'Cobrança fixa mensal'
                  : `${integer(item.included_quantity)} respostas incluídas/mês`}
              </small>
            </div>
            <div>
              <strong>{unitPrice(item.unit_price)}</strong>
              <small>{item.kind === 'monthly' ? '/ mês' : '/ resposta excedente'}</small>
            </div>
            {Number(item.discount_percent) > 0 && (
              <span className="billing-discount">
                {Number(item.discount_percent)}% de desconto neste item
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="billing-terms">
        <p>
          <Check size={15} />
          Primeiro e último mês proporcionais à vigência.
        </p>
        <p>
          <Check size={15} />
          Mudanças de plano a partir da próxima competência.
        </p>
        <p>
          <Check size={15} />
          Emissão no primeiro dia útil do mês seguinte.
        </p>
      </div>
      <details className="billing-explanation">
        <summary>Vencimento e condições de atraso</summary>
        <p>
          Vencimento {plan.due_days} dia(s) após a data prevista de emissão, ajustado ao próximo dia
          útil. Em atraso: multa única de {Number(plan.fine_percent)}% e juros simples de{' '}
          {Number(plan.interest_percent)}% ao mês, proporcionais aos dias, sobre o saldo principal.
        </p>
      </details>
    </section>
  );
}

function InvoiceDetailsContent({ id, onClose }: { id: number; onClose: () => void }) {
  const state = useLoad(() => api<InvoiceDetail>(`billing/invoices/${id}/`), [id]);
  const invoice = state.data;
  return (
    <Modal
      title="Detalhes da fatura"
      description="Valores e condições preservados para esta cobrança."
      onClose={onClose}
    >
      {state.loading ? (
        <Skeleton />
      ) : state.error || !invoice ? (
        <ErrorState message={state.error} retry={state.reload} />
      ) : (
        <div className="billing-invoice-detail">
          <div className="billing-invoice-heading">
            <div>
              <span className="billing-overline">{invoice.number}</span>
              <h2>{month(invoice.period)}</h2>
              <p>
                {date(invoice.period)} a {date(invoice.period_end)}
              </p>
            </div>
            <Status invoice={invoice} />
          </div>
          <div className="billing-invoice-dates">
            <span>
              Vencimento<strong>{date(invoice.due_date)}</strong>
            </span>
            <span>
              Revisão<strong>{invoice.revision}</strong>
            </span>
            <span>
              Pedido<strong>#{invoice.order_id}</strong>
            </span>
          </div>
          {invoice.overdue_days > 0 && (
            <div className="billing-notice warning">
              <CircleHelp size={18} />
              <p>
                {invoice.overdue_days} dia(s) de atraso. Os encargos serão atualizados na preparação
                do pagamento. A versão anterior permanece no histórico.
              </p>
            </div>
          )}
          {invoice.status === 'superseded' && (
            <div className="billing-notice">
              <ReceiptText size={18} />
              <p>
                Esta fatura foi substituída e não deve ser paga. Consulte a versão atual abaixo.
              </p>
            </div>
          )}
          <div className="table-scroll">
            <table className="billing-item-table">
              <thead>
                <tr>
                  <th>Descrição</th>
                  <th>Quantidade</th>
                  <th>Preço unitário</th>
                  <th>Desconto</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.description}</strong>
                      {item.kind === 'monthly' &&
                        item.details.active_days !== item.details.month_days && (
                          <small className="table-sub">
                            {item.details.active_days} de {item.details.month_days} dias
                          </small>
                        )}
                      {item.kind === 'messages' && (
                        <small className="table-sub">
                          {item.details.metered_quantity} usadas · {item.details.included_quantity}{' '}
                          incluídas
                        </small>
                      )}
                    </td>
                    <td data-label="Quantidade">
                      {Number(item.quantity).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}
                    </td>
                    <td data-label="Preço unitário">{unitPrice(item.unit_price)}</td>
                    <td data-label="Desconto">
                      {Number(item.discount_percent)}%
                      <small className="table-sub">{money(item.discount_amount)}</small>
                    </td>
                    <td data-label="Total">{money(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="billing-invoice-totals">
            <p>
              <span>Subtotal</span>
              <b>{money(invoice.subtotal)}</b>
            </p>
            <p>
              <span>Descontos</span>
              <b>− {money(invoice.discount_total)}</b>
            </p>
            <p className="grand">
              <span>Total desta fatura</span>
              <strong>{money(invoice.total)}</strong>
            </p>
            {invoice.paid_at && <small>Pagamento registrado em {date(invoice.paid_at)}.</small>}
          </div>
          {invoice.revisions.length > 1 && (
            <details className="billing-explanation">
              <summary>Histórico de versões</summary>
              <div className="billing-revisions">
                {invoice.revisions.map((revision) => (
                  <div key={revision.id}>
                    <span>
                      Versão {revision.revision} · {date(revision.calculated_on)}
                    </span>
                    <Status invoice={revision} />
                    <b>{money(revision.total)}</b>
                  </div>
                ))}
              </div>
            </details>
          )}
          {invoice.payments.length > 0 && (
            <details className="billing-explanation">
              <summary>Histórico de pagamentos</summary>
              <div className="billing-revisions">
                {invoice.payments.map((payment) => (
                  <div key={payment.id}>
                    <span>
                      {payment.method} · {labels[payment.status] || payment.status}
                    </span>
                    <b>{money(payment.amount)}</b>
                  </div>
                ))}
              </div>
            </details>
          )}
          <div className="billing-notice">
            <ShieldCheck size={18} />
            <p>
              Para orientações sobre pagamento ou contestação de valores,{' '}
              <Link href="/app/suporte">fale com a equipe Better</Link>. Nenhum dado de cartão é
              solicitado nesta tela.
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}

function InvoiceDetails({ id, onClose }: { id: number; onClose: () => void }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted
    ? createPortal(<InvoiceDetailsContent id={id} onClose={onClose} />, document.body)
    : null;
}

function Invoices({ onSelect }: { onSelect: (id: number) => void }) {
  const [page, setPage] = useState(1),
    [status, setStatus] = useState('');
  const state = useLoad(
    () => api<InvoicePage>(`billing/invoices/?page=${page}${status ? `&status=${status}` : ''}`),
    [page, status],
  );
  return (
    <section className="billing-card billing-invoices">
      <div className="billing-card-head">
        <div>
          <span className="billing-overline">CADA VALOR, UMA EXPLICAÇÃO</span>
          <h2>Suas faturas</h2>
          <p className="billing-muted">
            A competência sempre corresponde ao mês anterior à emissão.
          </p>
        </div>
        <label className="billing-filter">
          Status
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            <option value="open">Em aberto</option>
            <option value="overdue">Vencidas</option>
            <option value="paid">Pagas</option>
            <option value="superseded">Substituídas</option>
            <option value="refunded">Estornadas</option>
            <option value="canceled">Canceladas</option>
          </select>
        </label>
      </div>
      {state.loading ? (
        <Skeleton />
      ) : state.error || !state.data ? (
        <ErrorState message={state.error} retry={state.reload} />
      ) : !state.data.results.length ? (
        <EmptyState
          icon={ReceiptText}
          title="Tudo começa com clareza."
          description={
            status
              ? 'Nenhuma fatura com este status.'
              : 'Quando sua primeira fatura for emitida, ela aparecerá aqui com todos os detalhes.'
          }
        />
      ) : (
        <>
          <div className="table-scroll">
            <table className="billing-invoice-table">
              <thead>
                <tr>
                  <th>Competência</th>
                  <th>Vencimento</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>
                    <span className="sr-only">Detalhes</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.data.results.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <strong>{month(invoice.period)}</strong>
                      <small className="table-sub">
                        {invoice.number} · v{invoice.revision}
                      </small>
                    </td>
                    <td data-label="Vencimento">{date(invoice.due_date)}</td>
                    <td data-label="Status">
                      <Status invoice={invoice} />
                    </td>
                    <td data-label="Total">
                      <strong>{money(invoice.total)}</strong>
                    </td>
                    <td>
                      <button
                        className="button secondary small"
                        aria-label={`Ver fatura ${invoice.number}`}
                        onClick={() => onSelect(invoice.id)}
                      >
                        Ver fatura
                        <ArrowUpRight size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="billing-pagination">
            <span>
              {state.data.count} fatura(s) · página {page}
            </span>
            <div>
              <button
                className="button secondary small"
                disabled={!state.data.previous}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Página anterior"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                className="button secondary small"
                disabled={!state.data.next}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Próxima página"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default function Billing() {
  const state = useLoad(() => api<BillingSummary>('billing/summary/'));
  const [tab, setTab] = useState<'overview' | 'invoices' | 'plan'>('overview');
  const [selected, setSelected] = useState<number | null>(null);
  if (state.loading)
    return (
      <>
        <PageHeader
          eyebrow="SEU ESPAÇO, COM PREVISIBILIDADE"
          title="Plano e faturas"
          description="Seu plano, seu consumo e cada detalhe da sua cobrança."
        />
        <Skeleton />
      </>
    );
  if (state.error || !state.data) return <ErrorState message={state.error} retry={state.reload} />;
  const data = state.data;
  const allowanceUsed = Math.min(data.usage.total, data.usage.included);
  return (
    <div className="billing-page">
      <PageHeader
        eyebrow="SEU ESPAÇO, COM PREVISIBILIDADE"
        title="Plano e faturas"
        description="Tudo o que você precisa saber, sem surpresas no fim do mês."
      >
        <Link href="/app/suporte" className="button secondary">
          <CircleHelp size={17} />
          Preciso de ajuda
        </Link>
      </PageHeader>
      <div className="billing-hero">
        <section className="billing-current-plan">
          <span className="billing-overline">
            <Sparkles size={14} /> SEU PRÓXIMO CAPÍTULO
          </span>
          <h2>
            {data.plan?.name ||
              (data.latest_invoices.length || data.estimate_items.length
                ? 'Sem plano vigente.'
                : 'Seu plano começa aqui.')}
          </h2>
          <p>
            {data.plan
              ? 'Mais tempo para o seu negócio. Clareza para acompanhar cada passo.'
              : 'Quando seu plano for definido, as condições e estimativas aparecerão aqui.'}
          </p>
          <button onClick={() => setTab('plan')}>
            Conhecer meu plano
            <ArrowRight size={16} />
          </button>
          <Layers3 className="billing-hero-art" aria-hidden size={150} />
        </section>
        <section className="billing-estimate">
          <span className="billing-overline">ESTIMATIVA DO MÊS ATUAL</span>
          <strong>{data.estimate_items.length ? money(data.current_estimate) : '—'}</strong>
          <p>
            {month(data.period)} <span className="billing-partial">Parcial</span>
          </p>
          <small>
            Mensalidade do período + consumo já registrado. O valor pode mudar até o fechamento.
          </small>
          <div>
            <span>Em aberto</span>
            <b>{money(data.outstanding)}</b>
            {data.overdue_invoices > 0 && (
              <span className="billing-negative">{data.overdue_invoices} vencida(s)</span>
            )}
          </div>
        </section>
      </div>
      <nav className="billing-tabs" aria-label="Seções de plano e faturas">
        {(
          [
            { key: 'overview', label: 'Visão geral', icon: TrendingUp },
            { key: 'invoices', label: 'Faturas', icon: ReceiptText },
            { key: 'plan', label: 'Meu plano', icon: Layers3 },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            aria-current={tab === key ? 'page' : undefined}
            onClick={() => setTab(key)}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </nav>
      <div className="billing-tab-content" key={tab}>
        {tab === 'overview' && (
          <>
            <div className="billing-metrics">
              <article>
                <span className="billing-metric-icon">
                  <MessageCircle size={20} />
                </span>
                <div>
                  <span>Respostas enviadas</span>
                  <strong>{integer(data.usage.total)}</strong>
                  <small>Uma resposta completa conta uma vez</small>
                </div>
              </article>
              <article>
                <span className="billing-metric-icon warm">
                  <Layers3 size={20} />
                </span>
                <div>
                  <span>
                    {data.usage.included ? 'Franquia disponível' : 'Respostas excedentes'}
                  </span>
                  <strong>
                    {integer(
                      data.usage.included
                        ? Math.max(0, data.usage.included - allowanceUsed)
                        : data.usage.billable,
                    )}
                  </strong>
                  <small>
                    {data.usage.included
                      ? `${integer(allowanceUsed)} de ${integer(data.usage.included)} incluídas usadas`
                      : 'Conforme as condições do seu plano'}
                  </small>
                </div>
              </article>
              <article>
                <span className="billing-metric-icon mint">
                  <Wallet size={20} />
                </span>
                <div>
                  <span>Projeção de fechamento</span>
                  <strong>{data.estimate_items.length ? money(data.projected_total) : '—'}</strong>
                  <small>
                    {data.plan
                      ? 'Se o ritmo de respostas continuar igual'
                      : 'Valores do período contratado'}
                  </small>
                </div>
              </article>
            </div>
            {data.usage.included > 0 && (
              <div className="billing-allowance">
                <div>
                  <span>Uso da franquia</span>
                  <strong>
                    {Math.min(100, Math.round((allowanceUsed / data.usage.included) * 100))}%
                  </strong>
                </div>
                <progress
                  max={data.usage.included}
                  value={allowanceUsed}
                  aria-label="Uso da franquia de respostas"
                />
                <small>
                  {data.usage.billable > 0
                    ? `${integer(data.usage.billable)} respostas excedentes calculadas pelo plano.`
                    : 'As respostas incluídas são descontadas antes da cobrança por uso.'}
                </small>
              </div>
            )}
            <div className="billing-main-grid">
              <UsageChart data={data} />
              <Score data={data} />
            </div>
            <div className="billing-bottom-grid">
              <section className="billing-card">
                <div className="billing-card-head">
                  <div>
                    <span className="billing-overline">SEU HISTÓRICO</span>
                    <h2>Últimas faturas</h2>
                  </div>
                  <button className="text-link" onClick={() => setTab('invoices')}>
                    Ver todas
                    <ArrowUpRight size={15} />
                  </button>
                </div>
                {data.latest_invoices.length ? (
                  <div className="billing-recent-invoices">
                    {data.latest_invoices.slice(0, 4).map((invoice) => (
                      <button
                        key={invoice.id}
                        onClick={() => setSelected(invoice.id)}
                        aria-label={`Ver fatura ${invoice.number}`}
                      >
                        <span className="billing-file-icon">
                          <FileText size={20} />
                        </span>
                        <span>
                          <strong>{month(invoice.period)}</strong>
                          <small>Vence em {date(invoice.due_date)}</small>
                        </span>
                        <span>
                          <b>{money(invoice.total)}</b>
                          <Status invoice={invoice} />
                        </span>
                        <ChevronRight size={16} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={ReceiptText}
                    title="Sua primeira fatura vem depois."
                    description="O fechamento acontece após o mês de uso, com todos os itens discriminados."
                  />
                )}
              </section>
              <ScoreHistory data={data} />
            </div>
          </>
        )}
        {tab === 'invoices' && <Invoices onSelect={setSelected} />}
        {tab === 'plan' && (
          <div className="billing-plan-grid">
            {data.plan ? (
              <PlanCard plan={data.plan} />
            ) : (
              <section className="billing-card">
                <EmptyState
                  icon={Layers3}
                  title="Nenhum plano vigente."
                  description="Fale com a equipe Better para definir as condições da sua empresa."
                  action="Falar com a Better"
                  href="/app/suporte"
                />
              </section>
            )}
            {data.scheduled_plan ? (
              <PlanCard plan={data.scheduled_plan} scheduled />
            ) : (
              <section className="billing-card billing-plan-help">
                <span className="billing-plan-icon">
                  <ShieldCheck size={25} />
                </span>
                <h2>Uma cobrança que você entende.</h2>
                <p>
                  Os preços contratados ficam registrados. Cada fatura mostra a quantidade de
                  respostas, descontos e eventuais encargos, sem alterar o histórico.
                </p>
                <div className="billing-terms">
                  <p>
                    <Check size={15} />
                    Cobrança vinculada à empresa, não a cada usuário.
                  </p>
                  <p>
                    <Check size={15} />
                    Testes e tentativas com falha não são cobrados.
                  </p>
                  <p>
                    <Check size={15} />
                    Quer mudar de plano? Nossa equipe ajuda você.
                  </p>
                </div>
                <Link href="/app/suporte" className="button secondary">
                  Conversar sobre meu plano
                  <ArrowUpRight size={16} />
                </Link>
              </section>
            )}
          </div>
        )}
      </div>
      <p className="billing-footer-note">
        <ShieldCheck size={14} />
        Valores em reais. Esta área acompanha sua assinatura da Better; as finanças dos seus
        atendimentos continuam em Financeiro.
      </p>
      {selected !== null && <InvoiceDetails id={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
