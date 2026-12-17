import { Prisma, type User } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logActivity } from '../../utils/activity';
import { createTaskAssignmentNotification } from '../../utils/notifications';
import { readProjectFile, removeProjectFile, validateFileIntegrity } from '../../middlewares/upload';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import {
  buildOrderBy,
  buildPaginationMeta,
  skipTake,
  type PaginationMeta,
} from '../../utils/pagination';

interface ListParams {
  page: number;
  pageSize: number;
  search?: string;
  status?: 'ON_HOLD' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  companyId?: string;
  managerId?: string;
  sortBy?: string;
  sortOrder: 'asc' | 'desc';
}

interface ProjectInput {
  name?: string;
  description?: string | null;
  phone?: string | null;
  companyId?: string | null;
  managerId?: string | null;
  status?: 'ON_HOLD' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  amount?: string | null;
  currency?: string;
  preSales?: string | null;
  solution?: string | null;
  startDate?: Date | null;
  dueDate?: Date | null;
}

interface TaskInput {
  title?: string;
  description?: string | null;
  assigneeId?: string;
  contractorName?: string | null;
  isExternalContractor?: boolean;
  status?: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  dueDate?: Date | null;
}

const SORTABLE = [
  'name',
  'status',
  'startDate',
  'dueDate',
  'createdAt',
  'updatedAt',
] as const;

/**
 * Campos públicos de un archivo de proyecto. Excluye deliberadamente `data`
 * (el binario) para no enviarlo en los listados JSON.
 */
const projectFileSelect = {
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

const linkedSaleFileSelect = {
  id: true,
  saleId: true,
  commentId: true,
  originalName: true,
  storedName: true,
  mimeType: true,
  size: true,
  uploadedById: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true, avatarUrl: true } },
} satisfies Prisma.SaleFileSelect;

const findProjectWithSale = async (projectId: string) => {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      opportunity: {
        select: {
          sale: { select: { id: true } },
        },
      },
    },
  });
  if (!project) throw new NotFoundError('El proyecto no existe');
  return project;
};

const taskCounts = (tasks: Array<{ status: string }>) => {
  const counts = {
    total: tasks.length,
    pending: 0,
    inProgress: 0,
    completed: 0,
  };
  for (const task of tasks) {
    if (task.status === 'COMPLETED') counts.completed += 1;
    else if (task.status === 'IN_PROGRESS') counts.inProgress += 1;
    else counts.pending += 1;
  }
  return {
    ...counts,
    progress: counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0,
  };
};

const validateDates = (startDate?: Date | null, dueDate?: Date | null) => {
  if (startDate && dueDate && startDate.getTime() > dueDate.getTime()) {
    throw new BadRequestError('La fecha de entrega no puede ser anterior a la fecha de inicio');
  }
};

/**
 * Asigna el número correlativo del proyecto (PRJ-001, PRJ-002, …).
 */
export const generateProjectNumber = async (
  tx: Prisma.TransactionClient,
): Promise<number> => {
  const rows = await tx.$queryRaw<Array<{ seq: number }>>`
    SELECT nextval('project_number_seq')::int AS seq
  `;
  return rows[0]?.seq ?? 1;
};

const validateRelations = async (input: ProjectInput) => {
  if (input.companyId) {
    const company = await prisma.company.findUnique({ where: { id: input.companyId } });
    if (!company) throw new BadRequestError('La empresa seleccionada no existe');
  }
  if (input.managerId) {
    const manager = await prisma.user.findUnique({ where: { id: input.managerId } });
    if (!manager) throw new BadRequestError('El responsable seleccionado no existe');
  }
};

const validateAssignee = async (assigneeId: string) => {
  const user = await prisma.user.findUnique({ where: { id: assigneeId } });
  if (!user) throw new BadRequestError('El integrante seleccionado no existe');
  if (user.status !== 'ACTIVE') {
    throw new BadRequestError('El integrante seleccionado está inactivo');
  }
};

