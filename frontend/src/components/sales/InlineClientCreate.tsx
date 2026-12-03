import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserRoundPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { useToast } from '@/providers/ToastProvider';
import { clientsApi, unwrap } from '@/lib/endpoints';
import { ApiError } from '@/lib/api';
import { clientFormSchema, emptyToNull, type ClientFormValues } from '@/lib/validation';
import type { Client } from '@/types';

const defaults = (companyId?: string): ClientFormValues => ({
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  jobTitle: '',
  companyId: companyId ?? '',
  status: 'ACTIVE',
  notes: '',
});

export const InlineClientCreate = ({
  open,
  onClose,
  onCreated,
  companyId,
  companyName,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (client: Client) => void;
  companyId?: string;
  companyName?: string;
}) => {
  const { success } = useToast();
  const queryClient = useQueryClient();
  const id = useId().replace(/:/g, '');
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ClientFormValues>({
    resolver: zodResolver(clientFormSchema),
    defaultValues: defaults(companyId),
  });

  useEffect(() => {
    if (open) {
      reset(defaults(companyId));
      setFormError(null);
    }
  }, [open, reset]);

  useEffect(() => {
    if (open) setValue('companyId', companyId ?? '');
  }, [companyId, open, setValue]);

  const mutation = useMutation({
    mutationFn: async (values: ClientFormValues) => {
      const payload = {
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim().toLowerCase(),
        phone: emptyToNull(values.phone),
        jobTitle: emptyToNull(values.jobTitle),
        companyId: emptyToNull(values.companyId),
        status: values.status,
        notes: emptyToNull(values.notes),
      };
      return unwrap(await clientsApi.create(payload));
    },
    onSuccess: async (saved) => {
      success(
        'Cliente creado',
        `${saved.firstName} ${saved.lastName} se guardó correctamente.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['clients'] });
      await queryClient.invalidateQueries({ queryKey: ['companies'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onCreated(saved);
      onClose();
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiError ? error.message : 'No se pudo guardar el cliente.',
      );
    },
  });

  if (!open) return null;

  const submit = handleSubmit((values) => mutation.mutate(values));

  return (
    <div
      className="mt-2 rounded-xl border border-line bg-elevated/30 p-3"
      onKeyDown={(event) => {
        const target = event.target as HTMLElement;
        if (
          event.key === 'Enter' &&
          target.tagName !== 'BUTTON' &&
          target.tagName !== 'TEXTAREA'
        ) {
          event.preventDefault();
          void submit();
        }
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink">Nuevo cliente</p>
          <p className="mt-0.5 text-[11px] text-muted">
            Se asociará a {companyName ?? 'sin empresa'}.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={mutation.isPending}
          className="focus-ring rounded-md p-1 text-muted hover:bg-elevated hover:text-ink"
          aria-label="Cerrar creación de cliente"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {formError ? (
        <Alert variant="error" className="mb-3" onClose={() => setFormError(null)}>
          {formError}
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre" htmlFor={`${id}-first-name`} error={errors.firstName?.message} required>
          <Input
            id={`${id}-first-name`}
            placeholder="María"
            invalid={Boolean(errors.firstName)}
            autoFocus
            {...register('firstName')}
          />
        </Field>
        <Field label="Apellido" htmlFor={`${id}-last-name`} error={errors.lastName?.message} required>
          <Input
            id={`${id}-last-name`}
            placeholder="Gómez"
            invalid={Boolean(errors.lastName)}
            {...register('lastName')}
          />
        </Field>
        <Field
          label="Correo electrónico"
          htmlFor={`${id}-email`}
          error={errors.email?.message}
          required
          className="sm:col-span-2"
        >
          <Input
            id={`${id}-email`}
            type="email"
            placeholder="maria@empresa.com"
            invalid={Boolean(errors.email)}
            {...register('email')}
          />
        </Field>
      </div>
      <p className="mt-2 text-[11px] text-muted">
        Podrás completar teléfono, cargo y demás datos desde Clientes.
      </p>

      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={mutation.isPending}>
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={submit}
          loading={mutation.isPending || isSubmitting}
          leftIcon={<UserRoundPlus className="h-4 w-4" />}
        >
          Crear cliente
        </Button>
      </div>
    </div>
  );
};
