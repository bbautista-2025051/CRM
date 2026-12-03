import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ticket as TicketIcon } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Select } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { useToast } from '@/providers/ToastProvider';
import { ticketsApi, unwrap } from '@/lib/endpoints';
import { ApiError } from '@/lib/api';
import type { Ticket } from '@/types';

export const NewTicketModal = ({
  open,
  onClose,
  saleId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  saleId: string;
  onCreated?: (ticket: Ticket) => void;
}) => {
  const { success } = useToast();
  const queryClient = useQueryClient();
  const [assigneeId, setAssigneeId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const assignees = useQuery({
    queryKey: ['tickets', 'assignees'],
    queryFn: async () => unwrap(await ticketsApi.assignees()),
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (open) {
      setAssigneeId('');
      setFormError(null);
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: async () => unwrap(await ticketsApi.create(saleId, assigneeId)),
    onSuccess: (ticket) => {
      success('Ticket creado', `${ticket.ticketNumber} listo para dar seguimiento.`);
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
      onCreated?.(ticket);
      onClose();
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiError ? error.message : 'No se pudo crear el ticket.',
      );
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuevo ticket"
      description="Asigna el ticket a una persona responsable."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancelar
          </Button>
          <Button
            onClick={() => mutation.mutate()}
            loading={mutation.isPending}
            disabled={!assigneeId}
            leftIcon={<TicketIcon className="h-4 w-4" />}
          >
            Crear ticket
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {formError ? (
          <Alert variant="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        ) : null}

        <Field
          label="Responsable del ticket"
          htmlFor="new-ticket-assignee"
          hint="Obligatorio: la persona que dará seguimiento al ticket."
          required
        >
          <Select
            id="new-ticket-assignee"
            value={assigneeId}
            onChange={(event) => setAssigneeId(event.target.value)}
            disabled={assignees.isLoading}
          >
            <option value="">
              {assignees.isLoading ? 'Cargando integrantes…' : 'Selecciona un responsable'}
            </option>
            {(assignees.data ?? []).map((assignee) => (
              <option key={assignee.id} value={assignee.id}>
                {assignee.name}
                {assignee.email ? ` · ${assignee.email}` : ''}
              </option>
            ))}
          </Select>
        </Field>

        {assignees.isError ? (
          <Alert variant="error">
            No se pudo cargar la lista de integrantes. Cierra y vuelve a intentarlo.
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
};
