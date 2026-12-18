import { Router } from 'express';
import { csrfProtection } from '../../middlewares/csrf';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { idParamSchema } from '../../utils/zod';
import * as controller from './finance.controller';
import {
  dateRangeQuerySchema,
  expenseBodySchema,
  expenseListQuerySchema,
  expenseUpdateSchema,
  invoiceBodySchema,
  invoiceListQuerySchema,
  invoiceUpdateSchema,
  payableBodySchema,
  payableListQuerySchema,
  payableUpdateSchema,
  partyQuerySchema,
  paymentBodySchema,
  projectCostBodySchema,
  projectCostUpdateSchema,
  projectFinanceQuerySchema,
  reportQuerySchema,
  taxBodySchema,
  taxListQuerySchema,
  taxUpdateSchema,
} from './finance.schemas';

export const financeRouter = Router();

financeRouter.use(requireAuth);

const canRead = requireRole('ADMIN', 'GERENTE', 'OPERACIONES');
const canWrite = requireRole('ADMIN', 'GERENTE');

// Dashboard / rentabilidad
financeRouter.get(
  '/dashboard',
  canRead,
  validate({ query: dateRangeQuerySchema }),
  controller.dashboard,
);
financeRouter.get(
  '/party',
  canRead,
  validate({ query: partyQuerySchema }),
  controller.partyFinance,
);
financeRouter.get(
  '/profitability',
  canRead,
  validate({ query: dateRangeQuerySchema }),
  controller.profitability,
);
financeRouter.get('/accounts', canRead, controller.listAccountingAccounts);
financeRouter.get(
  '/reports',
  canRead,
  validate({ query: reportQuerySchema }),
  controller.reports,
);

// Facturas / CxC
financeRouter.get(
  '/invoices',
  canRead,
  validate({ query: invoiceListQuerySchema }),
  controller.listInvoices,
);
financeRouter.get(
  '/receivables',
  canRead,
  validate({ query: invoiceListQuerySchema }),
  controller.listReceivables,
);
financeRouter.post(
  '/invoices',
  canWrite,
  csrfProtection,
  validate({ body: invoiceBodySchema }),
  controller.createInvoice,
);
financeRouter.get(
  '/invoices/:id',
  canRead,
  validate({ params: idParamSchema }),
  controller.getInvoice,
);
financeRouter.patch(
  '/invoices/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema, body: invoiceUpdateSchema }),
  controller.updateInvoice,
);
financeRouter.delete(
  '/invoices/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema }),
  controller.voidInvoice,
);
financeRouter.post(
  '/invoices/:id/payments',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema, body: paymentBodySchema }),
  controller.addInvoicePayment,
);

// Cuentas por pagar
financeRouter.get(
  '/payables',
  canRead,
  validate({ query: payableListQuerySchema }),
  controller.listPayables,
);
financeRouter.post(
  '/payables',
  canWrite,
  csrfProtection,
  validate({ body: payableBodySchema }),
  controller.createPayable,
);
financeRouter.get(
  '/payables/:id',
  canRead,
  validate({ params: idParamSchema }),
  controller.getPayable,
);
financeRouter.patch(
  '/payables/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema, body: payableUpdateSchema }),
  controller.updatePayable,
);
financeRouter.delete(
  '/payables/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema }),
  controller.voidPayable,
);
financeRouter.post(
  '/payables/:id/payments',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema, body: paymentBodySchema }),
  controller.addPayablePayment,
);

// Finanzas de proyectos y costos directos
financeRouter.get(
  '/projects',
  canRead,
  validate({ query: projectFinanceQuerySchema }),
  controller.listProjectsFinance,
);
financeRouter.get(
  '/projects/:id',
  canRead,
  validate({ params: idParamSchema, query: projectFinanceQuerySchema }),
  controller.getProjectFinance,
);
financeRouter.post(
  '/projects/:id/costs',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema, body: projectCostBodySchema }),
  controller.addProjectCost,
);
financeRouter.patch(
  '/project-costs/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema, body: projectCostUpdateSchema }),
  controller.updateProjectCost,
);
financeRouter.delete(
  '/project-costs/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema }),
  controller.deleteProjectCost,
);

// Gastos operativos / administrativos
financeRouter.get(
  '/expenses',
  canRead,
  validate({ query: expenseListQuerySchema }),
  controller.listExpenses,
);
financeRouter.post(
  '/expenses',
  canWrite,
  csrfProtection,
  validate({ body: expenseBodySchema }),
  controller.createExpense,
);
financeRouter.patch(
  '/expenses/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema, body: expenseUpdateSchema }),
  controller.updateExpense,
);
financeRouter.delete(
  '/expenses/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema }),
  controller.deleteExpense,
);

// Impuestos
financeRouter.get(
  '/taxes',
  canRead,
  validate({ query: taxListQuerySchema }),
  controller.listTaxes,
);
financeRouter.post(
  '/taxes',
  canWrite,
  csrfProtection,
  validate({ body: taxBodySchema }),
  controller.createTax,
);
financeRouter.patch(
  '/taxes/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema, body: taxUpdateSchema }),
  controller.updateTax,
);
financeRouter.delete(
  '/taxes/:id',
  canWrite,
  csrfProtection,
  validate({ params: idParamSchema }),
  controller.deleteTax,
);
