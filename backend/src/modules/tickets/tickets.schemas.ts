import { z } from 'zod';
import { TicketStage } from '@prisma/client';
import { paginationQuerySchema } from '../../utils/pagination';
import { saleCommentBodySchema } from '../sales/sales.schemas';

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener formato AAAA-MM-DD');

export const ticketListQuerySchema = paginationQuerySchema.extend({
  saleId: z.string().uuid().optional(),
  stage: z.nativeEnum(TicketStage).optional(),
  companyId: z.string().uuid().optional(),
  clientId: z.string().uuid().optional(),
  ownerId: z.string().uuid().optional(),
  dateFrom: dateOnly.optional(),
  dateTo: dateOnly.optional(),
  sortBy: z
    .enum(['ticketNumber', 'createdAt', 'saleDate', 'amount'])
    .optional(),
});

export type TicketListQuery = z.infer<typeof ticketListQuerySchema>;

export const createTicketBodySchema = z.object({
  saleId: z.string().uuid('La venta no es válida'),
  assigneeId: z.string().uuid('Selecciona un responsable para el ticket'),
});

export const updateTicketBodySchema = z.object({
  stage: z.nativeEnum(TicketStage),
});

export const ticketCommentBodySchema = saleCommentBodySchema;

export const ticketFileParamsSchema = z.object({
  id: z.string().uuid('El identificador del ticket no es válido'),
  fileId: z.string().uuid('El identificador del archivo no es válido'),
});
