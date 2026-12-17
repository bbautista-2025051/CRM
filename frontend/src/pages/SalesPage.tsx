import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CalendarDays,
  CheckCircle2,
  Eye,
  Handshake,
  MoreHorizontal,
  Pencil,
  Plus,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { useConfirm } from '@/providers/ConfirmProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useCompanyOptions, useUserOptions } from '@/hooks/queries';
import { salesApi, unwrap } from '@/lib/endpoints';
import {
  canCancelSale,
  canConfirmSales,
  canEditSale,
} from '@/lib/permissions';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { ApiError } from '@/lib/api';

import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SearchInput } from '@/components/ui/SearchInput';
import { Input, Select } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { StatCard } from '@/components/ui/StatCard';
import { SaleStatusBadge } from '@/components/ui/StatusBadges';
import {
  Dropdown,
  DropdownItem,
  DropdownSeparator,
} from '@/components/ui/Dropdown';
import type { Sale } from '@/types';

const SORT_OPTIONS = [
  { value: 'saleNumber-desc', label: 'Más recientes', sortBy: 'saleNumber', sortOrder: 'desc' },
  { value: 'saleNumber-asc', label: 'Más antiguas', sortBy: 'saleNumber', sortOrder: 'asc' },
  { value: 'opportunity-asc', label: 'Nombre (A-Z)', sortBy: 'opportunity', sortOrder: 'asc' },
  { value: 'opportunity-desc', label: 'Nombre (Z-A)', sortBy: 'opportunity', sortOrder: 'desc' },
  { value: 'client-asc', label: 'Cliente (A-Z)', sortBy: 'client', sortOrder: 'asc' },
  { value: 'company-asc', label: 'Empresa (A-Z)', sortBy: 'company', sortOrder: 'asc' },
  { value: 'owner-asc', label: 'Responsable (A-Z)', sortBy: 'owner', sortOrder: 'asc' },
  { value: 'saleDate-desc', label: 'Fecha (reciente)', sortBy: 'saleDate', sortOrder: 'desc' },
  { value: 'saleDate-asc', label: 'Fecha (antigua)', sortBy: 'saleDate', sortOrder: 'asc' },
  { value: 'amount-desc', label: 'Importe (mayor)', sortBy: 'amount', sortOrder: 'desc' },
  { value: 'amount-asc', label: 'Importe (menor)', sortBy: 'amount', sortOrder: 'asc' },
] as const;

