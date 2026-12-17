import { Prisma, type User } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logActivity } from '../../utils/activity';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { buildPaginationMeta, skipTake } from '../../utils/pagination';
import {
  createSaleComment,
  deleteFile,
  getFileForDownload,
  listSaleComments,
  uploadSaleFile,
} from '../sales/sale-files.service';
import type { TicketListQuery } from './tickets.schemas';
import { notifyUserTelegram } from '../telegram/telegram.service';

/** Secuencia propia de tickets, independiente de la de ventas. */
export const generateTicketNumber = async (
  tx: Prisma.TransactionClient,
): Promise<string> => {
  const rows = await tx.$queryRaw<Array<{ seq: number }>>`
    SELECT nextval('ticket_number_seq')::int AS seq
  `;
  const seq = rows[0]?.seq ?? 1;
  return `TK-${String(seq).padStart(5, '0')}`;
};

const canManage = (actor: User, ownerId: string) =>
  actor.role === 'ADMIN' ||
  actor.role === 'GERENTE' ||
  actor.role === 'OPERACIONES' ||
  actor.id === ownerId;

const ticketInclude = {
  assignee: {
    select: { id: true, name: true, email: true, role: true, avatarUrl: true },
  },
  sale: {
    include: {
      company: { select: { id: true, name: true } },
      client: { select: { id: true, firstName: true, lastName: true, email: true } },
      opportunity: { select: { id: true, name: true, stage: true } },
      owner: { select: { id: true, name: true, email: true } },
    },
  },
} satisfies Prisma.TicketInclude;

export const listTickets = async (params: TicketListQuery, actor?: User) => {
  const saleFilters: Prisma.SaleWhereInput = {
    ...(params.companyId ? { companyId: params.companyId } : {}),
    ...(params.clientId ? { clientId: params.clientId } : {}),
    ...(params.ownerId ? { ownerId: params.ownerId } : {}),
    ...(params.dateFrom || params.dateTo
      ? {
          saleDate: {
            ...(params.dateFrom
              ? { gte: new Date(`${params.dateFrom}T00:00:00.000Z`) }
              : {}),
            ...(params.dateTo
              ? { lte: new Date(`${params.dateTo}T00:00:00.000Z`) }
              : {}),
          },
        }
      : {}),
  };

  const where: Prisma.TicketWhereInput = {
    ...(params.saleId ? { saleId: params.saleId } : {}),
    ...(params.stage ? { stage: params.stage } : {}),
    ...(Object.keys(saleFilters).length ? { sale: saleFilters } : {}),
    ...(params.search
      ? {
          OR: [
            { ticketNumber: { contains: params.search, mode: 'insensitive' } },
            { sale: { saleNumber: { contains: params.search, mode: 'insensitive' } } },
            {
              sale: {
                opportunity: { name: { contains: params.search, mode: 'insensitive' } },
              },
            },
            {
              sale: {
                client: {
                  OR: [
                    { firstName: { contains: params.search, mode: 'insensitive' } },
                    { lastName: { contains: params.search, mode: 'insensitive' } },
                    { email: { contains: params.search, mode: 'insensitive' } },
                  ],
                },
              },
            },
            {
              sale: { company: { name: { contains: params.search, mode: 'insensitive' } } },
            },
          ],
        }
      : {}),
    ...(actor && actor.role !== 'ADMIN' ? { assigneeId: actor.id } : {}),
  };

  const orderBy: Prisma.TicketOrderByWithRelationInput =
    params.sortBy === 'saleDate'
      ? { sale: { saleDate: params.sortOrder } }
      : params.sortBy === 'amount'
        ? { sale: { amount: params.sortOrder } }
        : params.sortBy === 'createdAt'
          ? { createdAt: params.sortOrder }
          : { ticketNumber: params.sortOrder };

  const [total, tickets] = await prisma.$transaction([
    prisma.ticket.count({ where }),
    prisma.ticket.findMany({
      where,
      orderBy,
      ...skipTake(params.page, params.pageSize),
      include: ticketInclude,
    }),
  ]);

  return {
    data: tickets,
    meta: buildPaginationMeta(total, params.page, params.pageSize),
  };
};

