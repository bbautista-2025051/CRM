import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Landmark,
  Percent,
  Receipt,
  Scale,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { financeApi } from '@/lib/endpoints';
import { formatCompactMoney } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatCard } from '@/components/ui/StatCard';
import { money, pct } from './shared';

const PIE_COLORS = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16'];
const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid rgb(var(--line))',
  background: 'rgb(var(--surface))',
  color: 'rgb(var(--ink))',
  fontSize: 12,
};
const axisTick = { fontSize: 11, fill: 'rgb(var(--muted))' };

export const DashboardTab = ({ from, to }: { from: string; to: string }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    financeApi
      .dashboard({ from, to })
      .then((res) => setData(res.data))
      .catch(setError)
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(load, [load]);

  if (loading && !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="h-24 w-full" />
        ))}
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!data) return null;

  const c = data.cards;
  const monthly: any[] = data.charts.monthly ?? [];
  const distribution: any[] = data.charts.distribution ?? [];
  const hasActivity =
    c.totalFacturado > 0 ||
    c.costosProyectos > 0 ||
    c.gastosOperativos > 0 ||
    c.gastosAdministrativos > 0 ||
    c.impuestosEstimados > 0 ||
    c.totalCobrado > 0;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total facturado" value={money(c.totalFacturado)} icon={Receipt} tone="brand" hint={`Ingresos reconocidos: ${money(c.ingresosReconocidos)}`} />
        <StatCard label="Total cobrado" value={money(c.totalCobrado)} icon={Banknote} tone="emerald" hint="Pagos aplicados a facturas del rango" />
        <StatCard label="Cuentas por cobrar" value={money(c.cuentasPorCobrar)} icon={Wallet} tone="amber" hint={`${c.facturasVencidas} factura(s) vencida(s)`} />
        <StatCard label="Cuentas por pagar" value={money(c.cuentasPorPagar)} icon={Landmark} tone="rose" hint={`${c.cuentasPorPagarVencidas} CxP vencida(s)`} />
        <StatCard label="Costos de proyectos" value={money(c.costosProyectos)} icon={TrendingDown} tone="slate" />
        <StatCard label="Gastos operativos" value={money(c.gastosOperativos)} icon={ArrowDownRight} tone="slate" />
        <StatCard label="Gastos administrativos" value={money(c.gastosAdministrativos)} icon={Scale} tone="slate" />
        <StatCard label="Impuestos estimados" value={money(c.impuestosEstimados)} icon={Percent} tone="amber" hint={`Pendientes: ${money(c.impuestosPendientes)}`} />
        <StatCard label="Utilidad neta" value={money(c.utilidadNeta)} icon={c.utilidadNeta >= 0 ? TrendingUp : AlertTriangle} tone={c.utilidadNeta >= 0 ? 'emerald' : 'rose'} hint="Facturación − costos − gastos − impuestos" />
        <StatCard label="Margen de rentabilidad" value={pct(c.margenRentabilidad)} icon={ArrowUpRight} tone={c.margenRentabilidad >= 0 ? 'brand' : 'rose'} hint="Utilidad neta / ingresos facturados" />
      </div>

      {!hasActivity ? (
        <Card>
          <EmptyState
            icon={Receipt}
            title="Sin información financiera en el rango"
            description="Registra facturas, costos, gastos o impuestos para ver los indicadores y gráficas."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Ingresos vs. gastos" description="Evolución mensual de facturación y egresos registrados" />
              <CardBody className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.incomeVsExpenses}>
                    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="rgb(var(--line))" />
                    <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} />
                    <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactMoney(v)} width={64} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="ingresos" name="Ingresos" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="gastos" name="Gastos" fill="#ef4444" radius={[6, 6, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Evolución de rentabilidad mensual" description="Ingresos facturados, utilidad y margen" />
              <CardBody className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthly}>
                    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="rgb(var(--line))" />
                    <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} />
                    <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactMoney(v)} width={64} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="facturado" name="Facturado" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="utilidad" name="Utilidad neta" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Distribución de costos y gastos" description="Por categoría en el rango seleccionado" />
              <CardBody className="h-[300px]">
                {distribution.length === 0 ? (
                  <EmptyState icon={TrendingDown} title="Sin costos ni gastos" compact />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={distribution} dataKey="value" nameKey="name" innerRadius={58} outerRadius={98} paddingAngle={2}>
                        {distribution.map((entry, index) => (
                          <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Ingresos vs. utilidad" description="Comparativo mensual de ingresos y resultado" />
              <CardBody className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.incomeVsProfit}>
                    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="rgb(var(--line))" />
                    <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} />
                    <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactMoney(v)} width={64} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="ingresos" name="Ingresos" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="utilidad" name="Utilidad" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader title="Comportamiento anual" description="Detalle mensual de ingresos, cobros, costos, gastos, impuestos y margen" />
            <CardBody className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthly}>
                  <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="rgb(var(--line))" />
                  <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactMoney(v)} width={64} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="facturado" name="Facturado" stroke="#2563eb" fill="#2563eb" fillOpacity={0.15} strokeWidth={2} />
                  <Area type="monotone" dataKey="cobrado" name="Cobrado" stroke="#10b981" fill="#10b981" fillOpacity={0.12} strokeWidth={2} />
                  <Area type="monotone" dataKey="costos" name="Costos de proyectos" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.1} strokeWidth={2} />
                  <Area type="monotone" dataKey="gastosOperativos" name="Gastos operativos" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.1} strokeWidth={2} />
                  <Area type="monotone" dataKey="gastosAdministrativos" name="Gastos administrativos" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.1} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
};
