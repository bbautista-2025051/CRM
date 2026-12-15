import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Building2, FolderKanban, Percent, TrendingUp } from 'lucide-react';
import { financeApi } from '@/lib/endpoints';
import { formatCompactMoney } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatCard } from '@/components/ui/StatCard';
import { TableWrap, Td, Th, money, pct } from './shared';

const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid rgb(var(--line))',
  background: 'rgb(var(--surface))',
  color: 'rgb(var(--ink))',
  fontSize: 12,
};
const axisTick = { fontSize: 11, fill: 'rgb(var(--muted))' };

export const ProfitabilityTab = ({ from, to }: { from: string; to: string }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    financeApi
      .profitability({ from, to })
      .then((res) => setData(res.data))
      .catch(setError)
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(load, [load]);

  if (loading && !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-24 w-full" />
        ))}
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!data) return null;

  const s = data.summary;
  const monthly: any[] = data.monthly ?? [];
  const hasData = s.ingresosReconocidos > 0 || s.costosDirectos > 0 || s.gastosOperativos > 0 || s.gastosAdministrativos > 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Ingresos reconocidos" value={money(s.ingresosReconocidos)} icon={TrendingUp} tone="brand" hint="Facturación no anulada del rango" />
        <StatCard label="Costos directos" value={money(s.costosDirectos)} icon={FolderKanban} tone="amber" hint="Costos de proyectos" />
        <StatCard label="Gastos operativos + administrativos" value={money(s.gastosOperativos + s.gastosAdministrativos)} icon={Building2} tone="slate" hint={`Op: ${money(s.gastosOperativos)} · Adm: ${money(s.gastosAdministrativos)}`} />
        <StatCard
          label="Utilidad neta"
          value={money(s.utilidadNeta)}
          icon={Percent}
          tone={s.utilidadNeta >= 0 ? 'emerald' : 'rose'}
          hint={`Impuestos: ${money(s.impuestos)} · Margen: ${pct(s.margenRentabilidad)}`}
        />
      </div>

      {!hasData ? (
        <Card>
          <EmptyState
            icon={TrendingUp}
            title="Sin datos de rentabilidad en el rango"
            description="Registra facturación, costos y gastos para calcular la rentabilidad."
          />
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader title="Rentabilidad mensual" description="Ingresos facturados vs. egresos totales y utilidad" />
            <CardBody className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="rgb(var(--line))" />
                  <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactMoney(v)} width={64} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="facturado" name="Ingresos" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="utilidad" name="Utilidad neta" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Rentabilidad por proyecto" description="Ingresos facturados menos costos y gastos asociados" />
              {data.byProject.length === 0 ? (
                <EmptyState icon={FolderKanban} title="Sin proyectos con movimientos" compact />
              ) : (
                <TableWrap>
                  <thead>
                    <tr>
                      <Th>Proyecto</Th>
                      <Th className="text-right">Ingresos</Th>
                      <Th className="text-right">Costos directos</Th>
                      <Th className="text-right">Gastos</Th>
                      <Th className="text-right">Utilidad</Th>
                      <Th className="text-right">Margen</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byProject.map((row: any) => (
                      <tr key={row.id}>
                        <Td>
                          <div className="font-medium">{row.name}</div>
                          <div className="text-xs text-muted">{row.client ?? 'Sin cliente'}</div>
                        </Td>
                        <Td className="text-right">{money(row.revenue)}</Td>
                        <Td className="text-right">{money(row.directCosts)}</Td>
                        <Td className="text-right">{money(row.expenses)}</Td>
                        <Td className={`text-right font-semibold ${row.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {money(row.profit)}
                        </Td>
                        <Td className="text-right">{pct(row.margin)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>

            <Card>
              <CardHeader title="Rentabilidad por cliente" description="Ingresos facturados y costos de sus proyectos" />
              {data.byClient.length === 0 ? (
                <EmptyState icon={Building2} title="Sin clientes con facturación" compact />
              ) : (
                <TableWrap>
                  <thead>
                    <tr>
                      <Th>Cliente</Th>
                      <Th className="text-right">Ingresos</Th>
                      <Th className="text-right">Costos</Th>
                      <Th className="text-right">Utilidad</Th>
                      <Th className="text-right">Margen</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byClient.map((row: any) => (
                      <tr key={row.id}>
                        <Td className="font-medium">{row.name}</Td>
                        <Td className="text-right">{money(row.revenue)}</Td>
                        <Td className="text-right">{money(row.costs)}</Td>
                        <Td className={`text-right font-semibold ${row.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {money(row.profit)}
                        </Td>
                        <Td className="text-right">{pct(row.margin)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
};
