export const cents = (n) => Math.round(Number(n || 0) * 100);
export const sum = (rows, get) => rows.reduce((n, r) => n + cents(get(r)), 0) / 100;
export const sales = (rows) => rows.filter((r) => ['confirmed', 'completed'].includes(r.status));
export function calculate(bookings, expenses, payments, invoices, month, currency = 'EUR') {
  const inCurrency = (r) => (r.currency || 'EUR') === currency;
  const rows = sales(bookings).filter((r) => r.departure_date?.startsWith(month) && inCurrency(r));
  const costs = expenses.filter((r) => r.date?.startsWith(month) && r.state !== 'void' && currency === 'EUR');
  const paid = new Map();
  for (const p of payments.filter(inCurrency)) {
    if (!['succeeded', 'partially_refunded'].includes(p.status)) continue;
    paid.set(
      p.booking_id,
      (paid.get(p.booking_id) || 0) + Math.max(0, cents(p.amount) - cents(p.refunded_amount)),
    );
  }
  const paidIds = new Set(
    invoices
      .filter((r) => r.status === 'paid' && r.invoice_type !== 'credit_note' && inCurrency(r))
      .map((r) => r.booking_id),
  );
  const balance = (b) =>
    paidIds.has(b.id) ? 0 : Math.max(0, cents(b.gross_total) - (paid.get(b.id) || 0)) / 100;
  const groups = new Map();
  for (const r of [...rows, ...costs]) {
    const k = r.experience_id || '';
    if (!groups.has(k)) groups.set(k, { id: k, title: r.experience_title, amount: 0, fee: 0, costs: 0 });
    const g = groups.get(k);
    g.amount += cents(r.gross_total);
    g.fee += cents(r.commission_total);
    g.costs += cents(r.amount);
  }
  const gross = sum(rows, (r) => r.gross_total),
    fee = sum(rows, (r) => r.commission_total),
    cost = sum(costs, (r) => r.amount);
  return {
    rows,
    costs,
    gross,
    fee,
    cost,
    result: (cents(gross) - cents(fee) - cents(cost)) / 100,
    open: sum(rows, balance),
    balance,
    groups: [...groups.values()].sort((a, b) => b.amount - a.amount),
  };
}
export function csv(rows) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (typeof v === 'number') s = v.toFixed(2).replace('.', ',');
    else if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return '\ufeff' + rows.map((row) => row.map(cell).join(';')).join('\r\n');
}
