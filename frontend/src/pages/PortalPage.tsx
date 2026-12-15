import { Link } from 'react-router-dom';
import { Building2, Wallet } from 'lucide-react';
import { GridScan } from '@/components/background/GridScan';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useTheme } from '@/providers/ThemeProvider';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const MODULES = [
  {
    to: '/dashboard',
    label: 'CRM',
    description: 'Clientes, oportunidades, ventas y proyectos',
    icon: Building2,
  },
  {
    to: '/finanzas',
    label: 'Finanzas',
    description: 'Facturación, cobros, gastos y rentabilidad',
    icon: Wallet,
  },
];

export const PortalPage = () => {
  usePageTitle('Inicio');
  const { resolved } = useTheme();
  const light = resolved === 'light';

  return (
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden bg-canvas p-6">
      <div className="pointer-events-none absolute inset-0">
        <GridScan
          linesColor={light ? '#8fa3bd' : '#334155'}
          scanColor={light ? '#0369a1' : '#60a5fa'}
          lightMode={light}
          lineThickness={1.4}
          depthFade={0.35}
          shading={light ? 0.35 : 0.7}
          cells={10}
          depth={3}
          scanDuration={2.4}
          scanDelay={1.4}
          clickEffect="ping"
          glow={0.8}
        />
        <div className={`absolute inset-0 ${light ? 'bg-canvas/10' : 'bg-canvas/30'}`} />
      </div>
      <div className="absolute right-5 top-5 z-20">
        <ThemeToggle className="border border-line bg-surface/80 shadow-card backdrop-blur-md" />
      </div>
      <div className="relative z-10 w-full max-w-3xl rounded-3xl border border-line/80 bg-surface/80 p-10 shadow-card backdrop-blur-xl sm:p-16">
        <div className="grid gap-6 sm:grid-cols-2">
          {MODULES.map(({ to, label, description, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="group flex min-h-[190px] flex-col items-center justify-center gap-4 rounded-2xl border border-line bg-surface/70 p-8 text-center backdrop-blur-md transition hover:border-brand/60 hover:bg-brand/10 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface text-brand transition group-hover:scale-105">
                <Icon className="h-6 w-6" />
              </span>
              <span className="font-display text-xl font-bold tracking-tight text-ink">
                {label}
              </span>
              <span className="text-xs text-muted">{description}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};