export const SalesPage = () => {
  usePageTitle('Negocio');
  const { user } = useAuth();
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const companies = useCompanyOptions('', true);
  const users = useUserOptions(user?.role === 'ADMIN');

  const createRequested = searchParams.get('create') === '1';
  const openRequested = searchParams.get('open');
  const companyParam = searchParams.get('companyId') ?? '';
  const clientParam = searchParams.get('clientId') ?? '';
  const opportunityParam = searchParams.get('opportunityId') ?? '';

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const ownSalesId = user?.id ?? '';
  const isAdminUser = user?.role === 'ADMIN';
  // Cada usuario ve por defecto únicamente sus propias ventas; los
  // administradores ven todas las ventas por defecto y pueden filtrar por
  // responsable si lo desean.
  const [ownerId, setOwnerId] = useState(isAdminUser ? '' : ownSalesId);
  const [companyId, setCompanyId] = useState(companyParam);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortValue, setSortValue] = useState('saleNumber-desc');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search, 300);
  const activeSort =
    SORT_OPTIONS.find((option) => option.value === sortValue) ?? SORT_OPTIONS[0];

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status, ownerId, companyId, dateFrom, dateTo, sortValue]);

  useEffect(() => {
    if (!createRequested && !openRequested) return;
    if (createRequested) {
      const params = new URLSearchParams({ view: 'sales' });
      if (companyParam) params.set('companyId', companyParam);
      if (clientParam) params.set('clientId', clientParam);
      if (opportunityParam) params.set('opportunityId', opportunityParam);
      navigate(`/negocio/nuevo?${params.toString()}`, { replace: true });
      return;
    }
    if (openRequested) {
      navigate(`/negocio/venta/${openRequested}`, { replace: true });
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete('create');
    next.delete('open');
    next.delete('companyId');
    next.delete('clientId');
    next.delete('opportunityId');
    setSearchParams(next, { replace: true });
  }, [createRequested, openRequested, companyParam, clientParam, opportunityParam]);

  const query = useQuery({
    queryKey: [
      'sales',
      'list',
      {
        page,
        search: debouncedSearch,
        status,
        ownerId,
        companyId,
        dateFrom,
        dateTo,
        sortValue,
      },
    ],
    queryFn: () =>
      salesApi.list({
        page,
        pageSize: 15,
        search: debouncedSearch || undefined,
        status: status || undefined,
        ownerId: ownerId || undefined,
        companyId: companyId || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sortBy: activeSort.sortBy,
        sortOrder: activeSort.sortOrder,
      }),
  });

  const summaryQuery = useQuery({
    queryKey: ['sales', 'summary', ownerId, dateFrom, dateTo],
    queryFn: async () =>
      unwrap(
        await salesApi.summary({
          ownerId: ownerId || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        }),
      ),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['sales'] });
    void queryClient.invalidateQueries({ queryKey: ['opportunities'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['companies'] });
    void queryClient.invalidateQueries({ queryKey: ['clients'] });
  };

  const confirmSale = useMutation({
    mutationFn: (id: string) => salesApi.confirm(id),
    onSuccess: () => {
      success('Venta confirmada', 'La venta ya suma a los ingresos confirmados.');
      invalidate();
    },
    onError: (error) => {
      toastError(
        'No se pudo confirmar',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const cancelSale = useMutation({
    mutationFn: (id: string) => salesApi.cancel(id),
    onSuccess: (response) => {
      success('Venta cancelada', response.message);
      invalidate();
    },
    onError: (error) => {
      toastError(
        'No se pudo cancelar',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const openCreate = () => {
    const params = new URLSearchParams({ view: 'sales' });
    if (companyId) params.set('companyId', companyId);
    navigate(`/negocio/nuevo?${params.toString()}`);
  };

  const onConfirm = async (sale: Sale) => {
    const saleLabel = sale.opportunity?.name ?? sale.saleNumber;
    const accepted = await confirm({
      title: `Confirmar la venta ${saleLabel}`,
      description: `${formatMoney(sale.amount, sale.currency)} pasará a contar como ingreso confirmado. Después solo un administrador podrá modificarla.`,
      confirmLabel: 'Confirmar venta',
    });
    if (accepted) confirmSale.mutate(sale.id);
  };

  const onCancel = async (sale: Sale) => {
    const saleLabel = sale.opportunity?.name ?? sale.saleNumber;
    const accepted = await confirm({
      title: `Cancelar la venta ${saleLabel}`,
      description:
        'La venta se conservará en el histórico con estado cancelada. Esta acción no se puede revertir.',
      confirmLabel: 'Cancelar venta',
      cancelLabel: 'Volver',
      variant: 'danger',
    });
    if (accepted) cancelSale.mutate(sale.id);
  };

  const clearFilters = () => {
    setSearch('');
    setStatus('');
    setOwnerId(isAdminUser ? '' : ownSalesId);
    setCompanyId('');
    setDateFrom('');
    setDateTo('');
    setSortValue('saleNumber-desc');
    setPage(1);
  };

  const sales = query.data?.data ?? [];
  const meta = query.data?.meta;
  const summary = summaryQuery.data;
  const hasFilters = Boolean(
    debouncedSearch ||
      status ||
      companyId ||
      dateFrom ||
      dateTo ||
      sortValue !== 'saleNumber-desc' ||
      // Para los administradores, ver todas las ventas es el alcance por
      // defecto; elegir un responsable sí es un filtro activo.
      isAdminUser ? ownerId !== '' : ownerId !== ownSalesId,
  );
  const confirmedTotals = summary?.byCurrency ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ventas"
        description="Registra y confirma operaciones. Solo las ventas confirmadas cuentan como ingresos."
        actions={
          <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
            Registrar Oportunidad
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Ventas totales"
          value={summary ? formatNumber(summary.total) : '—'}
          hint={
            summary
              ? `${summary.counts.PENDING} pendientes · ${summary.counts.CONFIRMED} confirmadas`
              : 'Cargando resumen…'
          }
          icon={Handshake}
          tone="brand"
        />
        <StatCard
          label="Confirmadas"
          value={summary ? formatNumber(summary.counts.CONFIRMED) : '—'}
          hint="Suman a los ingresos"
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          label="Pendientes"
          value={summary ? formatNumber(summary.counts.PENDING) : '—'}
          hint="Esperan validación de un administrador"
          icon={CalendarDays}
          tone="amber"
        />
        <StatCard
          label="Canceladas"
          value={summary ? formatNumber(summary.counts.CANCELLED) : '—'}
          hint="Conservadas para auditoría"
          icon={Ban}
          tone="rose"
        />
      </div>

      {confirmedTotals.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line py-4">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
            <Wallet className="h-4 w-4" /> Ingresos confirmados
          </span>
          {confirmedTotals.map((item) => (
            <span key={item.currency} className="flex items-baseline gap-2">
              <span className="metric text-base font-semibold text-ink">
                {formatMoney(item.confirmedTotal, item.currency)}
              </span>
              <span className="text-[11px] text-muted">
                {formatNumber(item.confirmedCount)} ventas · {item.currency}
              </span>
            </span>
          ))}
          {dateFrom || dateTo ? (
            <span className="ml-auto text-[11px] text-muted">
              Periodo filtrado
            </span>
          ) : (
            <span className="ml-auto text-[11px] text-muted">Histórico completo</span>
          )}
        </div>
      ) : null}

      <Card>
        <div className="space-y-4 border-b border-line p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar por nombre, número, cliente o empresa…"
              className="w-full sm:flex-1"
            />
            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Reiniciar filtros
              </Button>
              <span className="whitespace-nowrap text-xs text-muted">
                {meta
                  ? `${formatNumber(meta.total)} ventas${
                      ownerId === ownSalesId ? ' tuyas' : ownerId ? '' : ' en total'
                    }`
                  : ''}
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div>
              <label
                htmlFor="sales-filter-status"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted"
              >
                Estado
              </label>
              <Select
                id="sales-filter-status"
                aria-label="Filtrar por estado"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="w-full"
              >
                <option value="">Todos los estados</option>
                <option value="PENDING">Pendientes</option>
                <option value="CONFIRMED">Confirmadas</option>
                <option value="CANCELLED">Canceladas</option>
              </Select>
            </div>
            <div>
              <label
                htmlFor="sales-filter-company"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted"
              >
                Empresa
              </label>
              <Select
                id="sales-filter-company"
                aria-label="Filtrar por empresa"
                value={companyId}
                onChange={(event) => setCompanyId(event.target.value)}
                className="w-full"
              >
                <option value="">Todas las empresas</option>
                {companies.data?.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </Select>
            </div>
            {user?.role === 'ADMIN' ? (
              <div>
                <label
                  htmlFor="sales-filter-owner"
                  className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted"
                >
                  Responsable
                </label>
                <Select
                  id="sales-filter-owner"
                  aria-label="Filtrar por responsable"
                  value={ownerId}
                  onChange={(event) => setOwnerId(event.target.value)}
                  className="w-full"
                >
                  <option value="">Todos los responsables</option>
                  {users.data?.data.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <div>
              <label
                htmlFor="sales-filter-from"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted"
              >
                Desde
              </label>
              <Input
                id="sales-filter-from"
                type="date"
                aria-label="Ventas desde"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                className="w-full"
              />
            </div>
            <div>
              <label
                htmlFor="sales-filter-to"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted"
              >
                Hasta
              </label>
              <Input
                id="sales-filter-to"
                type="date"
                aria-label="Ventas hasta"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                className="w-full"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <label
                htmlFor="sales-sort"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted"
              >
                Ordenar por
              </label>
              <Select
                id="sales-sort"
                aria-label="Ordenar ventas"
                value={sortValue}
                onChange={(event) => setSortValue(event.target.value)}
                className="w-full"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        {query.isLoading ? (
          <TableSkeleton rows={8} columns={6} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : sales.length === 0 ? (
          <EmptyState
            icon={Handshake}
            title={hasFilters ? 'No encontramos ventas' : 'Aún no hay ventas'}
            description={
              hasFilters
                ? 'Prueba con otros filtros o limpia la búsqueda.'
                : 'Registra la primera venta para empezar a medir los ingresos.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  Reiniciar filtros
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={openCreate}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Registrar Oportunidad
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="divide-y divide-line md:hidden">
              {sales.map((sale) => (
                <button
                  key={sale.id}
                  type="button"
                  onClick={() => navigate(`/negocio/venta/${sale.id}`)}
                  className="block w-full px-4 py-4 text-left transition hover:bg-elevated/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {sale.opportunity?.name ?? sale.saleNumber}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                        {sale.saleNumber}
                        {sale.opportunity ? ` · ${sale.client ? `${sale.client.firstName} ${sale.client.lastName}` : 'Sin cliente'}` : ''}
                      </p>
                    </div>
                    <SaleStatusBadge status={sale.status} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted">
                    <span className="truncate">
                      {sale.company?.name ?? 'Sin empresa'}
                    </span>
                    <span className="truncate text-right">
                      {sale.owner?.name ?? 'Sin responsable'}
                    </span>
                    <span className="truncate">{formatDate(sale.saleDate)}</span>
                    <span className="text-right font-semibold text-ink">
                      {formatMoney(sale.amount, sale.currency)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
            <div className="table-wrap hidden overflow-x-auto md:block">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Venta</th>
                    <th>Cliente / Empresa</th>
                    <th>Responsable</th>
                    <th>Fecha</th>
                    <th className="text-right">Importe</th>
                    <th>Estado</th>
                    <th className="w-12 text-right">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => {
                    const editable = canEditSale(
                      user?.role,
                      user?.id,
                      sale.ownerId,
                      sale.status,
                    );
                    const cancellable = canCancelSale(
                      user?.role,
                      user?.id,
                      sale.ownerId,
                      sale.status,
                    );
                    const confirmable =
                      sale.status === 'PENDING' && canConfirmSales(user?.role);
                    return (
                      <tr
                        key={sale.id}
                        onClick={() => navigate(`/negocio/venta/${sale.id}`)}
                        className="cursor-pointer hover:bg-elevated/50 transition-colors"
                      >
                        <td>
                          {sale.opportunity ? (
                            <div className="min-w-0 max-w-[220px]">
                              <span className="block truncate text-sm font-semibold text-brand-strong hover:underline dark:text-brand">
                                {sale.opportunity.name}
                              </span>
                              <span className="mt-0.5 block font-mono text-[11px] text-muted">
                                {sale.saleNumber}
                              </span>
                            </div>
                          ) : (
                            <span className="font-mono text-xs font-semibold text-brand-strong hover:underline dark:text-brand">
                              {sale.saleNumber}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="min-w-0 max-w-[230px]">
                            <p className="truncate font-medium text-ink">
                              {sale.client
                                ? `${sale.client.firstName} ${sale.client.lastName}`
                                : 'Sin cliente'}
                            </p>
                            <p className="truncate text-xs text-muted">
                              {sale.company?.name ?? 'Sin empresa'}
                            </p>
                          </div>
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-2 text-xs text-muted">
                            {sale.owner ? (
                              <Avatar name={sale.owner.name} size="xs" />
                            ) : null}
                            {sale.owner?.name ?? '—'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap text-xs text-muted">
                          {formatDate(sale.saleDate)}
                        </td>
                        <td className="whitespace-nowrap text-right font-medium text-ink">
                          {formatMoney(sale.amount, sale.currency)}
                        </td>
                        <td>
                          <SaleStatusBadge status={sale.status} />
                        </td>
                        <td className="text-right">
                          <Dropdown
                            trigger={({ toggle }) => (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e?.stopPropagation();
                                  toggle();
                                }}
                                className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-ink"
                                aria-label={`Acciones para la venta ${sale.saleNumber}`}
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            )}
                          >
                            {(close) => (
                              <>
                                <DropdownItem
                                  icon={<Eye className="h-4 w-4" />}
                                  onClick={(e) => {
                                    e?.stopPropagation();
                                    close();
                                    navigate(`/negocio/venta/${sale.id}`);
                                  }}
                                >
                                  Ver detalle
                                </DropdownItem>
                                {editable ? (
                                  <DropdownItem
                                    icon={<Pencil className="h-4 w-4" />}
                                    onClick={(e) => {
                                      e?.stopPropagation();
                                      close();
                                      navigate(`/negocio/venta/${sale.id}/editar`);
                                    }}
                                  >
                                    Editar
                                  </DropdownItem>
                                ) : null}
                                {confirmable || cancellable ? (
                                  <DropdownSeparator />
                                ) : null}
                                {confirmable ? (
                                  <DropdownItem
                                    icon={<CheckCircle2 className="h-4 w-4" />}
                                    onClick={(e) => {
                                      e?.stopPropagation();
                                      close();
                                      void onConfirm(sale);
                                    }}
                                  >
                                    Confirmar
                                  </DropdownItem>
                                ) : null}
                                {cancellable ? (
                                  <DropdownItem
                                    icon={<Ban className="h-4 w-4" />}
                                    danger
                                    onClick={(e) => {
                                      e?.stopPropagation();
                                      close();
                                      void onCancel(sale);
                                    }}
                                  >
                                    Cancelar
                                  </DropdownItem>
                                ) : null}
                              </>
                            )}
                          </Dropdown>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {meta ? <Pagination meta={meta} onPageChange={setPage} /> : null}
          </>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-2 px-1 text-[11px] text-muted">
        <Badge tone="neutral">Política</Badge>
        Las ventas no se eliminan: se cancelan para conservar el histórico. Una venta
        confirmada solo puede modificarla un administrador.
        {user?.role !== 'ADMIN' ? (
          <Link
            to="/settings?tab=security"
            className="font-medium text-brand-strong hover:underline dark:text-brand"
          >
            Gestionar mi cuenta
          </Link>
        ) : null}
      </div>
    </div>
  );
};
