import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock3,
  Eye,
  MoreHorizontal,
  Ticket,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { useConfirm } from '@/providers/ConfirmProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  useClientOptions,
  useCompanyOptions,
  useUserOptions,
} from '@/hooks/queries';
import { ticketsApi } from '@/lib/endpoints';
import { ApiError } from '@/lib/api';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';

import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SearchInput } from '@/components/ui/SearchInput';
import { Input, Select } from '@/components/ui/Input';
import { FilterBar, FilterField } from '@/components/ui/FilterBar';
import { Pagination } from '@/components/ui/Pagination';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown';
import type { Ticket as TicketRecord, TicketStage } from '@/types';

const STAGE_LABELS: Record<TicketStage, string> = {
  IN_PROGRESS: 'Progreso',
  ACCEPTED: 'Aceptada',
  REJECTED: 'Rechazada',
};

const STAGE_TONES: Record<TicketStage, BadgeTone> = {
  IN_PROGRESS: 'info',
  ACCEPTED: 'success',
  REJECTED: 'danger',
};

const TicketStageBadge = ({ stage }: { stage: TicketStage | null }) => (
  <Badge tone={stage ? STAGE_TONES[stage] : 'neutral'} dot>
    {stage ? STAGE_LABELS[stage] : 'Sin etapa'}
  </Badge>
);

