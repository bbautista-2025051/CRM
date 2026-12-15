import { Prisma, type User } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logActivity } from '../../utils/activity';
import { readProjectFile, removeProjectFile, validateFileIntegrity } from '../../middlewares/upload';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';

const saleFileSelect = {
  id: true,
  saleId: true,
  ticketId: true,
  commentId: true,
  originalName: true,
  storedName: true,
  mimeType: true,
  size: true,
  uploadedById: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true, avatarUrl: true } },
} satisfies Prisma.SaleFileSelect;

const linkedProjectFileSelect = {
  id: true,
  projectId: true,
  commentId: true,
  originalName: true,
  storedName: true,
  mimeType: true,
  size: true,
  uploadedById: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true, avatarUrl: true } },
} satisfies Prisma.ProjectFileSelect;

const commentKey = (comment: {
  authorId: string | null;
  body: string;
  createdAt: Date;
}): string =>
  `${comment.authorId ?? ''}|${comment.body}|${Math.floor(comment.createdAt.getTime() / 10_000)}`;

const findSale = async (saleId: string) => {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: {
      id: true,
      projectId: true,
      opportunity: {
        select: {
          project: { select: { id: true, name: true } },
        },
      },
    },
  });
  if (!sale) throw new NotFoundError('La venta no existe');
  return sale;
};

export const listSaleComments = async (saleId: string, ticketId?: string | null) => {
  const sale = await findSale(saleId);
  // La venta puede estar vinculada al proyecto de forma directa o a través
  // de su oportunidad; ambos casos comparten la misma conversación.
  const linkedProjectId = sale.projectId ?? sale.opportunity?.project?.id;
  void ticketId;

  const [saleComments, projectComments] = await Promise.all([
    prisma.saleComment.findMany({
      where: { saleId },
      orderBy: { createdAt: 'desc' },
      include: {
        author: { select: { id: true, name: true, avatarUrl: true } },
        files: { select: saleFileSelect },
      },
    }),
    linkedProjectId
      ? prisma.projectComment.findMany({
          where: { projectId: linkedProjectId },
          orderBy: { createdAt: 'desc' },
          include: {
            author: { select: { id: true, name: true, avatarUrl: true } },
            files: { select: linkedProjectFileSelect },
          },
        })
      : Promise.resolve([]),
  ]);

  if (!projectComments.length) {
    return saleComments;
  }

  const mappedProjectComments = projectComments.map(({ projectId: _projectId, files, ...comment }) => ({
    ...comment,
    saleId,
    files: files.map(({ projectId: _fileProjectId, ...file }) => ({
      ...file,
      saleId,
    })),
  }));

  // Los comentarios creados desde la venta se replican en el proyecto; se
  // omiten esas copias para no mostrarlos dos veces.
  const seen = new Set(saleComments.map(commentKey));
  const uniqueProjectComments = mappedProjectComments.filter((comment) => {
    const key = commentKey(comment);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return [...saleComments, ...uniqueProjectComments].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
};

export const createSaleComment = async (
  saleId: string,
  body: string,
  fileIds: string[],
  actor: User,
  ticketId?: string,
) => {
  const sale = await findSale(saleId);

  if (new Set(fileIds).size !== fileIds.length) {
    throw new BadRequestError('No puedes adjuntar el mismo archivo más de una vez');
  }

  const comment = await prisma.$transaction(async (tx) => {
    const ticket = ticketId
      ? await tx.ticket.findFirst({ where: { id: ticketId, saleId }, select: { id: true } })
      : null;
    if (ticketId && !ticket) {
      throw new BadRequestError('El ticket no existe o no pertenece a esta venta');
    }

    const created = await tx.saleComment.create({
      data: { saleId, ticketId: ticket?.id ?? null, authorId: actor.id, body },
    });

    // Si la venta pertenece a un proyecto, se replica el comentario en el
    // proyecto para que lo vean todos desde cualquier caja del mismo proyecto.
    const linkedProjectId = sale.projectId ?? sale.opportunity?.project?.id;
    if (linkedProjectId) {
      await tx.projectComment.create({
        data: {
          projectId: linkedProjectId,
          authorId: actor.id,
          body,
        },
      });
    }

    if (fileIds.length) {
      const attached = await tx.saleFile.updateMany({
        where: {
          saleId,
          ticketId: ticket?.id ?? null,
          commentId: null,
          id: { in: fileIds },
        },
        data: { commentId: created.id },
      });
      if (attached.count !== fileIds.length) {
        throw new BadRequestError(
          'Uno o más archivos ya fueron adjuntados o no pertenecen a esta venta',
        );
      }
    }

    return created;
  });

  await logActivity({
    userId: actor.id,
    action: 'CREATE',
    entityType: 'SALE',
    entityId: sale.id,
    description: `Comentario agregado a la venta: ${sale.id}`,
    metadata: { commentId: comment.id, attachments: fileIds.length },
  });

  return prisma.saleComment.findUniqueOrThrow({
    where: { id: comment.id },
    include: {
      author: { select: { id: true, name: true, avatarUrl: true } },
      files: { select: saleFileSelect },
    },
  });
};

export const uploadSaleFile = async (
  saleId: string,
  file: {
    originalName: string;
    storedName: string;
    mimeType: string;
    size: number;
    data: Buffer;
  },
  actor: User,
  ticketId?: string,
) => {
  const sale = await findSale(saleId);

  if (ticketId) {
    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, saleId },
      select: { id: true },
    });
    if (!ticket) throw new BadRequestError('El ticket no existe o no pertenece a esta venta');
  }

  // Validar que el archivo no esté corrupto y coincida con su tipo declarado.
  validateFileIntegrity(file.data, file.mimeType, file.originalName);

  const created = await prisma.saleFile.create({
    data: {
      saleId,
      ticketId: ticketId ?? null,
      originalName: file.originalName,
      storedName: file.storedName,
      mimeType: file.mimeType || 'application/octet-stream',
      size: file.size,
      data: new Uint8Array(file.data),
      uploadedById: actor.id,
    },
    select: saleFileSelect,
  });

  await logActivity({
    userId: actor.id,
    action: 'UPLOAD',
    entityType: 'SALE',
    entityId: sale.id,
    description: `Archivo adjuntado a la venta: ${created.originalName}`,
    metadata: { fileId: created.id },
  });

  return created;
};