export const listProjects = async (params: ListParams, actor?: User) => {
  const scopeCondition: Prisma.ProjectWhereInput =
    actor && actor.role !== 'ADMIN'
      ? {
          OR: [
            { managerId: actor.id },
            { tasks: { some: { assigneeId: actor.id } } },
          ],
        }
      : {};

  const where: Prisma.ProjectWhereInput = {
    ...scopeCondition,
    ...(params.status ? { status: params.status } : {}),
    ...(params.companyId ? { companyId: params.companyId } : {}),
    ...(params.managerId ? { managerId: params.managerId } : {}),
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: 'insensitive' } },
            { description: { contains: params.search, mode: 'insensitive' } },
            { company: { name: { contains: params.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.ProjectOrderByWithRelationInput =
    params.sortBy === 'company'
      ? { company: { name: params.sortOrder } }
      : params.sortBy === 'manager'
        ? { manager: { name: params.sortOrder } }
        : buildOrderBy(params.sortBy, SORTABLE, params.sortOrder, 'updatedAt');

  const [total, projects, onHoldCount, inProgressCount, completedCount, cancelledCount] =
    await prisma.$transaction([
      prisma.project.count({ where }),
      prisma.project.findMany({
        where,
        orderBy,
        ...skipTake(params.page, params.pageSize),
        include: {
          company: { select: { id: true, name: true } },
          manager: { select: { id: true, name: true, avatarUrl: true } },
          tasks: { select: { status: true } },
        },
      }),
      prisma.project.count({ where: { ...scopeCondition, status: 'ON_HOLD' } }),
      prisma.project.count({ where: { ...scopeCondition, status: 'IN_PROGRESS' } }),
      prisma.project.count({ where: { ...scopeCondition, status: 'COMPLETED' } }),
      prisma.project.count({ where: { ...scopeCondition, status: 'CANCELLED' } }),
    ]);

  const counts = {
    ON_HOLD: onHoldCount,
    IN_PROGRESS: inProgressCount,
    COMPLETED: completedCount,
    CANCELLED: cancelledCount,
    total: onHoldCount + inProgressCount + completedCount + cancelledCount,
  };

  const data = projects.map(({ tasks, ...project }) => ({
    ...project,
    taskCounts: taskCounts(tasks),
  }));

  return {
    data,
    meta: buildPaginationMeta(total, params.page, params.pageSize) as PaginationMeta,
    counts,
  };
};

export const getProject = async (id: string, actor?: User) => {
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      company: { select: { id: true, name: true } },
      manager: { select: { id: true, name: true, email: true, avatarUrl: true } },
      tasks: {
        orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'asc' }],
        include: {
          assignee: {
            select: { id: true, name: true, email: true, avatarUrl: true, role: true },
          },
        },
      },
      sales: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          saleNumber: true,
          tickets: {
            orderBy: { createdAt: 'asc' },
            include: {
              assignee: {
                select: { id: true, name: true, email: true, avatarUrl: true, role: true },
              },
            },
          },
        },
      },
    },
  });

  if (!project) throw new NotFoundError('El proyecto no existe');

  if (actor && actor.role !== 'ADMIN') {
    const isManager = project.managerId === actor.id;
    const isAssignee = project.tasks.some((task) => task.assignee?.id === actor.id);
    if (!isManager && !isAssignee) {
      throw new ForbiddenError('No tienes permiso para ver este proyecto');
    }
  }

  const { sales, ...rest } = project;
  return {
    ...rest,
    taskCounts: taskCounts(project.tasks),
    tickets: sales.flatMap((sale) => sale.tickets),
  };
};

