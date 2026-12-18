import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa una fecha válida (YYYY-MM-DD)');

const money = z
  .union([z.number(), z.string()])
  .transform((value) => Number(value))
  .refine((value) => Number.isFinite(value) && value >= 0, 'Monto inválido');

const positiveMoney = money.refine((value) => value > 0, 'El monto debe ser mayor a 0');

const optionalUuid = z
  .union([z.string().uuid(), z.literal(''), z.null()])
  .transform((value) => (value === '' || value === null ? null : value))
  .optional();

const optionalText = (max = 2000) =>
  z
    .union([z.string().max(max), z.null()])
    .transform((value) => {
      if (value === null) return null;
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    })
    .optional();

export const dateRangeQuerySchema = z.object({
  from: dateString.optional(),
  to: dateString.optional(),
  period: z.enum(['day', 'week', 'month', 'quarter', 'year', 'custom']).optional(),
});

export const invoiceListQuerySchema = paginationQuerySchema.extend({
  type: z.enum(['SALE', 'PURCHASE']).optional(),
  status: z.enum(['PENDING', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID']).optional(),
  clientId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  saleId: z.string().uuid().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

const quantity = z
  .union([z.number(), z.string()])
  .transform((value) => Number(value))
  .refine((value) => Number.isFinite(value) && value > 0, 'La cantidad debe ser mayor a 0')
  .optional();

const invoiceBaseSchema = z.object({
  number: optionalText(40),
  type: z.enum(['SALE', 'PURCHASE']).default('SALE'),
  clientId: optionalUuid,
  companyId: optionalUuid,
  projectId: optionalUuid,
  saleId: optionalUuid,
  issueDate: dateString,
  dueDate: dateString,
  description: optionalText(4000),
  itemKind: z.enum(['GOOD', 'SERVICE']).default('SERVICE'),
  accountingAccountId: optionalUuid,
  quantity,
  unitPrice: money.optional(),
  subtotal: money.optional(),
  taxRate: money.optional().default(12),
  notes: optionalText(4000),
});

export const invoiceBodySchema = invoiceBaseSchema.refine(
  (value) =>
    (value.quantity !== undefined && value.unitPrice !== undefined) ||
    value.subtotal !== undefined,
  { message: 'Indica cantidad y precio unitario, o un subtotal' },
);

export const invoiceUpdateSchema = invoiceBaseSchema.partial();

export const paymentBodySchema = z.object({
  amount: positiveMoney,
  date: dateString,
  method: optionalText(60),
  reference: optionalText(120),
  notes: optionalText(2000),
});

export const payableListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['PENDING', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID']).optional(),
  category: z.string().trim().max(80).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

export const payableBodySchema = z.object({
  supplier: z.string().trim().min(2).max(180),
  concept: z.string().trim().min(2).max(200),
  category: z.string().trim().min(1).max(80),
  description: optionalText(4000),
  registeredAt: dateString.optional(),
  dueDate: dateString,
  total: positiveMoney,
});

export const payableUpdateSchema = payableBodySchema.partial();

export const projectCostBodySchema = z.object({
  description: z.string().trim().min(2).max(200),
  category: z.string().trim().min(1).max(80),
  date: dateString,
  amount: positiveMoney,
  notes: optionalText(2000),
});

export const projectCostUpdateSchema = projectCostBodySchema.partial();

export const expenseListQuerySchema = paginationQuerySchema.extend({
  kind: z.enum(['OPERATIONAL', 'ADMINISTRATIVE']).optional(),
  category: z.string().trim().max(80).optional(),
  projectId: z.string().uuid().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

const expenseBaseSchema = z.object({
  kind: z.enum(['OPERATIONAL', 'ADMINISTRATIVE']).default('OPERATIONAL'),
  name: z.string().trim().min(2).max(180),
  category: z.string().trim().min(1).max(80),
  description: optionalText(4000),
  supplier: optionalText(180),
  date: dateString,
  itemKind: z.enum(['GOOD', 'SERVICE']).default('SERVICE'),
  accountingAccountId: optionalUuid,
  quantity,
  unitPrice: money.optional(),
  taxRate: money.optional().default(0),
  amount: money.optional(),
  frequency: optionalText(40),
  projectId: optionalUuid,
});

export const expenseBodySchema = expenseBaseSchema.refine(
  (value) =>
    (value.quantity !== undefined && value.unitPrice !== undefined) ||
    value.amount !== undefined,
  { message: 'Indica cantidad y precio unitario, o un monto' },
);

export const expenseUpdateSchema = expenseBaseSchema.partial();

export const taxListQuerySchema = paginationQuerySchema.extend({
  type: z.enum(['IVA', 'ISR', 'RETENTION', 'OTHER']).optional(),
  status: z.enum(['PENDING', 'PAID', 'OVERDUE', 'VOID']).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

export const taxBodySchema = z.object({
  type: z.enum(['IVA', 'ISR', 'RETENTION', 'OTHER']),
  period: z.string().trim().min(1).max(20),
  taxableBase: money,
  rate: money.optional(),
  amount: positiveMoney,
  dueDate: dateString,
  status: z.enum(['PENDING', 'PAID', 'OVERDUE', 'VOID']).optional(),
  paidDate: dateString.optional(),
  notes: optionalText(4000),
});

export const taxUpdateSchema = taxBodySchema.partial();

export const projectFinanceQuerySchema = dateRangeQuerySchema;

export const reportQuerySchema = dateRangeQuerySchema.extend({
  report: z.enum(['income-statement', 'balance-sheet', 'general-balance']).default('income-statement'),
});

export const partyQuerySchema = z
  .object({
    clientId: z.string().uuid().optional(),
    companyId: z.string().uuid().optional(),
  })
  .refine((value) => Boolean(value.clientId || value.companyId), {
    message: 'Indica clientId o companyId',
  });
