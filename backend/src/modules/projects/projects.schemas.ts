import { z } from 'zod';
import { ProjectStatus, TaskStatus } from '@prisma/client';
import { paginationQuerySchema } from '../../utils/pagination';
import { optionalDateOnly, optionalId, optionalText, moneySchema } from '../../utils/zod';

export const projectListQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(ProjectStatus).optional(),
  companyId: z.string().uuid().optional(),
  managerId: z.string().uuid().optional(),
  sortBy: z
    .enum(['name', 'status', 'company', 'manager', 'startDate', 'dueDate', 'createdAt', 'updatedAt'])
    .optional(),
});

export const projectBodySchema = z.object({
  name: z.string().trim().min(2, 'El nombre es obligatorio').max(180),
  description: optionalText(4000, 'La descripción'),
  phone: optionalText(40, 'El número de teléfono'),
  companyId: optionalId(),
  managerId: optionalId(),
  status: z.nativeEnum(ProjectStatus).optional().default(ProjectStatus.IN_PROGRESS),
  amount: z
    .union([moneySchema, z.literal(''), z.null()])
    .transform((value) => {
      if (value === '' || value === null) return null;
      return value as string;
    })
    .optional(),
  currency: z.enum(['GTQ', 'USD']).optional().default('GTQ'),
  preSales: optionalText(160, 'La preventa'),
  solution: optionalText(4000, 'La solución'),
  startDate: optionalDateOnly('La fecha de inicio'),
  dueDate: optionalDateOnly('La fecha de entrega'),
});

export const commentBodySchema = z.object({
  body: z
    .string({ required_error: 'Escribe un comentario' })
    .trim()
    .min(1, 'Escribe un comentario')
    .max(4000, 'El comentario no puede superar 4000 caracteres'),
  fileIds: z.array(z.string().uuid('El identificador del archivo no es válido')).max(10, {
    message: 'Puedes adjuntar hasta 10 archivos por comentario',
  }).optional(),
});

export const updateProjectSchema = projectBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Envía al menos un campo para actualizar',
  });

export const taskBodySchema = z.object({
  title: z.string().trim().min(2, 'El título es obligatorio').max(180),
  description: optionalText(4000, 'La descripción'),
  assigneeId: z.string().uuid('El supervisor no es válido'),
  contractorName: optionalText(160, 'El nombre del contratista'),
  isExternalContractor: z.boolean().optional().default(false),
  status: z.nativeEnum(TaskStatus).optional().default(TaskStatus.PENDING),
  dueDate: optionalDateOnly('La fecha límite'),
});

export const updateTaskSchema = taskBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Envía al menos un campo para actualizar',
  });

export const projectTicketBodySchema = z.object({
  assigneeId: z.string().uuid('Selecciona un responsable para el ticket'),
});

export const projectTaskParamsSchema = z.object({
  projectId: z.string().uuid('El identificador del proyecto no es válido'),
  taskId: z.string().uuid('El identificador de la tarea no es válido'),
});

export const projectIdParamsSchema = z.object({
  projectId: z.string().uuid('El identificador del proyecto no es válido'),
});

export const taskIdParamsSchema = z.object({
  taskId: z.string().uuid('El identificador de la tarea no es válido'),
});

export const teamQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  search: z.string().trim().max(120).optional(),
});

export const projectFileParamsSchema = z.object({
  id: z.string().uuid('El identificador del proyecto no es válido'),
  fileId: z.string().uuid('El identificador del archivo no es válido'),
});