/** Crea un ticket adicional para el proyecto, asociado a su venta más reciente. */
export const createProjectTicket = async (
  projectId: string,
  assigneeId: string,
  actor: User,
) => {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      managerId: true,
      sales: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true } },
    },
  });
  if (!project) throw new NotFoundError('El proyecto no existe');

  const canManage =
    actor.role === 'ADMIN' ||
    actor.role === 'GERENTE' ||
    actor.role === 'OPERACIONES' ||
    project.managerId === actor.id;
  if (!canManage) {
    throw new ForbiddenError('No tienes permiso para asignar tickets en este proyecto');
  }

  const saleId = project.sales[0]?.id;
  if (!saleId) {
    throw new BadRequestError('El proyecto no tiene una venta asociada para crear tickets');
  }

  const { createTicket } = await import('../tickets/tickets.service');
  return createTicket(saleId, assigneeId, actor);
};

export const createProject = async (input: ProjectInput, actor: User) => {
  if (!input.name) throw new BadRequestError('El nombre es obligatorio');
  const name = input.name;
  validateDates(input.startDate, input.dueDate);
  await validateRelations(input);

  const status = input.status ?? 'IN_PROGRESS';
  const project = await prisma.$transaction(async (tx) =>
    tx.project.create({
      data: {
        name,
        description: input.description ?? null,
        phone: input.phone ?? null,
        companyId: input.companyId ?? null,
        managerId: input.managerId ?? null,
        status,
        number: await generateProjectNumber(tx),
        amount: input.amount ?? null,
        currency: input.currency ?? 'GTQ',
        preSales: input.preSales ?? null,
        solution: input.solution ?? null,
        startDate: input.startDate ?? null,
        dueDate: input.dueDate ?? null,
        completedAt: status === 'COMPLETED' ? new Date() : null,
      },
    }),
  );

  await logActivity({
    userId: actor.id,
    action: 'CREATE',
    entityType: 'PROJECT',
    entityId: project.id,
    description: `Proyecto creado: ${project.name}`,
  });

  return getProject(project.id);
};

export const updateProject = async (id: string, input: ProjectInput, actor: User) => {
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('El proyecto no existe');

  if (actor.role !== 'ADMIN') {
    if (actor.role !== 'VENDEDOR' || existing.managerId !== actor.id) {
      throw new ForbiddenError('Solo puedes editar los proyectos que tienes asignados');
    }

    const editableFields = new Set(['phone', 'preSales', 'solution', 'status']);
    if (Object.keys(input).some((field) => !editableFields.has(field))) {
      throw new ForbiddenError(
        'Solo puedes editar la preventa, solución, estado y teléfono del proyecto asignado',
      );
    }
  }

  validateDates(
    input.startDate !== undefined ? input.startDate : existing.startDate,
    input.dueDate !== undefined ? input.dueDate : existing.dueDate,
  );
  await validateRelations(input);

  const project = await prisma.project.update({
    where: { id },
    data: {
      ...input,
      ...(input.status
        ? { completedAt: input.status === 'COMPLETED' ? existing.completedAt ?? new Date() : null }
        : {}),
    },
  });

  await logActivity({
    userId: actor.id,
    action: 'UPDATE',
    entityType: 'PROJECT',
    entityId: project.id,
    description: `Proyecto actualizado: ${project.name}`,
  });

  return getProject(project.id);
};

export const deleteProject = async (id: string, actor: User) => {
  const existing = await prisma.project.findUnique({
    where: { id },
    include: { _count: { select: { tasks: true } }, files: { select: { storedName: true } } },
  });
  if (!existing) throw new NotFoundError('El proyecto no existe');

  await prisma.project.delete({ where: { id } });

  for (const file of existing.files) {
    removeProjectFile(file.storedName);
  }

  await logActivity({
    userId: actor.id,
    action: 'DELETE',
    entityType: 'PROJECT',
    entityId: id,
    description: `Proyecto eliminado: ${existing.name}`,
    metadata: { tasks: existing._count.tasks },
  });
};

