import { useCallback, useEffect, useState } from 'react';
import { Ban, Landmark, Pencil, Plus, Search, Wallet } from 'lucide-react';
import { financeApi } from '@/lib/endpoints';
import { todayISO } from '@/lib/format';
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

const PAYABLE_CATEGORIES = [
  'Servicios profesionales',
  'Proveedores',
  'Arrendamiento',
  'Servicios básicos',
  'Tecnología',
  'Mantenimiento',
  'Otros',
];

const emptyForm = () => ({
  supplier: '',
  concept: '',
  category: PAYABLE_CATEGORIES[0],
  description: '',
  registeredAt: todayISO(),
  dueDate: todayISO(),
  total: '',
});

export const PayablesTab = ({ from, to, onChanged }: { from: string; to: string; onChanged?: () => void }) => {
  const { user } = useAuth();
  const canWrite = user?.role === 'ADMIN' || user?.role === 'GERENTE';

  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [payPayable, setPayPayable] = useState<any>(null);
  const [payForm, setPayForm] = useState({ amount: '', date: todayISO(), method: '', reference: '', notes: '' });
  const [payError, setPayError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    financeApi
      .payables({ from, to, search: search || undefined, status: status || undefined, pageSize: 100 })
      .then((res) => {
        setRows(res.data ?? []);
        setSummary(res.summary ?? null);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [from, to, search, status]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (item: any) => {
    setEditing(item);
    setForm({
      supplier: item.supplier ?? '',
      concept: item.concept ?? '',
      category: item.category ?? '',
      description: item.description ?? '',
      registeredAt: inputDate(item.registeredAt),
      dueDate: inputDate(item.dueDate),
      total: String(item.total ?? ''),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const submit = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        supplier: form.supplier.trim(),
        concept: form.concept.trim(),
        category: form.category,
        description: form.description || null,
        registeredAt: form.registeredAt,
        dueDate: form.dueDate,
        total: Number(form.total),
      };
      if (editing) await financeApi.updatePayable(editing.id, payload);
      else await financeApi.createPayable(payload);
      setFormOpen(false);
      load();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message ?? 'No se pudo guardar la cuenta por pagar');
    } finally {
      setSaving(false);
    }
  };

  const openPay = (item: any) => {
    setPayPayable(item);
    setPayError(null);
    setPayForm({
      amount: item.balance ? String(item.balance.toFixed(2)) : '',
      date: todayISO(),
      method: '',
      reference: '',
      notes: '',
    });
  };

  const submitPayment = async () => {
    if (!payPayable) return;
    setSaving(true);
    setPayError(null);
    try {
      await financeApi.addPayablePayment(payPayable.id, {
        amount: Number(payForm.amount),
        date: payForm.date,
        method: payForm.method || null,
        reference: payForm.reference || null,
        notes: payForm.notes || null,
      });
      setPayPayable(null);
      load();
      onChanged?.();
    } catch (err: any) {
      setPayError(err?.message ?? 'No se pudo registrar el pago');
    } finally {
      setSaving(false);
    }
  };

  const voidPayable = async (item: any) => {
    if (!window.confirm(`¿Anular la cuenta por pagar de ${item.supplier}?`)) return;
    setActionError(null);
    try {
      await financeApi.voidPayable(item.id);
      load();
      onChanged?.();
    } catch (err: any) {
      setActionError(err?.message ?? 'No se pudo anular');
    }
  };

  return (
    <div className="space-y-4">
      {summary ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Saldo por pagar" value={money(summary.totalPending)} icon={Landmark} tone="amber" />
          <StatCard label="Vencido" value={money(summary.totalOverdue)} icon={Landmark} tone="rose" />
          <StatCard label="Cuentas abiertas" value={String(summary.count ?? 0)} icon={Wallet} tone="brand" />
        </div>
      ) : null}

      <Card>
        <CardHeader
          title="Cuentas por pagar"
          description="Compromisos con proveedores y pagos parciales"
          action={
            canWrite ? (
              <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                Nueva cuenta por pagar
              </Button>
            ) : null
          }
        />
        <CardBody className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FilterField label="Buscar" htmlFor="payables-filter-search" className="sm:col-span-2">
              <Input
                id="payables-filter-search"
                className="w-full"
                placeholder="Buscar proveedor, concepto o categoría"
                leadingIcon={<Search className="h-4 w-4" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </FilterField>
            <FilterField label="Estado" htmlFor="payables-filter-status">
              <Select
                id="payables-filter-status"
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
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="Sin cuentas por pagar"
            description="Registra compromisos con proveedores para controlar lo que falta pagar."
            compact
          />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Proveedor / Concepto</Th>
                <Th>Categoría</Th>
                <Th>Registro</Th>
                <Th>Vence</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Pagado</Th>
                <Th className="text-right">Saldo</Th>
                <Th>Estado</Th>
                {canWrite ? <Th className="text-right">Acciones</Th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id} className="hover:bg-elevated/40">
                  <Td>
                    <div className="font-semibold text-ink">{item.supplier}</div>
                    <div className="text-xs text-muted">{item.concept}</div>
                  </Td>
                  <Td>{item.category}</Td>
                  <Td>{dateOnly(item.registeredAt)}</Td>
                  <Td>
                    <div>{dateOnly(item.dueDate)}</div>
                    {item.daysOverdue > 0 ? (
                      <div className="text-xs text-rose-600 dark:text-rose-400">{item.daysOverdue} día(s) vencida</div>
                    ) : null}
                  </Td>
                  <Td className="text-right font-medium">{money(item.total)}</Td>
                  <Td className="text-right text-emerald-600 dark:text-emerald-400">{money(item.paid)}</Td>
                  <Td className="text-right font-semibold">{money(item.balance)}</Td>
                  <Td>
                    <StatusBadge status={item.status} paidLabel="Pagada" />
                  </Td>
                  {canWrite ? (
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        {item.status !== 'VOID' && item.balance > 0.001 ? (
                          <Button size="xs" variant="success" leftIcon={<Wallet className="h-3.5 w-3.5" />} onClick={() => openPay(item)}>
                            Pago
                          </Button>
                        ) : null}
                        {item.status !== 'VOID' ? (
                          <>
                            <Button size="xs" variant="secondary" onClick={() => openEdit(item)} title="Editar">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="xs" variant="ghost" onClick={() => voidPayable(item)} title="Anular">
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
        title={editing ? 'Editar cuenta por pagar' : 'Nueva cuenta por pagar'}
        onSubmit={submit}
        submitting={saving}
        error={formError}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Proveedor">
            <Input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} required />
          </Field>
          <Field label="Concepto">
            <Input value={form.concept} onChange={(e) => setForm({ ...form, concept: e.target.value })} required />
          </Field>
          <Field label="Categoría">
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {PAYABLE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Total (Q)">
            <Input type="number" min="0.01" step="0.01" value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} required />
          </Field>
          <Field label="Fecha de registro">
            <Input type="date" value={form.registeredAt} onChange={(e) => setForm({ ...form, registeredAt: e.target.value })} />
          </Field>
          <Field label="Fecha de vencimiento">
            <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} required />
          </Field>
          <Field label="Descripción" className="sm:col-span-2">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
          </Field>
        </div>
      </FormModal>

      <FormModal
        open={!!payPayable}
        onClose={() => setPayPayable(null)}
        title={payPayable ? `Registrar pago · ${payPayable.supplier}` : 'Registrar pago'}
        onSubmit={submitPayment}
        submitting={saving}
        error={payError}
        size="md"
        submitLabel="Registrar pago"
      >
        {payPayable ? (
          <p className="rounded-lg bg-elevated px-3 py-2 text-[13px] text-muted">
            Saldo pendiente: <strong className="text-ink">{money(payPayable.balance)}</strong>
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Monto (Q)">
            <Input type="number" min="0.01" step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} required />
          </Field>
          <Field label="Método">
            <Input value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} />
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
