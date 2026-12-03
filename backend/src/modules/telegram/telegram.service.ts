import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { BadRequestError } from '../../utils/errors';

const API_BASE = 'https://api.telegram.org';

type TelegramResult<T> = { ok: boolean; result?: T; description?: string };

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const digitsOnly = (value: string | null | undefined): string =>
  (value ?? '').replace(/\D/g, '');

const telegramCall = async <T>(
  method: string,
  payload: Record<string, unknown>,
): Promise<T | null> => {
  if (!env.TELEGRAM_BOT_TOKEN) return null;
  const response = await fetch(`${API_BASE}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as TelegramResult<T>;
  if (!data.ok) {
    throw new Error(`Telegram ${method}: ${data.description ?? 'error desconocido'}`);
  }
  return data.result ?? null;
};

export const sendTelegramMessage = async (
  chatId: string,
  text: string,
  extra: Record<string, unknown> = {},
): Promise<void> => {
  await telegramCall('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...extra,
  });
};

/** Envía una notificación al Telegram vinculado del usuario, si existe. */
export const notifyUserTelegram = async (
  userId: string,
  title: string,
  message: string,
  path?: string,
): Promise<void> => {
  if (!env.telegramEnabled) return;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { telegramChatId: true },
  });
  if (!user?.telegramChatId) return;

  const link = path ? `\n\n<a href="${env.appUrl}${path}">Abrir en el CRM</a>` : '';
  await sendTelegramMessage(
    user.telegramChatId,
    `🔔 <b>${escapeHtml(title)}</b>\n${escapeHtml(message)}${link}`,
  ).catch((error) => {
    console.error('[telegram] No se pudo enviar la notificación:', error);
  });
};

const WELCOME_TEXT =
  '👋 Hola. Para recibir las notificaciones del CRM en este chat, comparte tu ' +
  'número de teléfono con el botón de abajo.\n\n' +
  'El número debe ser el mismo que está registrado en tu usuario del CRM.';

const contactKeyboard = {
  keyboard: [[{ text: '📱 Compartir mi número', request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
};

const linkChatToPhone = async (
  chatId: string,
  phone: string,
): Promise<boolean> => {
  const contactDigits = digitsOnly(phone);
  if (contactDigits.length < 8) {
    await sendTelegramMessage(
      chatId,
      'No pude leer el número. Intenta compartirlo de nuevo con el botón.',
      { reply_markup: contactKeyboard },
    );
    return false;
  }

  const users = await prisma.user.findMany({
    where: { phone: { not: null } },
    select: { id: true, name: true, phone: true },
  });

  const matches = users.filter((user) => {
    const stored = digitsOnly(user.phone);
    if (stored.length < 8) return false;
    return (
      contactDigits.endsWith(stored.slice(-8)) || stored.endsWith(contactDigits.slice(-8))
    );
  });

  if (matches.length > 1) {
    await sendTelegramMessage(
      chatId,
      '⚠️ Ese número coincide con más de un usuario del CRM. Pide al administrador ' +
        'que revise los teléfonos registrados.',
    );
    return false;
  }

  const match = matches[0];

  if (!match) {
    await sendTelegramMessage(
      chatId,
      '❌ No encontré ese número en el CRM. Pide al administrador que lo agregue ' +
        'en tu usuario y vuelve a compartirlo.',
    );
    return false;
  }

  // Un mismo chat no puede quedar vinculado a dos usuarios.
  await prisma.user.updateMany({
    where: { telegramChatId: chatId, id: { not: match.id } },
    data: { telegramChatId: null, telegramLinkedAt: null },
  });

  await prisma.user.update({
    where: { id: match.id },
    data: {
      telegramChatId: chatId,
      telegramLinkedAt: new Date(),
      phone: match.phone,
    },
  });

  await sendTelegramMessage(
    chatId,
    `✅ Listo, <b>${escapeHtml(match.name)}</b>. Tu cuenta del CRM quedó vinculada.\n\n` +
      'Desde ahora recibirás aquí las notificaciones de tareas y recordatorios.',
    { reply_markup: { remove_keyboard: true } },
  );
  return true;
};

export const handleTelegramUpdate = async (update: {
  message?: {
    chat?: { id?: number | string };
    from?: { id?: number | string };
    text?: string;
    contact?: { phone_number?: string; user_id?: number | string };
  };
}): Promise<void> => {
  const message = update.message;
  const chatId = message?.chat?.id ? String(message.chat.id) : null;
  if (!message || !chatId) return;

  if (message.contact?.phone_number) {
    const senderId = message.from?.id ? String(message.from.id) : null;
    const contactOwnerId = message.contact.user_id
      ? String(message.contact.user_id)
      : null;

    // Solo se acepta un contacto que el propio remitente comparte de sí mismo.
    if (!senderId || !contactOwnerId || senderId !== contactOwnerId) {
      await sendTelegramMessage(
        chatId,
        '⚠️ Por seguridad solo puedes compartir tu propio número usando el botón ' +
          '“Compartir mi número”.',
        { reply_markup: contactKeyboard },
      );
      return;
    }

    await linkChatToPhone(chatId, message.contact.phone_number);
    return;
  }

  const text = (message.text ?? '').trim();

  if (text.startsWith('/start')) {
    await sendTelegramMessage(chatId, WELCOME_TEXT, { reply_markup: contactKeyboard });
    return;
  }

  if (text.startsWith('/desvincular')) {
    await prisma.user.updateMany({
      where: { telegramChatId: chatId },
      data: { telegramChatId: null, telegramLinkedAt: null },
    });
    await sendTelegramMessage(
      chatId,
      'Tu cuenta fue desvinculada. Puedes volver a vincularla compartiendo tu número.',
      { reply_markup: contactKeyboard },
    );
    return;
  }

  if (/^[\d\s+()-]{8,}$/.test(text)) {
    await linkChatToPhone(chatId, text);
    return;
  }

  await sendTelegramMessage(chatId, WELCOME_TEXT, { reply_markup: contactKeyboard });
};

export const getTelegramStatus = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { phone: true, telegramChatId: true, telegramLinkedAt: true },
  });

  let botUsername: string | null = null;
  if (env.telegramEnabled) {
    try {
      const me = await telegramCall<{ username?: string }>('getMe', {});
      botUsername = me?.username ?? null;
    } catch (error) {
      console.error('[telegram] No se pudo obtener el bot:', error);
    }
  }

  return {
    enabled: env.telegramEnabled,
    botUsername,
    phone: user?.phone ?? null,
    linked: Boolean(user?.telegramChatId),
    linkedAt: user?.telegramLinkedAt ?? null,
  };
};

export const unlinkTelegram = async (userId: string): Promise<void> => {
  await prisma.user.update({
    where: { id: userId },
    data: { telegramChatId: null, telegramLinkedAt: null },
  });
};

export const sendTelegramTest = async (userId: string): Promise<void> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { telegramChatId: true },
  });
  if (!user?.telegramChatId) {
    throw new BadRequestError('Tu cuenta todavía no está vinculada con Telegram.');
  }
  await sendTelegramMessage(
    user.telegramChatId,
    '✅ Prueba del CRM: si ves este mensaje, las notificaciones ya llegan a tu Telegram.',
  );
};

/** Registra el webhook del bot al arrancar el backend. */
export const configureTelegramWebhook = async (): Promise<void> => {
  if (!env.telegramEnabled) return;
  try {
    await telegramCall('setWebhook', {
      url: `${env.appUrl}/api/telegram/webhook`,
      ...(env.TELEGRAM_WEBHOOK_SECRET
        ? { secret_token: env.TELEGRAM_WEBHOOK_SECRET }
        : {}),
      allowed_updates: ['message'],
      drop_pending_updates: false,
    });
    console.log('[telegram] Webhook configurado.');
  } catch (error) {
    console.error('[telegram] No se pudo configurar el webhook:', error);
  }
};
