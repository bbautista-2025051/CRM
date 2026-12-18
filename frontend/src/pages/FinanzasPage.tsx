import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { usePageTitle } from '@/hooks/usePageTitle';
import { PageHeader } from '@/components/ui/PageHeader';
import { Input, Select } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';
import { FinanceShell } from '@/components/layout/FinanceShell';
import { useAuth } from '@/providers/AuthProvider';
import { todayISO } from '@/lib/format';
import { DashboardTab } from './finanzas/DashboardTab';
import { InvoicesTab } from './finanzas/InvoicesTab';
import { PayablesTab } from './finanzas/PayablesTab';
import { ProjectsFinanceTab } from './finanzas/ProjectsFinanceTab';
import { ExpensesTab } from './finanzas/ExpensesTab';
import { TaxesTab } from './finanzas/TaxesTab';
import { ProfitabilityTab } from './finanzas/ProfitabilityTab';
import { ReportsTab } from './finanzas/ReportsTab';

type TabValue =
  | 'dashboard'
  | 'invoices'
  | 'receivables'
  | 'payables'
  | 'projects'
  | 'operational'
  | 'administrative'
  | 'taxes'
  | 'profitability'
  | 'reports';

const pathToTab = (pathname: string): TabValue => {
  if (pathname.startsWith('/finanzas/facturacion')) return 'invoices';
  if (pathname.startsWith('/finanzas/cxc')) return 'receivables';
  if (pathname.startsWith('/finanzas/cxp')) return 'payables';
  if (pathname.startsWith('/finanzas/proyectos')) return 'projects';
  if (pathname.startsWith('/finanzas/operativos')) return 'operational';
  if (pathname.startsWith('/finanzas/administrativos')) return 'administrative';
  if (pathname.startsWith('/finanzas/impuestos')) return 'taxes';
  if (pathname.startsWith('/finanzas/rentabilidad')) return 'profitability';
  if (pathname.startsWith('/finanzas/informes')) return 'reports';
  return 'dashboard';
};

const SECTION_COPY: Record<TabValue, { title: string; description: string }> = {
  dashboard: {
    title: 'Dashboard financiero',
    description: 'Indicadores, cobros, pagos, costos, gastos, impuestos y rentabilidad en quetzales (Q).',
  },
  invoices: {
    title: 'Facturación',
    description: 'Facturas emitidas, pagos aplicados, saldos y anulaciones.',
  },
  receivables: {
    title: 'Cuentas por cobrar',
    description: 'Facturas con saldo pendiente y control de vencimientos.',
  },
  payables: {
    title: 'Cuentas por pagar',
    description: 'Compromisos con proveedores, pagos parciales y vencimientos.',
  },
  projects: {
    title: 'Finanzas de proyectos',
    description: 'Contratado, facturado, cobrado, costos directos, gastos asociados y margen por proyecto.',
  },
  operational: {
    title: 'Gastos operativos',
    description: 'Servidores, hosting, dominios, cloud, suscripciones, licencias y servicios tecnológicos.',
  },
  administrative: {
    title: 'Gastos administrativos',
    description: 'Salarios administrativos, renta, servicios básicos, papelería, mantenimiento y otros.',
  },
  taxes: {
    title: 'Impuestos',
    description: 'Control administrativo de obligaciones fiscales con tasas configurables.',
  },
  profitability: {
    title: 'Rentabilidad',
    description: 'Ingresos, costos, gastos, impuestos, utilidad y margen por mes, proyecto y cliente.',
  },
  reports: {
    title: 'Informes financieros',
    description: 'Estado de Situación Financiera, Estado de Resultados y Balance General.',
  },
};

const iso = (date: Date) => date.toISOString().slice(0, 10);

