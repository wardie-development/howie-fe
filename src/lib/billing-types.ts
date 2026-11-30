export type BillingItem = {
  id?: number;
  kind: 'monthly' | 'messages' | 'interest' | 'fine' | 'adjustment';
  description: string;
  quantity: string;
  unit_price: string;
  discount_percent: string;
  subtotal: string;
  discount_amount: string;
  total: string;
  details: {
    active_days?: number;
    month_days?: number;
    included_quantity?: number;
    metered_quantity?: number;
    plan_name?: string;
  };
};
export type BillingInvoice = {
  id: number;
  number: string;
  order_id: number;
  period: string;
  period_end: string;
  revision: number;
  status: 'open' | 'paid' | 'superseded' | 'canceled' | 'refunded';
  due_date: string;
  calculated_on: string;
  subtotal: string;
  discount_total: string;
  interest: string;
  fine: string;
  total: string;
  paid_at: string | null;
  overdue_days: number;
  supersedes_id: number | null;
};
export type InvoiceDetail = BillingInvoice & {
  items: BillingItem[];
  payments: {
    id: number;
    status: string;
    amount: string;
    method: string;
    paid_at: string | null;
    created_at: string;
  }[];
  revisions: BillingInvoice[];
  payment_available: boolean;
};
export type BillingPlan = {
  id: number;
  name: string;
  starts_on: string;
  ends_on: string | null;
  due_days: number;
  interest_percent: string;
  fine_percent: string;
  items: {
    kind: 'monthly' | 'messages';
    description: string;
    unit_price: string;
    discount_percent: string;
    included_quantity: number;
  }[];
};
export type BillingSummary = {
  plan: BillingPlan | null;
  scheduled_plan: BillingPlan | null;
  period: string;
  period_end: string;
  billing_rule: string;
  current_estimate: string;
  projected_total: string;
  estimate_items: BillingItem[];
  usage: {
    total: number;
    included: number;
    billable: number;
    daily: { date: string; quantity: number }[];
  };
  score: {
    value: number;
    maximum: number;
    has_history: boolean;
    on_time_points: number;
    late_points_per_day: number;
    events: {
      id: number;
      kind: string;
      description: string;
      delta: number;
      requested_delta: number;
      score_after: number;
      date: string;
    }[];
  };
  outstanding: string;
  overdue_invoices: number;
  latest_invoices: BillingInvoice[];
  payment_available: boolean;
};
export type InvoicePage = {
  count: number;
  next: string | null;
  previous: string | null;
  results: BillingInvoice[];
};
