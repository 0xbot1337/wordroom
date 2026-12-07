// Mailer (SMTP client against a fake server, dev logging) and the Telegram bot (fake Bot API).
import assert from 'node:assert/strict';
import net from 'node:net';
import { describe, test } from 'node:test';
import { startBot } from '../src/bot.js';
import { createMailer } from '../src/mailer.js';
import { sendMail } from '../src/smtp.js';

function captureLog() {
  const lines = [];
  const rec = (level) => (obj, msg) => lines.push({ level, obj, msg: typeof obj === 'string' ? obj : msg });
  return { lines, log: { info: rec('info'), warn: rec('warn'), error: rec('error'), debug: rec('debug') } };
}

/** A tiny SMTP server that records one session. */
function fakeSmtp({ auth = false } = {}) {
  const session = { commands: [], data: '' };
  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    socket.write('220 fake.smtp ESMTP ready\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          session.data = buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          socket.write('250 2.0.0 queued\r\n');
          continue;
        }
        const i = buffer.indexOf('\r\n');
        if (i < 0) return;
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        session.commands.push(line);
        const verb = line.split(' ')[0].toUpperCase();
        if (verb === 'EHLO') socket.write(`250-fake.smtp hello\r\n250-SIZE 1000000\r\n${auth ? '250-AUTH PLAIN LOGIN\r\n' : ''}250 8BITMIME\r\n`);
        else if (verb === 'AUTH') socket.write('235 2.7.0 ok\r\n');
        else if (verb === 'MAIL' || verb === 'RCPT') socket.write('250 ok\r\n');
        else if (verb === 'DATA') {
          inData = true;
          socket.write('354 go ahead\r\n');
        } else if (verb === 'QUIT') {
          socket.end('221 bye\r\n');
        } else socket.write('500 unknown\r\n');
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, session, port: server.address().port })));
}

describe('mail', () => {
  test('SMTP client delivers a UTF-8 message with AUTH PLAIN', async () => {
    const { server, session, port } = await fakeSmtp({ auth: true });
    try {
      await sendMail(`smtp://mailer%40example.com:p%40ss@127.0.0.1:${port}`, {
        from: 'Wordroom <noreply@example.com>',
        to: 'learner@example.com',
        subject: 'Сброс пароля Wordroom',
        text: 'Привет.\n.точка в начале строки\nhttps://wordroom.example/#/reset?token=abc',
      });
      const auth = session.commands.find((c) => c.startsWith('AUTH PLAIN '));
      assert.equal(Buffer.from(auth.slice(11), 'base64').toString(), '\0mailer@example.com\0p@ss');
      assert.ok(session.commands.includes('MAIL FROM:<noreply@example.com>'));
      assert.ok(session.commands.includes('RCPT TO:<learner@example.com>'));
      assert.match(session.data, /^Subject: =\?UTF-8\?B\?/m);
      const body = session.data.split('\r\n\r\n')[1].replace(/\r\n/g, '');
      const text = Buffer.from(body, 'base64').toString('utf8');
      assert.match(text, /Привет\./);
      assert.match(text, /token=abc/);
    } finally {
      server.close();
    }
  });

  test('createMailer sends through SMTP_URL when it is set', async () => {
    const { server, session, port } = await fakeSmtp();
    const { log } = captureLog();
    try {
      const mailer = createMailer({ config: { smtpUrl: `smtp://127.0.0.1:${port}`, mailFrom: 'noreply@example.com', publicUrl: 'https://wordroom.example' }, log });
      await mailer.sendPasswordReset('learner@example.com', 'https://wordroom.example/#/reset?token=XYZ');
      assert.ok(session.commands.some((c) => c === 'EHLO wordroom.example'));
      const text = Buffer.from(session.data.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8');
      assert.match(text, /token=XYZ/);
    } finally {
      server.close();
    }
  });

  test('without SMTP: the link is logged in development, never in production', async () => {
    const dev = captureLog();
    await createMailer({ config: { production: false }, log: dev.log }).sendPasswordReset('a@example.com', 'http://localhost/#/reset?token=SECRET1');
    assert.ok(dev.lines.some((l) => l.obj?.link?.includes('SECRET1')));

    const prod = captureLog();
    await createMailer({ config: { production: true, publicUrl: 'https://w.example' }, log: prod.log }).sendPasswordReset('a@example.com', 'https://w.example/#/reset?token=SECRET2');
    assert.ok(!JSON.stringify(prod.lines).includes('SECRET2'));
    assert.ok(prod.lines.some((l) => l.level === 'warn'));
  });
});

describe('telegram bot', () => {
  test('sets the menu button and answers /start with a Mini App button; never logs the token', async () => {
    const token = '42:SECRET-BOT-TOKEN';
    const calls = [];
    let served = false;
    const fetchImpl = async (url, init) => {
      const method = url.split('/').pop();
      assert.ok(url.startsWith(`https://api.telegram.org/bot${token}/`));
      const body = JSON.parse(init.body);
      calls.push({ method, body });
      let result = true;
      if (method === 'getUpdates') {
        if (!served) {
          served = true;
          result = [
            { update_id: 10, message: { message_id: 1, chat: { id: 555, type: 'private' }, text: '/start' } },
            { update_id: 11, message: { message_id: 2, chat: { id: 555, type: 'private' }, text: 'hello' } },
          ];
        } else {
          await new Promise((r) => setTimeout(r, 20));
          result = [];
        }
      }
      if (method === 'sendMessage' && body.chat_id === 999) return new Response(JSON.stringify({ ok: false, error_code: 403, description: 'Forbidden' }));
      return new Response(JSON.stringify({ ok: true, result }), { headers: { 'content-type': 'application/json' } });
    };
    const { lines, log } = captureLog();
    const bot = startBot({ token, publicUrl: 'https://wordroom.example', log, fetchImpl, pollTimeoutSec: 1 });
    await bot.ready;
    for (let i = 0; i < 50 && !calls.some((c) => c.method === 'sendMessage'); i++) await new Promise((r) => setTimeout(r, 10));
    await bot.stop();

    const menu = calls.find((c) => c.method === 'setChatMenuButton');
    assert.deepEqual(menu.body.menu_button, { type: 'web_app', text: 'Wordroom', web_app: { url: 'https://wordroom.example' } });
    const sent = calls.filter((c) => c.method === 'sendMessage');
    assert.equal(sent.length, 1, 'only /start is answered');
    assert.equal(sent[0].body.chat_id, 555);
    assert.deepEqual(sent[0].body.reply_markup.inline_keyboard, [[{ text: 'Открыть Wordroom', web_app: { url: 'https://wordroom.example' } }]]);
    const polls = calls.filter((c) => c.method === 'getUpdates');
    assert.equal(polls[1].body.offset, 12, 'acknowledges processed updates');
    assert.ok(!JSON.stringify(lines).includes('SECRET-BOT-TOKEN'));
  });
});
