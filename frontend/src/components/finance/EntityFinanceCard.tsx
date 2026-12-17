import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { financeApi, unwrap } from '@/lib/endpoints';
import { formatMoney } from '@/lib/format';
import { useAuth } from '@/providers/AuthProvider';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';

type Props = { clientId?: string; companyId?: string };

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className="flex items-center justify-between text-xs">
    <span className="text-muted">{label}</span>
    <span className={strong ? 'font-semibold text-ink' : 'font-medium text-ink'}>{value}</span>
  </div>
);

export const EntityFinanceCard = ({ clientId, companyId }: Props) => {
  const { user } = useAuth();
  const canRead =
    user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'OPERACIONES';

  const params = clientId ? { clientId } : { companyId: companyId as string };
  const query = useQuery({
    queryKey: ['finance', 'party', params],
    queryFn: async () => unwrap(await financeApi.party(params)),
    enabled: canRead && Boolean(clientId || companyId),
    retry: false,
  });
  const data = query.data;

  if (!canRead) return null;

  return (
    <Card>
      <CardHeader
        title="Resumen financiero"
        description="Facturación, cobros y saldo pendiente"
        action={
          <Link
            to="/finanzas/facturacion"
            className="text-xs font-semibold text-brand-strong hover:underline dark:text-brand"
          >
            Ver en Finanzas
          </Link>
        }
      />
      <CardBody className="space-y-3">
        {query.isLoading ? (
          <p className="text-xs text-muted">Cargando…</p>
        ) : query.isError || !data ? (
          <p className="text-xs text-muted">No se pudo cargar el resumen financiero.</p>
        ) : (
          <>
            <Row label="Contratado" value={formatMoney(data.contracted, 'GTQ')} />
            <Row label="Facturado" value={formatMoney(data.invoiced, 'GTQ')} />
            <Row label="Cobrado" value={formatMoney(data.collected, 'GTQ')} />
            <Row label="Saldo pendiente" value={formatMoney(data.pending, 'GTQ')} strong />
            <div className="flex gap-3 border-t border-line pt-3 text-[11px] text-muted">
              <span>{data.invoiceCount} factura(s)</span>
              <span>{data.projectCount} proyecto(s)</span>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
};
