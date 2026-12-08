// POST /api/telegram/webhook — Telegram bot updates in webhook mode (see bot.js). Telegram proves itself with
// the secret token set in setWebhook; the answer to a command goes back in the response body
// ({method: 'sendMessage', ...}), so replying needs no outgoing request.
import { timingSafeEqual } from 'node:crypto';
import { botReply, webhookSecret } from '../bot.js';

/** @param {import('fastify').FastifyInstance} app */
export default async function telegramRoutes(app) {
  const { config } = app;
  if (!config.telegramBotToken || !config.telegramBot || config.telegramBotMode !== 'webhook' || !config.publicUrl) return;
  const expected = Buffer.from(webhookSecret(config.telegramBotToken));

  app.post(
    '/api/telegram/webhook',
    // Telegram's servers share a few IPs: the global per-IP limit must not drop updates from busy chats.
    { config: { rateLimit: false }, bodyLimit: 256 * 1024 },
    async (request, reply) => {
      const given = Buffer.from(String(request.headers['x-telegram-bot-api-secret-token'] ?? ''));
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        reply.code(401);
        return { ok: false };
      }
      const answer = botReply(request.body, config.publicUrl);
      return answer ? { method: 'sendMessage', ...answer } : { ok: true };
    },
  );
}
