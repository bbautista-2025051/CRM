import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { useToast } from '@/providers/ToastProvider';
import { companiesApi, unwrap } from '@/lib/endpoints';
import { ApiError } from '@/lib/api';
import {
  companyFormSchema,
  emptyToNull,
  type CompanyFormValues,
} from '@/lib/validation';
import type { Company } from '@/types';

const defaults = (): CompanyFormValues => ({
  name: '',
  legalName: '',
  taxId: '',
  sector: '',
  email: '',
  phone: '',
  address: '',
  website: '',
  status: 'ACTIVE',
  notes: '',
});

export const InlineCompanyCreate = ({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (company: Company) => void;
}) => {
  const { success } = useToast();
  const queryClient = useQueryClient();
  const id = useId().replace(/:/g, '');
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CompanyFormValues>({
    resolver: zodResolver(companyFormSchema),
    defaultValues: defaults(),
  });

  useEffect(() => {
    if (open) {
      reset(defaults());
      setFormError(null);
    }
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: async (values: CompanyFormValues) => {
      const payload = {
        name: values.name.trim(),
        legalName: emptyToNull(values.legalName),
        taxId: emptyToNull(values.taxId),
        sector: emptyToNull(values.sector),
        email: emptyToNull(values.email),
        phone: emptyToNull(values.phone),
        address: emptyToNull(values.address),
        website: emptyToNull(values.website),
        status: values.status,
        notes: emptyToNull(values.notes),
      };
      return unwrap(await companiesApi.create(payload));
    },
    onSuccess: async (saved) => {
      success('Empresa creada', `${saved.name} se guardó correctamente.`);
      await queryClient.invalidateQueries({ queryKey: ['companies'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onCreated(saved);
      onClose();
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiError ? error.message : 'No se pudo guardar la empresa.',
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
        <p className="text-xs font-semibold text-ink">Nueva empresa</p>
        <button
          type="button"
          onClick={onClose}
          disabled={mutation.isPending}
          className="focus-ring rounded-md p-1 text-muted hover:bg-elevated hover:text-ink"
          aria-label="Cerrar creación de empresa"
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
        <Field
          label="Nombre comercial"
          htmlFor={`${id}-name`}
          error={errors.name?.message}
          required
          className="sm:col-span-2"
        >
          <Input
            id={`${id}-name`}
            placeholder="Acme S.A.S."
            invalid={Boolean(errors.name)}
            autoFocus
            {...register('name')}
          />
        </Field>
        <Field label="Correo de contacto" htmlFor={`${id}-email`} error={errors.email?.message}>
          <Input
            id={`${id}-email`}
            type="email"
            placeholder="contacto@acme.com"
            {...register('email')}
          />
        </Field>
        <Field label="Teléfono" htmlFor={`${id}-phone`} error={errors.phone?.message}>
          <Input id={`${id}-phone`} placeholder="+502 0000 0000" {...register('phone')} />
        </Field>
      </div>
      <p className="mt-2 text-[11px] text-muted">
        Podrás completar NIT, sector, dirección y demás datos desde Empresas.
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
          leftIcon={<Building2 className="h-4 w-4" />}
        >
          Crear empresa
        </Button>
      </div>
    </div>
  );
};
