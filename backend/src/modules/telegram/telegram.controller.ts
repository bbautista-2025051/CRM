import type { Request, Response } from 'express';
import { env } from '../../config/env';
import { asyncHandler } from '../../utils/asyncHandler';
import * as telegramService from './telegram.service';

export const webhook = asyncHandler(async (req: Request, res: Response) => {
  if (
    env.TELEGRAM_WEBHOOK_SECRET &&
    req.headers['x-telegram-bot-api-secret-token'] !== env.TELEGRAM_WEBHOOK_SECRET
  ) {
    res.status(403).json({ ok: false });
    return;
  }

  // Se responde 200 de inmediato para que Telegram no reintente el update.
  res.status(200).json({ ok: true });
  void telegramService.handleTelegramUpdate(req.body).catch((error) => {
    console.error('[telegram] Error procesando update:', error);
  });
});

export const status = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await telegramService.getTelegramStatus(req.auth.user.id);
  res.status(200).json({ data });
});

export const unlink = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  await telegramService.unlinkTelegram(req.auth.user.id);
  res.status(200).json({ message: 'Cuenta de Telegram desvinculada' });
});

export const test = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  await telegramService.sendTelegramTest(req.auth.user.id);
  res.status(200).json({ message: 'Mensaje de prueba enviado' });
});