export const getTicket = async (id: string) => {
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      assignee: {
        select: { id: true, name: true, email: true, role: true, avatarUrl: true },
      },
      sale: {
        include: {
          company: { select: { id: true, name: true, avatarUrl: true } },
          client: { select: { id: true, firstName: true, lastName: true, email: true } },
          opportunity: { select: { id: true, name: true, stage: true } },
          owner: { select: { id: true, name: true, email: true, avatarUrl: true } },
          tickets: { orderBy: { createdAt: 'asc' } },
        },
      },
    },
  });
  if (!ticket) throw new NotFoundError('El ticket no existe');
  return ticket;
};

export const getTicketSummary = async (id: string) => {
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    select: { id: true, saleId: true, ticketNumber: true },
  });
  if (!ticket) throw new NotFoundError('El ticket no existe');
  return ticket;
};

export const listAssignees = () =>
  prisma.user.findMany({
    where: { status: 'ACTIVE' },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      avatarUrl: true,
    },
  });

export const createTicket = async (
  saleId: string,
  assigneeId: string,
  actor: User,
) => {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: { id: true, ownerId: true, saleNumber: true },
  });
  if (!sale) throw new NotFoundError('La venta no existe');
  if (!canManage(actor, sale.ownerId)) {
    throw new ForbiddenError('No tienes permiso para crear tickets de esta venta');
  }

  const assignee = await prisma.user.findFirst({
    where: { id: assigneeId, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!assignee) {
    throw new BadRequestError('El responsable del ticket no es válido');
  }

  const ticketNumber = await generateTicketNumber(
    prisma as unknown as Prisma.TransactionClient,
  );
  const ticket = await prisma.ticket.create({
    data: { saleId, assigneeId, ticketNumber, stage: 'IN_PROGRESS' },
    include: ticketInclude,
  });

  await logActivity({
    userId: actor.id,
    action: 'CREATE',
    entityType: 'SALE',
    entityId: saleId,
    description: `Ticket creado para la venta ${sale.saleNumber}: ${ticketNumber}`,
    metadata: { ticketId: ticket.id, ticketNumber, assigneeId },
  });

  await notifyUserTelegram(
    assigneeId,
    'Ticket asignado',
    `Se te ha asignado el ticket ${ticketNumber} de la venta ${sale.saleNumber}.`,
    `/tickets/${ticket.id}`,
  );

  return ticket;
};

export const updateTicketStage = async (
  id: string,
  stage: Prisma.TicketCreateInput['stage'],
  actor: User,
) => {
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      sale: {
        select: {
          ownerId: true,
          ticketNumber: true,
          project: { select: { managerId: true, name: true } },
        },
      },
    },
  });
  if (!ticket) throw new NotFoundError('El ticket no existe');
  if (!canManage(actor, ticket.sale.ownerId) && actor.id !== ticket.assigneeId) {
    throw new ForbiddenError('No tienes permiso para gestionar este ticket');
  }

  const stageLabels: Record<string, string> = {
    IN_PROGRESS: 'En proceso',
    ACCEPTED: 'Aceptado',
    REJECTED: 'Rechazado',
  };
  const notified: Array<{ recipientId: string; title: string; message: string }> = [];

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.ticket.update({
      where: { id },
      data: { stage },
      include: ticketInclude,
    });

    // El campo de la venta se mantiene como referencia del primer ticket.
    if (ticket.sale.ticketNumber === ticket.ticketNumber) {
      await tx.sale.update({
        where: { id: ticket.saleId },
        data: { ticketStage: stage },
      });
    }

    const recipients = new Set<string>();
    if (ticket.sale.project?.managerId) recipients.add(ticket.sale.project.managerId);
    if (ticket.assigneeId) recipients.add(ticket.assigneeId);
    recipients.delete(actor.id);

    const stageLabel = stage ? (stageLabels[stage] ?? stage) : 'Sin estado';
    const message = `El ticket ${ticket.ticketNumber} cambió a estado: ${stageLabel}.`;
    for (const recipientId of recipients) {
      const isManager = recipientId === ticket.sale.project?.managerId;
      const title = isManager
        ? `Estado del ticket ${ticket.ticketNumber}`
        : 'Tu ticket cambió de estado';
      await tx.notification.create({
        data: { recipientId, ticketId: id, title, message },
      });
      notified.push({ recipientId, title, message });
    }

    return next;
  });

  for (const item of notified) {
    void notifyUserTelegram(item.recipientId, item.title, item.message, `/tickets/${id}`);
  }

  await logActivity({
    userId: actor.id,
    action: 'STATUS_CHANGE',
    entityType: 'SALE',
    entityId: ticket.saleId,
    description: `Ticket actualizado: ${ticket.ticketNumber}`,
    metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, stage },
  });

  return updated;
};

