import type { Prisma } from '@prisma/client';
import { notifyUserTelegram } from '../modules/telegram/telegram.service';

export const createTaskAssignmentNotification = async (
  tx: Prisma.TransactionClient,
  input: {
    recipientId: string;
    taskId: string;
    taskTitle: string;
    projectName: string;
  },
) => {
  const message = `Se te asignó "${input.taskTitle}" en el proyecto "${input.projectName}".`;
  const notification = await tx.notification.create({
    data: {
      recipientId: input.recipientId,
      taskId: input.taskId,
      title: 'Te asignaron una tarea',
      message,
    },
  });

  void notifyUserTelegram(
    input.recipientId,
    'Te asignaron una tarea',
    message,
    `/team/task/${input.taskId}`,
  );

  return notification;
};
