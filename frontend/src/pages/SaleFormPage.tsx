import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Handshake, ArrowLeft, Plus, Ticket } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { InlineCompanyCreate } from '@/components/sales/InlineCompanyCreate';
import { InlineClientCreate } from '@/components/sales/InlineClientCreate';
import { useToast } from '@/providers/ToastProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  useClientOptions,
  useCompanyOptions,
  useUserOptions,
} from '@/hooks/queries';
import { salesApi, ticketsApi, unwrap } from '@/lib/endpoints';
import { ApiError } from '@/lib/api';
import { isAdmin } from '@/lib/permissions';
import { todayISO } from '@/lib/format';
import {
  emptyToNull,
  saleEditFormSchema,
  saleFormSchema,
  type SaleFormValues,
} from '@/lib/validation';
import type { Client, Company, Sale } from '@/types';
import { usePageTitle } from '@/hooks/usePageTitle';

const defaults = (
  sale?: Sale | null,
  ownerId?: string,
  companyId?: string,
  clientId?: string,
  opportunityId?: string,
): SaleFormValues => ({
  opportunityId: sale?.opportunityId ?? opportunityId ?? '',
  opportunityName: sale?.opportunity?.name ?? '',
  clientId: sale?.clientId ?? clientId ?? '',
  companyId: sale?.companyId ?? companyId ?? '',
  ownerId: sale?.ownerId ?? ownerId ?? '',
  saleDate: sale?.saleDate?.slice(0, 10) ?? todayISO(),
  amount: sale?.amount ?? '',
  currency: sale?.currency ?? 'GTQ',
  status: sale?.status ?? 'PENDING',
  notes: sale?.notes ?? '',
  createTicket: sale?.hasTicket ?? true,
  ticketAssigneeId: '',
});

