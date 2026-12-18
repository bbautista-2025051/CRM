import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import { financeApi, projectsApi } from '@/lib/endpoints';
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
import { Field, FormModal, TableWrap, Td, Th, dateOnly, inputDate, money } from './shared';

const CATEGORIES: Record<'OPERATIONAL' | 'ADMINISTRATIVE', string[]> = {
  OPERATIONAL: [
    'Servidores',
    'Hosting',
    'Dominios',
    'Cloud',
    'Suscripciones',
    'Herramientas de desarrollo',
    'Licencias',
    'Servicios tecnológicos',
    'Otros',
  ],
  ADMINISTRATIVE: [
    'Salarios administrativos',
    'Renta',
    'Electricidad',
    'Internet',
    'Papelería',
    'Servicios generales',
    'Mantenimiento',
    'Otros',
  ],
};

export const ExpensesTab = ({
  kind,
  from,
  to,
  onChanged,
}: {
  kind: 'OPERATIONAL' | 'ADMINISTRATIVE';
  from: string;
  to: string;
  onChanged?: () => void;
}) => {
  const { user } = useAuth();
  const canWrite = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const categories = CATEGORIES[kind];
  const title = kind === 'OPERATIONAL' ? 'Gastos operativos' : 'Gastos administrativos';
  const description =
    kind === 'OPERATIONAL'
      ? 'Servidores, hosting, dominios, cloud, suscripciones, licencias y servicios tecnológicos'
      : 'Salarios administrativos, renta, servicios básicos, papelería, mantenimiento y otros';

  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [projects, setProjects] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  const emptyForm = () => ({
    name: '',
    category: categories[0],
    description: '',
    supplier: '',
    date: todayISO(),
    itemKind: 'SERVICE',
    accountingAccountId: '',
    quantity: '1',
    unitPrice: '',
    taxRate: '0',
    frequency: '',
    projectId: '',
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    financeApi
      .expenses({
        kind,
        from,
        to,
        search: search || undefined,
        category: category || undefined,
        pageSize: 100,
      })
      .then((res) => {
        setRows(res.data ?? []);
        setSummary(res.summary ?? null);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [kind, from, to, search, category]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!canWrite) return;
    projectsApi.list({ pageSize: 100 }).then((res) => setProjects(res.data ?? [])).catch(() => undefined);
    financeApi.accounts().then((res) => setAccounts(res.data ?? [])).catch(() => undefined);
  }, [canWrite]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (item: any) => {
    setEditing(item);
    setForm({
      name: item.name ?? '',
      category: item.category ?? categories[0],
      description: item.description ?? '',
      supplier: item.supplier ?? '',
      date: inputDate(item.date),
      itemKind: item.itemKind ?? 'SERVICE',
      accountingAccountId: item.accountingAccountId ?? item.accountingAccount?.id ?? '',
      quantity: String(item.quantity ?? 1),
      unitPrice: String(item.unitPrice ?? item.amount ?? ''),
      taxRate: String(item.taxRate ?? 0),
      frequency: item.frequency ?? '',
      projectId: item.projectId ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const submit = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        kind,
        name: form.name.trim(),
        category: form.category,
        description: form.description || null,
        supplier: form.supplier || null,
        date: form.date,
        itemKind: form.itemKind,
        accountingAccountId: form.accountingAccountId || null,
        quantity: Number(form.quantity || 1),
        unitPrice: Number(form.unitPrice || 0),
        taxRate: Number(form.taxRate || 0),
        frequency: form.frequency || null,
        projectId: form.projectId || null,
      };
      if (editing) await financeApi.updateExpense(editing.id, payload);
      else await financeApi.createExpense(payload);
      setFormOpen(false);
      load();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message ?? 'No se pudo guardar el gasto');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: any) => {
    if (!window.confirm(`¿Eliminar el gasto "${item.name}"?`)) return;
    setActionError(null);
    try {
      await financeApi.deleteExpense(item.id);
      load();
      onChanged?.();
    } catch (err: any) {
      setActionError(err?.message ?? 'No se pudo eliminar el gasto');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label={`Total ${title.toLowerCase()}`} value={money(summary?.total ?? 0)} icon={Receipt} tone={kind === 'OPERATIONAL' ? 'sky' : 'amber'} hint="Según los filtros aplicados" />
        <StatCard label="Registros" value={String(rows.length)} icon={Receipt} tone="brand" hint="En la vista actual" />
      </div>

      <Card>
        <CardHeader
          title={title}
          description={description}
          action={
            canWrite ? (
              <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                Registrar gasto
              </Button>
            ) : null
          }
        />
        <CardBody className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FilterField label="Buscar" htmlFor="expenses-filter-search" className="sm:col-span-2">
              <Input
                id="expenses-filter-search"
                className="w-full"
                placeholder="Buscar gasto, proveedor o categoría"
                leadingIcon={<Search className="h-4 w-4" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </FilterField>
            <FilterField label="Categoría" htmlFor="expenses-filter-category">
              <Select
                id="expenses-filter-category"
                className="w-full"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">Todas las categorías</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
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
            icon={Receipt}
            title={`Sin ${title.toLowerCase()}`}
            description="Registra los gastos del rango para reflejarlos en el dashboard y la rentabilidad."
            compact
          />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Gasto</Th>
                <Th>Descripción</Th>
                <Th>Etiqueta</Th>
                <Th>Cuenta contable</Th>
                <Th className="text-right">Cant.</Th>
                <Th className="text-right">P. unitario</Th>
                <Th className="text-right">Impuestos</Th>
                <Th className="text-right">Monto</Th>
                {canWrite ? <Th className="text-right">Acciones</Th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id} className="hover:bg-elevated/40">
                  <Td>
                    <div className="font-semibold text-ink">{item.name}</div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {item.category}
                      {item.supplier ? ` · ${item.supplier}` : ''}
                      {item.project?.name ? ` · ${item.project.name}` : ''}
                    </div>
                    <div className="text-[11px] text-muted">
                      {dateOnly(item.date)}
                      {item.frequency ? ` · ${item.frequency}` : ''}
                    </div>
                  </Td>
                  <Td>
                    <div className="max-w-[200px] whitespace-normal text-[13px]">{item.description || '—'}</div>
                  </Td>
                  <Td>{item.itemKind === 'GOOD' ? 'Bien' : 'Servicio'}</Td>
                  <Td>
                    {item.accountingAccount
                      ? `${item.accountingAccount.code} · ${item.accountingAccount.name}`
                      : '—'}
                  </Td>
                  <Td className="text-right">{item.quantity}</Td>
                  <Td className="text-right">{money(item.unitPrice)}</Td>
                  <Td className="text-right">
                    {money(item.tax ?? 0)}
                    <div className="text-[11px] text-muted">{item.taxRate ?? 0}%</div>
                  </Td>
                  <Td className="text-right font-medium">{money(item.amount)}</Td>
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
        title={editing ? `Editar ${title.toLowerCase()}` : `Registrar ${title.toLowerCase()}`}
        onSubmit={submit}
        submitting={saving}
        error={formError}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre del gasto">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Ej. Hosting producción" />
          </Field>
          <Field label="Categoría">
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Etiqueta">
            <Select value={form.itemKind} onChange={(e) => setForm({ ...form, itemKind: e.target.value })}>
              <option value="SERVICE">Servicio</option>
              <option value="GOOD">Bien</option>
            </Select>
          </Field>
          <Field label="Cuenta contable">
            <Select value={form.accountingAccountId} onChange={(e) => setForm({ ...form, accountingAccountId: e.target.value })}>
              <option value="">Sin cuenta contable</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cantidad">
            <Input type="number" min="0.01" step="0.01" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
          </Field>
          <Field label="Precio unitario (Q)">
            <Input type="number" min="0" step="0.01" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} required />
          </Field>
          <Field label="Tasa de impuesto (%)">
            <Input type="number" min="0" step="0.01" value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
          </Field>
          <Field label="Proveedor">
            <Input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} />
          </Field>
          <Field label="Frecuencia">
            <Select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}>
              <option value="">No aplica / único</option>
              <option value="Mensual">Mensual</option>
              <option value="Anual">Anual</option>
              <option value="Trimestral">Trimestral</option>
              <option value="Semanal">Semanal</option>
            </Select>
          </Field>
          <Field label="Asociar a proyecto (opcional)" className="sm:col-span-2">
            <Select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
              <option value="">Sin proyecto</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Descripción" className="sm:col-span-2">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
          </Field>
        </div>
      </FormModal>
    </div>
  );
};
