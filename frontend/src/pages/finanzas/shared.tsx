import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { formatDate, formatMoney, formatPercent, todayISO } from '@/lib/format';

export const money = (value: unknown) => formatMoney(Number(value ?? 0), 'GTQ');
export const pct = (value: unknown) => formatPercent(Number(value ?? 0));
export const dateOnly = (value: unknown) => {
  if (!value) return '—';
  const str = String(value);
  return formatDate(str.slice(0, 10));
};
export const inputDate = (value: unknown) =>
  value ? String(value).slice(0, 10) : todayISO();

export const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendiente',
  PARTIAL: 'Parcial',
  PAID: 'Pagada',
  OVERDUE: 'Vencida',
  VOID: 'Anulada',
};

export const statusTone = (status: string) => {
  switch (status) {
    case 'PAID':
      return 'success' as const;
    case 'PARTIAL':
      return 'info' as const;
    case 'OVERDUE':
      return 'danger' as const;
    case 'VOID':
      return 'neutral' as const;
    default:
      return 'warning' as const;
  }
};

export const StatusBadge = ({ status, paidLabel }: { status: string; paidLabel?: string }) => (
  <Badge tone={statusTone(status)} dot>
    {status === 'PAID' && paidLabel ? paidLabel : STATUS_LABELS[status] ?? status}
  </Badge>
);

export const Field = ({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) => (
  <label className={`block ${className}`}>
    <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
    {children}
  </label>
);

export const TableWrap = ({ children }: { children: ReactNode }) => (
  <div className="scrollbar-thin overflow-x-auto">
    <table className="w-full min-w-[720px] text-left text-[13px]">{children}</table>
  </div>
);

export const Th = ({ children, className = '' }: { children?: ReactNode; className?: string }) => (
  <th
    className={`whitespace-nowrap border-b border-line px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted ${className}`}
  >
    {children}
  </th>
);

export const Td = ({ children, className = '' }: { children?: ReactNode; className?: string }) => (
  <td className={`border-b border-line/60 px-4 py-2.5 align-middle text-ink ${className}`}>
    {children}
  </td>
);

export const ErrorBanner = ({ message }: { message?: string | null }) =>
  message ? (
    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-700 dark:text-rose-300">
      {message}
    </div>
  ) : null;

export const FormModal = ({
  open,
  onClose,
  title,
  children,
  onSubmit,
  submitting,
  submitLabel = 'Guardar',
  error,
  size = 'lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  onSubmit: () => void;
  submitting?: boolean;
  submitLabel?: string;
  error?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) => (
  <Modal
    open={open}
      onClose={onClose}
      title={title}
      size={size}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" form="finance-form" loading={submitting}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        id="finance-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <ErrorBanner message={error} />
        {children}
      </form>
    </Modal>
);