export const createTask = async (
  projectId: string,
  input: TaskInput,
  actor: User,
) => {
  const { title, assigneeId } = input;
  if (!title || !assigneeId) {
    throw new BadRequestError('El título y el supervisor son obligatorios');
  }
  if (input.isExternalContractor && !input.contractorName?.trim()) {
    throw new BadRequestError('Ingresa el nombre del contratista externo');
  }

  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new NotFoundError('El proyecto no existe');
  await validateAssignee(assigneeId);

  const task = await prisma.$transaction(async (tx) => {
    const created = await tx.projectTask.create({
      data: {
        projectId,
        title,
        description: input.description ?? null,
        assigneeId,
        contractorName: input.contractorName?.trim() || null,
        isExternalContractor: input.isExternalContractor ?? false,
        status: input.status ?? 'PENDING',
        dueDate: input.dueDate ?? null,
      },
      include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
    });

    await createTaskAssignmentNotification(tx, {
      recipientId: assigneeId,
      taskId: created.id,
      taskTitle: created.title,
      projectName: project.name,
    });
    return created;
  });

  await logActivity({
    userId: actor.id,
    action: 'CREATE',
    entityType: 'TASK',
    entityId: task.id,
    description: `Tarea creada: ${task.title} (${project.name})`,
    metadata: { projectId },
  });

  return task;
};

