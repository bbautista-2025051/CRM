import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Wallet } from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/app-1-utils/sidebar';
import { App1Sidebar } from '@/components/ui/app-1-utils/app-1-sidebar';

const sectionTitle = (pathname: string): string => {
  if (pathname.startsWith('/finanzas/facturacion')) return 'Facturación';
  if (pathname.startsWith('/finanzas/cxc')) return 'Cuentas por cobrar';
  if (pathname.startsWith('/finanzas/cxp')) return 'Cuentas por pagar';
  if (pathname.startsWith('/finanzas/proyectos')) return 'Finanzas de proyectos';
  if (pathname.startsWith('/finanzas/operativos')) return 'Gastos operativos';
  if (pathname.startsWith('/finanzas/administrativos')) return 'Gastos administrativos';
  if (pathname.startsWith('/finanzas/impuestos')) return 'Impuestos';
  if (pathname.startsWith('/finanzas/rentabilidad')) return 'Rentabilidad';
  if (pathname.startsWith('/finanzas/informes')) return 'Informes';
  return 'Dashboard financiero';
};

export const FinanceShell = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) return null;

  return (
    <SidebarProvider defaultOpen={true}>
      <App1Sidebar module="finance" />
      <SidebarInset className="min-w-0 bg-background text-foreground">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 sm:px-6">
          <SidebarTrigger aria-label="Toggle navigation" className="lg:hidden" />

          <div className="flex min-w-0 items-center gap-2">
            <Wallet className="hidden h-4 w-4 text-brand sm:block" />
            <h1 className="truncate text-base font-semibold sm:text-lg">
              {sectionTitle(location.pathname)}
            </h1>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <Link to="/portal">
              <Button variant="secondary" size="sm" leftIcon={<Home className="h-4 w-4" />}>
                <span className="hidden sm:inline">Portal</span>
              </Button>
            </Link>
            <ThemeToggle />
            <Avatar name={user.name} src={user.avatarUrl} size="sm" className="ml-1 size-8" />
          </div>
        </header>

        <main className="flex flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
};
