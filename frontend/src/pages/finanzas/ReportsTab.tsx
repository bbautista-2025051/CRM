import { useCallback, useEffect, useState } from 'react';
import { BarChart3, FileText, Scale } from 'lucide-react';
import { financeApi } from '@/lib/endpoints';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { StatCard } from '@/components/ui/StatCard';
import { TableWrap, Td, Th, money } from './shared';

type ReportKind = 'income-statement' | 'balance-sheet' | 'general-balance';

const REPORT_OPTIONS: { value: ReportKind; label: string; description: string }[] = [
  {
    value: 'income-statement',
    label: 'Estado de Resultados',
    description: 'Ingresos por ventas, costo de ventas, gastos operativos y administrativos, impuestos y utilidad neta del periodo.',
  },
  {
    value: 'balance-sheet',
    label: 'Estado de Situación Financiera',
    description: 'Activos, pasivos y patrimonio a la fecha de corte, incluyendo cuentas por cobrar/pagar e impuestos por pagar.',
  },
  {
    value: 'general-balance',
    label: 'Balance General',
    description: 'Resumen contable del balance: activos totales, pasivos totales y patrimonio, con verificación de la ecuación contable.',
  },
];

export const ReportsTab = ({ from, to }: { from: string; to: string }) => {
  const [report, setReport] = useState<ReportKind>('income-statement');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    financeApi
      .reports({ report, from, to })
      .then((res) => setData(res.data ?? null))
      .catch(setError)
      .finally(() => setLoading(false));
  }, [report, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const current = REPORT_OPTIONS.find((option) => option.value === report)!;
  const income = data?.incomeStatement;
  const balance = data?.balanceSheet;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Informes financieros"
          description={current.description}
          action={
            <div className="flex flex-wrap gap-1.5">
              {REPORT_OPTIONS.map((option) => (
                <Button
                  key={option.value}
                  size="sm"
                  variant={report === option.value ? 'primary' : 'secondary'}
                  onClick={() => setReport(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          }
        />
        <CardBody className="p-4">
          <p className="text-xs text-muted">
            Periodo analizado: {from} al {to}. Cifras en quetzales (GTQ).
          </p>
        </CardBody>
      </Card>

      {loading ? (
        <Card>
          <TableSkeleton rows={5} columns={4} />
        </Card>
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={load} compact />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState icon={BarChart3} title="Sin datos para el informe" description="Ajusta el periodo o registra movimientos financieros." compact />
        </Card>
      ) : report === 'income-statement' && income ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Ingresos" value={money(income.revenue)} icon={FileText} tone="emerald" />
            <StatCard label="Costo de ventas" value={money(income.costOfSales)} icon={FileText} tone="amber" />
            <StatCard label="Utilidad bruta" value={money(income.grossProfit)} icon={BarChart3} tone="brand" />
            <StatCard label="Utilidad neta" value={money(income.netIncome)} icon={Scale} tone={income.netIncome >= 0 ? 'emerald' : 'rose'} />
          </div>
          <Card>
            <CardHeader title="Estado de Resultados" description={`Del ${from} al ${to}`} />
            <TableWrap>
              <thead>
                <tr>
                  <Th>Concepto</Th>
                  <Th className="text-right">Monto (Q)</Th>
                </tr>
              </thead>
              <tbody>
                <tr className="hover:bg-elevated/40">
                  <Td className="font-medium">Ingresos por ventas</Td>
                  <Td className="text-right">{money(income.revenue)}</Td>
                </tr>
                <tr className="hover:bg-elevated/40">
                  <Td className="font-medium">Costo de ventas (compras)</Td>
                  <Td className="text-right">-{money(income.costOfSales)}</Td>
                </tr>
                <tr className="bg-elevated/40">
                  <Td className="font-semibold">Utilidad bruta</Td>
                  <Td className="text-right font-semibold">{money(income.grossProfit)}</Td>
                </tr>
                <tr className="hover:bg-elevated/40">
                  <Td className="font-medium">Gastos operativos y administrativos</Td>
                  <Td className="text-right">-{money(income.operatingExpenses)}</Td>
                </tr>
                <tr className="hover:bg-elevated/40">
                  <Td className="font-medium">Utilidad operativa</Td>
                  <Td className="text-right">{money(income.operatingProfit)}</Td>
                </tr>
                <tr className="hover:bg-elevated/40">
                  <Td className="font-medium">Impuestos</Td>
                  <Td className="text-right">-{money(income.taxes)}</Td>
                </tr>
                <tr className="bg-elevated/40">
                  <Td className="font-semibold">Utilidad neta</Td>
                  <Td className="text-right font-semibold">{money(income.netIncome)}</Td>
                </tr>
              </tbody>
            </TableWrap>
            <CardBody className="grid gap-4 p-4 sm:grid-cols-3">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Ingresos por cuenta</p>
                {(income.revenueLines ?? []).length === 0 ? (
                  <p className="text-sm text-muted">Sin movimientos</p>
                ) : (
                  (income.revenueLines ?? []).map((line: any) => (
                    <div key={`${line.code}-${line.name}`} className="flex justify-between gap-2 py-1 text-sm">
                      <span className="text-muted">{line.code} · {line.name}</span>
                      <span className="font-medium text-ink">{money(line.amount)}</span>
                    </div>
                  ))
                )}
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Costos por cuenta</p>
                {(income.costLines ?? []).length === 0 ? (
                  <p className="text-sm text-muted">Sin movimientos</p>
                ) : (
                  (income.costLines ?? []).map((line: any) => (
                    <div key={`${line.code}-${line.name}`} className="flex justify-between gap-2 py-1 text-sm">
                      <span className="text-muted">{line.code} · {line.name}</span>
                      <span className="font-medium text-ink">{money(line.amount)}</span>
                    </div>
                  ))
                )}
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Gastos por cuenta</p>
                {(income.expenseLines ?? []).length === 0 ? (
                  <p className="text-sm text-muted">Sin movimientos</p>
                ) : (
                  (income.expenseLines ?? []).map((line: any) => (
                    <div key={`${line.code}-${line.name}`} className="flex justify-between gap-2 py-1 text-sm">
                      <span className="text-muted">{line.code} · {line.name}</span>
                      <span className="font-medium text-ink">{money(line.amount)}</span>
                    </div>
                  ))
                )}
              </div>
            </CardBody>
          </Card>
        </>
      ) : balance ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Activos totales" value={money(balance.totalAssets)} icon={FileText} tone="emerald" />
            <StatCard label="Pasivos totales" value={money(balance.totalLiabilities)} icon={FileText} tone="rose" />
            <StatCard label="Patrimonio" value={money(balance.totalEquity)} icon={Scale} tone="brand" />
          </div>
          {report === 'balance-sheet' ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader title="Activos" description={`Al ${balance.asOf}`} />
                <TableWrap>
                  <thead>
                    <tr>
                      <Th>Cuenta</Th>
                      <Th className="text-right">Monto (Q)</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(balance.assets ?? []).map((line: any) => (
                      <tr key={line.code} className="hover:bg-elevated/40">
                        <Td>{line.code} · {line.name}</Td>
                        <Td className="text-right font-medium">{money(line.amount)}</Td>
                      </tr>
                    ))}
                    <tr className="bg-elevated/40">
                      <Td className="font-semibold">Total activos</Td>
                      <Td className="text-right font-semibold">{money(balance.totalAssets)}</Td>
                    </tr>
                  </tbody>
                </TableWrap>
              </Card>
              <div className="space-y-4">
                <Card>
                  <CardHeader title="Pasivos" />
                  <TableWrap>
                    <thead>
                      <tr>
                        <Th>Cuenta</Th>
                        <Th className="text-right">Monto (Q)</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {(balance.liabilities ?? []).map((line: any) => (
                        <tr key={line.code} className="hover:bg-elevated/40">
                          <Td>{line.code} · {line.name}</Td>
                          <Td className="text-right font-medium">{money(line.amount)}</Td>
                        </tr>
                      ))}
                      <tr className="bg-elevated/40">
                        <Td className="font-semibold">Total pasivos</Td>
                        <Td className="text-right font-semibold">{money(balance.totalLiabilities)}</Td>
                      </tr>
                    </tbody>
                  </TableWrap>
                </Card>
                <Card>
                  <CardHeader title="Patrimonio" />
                  <TableWrap>
                    <thead>
                      <tr>
                        <Th>Cuenta</Th>
                        <Th className="text-right">Monto (Q)</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {(balance.equity ?? []).map((line: any) => (
                        <tr key={line.code} className="hover:bg-elevated/40">
                          <Td>{line.code} · {line.name}</Td>
                          <Td className="text-right font-medium">{money(line.amount)}</Td>
                        </tr>
                      ))}
                      <tr className="bg-elevated/40">
                        <Td className="font-semibold">Total patrimonio</Td>
                        <Td className="text-right font-semibold">{money(balance.totalEquity)}</Td>
                      </tr>
                    </tbody>
                  </TableWrap>
                </Card>
              </div>
            </div>
          ) : (
            <Card>
              <CardHeader title="Balance General" description={`Al ${balance.asOf}`} />
              <TableWrap>
                <thead>
                  <tr>
                    <Th>Concepto</Th>
                    <Th className="text-right">Monto (Q)</Th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="hover:bg-elevated/40">
                    <Td className="font-medium">Activos totales</Td>
                    <Td className="text-right font-medium">{money(balance.totalAssets)}</Td>
                  </tr>
                  <tr className="hover:bg-elevated/40">
                    <Td className="font-medium">Pasivos totales</Td>
                    <Td className="text-right font-medium">{money(balance.totalLiabilities)}</Td>
                  </tr>
                  <tr className="hover:bg-elevated/40">
                    <Td className="font-medium">Patrimonio</Td>
                    <Td className="text-right font-medium">{money(balance.totalEquity)}</Td>
                  </tr>
                  <tr className="bg-elevated/40">
                    <Td className="font-semibold">Total pasivo y patrimonio</Td>
                    <Td className="text-right font-semibold">{money(balance.totalLiabilitiesAndEquity)}</Td>
                  </tr>
                </tbody>
              </TableWrap>
              <CardBody className="p-4">
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  {(balance.assets ?? []).map((line: any) => (
                    <div key={line.code} className="flex justify-between gap-2">
                      <span className="text-muted">Activo · {line.code} {line.name}</span>
                      <span className="font-medium text-ink">{money(line.amount)}</span>
                    </div>
                  ))}
                  {(balance.liabilities ?? []).map((line: any) => (
                    <div key={line.code} className="flex justify-between gap-2">
                      <span className="text-muted">Pasivo · {line.code} {line.name}</span>
                      <span className="font-medium text-ink">{money(line.amount)}</span>
                    </div>
                  ))}
                  {(balance.equity ?? []).map((line: any) => (
                    <div key={line.code} className="flex justify-between gap-2">
                      <span className="text-muted">Patrimonio · {line.code} {line.name}</span>
                      <span className="font-medium text-ink">{money(line.amount)}</span>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}
        </>
      ) : (
        <Card>
          <EmptyState icon={BarChart3} title="Sin datos" description="No se pudo generar el informe seleccionado." compact />
        </Card>
      )}
    </div>
  );
};