const rangeFor = (period: 'day' | 'week' | 'month' | 'quarter' | 'year') => {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  let start: Date;
  let end = new Date(Date.UTC(y, m, d));
  if (period === 'day') {
    start = end;
  } else if (period === 'week') {
    start = new Date(Date.UTC(y, m, d - ((now.getUTCDay() + 6) % 7)));
    end = new Date(start.getTime() + 6 * 86400000);
  } else if (period === 'month') {
    start = new Date(Date.UTC(y, m, 1));
    end = new Date(Date.UTC(y, m + 1, 0));
  } else if (period === 'quarter') {
    const qStart = Math.floor(m / 3) * 3;
    start = new Date(Date.UTC(y, qStart, 1));
    end = new Date(Date.UTC(y, qStart + 3, 0));
  } else {
    start = new Date(Date.UTC(y, 0, 1));
    end = new Date(Date.UTC(y, 11, 31));
  }
  return { from: iso(start), to: iso(end) };
};

export const FinanzasPage = () => {
  const location = useLocation();
  const tab = pathToTab(location.pathname);
  const copy = SECTION_COPY[tab];
  usePageTitle(copy.title);

  const { user } = useAuth();
  const allowed = user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'OPERACIONES';

  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom'>('year');
  const initial = useMemo(() => rangeFor('year'), []);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [refreshKey, setRefreshKey] = useState(0);

  const changePeriod = (value: string) => {
    const next = value as typeof period;
    setPeriod(next);
    if (next !== 'custom') {
      const range = rangeFor(next);
      setFrom(range.from);
      setTo(range.to);
    }
  };

  if (!user) return null;

  if (!allowed) {
    return (
      <FinanceShell>
        <EmptyState
          icon={ShieldAlert}
          title="Sin acceso a Finanzas"
          description="Tu rol no tiene permisos para consultar la información financiera."
        />
      </FinanceShell>
    );
  }

  const bump = () => setRefreshKey((key) => key + 1);

  return (
    <FinanceShell>
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">Periodo</span>
              <Select className="h-9 w-36 text-[13px]" value={period} onChange={(e) => changePeriod(e.target.value)}>
                <option value="day">Hoy</option>
                <option value="week">Semana</option>
                <option value="month">Mes</option>
                <option value="quarter">Trimestre</option>
                <option value="year">Año</option>
                <option value="custom">Personalizado</option>
              </Select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">Desde</span>
              <Input
                className="h-9 w-36 text-[13px]"
                type="date"
                value={from}
                max={to || todayISO()}
                onChange={(e) => {
                  setPeriod('custom');
                  setFrom(e.target.value);
                }}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">Hasta</span>
              <Input
                className="h-9 w-36 text-[13px]"
                type="date"
                value={to}
                min={from}
                onChange={(e) => {
                  setPeriod('custom');
                  setTo(e.target.value);
                }}
              />
            </label>
          </div>
        }
      />

      {tab === 'dashboard' ? <DashboardTab key={`d-${refreshKey}`} from={from} to={to} /> : null}
      {tab === 'invoices' ? <InvoicesTab mode="invoices" from={from} to={to} onChanged={bump} /> : null}
      {tab === 'receivables' ? <InvoicesTab mode="receivables" from={from} to={to} onChanged={bump} /> : null}
      {tab === 'payables' ? <PayablesTab from={from} to={to} onChanged={bump} /> : null}
      {tab === 'projects' ? <ProjectsFinanceTab from={from} to={to} /> : null}
      {tab === 'operational' ? (
        <ExpensesTab kind="OPERATIONAL" from={from} to={to} onChanged={bump} />
      ) : null}
      {tab === 'administrative' ? (
        <ExpensesTab kind="ADMINISTRATIVE" from={from} to={to} onChanged={bump} />
      ) : null}
      {tab === 'taxes' ? <TaxesTab from={from} to={to} /> : null}
      {tab === 'profitability' ? <ProfitabilityTab key={`p-${refreshKey}`} from={from} to={to} /> : null}
      {tab === 'reports' ? <ReportsTab key={`r-${refreshKey}`} from={from} to={to} /> : null}
    </FinanceShell>
  );
};
