// Outgoing mail. With SMTP_URL set, sends via src/smtp.js. Without it, in development the message
// (including the reset link) is written to the log; in production only a warning without the link.
import { sendMail } from './smtp.js';

/**
 * @param {{config: object, log: import('fastify').FastifyBaseLogger, onSend?: (msg: object) => void}} options
 */
export function createMailer({ config, log, onSend }) {
  const from = config.mailFrom || `Wordroom <noreply@${config.publicUrl ? new URL(config.publicUrl).hostname : 'localhost'}>`;
  const heloName = config.publicUrl ? new URL(config.publicUrl).hostname : 'localhost';

  async function send(msg) {
    const message = { from, ...msg };
    onSend?.(message);
    if (config.smtpUrl) {
      await sendMail(config.smtpUrl, message, { heloName });
      log.info({ kind: msg.kind }, 'mail sent');
      return;
    }
    if (msg.kind === 'code_admin') {
      if (!onSend) throw new Error('Admin email delivery is unavailable');
      return;
    }
    if (!config.production) {
      // Development only: the link is needed to test the reset flow without a mail server.
      log.info({ to: msg.to, link: msg.link, code: msg.code }, `mail (SMTP_URL not set, not sent): ${msg.subject}`);
    } else {
      log.warn({ kind: msg.kind }, 'SMTP_URL is not set: mail was not sent');
    }
  }

  const CODE_TEXT = {
    admin: ['Подтверждение входа в панель Wordroom', 'Запрошен доступ к панели управления. Никому не передавай этот код.'],
    register: ['Код для регистрации в Wordroom', 'Кто-то (надеемся, ты) регистрируется в Wordroom с этим адресом.'],
    link: ['Код для привязки почты к Wordroom', 'Этот адрес привязывают к аккаунту Wordroom.'],
  };

  return {
    send,
    /** @param {string} to @param {string} code 6 digits @param {'register'|'link'|'admin'} purpose */
    sendCode(to, code, purpose) {
      const [subject, intro] = CODE_TEXT[purpose] ?? CODE_TEXT.register;
      return send({
        kind: `code_${purpose}`,
        to,
        code,
        subject: `${code} — ${subject.toLowerCase()}`,
        text: [
          'Привет.',
          '',
          intro,
          'Введи этот код на сайте, он действует 15 минут:',
          '',
          `    ${code}`,
          '',
          'Никому не сообщай код. Если это был не ты, просто удали письмо: без кода аккаунт не создать.',
          '',
          '— Wordroom',
        ].join('\n'),
      });
    },
    /** @param {string} to @param {string} link */
    sendEmailVerification(to, link) {
      return send({
        kind: 'email_verification',
        to,
        link,
        subject: 'Подтверди почту для Wordroom',
        text: [
          'Привет.',
          '',
          'Этот адрес указали при регистрации в Wordroom.',
          'Чтобы подтвердить почту, открой ссылку в течение суток:',
          '',
          link,
          '',
          'Подтверждённая почта нужна, чтобы восстановить доступ к аккаунту и прогрессу.',
          'Если ты не регистрировался, просто удали письмо.',
          '',
          '— Wordroom',
        ].join('\n'),
      });
    },
    /** @param {string} to @param {string} link */
    sendPasswordReset(to, link) {
      return send({
        kind: 'password_reset',
        to,
        link,
        subject: 'Сброс пароля Wordroom',
        text: [
          'Привет.',
          '',
          'Для твоего аккаунта Wordroom запросили сброс пароля.',
          'Чтобы задать новый пароль, открой ссылку в течение часа:',
          '',
          link,
          '',
          'Если это был не ты, просто удали письмо: пароль останется прежним.',
          '',
          '— Wordroom',
        ].join('\n'),
      });
    },
  };
}