const findTask = async (projectId: string, taskId: string) => {
  const task = await prisma.projectTask.findUnique({
    where: { id: taskId },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!task || task.projectId !== projectId) {
    throw new NotFoundError('La tarea no existe en este proyecto');
  }
  return task;
};

export const updateTask = async (
  projectId: string,
  taskId: string,
  input: TaskInput,
  actor: User,
) => {
  const existing = await findTask(projectId, taskId);
  if (input.assigneeId) await validateAssignee(input.assigneeId);
  if (input.isExternalContractor && !input.contractorName?.trim()) {
    throw new BadRequestError('Ingresa el nombre del contratista externo');
  }

  const task = await prisma.$transaction(async (tx) => {
    const updated = await tx.projectTask.update({
      where: { id: taskId },
      data: input,
      include: {
        assignee: {
          select: { id: true, name: true, email: true, avatarUrl: true, role: true },
        },
      },
    });

    if (input.assigneeId && input.assigneeId !== existing.assigneeId) {
      await createTaskAssignmentNotification(tx, {
        recipientId: input.assigneeId,
        taskId: updated.id,
        taskTitle: updated.title,
        projectName: existing.project.name,
      });
    }
    return updated;
  });

  const statusLabels: Record<string, string> = {
    PENDING: 'Pendiente',
    IN_PROGRESS: 'En proceso',
    COMPLETED: 'Completada',
  };
  const statusChanged = Boolean(input.status && input.status !== existing.status);
  await logActivity({
    userId: actor.id,
    action: statusChanged ? 'STATUS_CHANGE' : 'UPDATE',
    entityType: 'TASK',
    entityId: task.id,
    description: statusChanged
      ? `El supervisor ${actor.name} cambió el estado de la tarea "${task.title}" de ${statusLabels[existing.status] ?? existing.status} a ${statusLabels[task.status] ?? task.status} (${existing.project.name})`
      : `Tarea actualizada: ${task.title} (${existing.project.name})`,
    metadata: {
      projectId,
      status: task.status,
      previousStatus: statusChanged ? existing.status : undefined,
      supervisorId: actor.id,
      supervisorName: actor.name,
    },
  });

  return task;
};

export const deleteTask = async (projectId: string, taskId: string, actor: User) => {
  const existing = await findTask(projectId, taskId);
  await prisma.projectTask.delete({ where: { id: taskId } });

  await logActivity({
    userId: actor.id,
    action: 'DELETE',
    entityType: 'TASK',
    entityId: taskId,
    description: `Tarea eliminada: ${existing.title} (${existing.project.name})`,
    metadata: { projectId },
  });
};

// ---------------------------------------------------------------------------
// Comentarios del proyecto
// ---------------------------------------------------------------------------

const commentKey = (comment: {
  authorId: string | null;
  body: string;
  createdAt: Date;
}): string =>
  `${comment.authorId ?? ''}|${comment.body}|${Math.floor(comment.createdAt.getTime() / 10_000)}`;

export const listProjectComments = async (projectId: string) => {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, opportunityId: true },
  });
  if (!project) throw new NotFoundError('El proyecto no existe');

  // Todas las ventas del mismo negocio comparten la conversación: la venta
  // puede apuntar al proyecto directamente o mediante su oportunidad.
  const sales = await prisma.sale.findMany({
    where: {
      OR: [
        { projectId },
        ...(project.opportunityId ? [{ opportunityId: project.opportunityId }] : []),
      ],
    },
    select: { id: true },
  });
  const saleIds = sales.map((sale) => sale.id);

  const [projectComments, saleComments] = await Promise.all([
    prisma.projectComment.findMany({
      where: { projectId, taskId: null },
      orderBy: { createdAt: 'desc' },
      include: {
        author: { select: { id: true, name: true, avatarUrl: true } },
        files: { select: projectFileSelect },
      },
    }),
    saleIds.length
      ? prisma.saleComment.findMany({
          where: { saleId: { in: saleIds } },
          orderBy: { createdAt: 'desc' },
          include: {
            author: { select: { id: true, name: true, avatarUrl: true } },
            files: { select: linkedSaleFileSelect },
          },
        })
      : Promise.resolve([]),
  ]);

  if (!saleComments.length) {
    return projectComments;
  }

  const mappedSaleComments = saleComments.map(({ saleId: _saleId, files, ...comment }) => ({
    ...comment,
    projectId,
    files: files.map(({ saleId: _fileSaleId, ...file }) => ({
      ...file,
      projectId,
    })),
  }));

  // Evita mostrar la copia replicada cuando el comentario ya existe en el proyecto.
  const seen = new Set(projectComments.map(commentKey));
  const uniqueSaleComments = mappedSaleComments.filter((comment) => {
    const key = commentKey(comment);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return [...projectComments, ...uniqueSaleComments].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
};

export const createProjectComment = async (
  projectId: string,
  body: string,
  fileIds: string[],
  actor: User,
) => {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new NotFoundError('El proyecto no existe');

  const comment = await prisma.projectComment.create({
    data: {
      projectId,
      authorId: actor.id,
      body,
    },
    include: {
      author: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  if (fileIds.length) {
    await prisma.projectFile.updateMany({
      where: { projectId, commentId: null, id: { in: fileIds } },
      data: { commentId: comment.id },
    });
  }

  await logActivity({
    userId: actor.id,
    action: 'CREATE',
    entityType: 'PROJECT',
    entityId: projectId,
    description: `Comentario agregado al proyecto: ${project.name}`,
    metadata: { commentId: comment.id, attachments: fileIds.length },
  });

  return getProjectComment(comment.id);
};

const getProjectComment = (id: string) =>
  prisma.projectComment.findUniqueOrThrow({
    where: { id },
    include: {
      author: { select: { id: true, name: true, avatarUrl: true } },
      files: { select: projectFileSelect },
    },
  });

// ---------------------------------------------------------------------------
// Archivos del proyecto
// ---------------------------------------------------------------------------

export const listProjectFiles = async (projectId: string) => {
  const project = await findProjectWithSale(projectId);
  const linkedSaleId = project.opportunity?.sale?.id;

  const [projectFiles, saleFiles] = await Promise.all([
    prisma.projectFile.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      select: projectFileSelect,
    }),
    linkedSaleId
      ? prisma.saleFile.findMany({
          where: { saleId: linkedSaleId },
          orderBy: { createdAt: 'desc' },
          select: linkedSaleFileSelect,
        })
      : Promise.resolve([]),
  ]);

  if (!saleFiles.length) {
    return projectFiles;
  }

  const mappedSaleFiles = saleFiles.map(({ saleId: _saleId, ...file }) => ({
    ...file,
    projectId,
  }));

  return [...projectFiles, ...mappedSaleFiles].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
};

export const uploadProjectFile = async (
  projectId: string,
  file: {
    originalName: string;
    storedName: string;
    mimeType: string;
    size: number;
    data: Buffer;
  },
  actor: User,
) => {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) {
    throw new NotFoundError('El proyecto no existe');
  }

  validateFileIntegrity(file.data, file.mimeType, file.originalName);

  const created = await prisma.projectFile.create({
    data: {
      projectId,
      originalName: file.originalName,
      storedName: file.storedName,
      mimeType: file.mimeType || 'application/octet-stream',
      size: file.size,
      data: new Uint8Array(file.data),
      uploadedById: actor.id,
    },
    select: projectFileSelect,
  });

  await logActivity({
    userId: actor.id,
    action: 'UPLOAD',
    entityType: 'PROJECT',
    entityId: projectId,
    description: `Archivo subido al proyecto ${project.name}: ${created.originalName}`,
    metadata: { fileId: created.id, storedName: created.storedName },
  });

  return created;
};

/**
 * Recupera el contenido de un archivo para descargarlo. Prioriza el binario
 * guardado en la base de datos y, si es un registro antiguo sin `data`, intenta
 * leerlo del disco.
 */
export const getProjectFileForDownload = async (projectId: string, fileId: string) => {
  const file = await prisma.projectFile.findFirst({
    where: { id: fileId, projectId },
    select: {
      id: true,
      originalName: true,
      mimeType: true,
      size: true,
      storedName: true,
      data: true,
    },
  });
  if (file) {
    const data = file.data ?? (await readProjectFile(file.storedName));
    if (!data) {
      throw new NotFoundError(
        'Este archivo se subió antes de habilitar el almacenamiento en la base de datos y ya no está disponible. Vuelve a subirlo.',
      );
    }

    return { ...file, data };
  }

  const project = await findProjectWithSale(projectId);
  const linkedSaleId = project.opportunity?.sale?.id;
  if (linkedSaleId) {
    const saleFile = await prisma.saleFile.findFirst({
      where: { id: fileId, saleId: linkedSaleId },
      select: {
        id: true,
        originalName: true,
        mimeType: true,
        size: true,
        storedName: true,
        data: true,
      },
    });
    if (saleFile) {
      return saleFile;
    }
  }

  throw new NotFoundError('El archivo no existe en este proyecto');
};

export const deleteProjectFile = async (
  projectId: string,
  fileId: string,
  actor: User,
) => {
  const file = await prisma.projectFile.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      projectId: true,
      uploadedById: true,
      storedName: true,
      originalName: true,
    },
  });
  if (file && file.projectId === projectId) {
    const isOwner = file.uploadedById === actor.id;
    if (actor.role !== 'ADMIN' && !isOwner) {
      throw new ForbiddenError('Solo puedes eliminar los archivos que subiste tú');
    }

    await prisma.projectFile.delete({ where: { id: fileId } });
    removeProjectFile(file.storedName);

    await logActivity({
      userId: actor.id,
      action: 'DELETE',
      entityType: 'PROJECT',
      entityId: projectId,
      description: `Archivo eliminado del proyecto: ${file.originalName}`,
      metadata: { fileId },
    });
    return;
  }

  const project = await findProjectWithSale(projectId);
  const linkedSaleId = project.opportunity?.sale?.id;
  if (linkedSaleId) {
    const saleFile = await prisma.saleFile.findFirst({
      where: { id: fileId, saleId: linkedSaleId },
      select: {
        id: true,
        uploadedById: true,
        originalName: true,
      },
    });
    if (saleFile) {
      const isOwner = saleFile.uploadedById === actor.id;
      if (actor.role !== 'ADMIN' && !isOwner) {
        throw new ForbiddenError('Solo puedes eliminar los archivos que subiste tú');
      }

      await prisma.saleFile.delete({ where: { id: fileId } });

      await logActivity({
        userId: actor.id,
        action: 'DELETE',
        entityType: 'SALE',
        entityId: linkedSaleId,
        description: `Archivo eliminado de la venta: ${saleFile.originalName}`,
        metadata: { fileId, fromProjectId: projectId },
      });
      return;
    }
  }

  throw new NotFoundError('El archivo no existe en este proyecto');
};
