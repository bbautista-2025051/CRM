import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { BadRequestError } from '../../utils/errors';
import {
  uploadedFileOriginalName,
  uploadedFileStoredName,
} from '../../middlewares/upload';
import * as ticketsService from './tickets.service';

export const list = asyncHandler(async (req: Request, res: Response) => {
  const result = await ticketsService.listTickets(req.validated.query, req.auth?.user);
  res.status(200).json(result);
});

export const getById = asyncHandler(async (req: Request, res: Response) => {
  const ticket = await ticketsService.getTicket(req.validated.params.id);
  res.status(200).json({ data: ticket });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const ticket = await ticketsService.createTicket(
    req.validated.body.saleId,
    req.validated.body.assigneeId,
    req.auth.user,
  );
  res.status(201).json({ data: ticket, message: 'Ticket creado correctamente' });
});

export const assignees = asyncHandler(async (_req: Request, res: Response) => {
  const data = await ticketsService.listAssignees();
  res.status(200).json({ data });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const ticket = await ticketsService.updateTicketStage(
    req.validated.params.id,
    req.validated.body.stage,
    req.auth.user,
  );
  res.status(200).json({ data: ticket });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  await ticketsService.deleteTicket(req.validated.params.id, req.auth.user);
  res.status(204).send();
});

export const listComments = asyncHandler(async (req: Request, res: Response) => {
  const comments = await ticketsService.listTicketComments(req.validated.params.id);
  res.status(200).json({ data: comments });
});

export const createComment = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const comment = await ticketsService.createTicketComment(
    req.validated.params.id,
    req.validated.body.body,
    req.validated.body.fileIds ?? [],
    req.auth.user,
  );
  res.status(201).json({ data: comment });
});

export const uploadFile = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  if (!req.file) throw new BadRequestError('Selecciona un archivo para subir');
  const originalName = uploadedFileOriginalName(req.file.originalname);
  const file = await ticketsService.uploadTicketFile(
    req.validated.params.id,
    {
      originalName,
      storedName: uploadedFileStoredName(originalName),
      mimeType: req.file.mimetype.slice(0, 120),
      size: req.file.size,
      data: req.file.buffer,
    },
    req.auth.user,
  );
  res.status(201).json({ data: file });
});

export const downloadFile = asyncHandler(async (req: Request, res: Response) => {
  const { id, fileId } = req.validated.params;
  const file = await ticketsService.getTicketFile(id, fileId);
  const encodedName = encodeURIComponent(file.originalName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodedName}`);
  res.setHeader('Content-Length', file.data.length);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', 'sandbox');
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).end(file.data);
});

export const removeFile = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const { id, fileId } = req.validated.params;
  await ticketsService.deleteTicketFile(id, fileId, req.auth.user);
  res.status(204).send();
});