export const getFileForDownload = async (saleId: string, fileId: string) => {
  const file = await prisma.saleFile.findFirst({
    where: { id: fileId, saleId },
    select: {
      originalName: true,
      mimeType: true,
      size: true,
      data: true,
    },
  });
  if (file) return file;

  const sale = await findSale(saleId);
  const linkedProjectId = sale.opportunity?.project?.id;
  if (linkedProjectId) {
    const projectFile = await prisma.projectFile.findFirst({
      where: { id: fileId, projectId: linkedProjectId },
      select: {
        originalName: true,
        mimeType: true,
        size: true,
        storedName: true,
        data: true,
      },
    });
    if (projectFile) {
      const data = projectFile.data ?? (await readProjectFile(projectFile.storedName));
      if (!data) {
        throw new NotFoundError(
          'Este archivo se subió antes de habilitar el almacenamiento en la base de datos y ya no está disponible. Vuelve a subirlo.',
        );
      }
      return {
        originalName: projectFile.originalName,
        mimeType: projectFile.mimeType,
        size: projectFile.size,
        data,
      };
    }
  }

  throw new NotFoundError('El archivo no existe en esta venta');
};

export const deleteFile = async (saleId: string, fileId: string, actor: User) => {
  const file = await prisma.saleFile.findFirst({
    where: { id: fileId, saleId },
    select: { id: true, uploadedById: true, originalName: true },
  });
  if (file) {
    if (actor.role !== 'ADMIN' && file.uploadedById !== actor.id) {
      throw new ForbiddenError('Solo puedes eliminar los archivos que subiste tú');
    }

    await prisma.saleFile.delete({ where: { id: fileId } });

    await logActivity({
      userId: actor.id,
      action: 'DELETE',
      entityType: 'SALE',
      entityId: saleId,
      description: `Archivo eliminado de la venta: ${file.originalName}`,
      metadata: { fileId },
    });
    return;
  }

  const sale = await findSale(saleId);
  const linkedProjectId = sale.opportunity?.project?.id;
  if (linkedProjectId) {
    const projectFile = await prisma.projectFile.findFirst({
      where: { id: fileId, projectId: linkedProjectId },
      select: { id: true, uploadedById: true, originalName: true, storedName: true },
    });
    if (projectFile) {
      if (actor.role !== 'ADMIN' && projectFile.uploadedById !== actor.id) {
        throw new ForbiddenError('Solo puedes eliminar los archivos que subiste tú');
      }

      await prisma.projectFile.delete({ where: { id: fileId } });
      removeProjectFile(projectFile.storedName);

      await logActivity({
        userId: actor.id,
        action: 'DELETE',
        entityType: 'PROJECT',
        entityId: linkedProjectId,
        description: `Archivo eliminado del proyecto: ${projectFile.originalName}`,
        metadata: { fileId, fromSaleId: saleId },
      });
      return;
    }
  }

  throw new NotFoundError('El archivo no existe en esta venta');
};