import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

interface FilterBarProps {
  search?: ReactNode;
  onReset?: () => void;
  count?: ReactNode;
  children: ReactNode;
  className?: string;
  columnsClassName?: string;
}

export const FilterBar = ({
  search,
  onReset,
  count,
  children,
  className,
  columnsClassName,
}: FilterBarProps) => (
  <div className={cn('space-y-4 p-4', className)}>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      {search ? <div className="w-full sm:flex-1">{search}</div> : null}
      <div
        className={cn(
          'flex items-center gap-3',
          search ? 'justify-between sm:justify-end' : 'ml-auto',
        )}
      >
        {onReset ? (
          <Button variant="ghost" size="sm" onClick={onReset}>
            Limpiar filtros
          </Button>
        ) : null}
        {count ? (
          <span className="whitespace-nowrap text-xs text-muted">{count}</span>
        ) : null}
      </div>
    </div>
    <div
      className={cn(
        'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
        columnsClassName,
      )}
    >
      {children}
    </div>
  </div>
);

interface FilterFieldProps {
  label: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}

export const FilterField = ({
  label,
  htmlFor,
  children,
  className,
}: FilterFieldProps) => (
  <div className={cn('min-w-0', className)}>
    <label
      htmlFor={htmlFor}
      className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted"
    >
      {label}
    </label>
    {children}
  </div>
);
