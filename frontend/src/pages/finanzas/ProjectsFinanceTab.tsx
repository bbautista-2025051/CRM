import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FolderKanban, Plus, Trash2, TrendingUp } from 'lucide-react';
import { financeApi } from '@/lib/endpoints';
import { todayISO } from '@/lib/format';
import { useAuth } from '@/providers/AuthProvider';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge, TableWrap, Td, Th, dateOnly, money, pct } from './shared';

export const PROJECT_COST_CATEGORIES = [
  'Salarios y servicios',
  'Cloud',
  'Hosting',
  'Licencias',
  'Herramientas',
  'Servicios externos',
  'Comisiones',
  'Otros',
];

export const ProjectsFinanceTab = ({ from, to }: { from: string; to: string }) => {
  const { user } = useAuth();
  const canWrite = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [costForm, setCostForm] = useState({
    description: '',
    category: PROJECT_COST_CATEGORIES[0],
    date: todayISO(),
    amount: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [searchParams] = useSearchParams();
  const requestedProjectId = searchParams.get('proyecto');
  const [openedRequest, setOpenedRequest] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    financeApi
      .projects({ from, to })
      .then((res) => {
        setRows(res.data?.data ?? []);
        setSummary(res.data?.summary ?? null);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(load, [load]);

  const openDetail = useCallback(
    (projectId: string) => {
      setDetailLoading(true);
      setDetailError(null);
      financeApi
        .project(projectId, { from, to })
        .then((res) => setDetail(res.data))
        .catch((err) => setDetailError(err?.message ?? 'No se pudo cargar el proyecto'))
        .finally(() => setDetailLoading(false));
    },
    [from, to],
  );

  useEffect(() => {
    if (!requestedProjectId || openedRequest) return;
    setOpenedRequest(true);
    openDetail(requestedProjectId);
  }, [requestedProjectId, openedRequest, openDetail]);

  const addCost = async () => {
    if (!detail) return;
    setSaving(true);
    setDetailError(null);
    try {
      await financeApi.addProjectCost(detail.project.id, {
        description: costForm.description.trim(),
        category: costForm.category,
        date: costForm.date,
        amount: Number(costForm.amount),
        notes: costForm.notes || null,
      });
      setCostForm({ description: '', category: PROJECT_COST_CATEGORIES[0], date: todayISO(), amount: '', notes: '' });
      openDetail(detail.project.id);
      load();
    } catch (err: any) {
      setDetailError(err?.message ?? 'No se pudo registrar el costo');
    } finally {
      setSaving(false);
    }
  };

  const removeCost = async (costId: string) => {
    if (!detail) return;
    if (!window.confirm('¿Eliminar este costo del proyecto?')) return;
    try {
      await financeApi.deleteProjectCost(costId);
      openDetail(detail.project.id);
      load();
    } catch (err: any) {
      setDetailError(err?.message ?? 'No se pudo eliminar el costo');
    }
  };

  return (
    <div className="space-y-4">
      {summary ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Contratado" value={money(summary.contracted)} icon={FolderKanban} tone="brand" />
          <StatCard label="Facturado" value={money(summary.invoiced)} icon={FolderKanban} tone="sky" hint={`Cobrado: ${money(summary.collected)}`} />
          <StatCard label="Costos directos" value={money(summary.directCosts)} icon={FolderKanban} tone="amber" hint={`Gastos asociados: ${money(summary.expenses)}`} />
          <StatCard
            label="Utilidad bruta"
            value={money(summary.grossProfit)}
            icon={TrendingUp}
            tone={summary.grossProfit >= 0 ? 'emerald' : 'rose'}
            hint={`Margen: ${pct(summary.margin)}`}
          />
        </div>
      ) : null}

      <Card>
        <CardHeader
          title="Finanzas de proyectos"
          description="Monto contratado, facturación, cobros, costos y rentabilidad por proyecto"
        />
        {loading ? (
          <TableSkeleton rows={5} columns={8} />
        ) : error ? (
          <ErrorState error={error} onRetry={load} compact />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="Sin proyectos con actividad financiera"
            description="Asigna montos a proyectos o registra facturas y costos para verlos aquí."
            compact
          />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Proyecto / Cliente</Th>
                <Th className="text-right">Contratado</Th>
                <Th className="text-right">Facturado</Th>
                <Th className="text-right">Cobrado</Th>
                <Th className="text-right">Saldo pendiente</Th>
                <Th className="text-right">Costos directos</Th>
                <Th className="text-right">Gastos asociados</Th>
                <Th className="text-right">Utilidad bruta</Th>
                <Th className="text-right">Margen</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-elevated/40">
                  <Td>
                    <div className="font-semibold text-ink">{row.name}</div>
                    <div className="text-xs text-muted">
                      {row.client ? `${row.client.firstName} ${row.client.lastName}` : row.company?.name ?? 'Sin cliente'}
                    </div>
                  </Td>
                  <Td className="text-right">{money(row.contracted)}</Td>
                  <Td className="text-right">{money(row.invoiced)}</Td>
                  <Td className="text-right text-emerald-600 dark:text-emerald-400">{money(row.collected)}</Td>
                  <Td className="text-right">{money(row.pending)}</Td>
                  <Td className="text-right">{money(row.directCosts)}</Td>
                  <Td className="text-right">{money(row.expenses)}</Td>
                  <Td className={`text-right font-semibold ${row.grossProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {money(row.grossProfit)}
                  </Td>
                  <Td className="text-right">{pct(row.margin)}</Td>
                  <Td className="text-right">
                    <Button size="xs" variant="secondary" onClick={() => openDetail(row.id)}>
                      Detalle
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={!!detail || detailLoading}
        onClose={() => {
          setDetail(null);
          setDetailLoading(false);
        }}
        title={detail ? `Finanzas · ${detail.project.name}` : 'Cargando proyecto'}
        size="full"
      >
        {detailError ? (
          <p className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-700 dark:text-rose-300">
            {detailError}
          </p>
        ) : null}
        {!detail ? (
          <div className="py-8 text-center text-sm text-muted">Cargando...</div>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard flat label="Contratado" value={money(detail.metrics.contracted)} icon={FolderKanban} />
              <StatCard flat label="Facturado" value={money(detail.metrics.invoiced)} icon={FolderKanban} tone="sky" />
              <StatCard flat label="Cobrado" value={money(detail.metrics.collected)} icon={FolderKanban} tone="emerald" />
              <StatCard flat label="Saldo pendiente" value={money(detail.metrics.pending)} icon={FolderKanban} tone="amber" />
              <StatCard flat label="Costos directos" value={money(detail.metrics.directCosts)} icon={FolderKanban} tone="amber" />
              <StatCard flat label="Gastos asociados" value={money(detail.metrics.expenses)} icon={FolderKanban} tone="slate" />
              <StatCard flat label="Utilidad bruta" value={money(detail.metrics.grossProfit)} icon={TrendingUp} tone="emerald" />
              <StatCard flat label="Margen" value={pct(detail.metrics.margin)} icon={TrendingUp} tone="brand" />
            </div>

            {canWrite ? (
              <Card>
                <CardHeader title="Registrar costo directo" description="Salarios, servicios, cloud, hosting, licencias, herramientas, comisiones u otros" />
                <CardBody>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                    <Input
                      className="lg:col-span-2"
                      placeholder="Descripción"
                      value={costForm.description}
                      onChange={(e) => setCostForm({ ...costForm, description: e.target.value })}
                    />
                    <Select value={costForm.category} onChange={(e) => setCostForm({ ...costForm, category: e.target.value })}>
                      {PROJECT_COST_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </Select>
                    <Input type="date" value={costForm.date} onChange={(e) => setCostForm({ ...costForm, date: e.target.value })} />
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder="Monto (Q)"
                      value={costForm.amount}
                      onChange={(e) => setCostForm({ ...costForm, amount: e.target.value })}
                    />
                    <Button
                      leftIcon={<Plus className="h-4 w-4" />}
                      loading={saving}
                      disabled={!costForm.description.trim() || !costForm.amount}
                      onClick={addCost}
                    >
                      Agregar
                    </Button>
                    <Textarea
                      className="sm:col-span-2 lg:col-span-6"
                      rows={2}
                      placeholder="Notas (opcional)"
                      value={costForm.notes}
                      onChange={(e) => setCostForm({ ...costForm, notes: e.target.value })}
                    />
                  </div>
                </CardBody>
              </Card>
            ) : null}

            <Card>
              <CardHeader title="Costos directos" description={`${detail.costs.length} registro(s)`} />
              {detail.costs.length === 0 ? (
                <EmptyState icon={FolderKanban} title="Sin costos registrados" compact />
              ) : (
                <TableWrap>
                  <thead>
                    <tr>
                      <Th>Descripción</Th>
                      <Th>Categoría</Th>
                      <Th>Fecha</Th>
                      <Th className="text-right">Monto</Th>
                      {canWrite ? <Th /> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {detail.costs.map((cost: any) => (
                      <tr key={cost.id}>
                        <Td>
                          <div>{cost.description}</div>
                          {cost.notes ? <div className="text-xs text-muted">{cost.notes}</div> : null}
                        </Td>
                        <Td>{cost.category}</Td>
                        <Td>{dateOnly(cost.date)}</Td>
                        <Td className="text-right font-medium">{money(cost.amount)}</Td>
                        {canWrite ? (
                          <Td className="text-right">
                            <Button size="xs" variant="ghost" onClick={() => removeCost(cost.id)} title="Eliminar">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </Td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader title="Facturas del proyecto" description={`${detail.invoices.length} factura(s)`} />
                {detail.invoices.length === 0 ? (
                  <EmptyState icon={FolderKanban} title="Sin facturas asociadas" compact />
                ) : (
                  <TableWrap>
                    <thead>
                      <tr>
                        <Th>Factura</Th>
                        <Th>Emisión</Th>
                        <Th className="text-right">Total</Th>
                        <Th className="text-right">Saldo</Th>
                        <Th>Estado</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.invoices.map((invoice: any) => (
                        <tr key={invoice.id}>
                          <Td>{invoice.number}</Td>
                          <Td>{dateOnly(invoice.issueDate)}</Td>
                          <Td className="text-right">{money(invoice.total)}</Td>
                          <Td className="text-right">{money(invoice.balance)}</Td>
                          <Td>
                            <StatusBadge status={invoice.status} />
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableWrap>
                )}
              </Card>
              <Card>
                <CardHeader title="Gastos asociados" description={`${detail.expenses.length} gasto(s)`} />
                {detail.expenses.length === 0 ? (
                  <EmptyState icon={FolderKanban} title="Sin gastos asociados" compact />
                ) : (
                  <TableWrap>
                    <thead>
                      <tr>
                        <Th>Gasto</Th>
                        <Th>Tipo</Th>
                        <Th>Fecha</Th>
                        <Th className="text-right">Monto</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.expenses.map((expense: any) => (
                        <tr key={expense.id}>
                          <Td>{expense.name}</Td>
                          <Td>{expense.kind === 'OPERATIONAL' ? 'Operativo' : 'Administrativo'}</Td>
                          <Td>{dateOnly(expense.date)}</Td>
                          <Td className="text-right">{money(expense.amount)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableWrap>
                )}
              </Card>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