export const TicketsPage = () => {
  usePageTitle('Tickets');
  const { user } = useAuth();
  const { confirm } = useConfirm();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const companies = useCompanyOptions('', true);
  const clients = useClientOptions({}, true);
  const users = useUserOptions(user?.role === 'ADMIN');

  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [clientId, setClientId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search, 300);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, stage, companyId, clientId, ownerId, dateFrom, dateTo]);

  const query = useQuery({
    queryKey: [
      'sales',
      'tickets',
      {
        page,
        search: debouncedSearch,
        stage,
        companyId,
        clientId,
        ownerId,
        dateFrom,
        dateTo,
      },
    ],
    queryFn: () =>
      ticketsApi.list({
        page,
        pageSize: 15,
        search: debouncedSearch || undefined,
        stage: stage || undefined,
        companyId: companyId || undefined,
        clientId: clientId || undefined,
        ownerId: ownerId || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sortBy: 'ticketNumber',
        sortOrder: 'desc',
      }),
  });

  const deleteTicket = useMutation({
    mutationFn: (ticket: TicketRecord) => ticketsApi.remove(ticket.id),
    onSuccess: () => {
      success('Ticket eliminado', 'El ticket se eliminó correctamente.');
      void queryClient.invalidateQueries({ queryKey: ['sales', 'tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
    },
    onError: (error) => {
      toastError(
        'No se pudo eliminar el ticket',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const canManageTicket = (ticket: TicketRecord) =>
    user?.role === 'ADMIN' ||
    user?.role === 'GERENTE' ||
    user?.role === 'OPERACIONES' ||
    ticket.sale?.owner?.id === user?.id;

  const onDeleteTicket = async (ticket: TicketRecord) => {
    const accepted = await confirm({
      title: `Eliminar el ticket ${ticket.ticketNumber}`,
      description:
        'El ticket se eliminará. Sus comentarios y archivos se conservarán en el historial de la venta. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar ticket',
      cancelLabel: 'Volver',
      variant: 'danger',
    });
    if (accepted) deleteTicket.mutate(ticket);
  };

  const clearFilters = () => {
    setSearch('');
    setStage('');
    setCompanyId('');
    setClientId('');
    setOwnerId('');
    setDateFrom('');
    setDateTo('');
  };

  const tickets = query.data?.data ?? [];
  const meta = query.data?.meta;
  const hasFilters = Boolean(
    debouncedSearch ||
      stage ||
      companyId ||
      clientId ||
      ownerId ||
      dateFrom ||
      dateTo,
  );

  const openTicket = (ticket: TicketRecord) => navigate(`/tickets/${ticket.id}`);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tickets"
        description="Consulta todos los tickets de tus ventas, filtra por número, cliente, empresa o etapa y da seguimiento a cada caso. Una venta puede tener varios tickets."
        actions={
          <Button
            variant="secondary"
            onClick={() => navigate('/negocio?view=sales')}
            leftIcon={<Wallet className="h-4 w-4" />}
          >
            Ir a ventas
          </Button>
        }
      />

      <Card>
        <FilterBar
          className="border-b border-line"
          search={
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar por No. ticket, cliente, empresa o venta…"
            />
          }
          onReset={clearFilters}
          count={meta ? `${formatNumber(meta.total)} tickets` : undefined}
        >
          <FilterField label="Estado" htmlFor="tickets-filter-stage">
            <Select
              id="tickets-filter-stage"
              aria-label="Filtrar por estado del ticket"
              value={stage}
              onChange={(event) => setStage(event.target.value)}
              className="w-full"
            >
              <option value="">Todos los estados</option>
              <option value="IN_PROGRESS">Progreso</option>
              <option value="ACCEPTED">Aceptada</option>
              <option value="REJECTED">Rechazada</option>
            </Select>
          </FilterField>
          <FilterField label="Empresa" htmlFor="tickets-filter-company">
            <Select
              id="tickets-filter-company"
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
          </FilterField>
          <FilterField label="Cliente" htmlFor="tickets-filter-client">
            <Select
              id="tickets-filter-client"
              aria-label="Filtrar por cliente"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              className="w-full"
            >
              <option value="">Todos los clientes</option>
              {clients.data?.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.firstName} {client.lastName}
                </option>
              ))}
            </Select>
          </FilterField>
          {user?.role === 'ADMIN' ? (
            <FilterField label="Responsable" htmlFor="tickets-filter-owner">
              <Select
                id="tickets-filter-owner"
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
            </FilterField>
          ) : null}
          <FilterField label="Desde" htmlFor="tickets-filter-from">
            <Input
              id="tickets-filter-from"
              type="date"
              aria-label="Ventas desde"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="w-full"
            />
          </FilterField>
          <FilterField label="Hasta" htmlFor="tickets-filter-to">
            <Input
              id="tickets-filter-to"
              type="date"
              aria-label="Ventas hasta"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="w-full"
            />
          </FilterField>
        </FilterBar>

        {query.isLoading ? (
          <TableSkeleton rows={8} columns={6} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : tickets.length === 0 ? (
          <EmptyState
            icon={Ticket}
            title={hasFilters ? 'No encontramos tickets' : 'Aún no hay tickets'}
            description={
              hasFilters
                ? 'Prueba con otros filtros o limpia la búsqueda.'
                : 'Los tickets aparecen aquí al registrar una venta. Puedes crear tickets adicionales desde el detalle de cada ticket.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  Limpiar filtros
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => navigate('/negocio?view=sales')}
                  leftIcon={<Wallet className="h-4 w-4" />}
                >
                  Ir a ventas
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>No. Ticket</th>
                    <th>Cliente / Empresa</th>
                    <th>Responsable</th>
                    <th>Estado</th>
                    <th>Fecha</th>
                    <th className="text-right">Importe</th>
                    <th className="w-12 text-right">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((ticket: TicketRecord) => (
                    <tr
                      key={ticket.id}
                      onClick={() => openTicket(ticket)}
                      className="cursor-pointer transition-colors hover:bg-elevated/50"
                    >
                      <td>
                        <div className="min-w-0 max-w-[220px]">
                          <span className="block truncate text-sm font-semibold text-brand-strong hover:underline dark:text-brand">
                            {ticket.ticketNumber}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted">
                            {ticket.sale?.opportunity?.name ?? ticket.sale?.saleNumber ?? '—'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="min-w-0 max-w-[230px]">
                          <p className="truncate font-medium text-ink">
                            {ticket.sale?.client ? (
                              <Link
                                to={`/clients/${ticket.sale.client.id}`}
                                onClick={(event) => event.stopPropagation()}
                                className="hover:text-brand-strong hover:underline dark:hover:text-brand"
                              >
                                {ticket.sale.client.firstName} {ticket.sale.client.lastName}
                              </Link>
                            ) : (
                              'Sin cliente'
                            )}
                          </p>
                          <p className="truncate text-xs text-muted">
                            {ticket.sale?.company ? (
                              <Link
                                to={`/companies/${ticket.sale.company.id}`}
                                onClick={(event) => event.stopPropagation()}
                                className="hover:text-brand-strong hover:underline dark:hover:text-brand"
                              >
                                {ticket.sale.company.name}
                              </Link>
                            ) : (
                              'Sin empresa'
                            )}
                          </p>
                        </div>
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-2 text-xs text-muted">
                          {ticket.assignee || ticket.sale?.owner ? (
                            <Avatar
                              name={(ticket.assignee ?? ticket.sale?.owner)!.name}
                              src={(ticket.assignee ?? ticket.sale?.owner)?.avatarUrl}
                              size="xs"
                            />
                          ) : null}
                          {ticket.assignee?.name ?? ticket.sale?.owner?.name ?? '—'}
                        </span>
                      </td>
                      <td>
                        <TicketStageBadge stage={ticket.stage} />
                      </td>
                      <td className="whitespace-nowrap text-xs text-muted">
                        {ticket.sale?.saleDate ? formatDate(ticket.sale.saleDate) : '—'}
                      </td>
                      <td className="whitespace-nowrap text-right font-medium text-ink">
                        {ticket.sale
                          ? formatMoney(ticket.sale.amount, ticket.sale.currency)
                          : '—'}
                      </td>
                      <td className="text-right">
                        <Dropdown
                          trigger={({ toggle }) => (
                            <button
                              type="button"
                              onClick={(event) => {
                                event?.stopPropagation();
                                toggle();
                              }}
                              className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-ink"
                              aria-label={`Acciones para el ticket ${ticket.ticketNumber}`}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                          )}
                        >
                          {(close) => (
                            <>
                              <DropdownItem
                                icon={<Eye className="h-4 w-4" />}
                                onClick={(event) => {
                                  event?.stopPropagation();
                                  close();
                                  openTicket(ticket);
                                }}
                              >
                                Ver ticket
                              </DropdownItem>
                              <DropdownItem
                                icon={<Wallet className="h-4 w-4" />}
                                onClick={(event) => {
                                  event?.stopPropagation();
                                  close();
                                  navigate(`/negocio/venta/${ticket.saleId}`);
                                }}
                              >
                                Ver venta
                              </DropdownItem>
                              <DropdownSeparator />
                              <DropdownItem
                                icon={<Clock3 className="h-4 w-4" />}
                                onClick={(event) => {
                                  event?.stopPropagation();
                                  close();
                                  setStage('IN_PROGRESS');
                                }}
                              >
                                Filtrar en progreso
                              </DropdownItem>
                              <DropdownItem
                                icon={<CheckCircle2 className="h-4 w-4" />}
                                onClick={(event) => {
                                  event?.stopPropagation();
                                  close();
                                  setStage('ACCEPTED');
                                }}
                              >
                                Filtrar aceptadas
                              </DropdownItem>
                              <DropdownItem
                                icon={<XCircle className="h-4 w-4" />}
                                onClick={(event) => {
                                  event?.stopPropagation();
                                  close();
                                  setStage('REJECTED');
                                }}
                              >
                                Filtrar rechazadas
                              </DropdownItem>
                              {canManageTicket(ticket) ? (
                                <>
                                  <DropdownSeparator />
                                  <DropdownItem
                                    danger
                                    disabled={deleteTicket.isPending}
                                    icon={<Trash2 className="h-4 w-4" />}
                                    onClick={(event) => {
                                      event?.stopPropagation();
                                      close();
                                      void onDeleteTicket(ticket);
                                    }}
                                  >
                                    Eliminar ticket
                                  </DropdownItem>
                                </>
                              ) : null}
                            </>
                          )}
                        </Dropdown>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {meta ? <Pagination meta={meta} onPageChange={setPage} /> : null}
          </>
        )}
      </Card>
    </div>
  );
};
