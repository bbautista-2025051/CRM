import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  FolderKanban,
  Home,
  Landmark,
  LayoutDashboard,
  LogOut,
  Percent,
  Receipt,
  Server,
  Settings,
  ShieldCheck,
  Ticket,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { canManageUsers } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/labels";
import { Logo, LogoMark } from "@/components/ui/Logo";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/cn";
import { useSidebar } from "./sidebar";
import Dock from "@/components/ui/Dock/Dock";

interface NavItem {
  to: string;
  label: string;
  icon: any;
  adminOnly?: boolean;
  end?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const portalNavGroup: NavGroup = {
  label: "General",
  items: [{ to: "/portal", label: "Portal", icon: Home }],
};

const crmNavGroups: NavGroup[] = [
  portalNavGroup,
  {
    label: "Overview",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "Comercial",
    items: [
      { to: "/negocio", label: "Negocio", icon: Briefcase },
      { to: "/tickets", label: "Tickets", icon: Ticket },
      { to: "/companies", label: "Empresas", icon: Building2 },
      { to: "/clients", label: "Contacto", icon: Users },
    ],
  },
  {
    label: "Proyectos",
    items: [
      { to: "/projects", label: "Proyectos", icon: FolderKanban },
    ],
  },
  {
    label: "Administración",
    items: [
      { to: "/users", label: "Usuarios", icon: ShieldCheck, adminOnly: true },
      { to: "/activity", label: "Actividad", icon: CalendarDays },
    ],
  },
];

const financeNavGroups: NavGroup[] = [
  portalNavGroup,
  {
    label: "Finanzas",
    items: [
      { to: "/finanzas", label: "Dashboard financiero", icon: LayoutDashboard, end: true },
      { to: "/finanzas/facturacion", label: "Facturación", icon: Receipt },
      { to: "/finanzas/cxc", label: "Cuentas por cobrar", icon: Wallet },
      { to: "/finanzas/cxp", label: "Cuentas por pagar", icon: Landmark },
      { to: "/finanzas/proyectos", label: "Finanzas de proyectos", icon: FolderKanban },
      { to: "/finanzas/operativos", label: "Gastos operativos", icon: Server },
      { to: "/finanzas/administrativos", label: "Gastos administrativos", icon: Building2 },
      { to: "/finanzas/impuestos", label: "Impuestos", icon: Percent },
      { to: "/finanzas/rentabilidad", label: "Rentabilidad", icon: TrendingUp },
      { to: "/finanzas/informes", label: "Informes", icon: BarChart3 },
    ],
  },
];

export function App1Sidebar({ module = "crm" }: { module?: "crm" | "finance" }) {
  const { user, logout } = useAuth();
  const { resolved } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { open, openMobile, setOpenMobile, isMobile } = useSidebar();

  if (!user) return null;

  const isFinance = module === "finance";
  const navGroups = isFinance ? financeNavGroups : crmNavGroups;
  const homePath = isFinance ? "/finanzas" : "/dashboard";

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.adminOnly || canManageUsers(user.role),
      ),
    }))
    .filter((group) => group.items.length > 0);

  const isItemActive = (item: NavItem) =>
    item.end
      ? location.pathname === item.to
      : location.pathname === item.to ||
        location.pathname.startsWith(`${item.to}/`);

  const dockItems: any[] = [];
  visibleGroups.forEach((group, groupIndex) => {
    if (groupIndex > 0) dockItems.push({ separator: true });
    group.items.forEach((item) => {
      dockItems.push({
        icon: <item.icon className="h-[19px] w-[19px]" strokeWidth={1.9} />,
        label: item.label,
        active: isItemActive(item),
        onClick: () => {
          if (isMobile) setOpenMobile(false);
          if (location.pathname !== item.to) navigate(item.to);
        },
      });
    });
  });

  dockItems.push({ separator: true });
  if (!isFinance) {
    dockItems.push({
      icon: <Settings className="h-[19px] w-[19px]" strokeWidth={1.9} />,
      label: "Configuración",
      onClick: () => {
        if (isMobile) setOpenMobile(false);
        navigate("/settings");
      },
    });
  }
  dockItems.push({
    icon: (
      <LogOut className="h-[19px] w-[19px] text-rose-500" strokeWidth={1.9} />
    ),
    label: "Cerrar sesión",
    onClick: () => {
      if (isMobile) setOpenMobile(false);
      void logout();
    },
  });

  const sidebarContent = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-sidebar-border px-5">
        <Link
          to={homePath}
          onClick={() => isMobile && setOpenMobile(false)}
          className="flex items-center gap-3 transition-opacity hover:opacity-90"
        >
          <Logo compact={!open && !isMobile} />
        </Link>
      </div>

      {/* Navigation Groups (mobile drawer) */}
      <div className="scrollbar-thin flex-1 overflow-y-auto px-3 py-4">
        {visibleGroups.map((group) => (
          <div key={group.label} className="mb-6">
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted/80">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => isMobile && setOpenMobile(false)}
                  className={({ isActive }) =>
                    cn(
                      "group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-sm"
                        : "text-muted hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                    )
                  }
                >
                  <item.icon className="h-4 w-4 shrink-0 transition-transform group-hover:scale-105" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* User Footer Card */}
      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-sidebar-accent/60">
          <Avatar name={user.name} src={user.avatarUrl} size="sm" className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-sidebar-foreground">
              {user.name}
            </p>
            <p className="truncate text-[11px] text-muted">
              {ROLE_LABELS[user.role]}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {!isFinance ? (
              <button
                type="button"
                onClick={() => {
                  isMobile && setOpenMobile(false);
                  navigate("/settings");
                }}
                className="rounded-md p-1.5 text-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"
                title="Configuración"
              >
                <Settings className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                isMobile && setOpenMobile(false);
                void logout();
              }}
              className="rounded-md p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
              title="Cerrar sesión"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Drawer */}
      {isMobile ? (
        openMobile && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-background/80 backdrop-blur-sm transition-opacity"
              onClick={() => setOpenMobile(false)}
            />
            <div className="relative w-72 max-w-[80vw] border-r border-sidebar-border shadow-xl">
              {sidebarContent}
            </div>
          </div>
        )
      ) : (
        /* Desktop Dock Sidebar */
        <aside className="sticky top-0 z-20 hidden h-screen w-[92px] shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar lg:flex">
          <div className="flex h-16 w-full shrink-0 items-center justify-center border-b border-sidebar-border">
            <Link
              to={homePath}
              className="rounded-xl transition-transform hover:scale-105"
              title={isFinance ? "Finanzas" : "Softplus CRM"}
            >
              <LogoMark />
            </Link>
          </div>

          <div className="relative min-h-0 w-full flex-1 py-4">
            <Dock
              items={dockItems as any}
              position="left"
              theme={resolved}
              baseItemSize={40}
              magnification={62}
              panelHeight={56}
              gap={6}
              distance={150}
              roundness={0.38}
              accentColor={resolved === "dark" ? "#60a5fa" : "#2563eb"}
              style={{
                left: "50%",
                transform: "translate(-50%, -50%)",
              }}
            />
          </div>
        </aside>
      )}
    </>
  );
}