export const SaleFormPage = () => {
  usePageTitle('Oportunidad');
  const { user } = useAuth();
  const { success } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const defaultCompanyId = searchParams.get('companyId') ?? undefined;
  const defaultClientId = searchParams.get('clientId') ?? undefined;
  const formId = useId().replace(/:/g, '');
  const [formError, setFormError] = useState<string | null>(null);
  const [loadedSale, setLoadedSale] = useState<Sale | null>(null);
  const [inlineCompanyOpen, setInlineCompanyOpen] = useState(false);
  const [inlineClientOpen, setInlineClientOpen] = useState(false);
  const saleId = id;
  const editing = Boolean(saleId);
  const admin = isAdmin(user?.role);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<SaleFormValues>({
    resolver: zodResolver(editing ? saleEditFormSchema : saleFormSchema),
    defaultValues: defaults(undefined, user?.id, defaultCompanyId, defaultClientId),
  });

  const companyId = watch('companyId');
  const opportunityId = watch('opportunityId');
  const createTicket = watch('createTicket');
  const selectedOpportunityId = opportunityId;

  const companies = useCompanyOptions('', true);
  const clients = useClientOptions({ companyId: companyId || undefined }, true);
  const users = useUserOptions(admin);
  const ticketAssignees = useQuery({
    queryKey: ['tickets', 'assignees'],
    queryFn: async () => unwrap(await ticketsApi.assignees()),
    enabled: !editing,
    staleTime: 60_000,
  });

  useEffect(() => {
    setInlineCompanyOpen(false);
    setInlineClientOpen(false);
    if (saleId) {
      void salesApi.get(saleId).then((response) => {
        const sale = unwrap(response);
        setLoadedSale(sale);
        reset(
          defaults(
            sale,
            user?.id,
            sale.companyId ?? undefined,
            sale.clientId ?? undefined,
            sale.opportunityId ?? undefined,
          ),
        );
        setFormError(null);
      });
    } else {
      setLoadedSale(null);
      reset(defaults(undefined, user?.id, defaultCompanyId, defaultClientId));
      setFormError(null);
    }
  }, [saleId, user?.id, defaultCompanyId, defaultClientId, reset]);

  const mutation = useMutation({
    mutationFn: async (values: SaleFormValues) => {
      const common = {
        clientId: emptyToNull(values.clientId),
        companyId: emptyToNull(values.companyId),
        saleDate: values.saleDate,
        amount: values.amount.trim(),
        currency: values.currency.trim().toUpperCase(),
        status: values.status,
        notes: emptyToNull(values.notes),
      };

      if (editing && saleId) {
        return unwrap(await salesApi.update(saleId, common));
      }

      return unwrap(
        await salesApi.create({
          ...common,
          opportunityName: values.opportunityName.trim(),
          ownerId: values.ownerId || user?.id,
          createTicket: values.createTicket,
          ...(values.createTicket
            ? { ticketAssigneeId: values.ticketAssigneeId }
            : {}),
        }),
      );
    },
    onSuccess: (saved) => {
      success(
        editing ? 'Oportunidad actualizada' : 'Oportunidad registrada',
        `${saved.opportunity?.name ?? saved.saleNumber} se guardó correctamente.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
      void queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
      void queryClient.invalidateQueries({ queryKey: ['clients'] });
      navigate(`/negocio/venta/${saved.id}`);
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiError ? error.message : 'No se pudo guardar la oportunidad.',
      );
    },
  });

  const companyOptions = companies.data ?? [];
  const clientOptions = clients.data ?? [];
  const userOptions = users.data?.data ?? [];
  const assigneeOptions = ticketAssignees.data ?? [];
  const linkedOpportunity = editing ? (loadedSale?.opportunity ?? null) : null;
  const opportunityLocked = Boolean(editing && linkedOpportunity);
  const selectedCompany = companyOptions.find((company) => company.id === companyId);

  const onCompanyCreated = (company: Company) => {
    setValue('companyId', company.id, { shouldDirty: true, shouldValidate: true });
    setValue('clientId', '', { shouldDirty: true, shouldValidate: true });
    setInlineCompanyOpen(false);
  };

  const onClientCreated = (client: Client) => {
    if (client.companyId) {
      setValue('companyId', client.companyId, { shouldDirty: true, shouldValidate: true });
    }
    setValue('clientId', client.id, { shouldDirty: true, shouldValidate: true });
    setInlineClientOpen(false);
  };

  const syncedClientRef = useRef<string | null>(null);
  useEffect(() => {
    if (editing) {
      syncedClientRef.current = null;
      return;
    }
    const currentClientId = getValues('clientId');
    if (!currentClientId || syncedClientRef.current === currentClientId) return;
    if (!clientOptions.some((item) => item.id === currentClientId)) return;
    syncedClientRef.current = currentClientId;
    setValue('clientId', currentClientId);
  }, [clientOptions, editing, getValues, setValue]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] font-extrabold leading-[1.15] tracking-[-0.03em] text-ink sm:text-[30px]">
            {editing
              ? loadedSale?.opportunity?.name
                ? `Editar ${loadedSale.opportunity.name}`
                : loadedSale
                  ? `Editar oportunidad ${loadedSale.saleNumber}`
                  : 'Editar oportunidad'
              : 'Registrar oportunidad'}
          </h1>
          <p className="mt-1 text-[13px] leading-6 text-muted">
            {editing
              ? 'Actualiza los datos de la oportunidad. Las oportunidades confirmadas requieren permisos de administrador.'
              : 'Registra una oportunidad indicando el nombre de la oportunidad ganada, el cliente y el importe. Si la empresa o el cliente no existen, puedes crearlos aquí mismo.'}
          </p>
        </div>
      </div>

      <form
        id={formId}
        onSubmit={handleSubmit((values) => mutation.mutate(values))}
        className="space-y-4"
        noValidate
      >
        {formError ? (
          <Alert variant="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        ) : null}

        {!editing ? (
          <Field
            label="Oportunidad ganada"
            htmlFor="sale-opportunity-name"
            error={errors.opportunityName?.message}
            hint="Escribe el nombre de la oportunidad ganada; este nombre identificará la oportunidad."
            required
          >
            <Input
              id="sale-opportunity-name"
              type="text"
              maxLength={180}
              placeholder="Ej. Implementación CRM anual"
              invalid={Boolean(errors.opportunityName)}
              required
              {...register('opportunityName')}
            />
          </Field>
        ) : linkedOpportunity ? (
          <div className="rounded-xl border border-line bg-elevated/40 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Oportunidad vinculada
            </p>
            <p className="mt-1 text-sm font-medium text-ink">{linkedOpportunity.name}</p>
            <p className="mt-0.5 text-xs text-muted">
              Esta oportunidad no puede modificarse.
            </p>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Empresa" htmlFor="sale-company" error={errors.companyId?.message}>
            <Select
              id="sale-company"
              disabled={opportunityLocked}
              {...register('companyId', {
                onChange: () => setValue('clientId', ''),
              })}
            >
              <option value="">Sin empresa</option>
              {companyOptions.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </Select>
            {!opportunityLocked && !inlineCompanyOpen ? (
              <div className="mt-2">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setInlineClientOpen(false);
                    setInlineCompanyOpen(true);
                  }}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Crear empresa
                </Button>
              </div>
            ) : null}
          </Field>
          <Field
            label="Cliente"
            htmlFor="sale-client"
            error={errors.clientId?.message}
            hint={
              companyId
                ? 'Se muestran los clientes relacionados a la empresa seleccionada.'
                : 'Obligatorio para registrar la oportunidad.'
            }
            required={!editing}
          >
            <Select
              id="sale-client"
              disabled={opportunityLocked}
              {...register('clientId', {
                onChange: (event) => {
                  const selected = clientOptions.find(
                    (item) => item.id === event.target.value,
                  );
                  if (selected?.companyId) setValue('companyId', selected.companyId);
                },
              })}
            >
              <option value="">Selecciona un cliente</option>
              {clientOptions.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.firstName} {client.lastName}
                  {client.company ? ` · ${client.company.name}` : ''}
                </option>
              ))}
            </Select>
            {!opportunityLocked && !inlineClientOpen ? (
              <div className="mt-2">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setInlineCompanyOpen(false);
                    setInlineClientOpen(true);
                  }}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Crear cliente
                </Button>
              </div>
            ) : null}
          </Field>
          {inlineCompanyOpen ? (
            <div className="sm:col-span-2">
              <InlineCompanyCreate
                open={inlineCompanyOpen}
                onClose={() => setInlineCompanyOpen(false)}
                onCreated={onCompanyCreated}
              />
            </div>
          ) : null}
          {inlineClientOpen ? (
            <div className="sm:col-span-2">
              <InlineClientCreate
                open={inlineClientOpen}
                onClose={() => setInlineClientOpen(false)}
                onCreated={onClientCreated}
                companyId={companyId || undefined}
                companyName={selectedCompany?.name}
              />
            </div>
          ) : null}
          <Field label="Fecha de oportunidad" htmlFor="sale-date" error={errors.saleDate?.message} required>
            <Input
              id="sale-date"
              type="date"
              invalid={Boolean(errors.saleDate)}
              {...register('saleDate')}
            />
          </Field>
          <Field label="Importe" htmlFor="sale-amount" error={errors.amount?.message} required>
            <Input
              id="sale-amount"
              inputMode="decimal"
              placeholder="15000.00"
              invalid={Boolean(errors.amount)}
              {...register('amount')}
            />
          </Field>
          <Field label="Moneda" htmlFor="sale-currency" error={errors.currency?.message} required>
            <Select
              id="sale-currency"
              invalid={Boolean(errors.currency)}
              {...register('currency')}
            >
              <option value="GTQ">Quetzal (GTQ)</option>
              <option value="USD">Dólar estadounidense (USD)</option>
            </Select>
          </Field>
          {editing && admin ? (
            <Field
              label="Estado"
              htmlFor="sale-status"
              error={errors.status?.message}
              hint="Usa la acción de cancelación para anular una oportunidad."
            >
              <Select id="sale-status" {...register('status')}>
                <option value="PENDING">Pendiente</option>
                <option value="CONFIRMED">Confirmada</option>
              </Select>
            </Field>
          ) : (
            <input type="hidden" {...register('status')} />
          )}
          {admin && !editing ? (
            <Field
              label="Responsable"
              htmlFor="sale-owner"
              error={errors.ownerId?.message}
              hint="Los administradores pueden asignar la oportunidad a cualquier vendedor activo."
            >
              <Select
                id="sale-owner"
                disabled={opportunityLocked}
                {...register('ownerId')}
              >
                {userOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name} · {option.role === 'ADMIN' ? 'Administrador' : 'Vendedor'}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <input type="hidden" {...register('ownerId')} />
          )}
        </div>

        <Field label="Observaciones" htmlFor="sale-notes" error={errors.notes?.message}>
          <Textarea
            id="sale-notes"
            rows={3}
            placeholder="Condiciones de pago, referencia de factura…"
            {...register('notes')}
          />
        </Field>

        <div className="space-y-4 rounded-xl border border-line bg-elevated/20 p-4">
          <div className="flex items-start gap-3">
            <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <div>
              <p className="text-sm font-semibold text-ink">Ticket</p>
              <p className="mt-0.5 text-xs text-muted">
                {editing
                  ? 'El ticket se genera al crear la oportunidad. Puedes agregar más tickets desde el detalle de la oportunidad.'
                  : 'Elige si esta oportunidad debe generar un ticket. Si lo creas, debes asignarlo a una persona.'}
              </p>
            </div>
          </div>

          {!editing ? (
            <>
              <Checkbox
                label="Crear ticket para esta oportunidad"
                hint="Si lo desactivas, la oportunidad se guarda sin ticket."
                {...register('createTicket')}
              />
              {createTicket ? (
                <Field
                  label="Responsable del ticket"
                  htmlFor="sale-ticket-assignee"
                  error={errors.ticketAssigneeId?.message}
                  hint="Obligatorio: la persona que dará seguimiento al ticket."
                  required
                >
                  <Select
                    id="sale-ticket-assignee"
                    invalid={Boolean(errors.ticketAssigneeId)}
                    {...register('ticketAssigneeId')}
                  >
                    <option value="">Selecciona un responsable</option>
                    {assigneeOptions.map((assignee) => (
                      <option key={assignee.id} value={assignee.id}>
                        {assignee.name}
                        {assignee.email ? ` · ${assignee.email}` : ''}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
            </>
          ) : loadedSale?.ticketNumber ? (
            <p className="text-xs text-muted">
              Ticket actual: <span className="font-mono font-medium text-ink">{loadedSale.ticketNumber}</span>
            </p>
          ) : (
            <p className="text-xs text-muted">Esta oportunidad no tiene ticket.</p>
          )}
        </div>

      <div className="flex items-center gap-2 pt-4 border-t border-line">
        <Button
          variant="secondary"
          onClick={() => navigate(-1)}
          disabled={mutation.isPending || isSubmitting}
        >
          <ArrowLeft className="h-4 w-4" /> Volver
        </Button>
        <Button
          type="submit"
          form={formId}
          loading={mutation.isPending || isSubmitting}
          leftIcon={<Handshake className="h-4 w-4" />}
        >
          {editing ? 'Guardar cambios' : 'Registrar oportunidad'}
        </Button>
      </div>
      </form>
    </div>
  );
};
