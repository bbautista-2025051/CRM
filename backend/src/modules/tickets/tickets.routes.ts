import { Router } from 'express';
import { csrfProtection } from '../../middlewares/csrf';
import { saleFileUpload } from '../../middlewares/upload';
import { validate } from '../../middlewares/validate';
import { requireAuth } from '../../middlewares/auth';
import { idParamSchema } from '../../utils/zod';
import * as controller from './tickets.controller';
import {
  createTicketBodySchema,
  ticketCommentBodySchema,
  ticketFileParamsSchema,
  ticketListQuerySchema,
  updateTicketBodySchema,
} from './tickets.schemas';

export const ticketsRouter = Router();

ticketsRouter.use(requireAuth);

ticketsRouter.get('/', validate({ query: ticketListQuerySchema }), controller.list);
ticketsRouter.get('/assignees', controller.assignees);
ticketsRouter.get('/:id', validate({ params: idParamSchema }), controller.getById);
ticketsRouter.post(
  '/',
  csrfProtection,
  validate({ body: createTicketBodySchema }),
  controller.create,
);
ticketsRouter.patch(
  '/:id',
  csrfProtection,
  validate({ params: idParamSchema, body: updateTicketBodySchema }),
  controller.update,
);
ticketsRouter.delete(
  '/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  controller.remove,
);

ticketsRouter.get(
  '/:id/comments',
  validate({ params: idParamSchema }),
  controller.listComments,
);
ticketsRouter.post(
  '/:id/comments',
  csrfProtection,
  validate({ params: idParamSchema, body: ticketCommentBodySchema }),
  controller.createComment,
);

ticketsRouter.post(
  '/:id/files',
  csrfProtection,
  validate({ params: idParamSchema }),
  saleFileUpload.single('file'),
  controller.uploadFile,
);
ticketsRouter.get(
  '/:id/files/:fileId/download',
  validate({ params: ticketFileParamsSchema }),
  controller.downloadFile,
);
ticketsRouter.delete(
  '/:id/files/:fileId',
  csrfProtection,
  validate({ params: ticketFileParamsSchema }),
  controller.removeFile,
);
