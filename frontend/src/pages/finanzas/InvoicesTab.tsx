import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Ban, Pencil, Plus, Receipt, Search, Wallet } from 'lucide-react';
import { financeApi, clientsApi, companiesApi, projectsApi, salesApi } from '@/lib/endpoints';
import { formatMoney, todayISO } from '@/lib/format';
import { useAuth } from '@/providers/AuthProvider';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { FilterField } from '@/components/ui/FilterBar';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { StatCard } from '@/components/ui/StatCard';
import { Field, FormModal, StatusBadge, TableWrap, Td, Th, dateOnly, inputDate, money } from './shared';

const emptyForm = () => ({
  number: '',
  saleId: '',
  clientId: '',
  companyId: '',
  projectId: '',
  issueDate: todayISO(),
  dueDate: todayISO(),
  description: '',
  subtotal: '',
  taxRate: '12',
  notes: '',
});

export const InvoicesTab = ({
  mode = 'invoices',
  from,
  to,
  onChanged,
}: {
  mode?: 'invoices' | 'receivables';
  from: string;
  to: string;
  onChanged?: () => void;
}) => {
  const { user } = useAuth();
  const canWrite = user?.role === 'ADMIN' || user?.role === 'GERENTE';

  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const [clients, setClients] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [invoicedSaleIds, setInvoicedSaleIds] = useState<Set<string>>(new Set());
  const [searchParams] = useSearchParams();
  const requestedSaleId = searchParams.get('venta');
  const [prefillHandled, setPrefillHandled] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [payInvoice, setPayInvoice] = useState<any>(null);
  const [payForm, setPayForm] = useState({ amount: '', date: todayISO(), method: '', reference: '', notes: '' });
  const [payError, setPayError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const params = { from, to, search: search || undefined, status: status || undefined, pageSize: 100 };
    const request = mode === 'receivables' ? financeApi.receivables(params) : financeApi.invoices(params);
    request
      .then((res) => {
        setRows(res.data ?? []);
        setSummary((res as any).summary ?? null);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [from, to, search, status, mode]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!canWrite || mode === 'receivables') return;
    clientsApi.options({ limit: 100 }).then((res) => setClients(res.data)).catch(() => undefined);
    companiesApi.options(undefined, 100).then((res) => setCompanies(res.data)).catch(() => undefined);
    projectsApi.list({ pageSize: 100 }).then((res) => setProjects(res.data ?? [])).catch(() => undefined);
    salesApi
      .list({ status: 'CONFIRMED', pageSize: 100, sortBy: 'saleDate', sortOrder: 'desc' })
      .then((res) => setSales(res.data ?? []))
      .catch(() => undefined);
    financeApi
      .invoices({ pageSize: 100 })
      .then((res) => {
        const ids = new Set<string>(
          (res.data ?? []).map((invoice: any) => invoice.saleId).filter(Boolean),
        );
        setInvoicedSaleIds(ids);
      })
      .catch(() => undefined);
  }, [canWrite, mode]);

  const applySale = (sale: any) => {
    if (!sale) return;
    setForm((current) => ({
      ...current,
      saleId: sale.id,
      clientId: sale.client?.id ?? '',
      companyId: sale.company?.id ?? '',
      projectId: sale.project?.id ?? '',
      subtotal: current.subtotal || String(Number(sale.amount ?? 0).toFixed(2)),
      description:
        current.description ||
        [sale.saleNumber, sale.opportunity?.name].filter(Boolean).join(' · '),
    }));
  };

  const chooseSale = (saleId: string) => {
    if (!saleId) {
      setForm((current) => ({ ...current, saleId: '' }));
      return;
    }
    setForm((current) => ({ ...current, saleId }));
    salesApi
      .get(saleId)
      .then((res) => applySale(res.data))
      .catch(() => undefined);
  };

  useEffect(() => {
    if (!requestedSaleId || !canWrite || prefillHandled) return;
    setPrefillHandled(true);
    salesApi
      .get(requestedSaleId)
      .then((res) => {
        const sale = res.data;
        setEditing(null);
        setFormError(null);
        const base = emptyForm();
        setForm({
          ...base,
          saleId: sale.id,
          clientId: sale.client?.id ?? '',
          companyId: sale.company?.id ?? '',
          projectId: sale.project?.id ?? '',
          subtotal: String(Number(sale.amount ?? 0).toFixed(2)),
          description: [sale.saleNumber, sale.opportunity?.name].filter(Boolean).join(' · '),
        });
        setSales((current) =>
          current.some((item) => item.id === sale.id) ? current : [sale, ...current],
        );
        setFormOpen(true);
      })
      .catch((err) => setActionError(err?.message ?? 'No se pudo cargar la venta'));
  }, [requestedSaleId, canWrite, prefillHandled]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (invoice: any) => {
    setEditing(invoice);
    setForm({
      number: invoice.number ?? '',
      saleId: invoice.saleId ?? invoice.sale?.id ?? '',
      clientId: invoice.client?.id ?? '',
      companyId: invoice.company?.id ?? '',
      projectId: invoice.project?.id ?? '',
      issueDate: inputDate(invoice.issueDate),
      dueDate: inputDate(invoice.dueDate),
      description: invoice.description ?? '',
      subtotal: String(invoice.subtotal ?? ''),
      taxRate: String(invoice.taxRate ?? 0),
      notes: invoice.notes ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const submitInvoice = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload: Record<string, unknown> = {
        number: form.number.trim() || undefined,
        saleId: form.saleId || null,
        clientId: form.clientId || null,
        companyId: form.companyId || null,
        projectId: form.projectId || null,
        issueDate: form.issueDate,
        dueDate: form.dueDate,
        description: form.description || null,
        subtotal: Number(form.subtotal),
        taxRate: Number(form.taxRate || 0),
        notes: form.notes || null,
      };
      if (editing) await financeApi.updateInvoice(editing.id, payload);
      else await financeApi.createInvoice(payload);
      setFormOpen(false);
      load();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message ?? 'No se pudo guardar la factura');
    } finally {
      setSaving(false);
    }
  };

  const openPay = (invoice: any) => {
    setPayInvoice(invoice);
    setPayError(null);
    setPayForm({
      amount: invoice.balance ? String(invoice.balance.toFixed(2)) : '',
      date: todayISO(),
      method: '',
      reference: '',
      notes: '',
    });
  };

  const submitPayment = async () => {
    if (!payInvoice) return;
    setSaving(true);
    setPayError(null);
    try {
      await financeApi.addInvoicePayment(payInvoice.id, {
        amount: Number(payForm.amount),
        date: payForm.date,
        method: payForm.method || null,
        reference: payForm.reference || null,
        notes: payForm.notes || null,
      });
      setPayInvoice(null);
      load();
      onChanged?.();
    } catch (err: any) {
      setPayError(err?.message ?? 'No se pudo registrar el pago');
    } finally {
      setSaving(false);
    }
  };

  const voidInvoice = async (invoice: any) => {
    if (!window.confirm(`¿Anular la factura ${invoice.number}? Dejará de contar en los indicadores.`)) return;
    setActionError(null);
    try {
      await financeApi.voidInvoice(invoice.id);
      load();
      onChanged?.();
    } catch (err: any) {
      setActionError(err?.message ?? 'No se pudo anular la factura');
    }
  };

  const filteredRows =
    mode === 'receivables' ? rows.filter((item) => item.balance > 0.001) : rows;

  return (
    <div className="space-y-4">
      {mode === 'receivables' && summary ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Saldo por cobrar" value={money(summary.totalPending)} icon={Wallet} tone="amber" />
          <StatCard label="Vencido" value={money(summary.totalOverdue)} icon={Wallet} tone="rose" />
          <StatCard label="Facturas abiertas" value={String(summary.count ?? 0)} icon={Receipt} tone="brand" />
        </div>
      ) : null}

      <Card>
        <CardHeader
          title={mode === 'receivables' ? 'Cuentas por cobrar' : 'Facturación'}
          description={
            mode === 'receivables'
              ? 'Facturas con saldo pendiente del rango seleccionado'
              : 'Facturas emitidas, pagos aplicados y saldos'
          }
          action={
            mode === 'invoices' && canWrite ? (
              <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                Nueva factura
              </Button>
            ) : null
          }
        />
        <CardBody className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FilterField label="Buscar" htmlFor="invoices-filter-search" className="sm:col-span-2">
              <Input
                id="invoices-filter-search"
                className="w-full"
                placeholder="Buscar por número, cliente o empresa"
                leadingIcon={<Search className="h-4 w-4" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </FilterField>
            <FilterField label="Estado" htmlFor="invoices-filter-status">
              <Select
                id="invoices-filter-status"
                className="w-full"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Todos los estados</option>
                <option value="PENDING">Pendiente</option>
                <option value="PARTIAL">Parcial</option>
                <option value="PAID">Pagada</option>
                <option value="OVERDUE">Vencida</option>
              </Select>
            </FilterField>
          </div>
          {actionError ? <p className="text-[13px] text-rose-600 dark:text-rose-400">{actionError}</p> : null}
        </CardBody>
        {loading ? (
          <TableSkeleton rows={5} columns={6} />
        ) : error ? (
          <ErrorState error={error} onRetry={load} compact />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={mode === 'receivables' ? 'Sin cuentas por cobrar' : 'Sin facturas registradas'}
            description={
              mode === 'receivables'
                ? 'Todas las facturas del rango están pagadas o no hay facturas.'
                : 'Crea tu primera factura para comenzar el control financiero.'
            }
            compact
          />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Factura</Th>
                <Th>Cliente / Empresa</Th>
                <Th>Proyecto</Th>
                <Th>Emisión</Th>
                <Th>Vence</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Pagado</Th>
                <Th className="text-right">Saldo</Th>
                <Th>Estado</Th>
                {canWrite ? <Th className="text-right">Acciones</Th> : null}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((invoice) => (
                <tr key={invoice.id} className="hover:bg-elevated/40">
                  <Td>
                    <div className="font-semibold text-ink">{invoice.number}</div>
                    {invoice.sale ? (
                      <Link
                        to={`/negocio/venta/${invoice.sale.id}`}
                        className="text-xs font-medium text-brand-strong hover:underline dark:text-brand"
                      >
                        Venta {invoice.sale.saleNumber}
                      </Link>
                    ) : invoice.description ? (
                      <div className="max-w-[220px] truncate text-xs text-muted">{invoice.description}</div>
                    ) : null}
                  </Td>
                  <Td>
                    {invoice.client ? (
                      <Link
                        to={`/clients/${invoice.client.id}`}
                        className="hover:text-brand-strong hover:underline dark:hover:text-brand"
                      >
                        {invoice.client.firstName} {invoice.client.lastName}
                      </Link>
                    ) : invoice.company ? (
                      <Link
                        to={`/companies/${invoice.company.id}`}
                        className="hover:text-brand-strong hover:underline dark:hover:text-brand"
                      >
                        {invoice.company.name}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td>{invoice.project?.name ?? '—'}</Td>
                  <Td>{dateOnly(invoice.issueDate)}</Td>
                  <Td>
                    <div>{dateOnly(invoice.dueDate)}</div>
                    {invoice.daysOverdue > 0 ? (
                      <div className="text-xs text-rose-600 dark:text-rose-400">
                        {invoice.daysOverdue} día(s) vencida
                      </div>
                    ) : null}
                  </Td>
                  <Td className="text-right font-medium">{money(invoice.total)}</Td>
                  <Td className="text-right text-emerald-600 dark:text-emerald-400">{money(invoice.paid)}</Td>
                  <Td className="text-right font-semibold">{money(invoice.balance)}</Td>
                  <Td>
                    <StatusBadge status={invoice.status} />
                  </Td>
                  {canWrite ? (
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        {invoice.status !== 'VOID' && invoice.balance > 0.001 ? (
                          <Button
                            size="xs"
                            variant="success"
                            leftIcon={<Wallet className="h-3.5 w-3.5" />}
                            onClick={() => openPay(invoice)}
                          >
                            Pago
                          </Button>
                        ) : null}
                        {mode === 'invoices' && invoice.status !== 'VOID' ? (
                          <>
                            <Button size="xs" variant="secondary" onClick={() => openEdit(invoice)} title="Editar">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="xs" variant="ghost" onClick={() => voidInvoice(invoice)} title="Anular">
                              <Ban className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <FormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Editar factura ${editing.number}` : 'Nueva factura'}
        onSubmit={submitInvoice}
        submitting={saving}
        error={formError}
        size="lg"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Número (opcional, se genera automáticamente)">
            <Input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} placeholder="F-2026-00001" />
          </Field>
          <Field label="Venta vinculada (opcional)" className="sm:col-span-2">
            <Select value={form.saleId} onChange={(e) => chooseSale(e.target.value)}>
              <option value="">Sin venta vinculada</option>
              {sales.map((sale) => {
                const alreadyInvoiced = invoicedSaleIds.has(sale.id) && sale.id !== form.saleId;
                return (
                  <option key={sale.id} value={sale.id} disabled={alreadyInvoiced}>
                    {sale.saleNumber} · {money(sale.amount)}
                    {alreadyInvoiced ? ' · ya facturada' : ''}
                  </option>
                );
              })}
            </Select>
            <p className="mt-1 text-xs text-muted">
              Al elegir una venta se completan cliente, empresa, proyecto y monto.
            </p>
          </Field>
          <Field label="Cliente">
            <Select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })}>
              <option value="">Sin cliente</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.firstName} {c.lastName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Empresa">
            <Select value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
              <option value="">Sin empresa</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Proyecto">
            <Select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
              <option value="">Sin proyecto</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha de emisión">
            <Input type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} required />
          </Field>
          <Field label="Fecha de vencimiento">
            <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} required />
          </Field>
          <Field label="Subtotal (Q)">
            <Input type="number" min="0" step="0.01" value={form.subtotal} onChange={(e) => setForm({ ...form, subtotal: e.target.value })} required />
          </Field>
          <Field label="Tasa de impuesto (%)">
            <Input type="number" min="0" step="0.01" value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} />
          </Field>
          <Field label="Descripción" className="sm:col-span-2">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
          </Field>
          <Field label="Notas" className="sm:col-span-2">
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
          </Field>
        </div>
        <p className="text-xs text-muted">
          Total estimado: {formatMoney(Number(form.subtotal || 0) * (1 + Number(form.taxRate || 0) / 100), 'GTQ')}. El
          impuesto se calcula automáticamente en el servidor.
        </p>
      </FormModal>

      <FormModal
        open={!!payInvoice}
        onClose={() => setPayInvoice(null)}
        title={payInvoice ? `Registrar pago · ${payInvoice.number}` : 'Registrar pago'}
        onSubmit={submitPayment}
        submitting={saving}
        error={payError}
        size="md"
        submitLabel="Registrar pago"
      >
        {payInvoice ? (
          <p className="rounded-lg bg-elevated px-3 py-2 text-[13px] text-muted">
            Saldo pendiente: <strong className="text-ink">{money(payInvoice.balance)}</strong>
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Monto (Q)">
            <Input
              type="number"
              min="0.01"
              step="0.01"
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
              required
            />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} required />
          </Field>
          <Field label="Método">
            <Input value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} placeholder="Transferencia, efectivo..." />
          </Field>
          <Field label="Referencia">
            <Input value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
          </Field>
          <Field label="Notas" className="sm:col-span-2">
            <Textarea value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} rows={2} />
          </Field>
        </div>
      </FormModal>
    </div>
  );
};