export const deleteTicket = async (id: string, actor: User) => {
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      sale: {
        select: {
          id: true,
          ownerId: true,
          ticketNumber: true,
          ticketStage: true,
        },
      },
    },
  });
  if (!ticket) throw new NotFoundError('El ticket no existe');
  if (!canManage(actor, ticket.sale.ownerId)) {
    throw new ForbiddenError('No tienes permiso para eliminar este ticket');
  }

  await prisma.$transaction(async (tx) => {
    // Si se elimina el ticket de referencia de la venta, se transfiere la
    // referencia al ticket más antiguo que quede. Si ya no queda ninguno,
    // la venta se queda sin ticket hasta que se cree uno nuevo.
    const replacement = await tx.ticket.findFirst({
      where: { saleId: ticket.saleId, id: { not: id } },
      orderBy: { createdAt: 'asc' },
      select: { ticketNumber: true, stage: true },
    });

    await tx.ticket.delete({ where: { id } });

    if (ticket.sale.ticketNumber === ticket.ticketNumber) {
      await tx.sale.update({
        where: { id: ticket.saleId },
        data: replacement
          ? {
              ticketNumber: replacement.ticketNumber,
              ticketStage: replacement.stage,
              hasTicket: true,
            }
          : { ticketNumber: null, ticketStage: null, hasTicket: false },
      });
    } else if (!replacement) {
      await tx.sale.update({
        where: { id: ticket.saleId },
        data: { ticketNumber: null, ticketStage: null, hasTicket: false },
      });
    }
  });

  await logActivity({
    userId: actor.id,
    action: 'DELETE',
    entityType: 'SALE',
    entityId: ticket.saleId,
    description: `Ticket eliminado: ${ticket.ticketNumber}`,
    metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
  });
};

export const listTicketComments = async (ticketId: string) => {
  const ticket = await getTicketSummary(ticketId);
  return listSaleComments(ticket.saleId, ticket.id);
};

export const createTicketComment = async (
  ticketId: string,
  body: string,
  fileIds: string[],
  actor: User,
) => {
  const ticket = await getTicketSummary(ticketId);
  if (new Set(fileIds).size !== fileIds.length) {
    throw new BadRequestError('No puedes adjuntar el mismo archivo más de una vez');
  }
  return createSaleComment(ticket.saleId, body, fileIds, actor, ticket.id);
};

export const uploadTicketFile = async (
  ticketId: string,
  file: {
    originalName: string;
    storedName: string;
    mimeType: string;
    size: number;
    data: Buffer;
  },
  actor: User,
) => {
  const ticket = await getTicketSummary(ticketId);
  return uploadSaleFile(ticket.saleId, file, actor, ticket.id);
};

export const getTicketFile = async (ticketId: string, fileId: string) => {
  const ticket = await getTicketSummary(ticketId);
  return getFileForDownload(ticket.saleId, fileId);
};

export const deleteTicketFile = async (
  ticketId: string,
  fileId: string,
  actor: User,
) => {
  const ticket = await getTicketSummary(ticketId);
  await deleteFile(ticket.saleId, fileId, actor);
};
