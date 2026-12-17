import { useCallback, useEffect, useState } from 'react';
import { Pencil, Percent, Plus, Search, Trash2 } from 'lucide-react';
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

const TAX_TYPES: Record<string, string> = {
  IVA: 'IVA',
  ISR: 'ISR',
  RETENTION: 'Retenciones',
  OTHER: 'Otros',
};

const emptyForm = () => ({
  type: 'IVA',
  period: '',
  taxableBase: '',
  rate: '',
  amount: '',
  dueDate: todayISO(),
  status: 'PENDING',
  paidDate: '',
  notes: '',
});

export const TaxesTab = ({ from, to }: { from: string; to: string }) => {
  const { user } = useAuth();
  const canWrite = user?.role === 'ADMIN' || user?.role === 'GERENTE';

  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    financeApi
      .taxes({ from, to, search: search || undefined, type: type || undefined, status: status || undefined, pageSize: 100 })
      .then((res) => {
        setRows(res.data ?? []);
        setSummary(res.summary ?? null);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [from, to, search, type, status]);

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
      type: item.type ?? 'IVA',
      period: item.period ?? '',
      taxableBase: String(item.taxableBase ?? ''),
      rate: item.rate === null || item.rate === undefined ? '' : String(item.rate),
      amount: String(item.amount ?? ''),
      dueDate: inputDate(item.dueDate),
      status: item.status ?? 'PENDING',
      paidDate: item.paidDate ? inputDate(item.paidDate) : '',
      notes: item.notes ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const submit = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload: Record<string, unknown> = {
        type: form.type,
        period: form.period.trim(),
        taxableBase: Number(form.taxableBase || 0),
        rate: form.rate === '' ? null : Number(form.rate),
        amount: Number(form.amount),
        dueDate: form.dueDate,
        status: form.status,
        paidDate: form.paidDate || null,
        notes: form.notes || null,
      };
      if (editing) await financeApi.updateTax(editing.id, payload);
      else await financeApi.createTax(payload);
      setFormOpen(false);
      load();
    } catch (err: any) {
      setFormError(err?.message ?? 'No se pudo guardar el impuesto');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: any) => {
    if (!window.confirm('¿Eliminar este registro de impuesto?')) return;
    setActionError(null);
    try {
      await financeApi.deleteTax(item.id);
      load();
    } catch (err: any) {
      setActionError(err?.message ?? 'No se pudo eliminar');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Pendiente de pago" value={money(summary?.pending ?? 0)} icon={Percent} tone="amber" />
        <StatCard label="Vencido" value={money(summary?.overdue ?? 0)} icon={Percent} tone="rose" />
        <StatCard label="Pagado" value={money(summary?.paid ?? 0)} icon={Percent} tone="emerald" />
      </div>

      <Card>
        <CardHeader
          title="Impuestos"
          description="Control administrativo de obligaciones: tipo, periodo, base, monto y vencimiento. Las tasas son configurables y no se asumen automáticamente."
          action={
            canWrite ? (
              <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                Registrar impuesto
              </Button>
            ) : null
          }
        />
        <CardBody className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FilterField label="Buscar" htmlFor="taxes-filter-search" className="sm:col-span-2">
              <Input
                id="taxes-filter-search"
                className="w-full"
                placeholder="Buscar periodo o notas"
                leadingIcon={<Search className="h-4 w-4" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </FilterField>
            <FilterField label="Tipo" htmlFor="taxes-filter-type">
              <Select
                id="taxes-filter-type"
                className="w-full"
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                <option value="">Todos los tipos</option>
                {Object.entries(TAX_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Estado" htmlFor="taxes-filter-status">
              <Select
                id="taxes-filter-status"
                className="w-full"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Todos los estados</option>
                <option value="PENDING">Pendiente</option>
                <option value="PAID">Pagado</option>
                <option value="OVERDUE">Vencido</option>
              </Select>
            </FilterField>
          </div>
          {actionError ? <p className="text-[13px] text-rose-600 dark:text-rose-400">{actionError}</p> : null}
        </CardBody>
        {loading ? (
          <TableSkeleton rows={5} columns={7} />
        ) : error ? (
          <ErrorState error={error} onRetry={load} compact />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Percent}
            title="Sin impuestos registrados"
            description="Registra las obligaciones fiscales del periodo para su control administrativo."
            compact
          />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Tipo</Th>
                <Th>Periodo</Th>
                <Th className="text-right">Base gravable</Th>
                <Th className="text-right">Tasa</Th>
                <Th className="text-right">Monto</Th>
                <Th>Vencimiento</Th>
                <Th>Estado</Th>
                <Th>Fecha de pago</Th>
                <Th>Notas</Th>
                {canWrite ? <Th className="text-right">Acciones</Th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id} className="hover:bg-elevated/40">
                  <Td className="font-semibold">{TAX_TYPES[item.type] ?? item.type}</Td>
                  <Td>{item.period}</Td>
                  <Td className="text-right">{money(item.taxableBase)}</Td>
                  <Td className="text-right">{item.rate !== null && item.rate !== undefined ? `${item.rate}%` : '—'}</Td>
                  <Td className="text-right font-medium">{money(item.amount)}</Td>
                  <Td>{dateOnly(item.dueDate)}</Td>
                  <Td>
                    <StatusBadge status={item.status} paidLabel="Pagado" />
                  </Td>
                  <Td>{item.paidDate ? dateOnly(item.paidDate) : '—'}</Td>
                  <Td>
                    <span className="line-clamp-2 max-w-[200px] text-xs text-muted">{item.notes ?? '—'}</span>
                  </Td>
                  {canWrite ? (
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="xs" variant="secondary" onClick={() => openEdit(item)} title="Editar">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="xs" variant="ghost" onClick={() => remove(item)} title="Eliminar">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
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
        title={editing ? 'Editar impuesto' : 'Registrar impuesto'}
        onSubmit={submit}
        submitting={saving}
        error={formError}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo">
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {Object.entries(TAX_TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Periodo">
            <Input value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} placeholder="Ej. 2026-01 o 2026-T1" required />
          </Field>
          <Field label="Base gravable (Q)">
            <Input type="number" min="0" step="0.01" value={form.taxableBase} onChange={(e) => setForm({ ...form, taxableBase: e.target.value })} required />
          </Field>
          <Field label="Tasa (%) — opcional">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={form.rate}
              onChange={(e) => {
                const rate = e.target.value;
                const base = Number(form.taxableBase || 0);
                const amount = rate && base ? ((base * Number(rate)) / 100).toFixed(2) : form.amount;
                setForm({ ...form, rate, amount });
              }}
              placeholder="Configurable"
            />
          </Field>
          <Field label="Monto calculado (Q)">
            <Input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          </Field>
          <Field label="Fecha de vencimiento">
            <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} required />
          </Field>
          <Field label="Estado">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="PENDING">Pendiente</option>
              <option value="PAID">Pagado</option>
              <option value="OVERDUE">Vencido</option>
            </Select>
          </Field>
          <Field label="Fecha de pago (si aplica)">
            <Input type="date" value={form.paidDate} onChange={(e) => setForm({ ...form, paidDate: e.target.value })} />
          </Field>
          <Field label="Notas" className="sm:col-span-2">
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
          </Field>
        </div>
      </FormModal>
    </div>
  );
};
