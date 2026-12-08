// Minimal SMTP client (node:net / node:tls, no dependencies) for password-reset mail.
// SMTP_URL forms:
//   smtps://user:pass@smtp.example.com:465   implicit TLS
//   smtp://user:pass@smtp.example.com:587    STARTTLS (required when the server offers it or credentials are sent)
//   smtp://localhost:1025                    plain, no auth (local mail catchers)
//   smtp://relay.internal:25?tls=optional     plain allowed: a trusted relay on a private network
// A reset link is as good as a password for an hour, so mail to any host other than this machine is only
// sent over TLS (a network attacker could otherwise strip STARTTLS and read the link), unless ?tls=optional.
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';

class SmtpConnection {
  constructor(socket, timeoutMs) {
    this.timeoutMs = timeoutMs;
    this.responses = [];
    this.waiters = [];
    this.pending = [];
    this.error = null;
    this.attach(socket);
  }

  attach(socket) {
    if (this.socket) this.socket.removeAllListeners();
    this.socket = socket;
    this.buffer = '';
    socket.setTimeout(this.timeoutMs, () => socket.destroy(new Error('SMTP timeout')));
    socket.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8');
      this.drain();
    });
    socket.on('error', (err) => this.fail(err));
    socket.on('close', () => this.fail(new Error('SMTP connection closed')));
  }

  drain() {
    let i;
    while ((i = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, i).replace(/\r$/, '');
      this.buffer = this.buffer.slice(i + 1);
      this.pending.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        const response = { code: Number(line.slice(0, 3)), lines: this.pending.map((l) => l.slice(4)) };
        this.pending = [];
        const waiter = this.waiters.shift();
        if (waiter) waiter.resolve(response);
        else this.responses.push(response);
      }
    }
  }

  fail(err) {
    this.error ??= err;
    for (const w of this.waiters.splice(0)) w.reject(this.error);
  }

  read() {
    if (this.responses.length) return Promise.resolve(this.responses.shift());
    if (this.error) return Promise.reject(this.error);
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }

  /** Sends one command; `label` is what appears in errors (never the arguments, which may hold secrets). */
  async command(line, expected, label = line.split(' ')[0]) {
    this.socket.write(`${line}\r\n`);
    const res = await this.read();
    if (!expected.includes(res.code)) throw new Error(`SMTP ${label} rejected with ${res.code}`);
    return res;
  }

  close() {
    this.socket.removeAllListeners();
    this.socket.on('error', () => {});
    this.socket.end();
  }
}

function connect(options, secure) {
  return new Promise((resolve, reject) => {
    const socket = secure ? tls.connect(options) : net.connect(options);
    const ready = secure ? 'secureConnect' : 'connect';
    socket.once(ready, () => {
      socket.removeListener('error', reject);
      resolve(socket);
    });
    socket.once('error', reject);
  });
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1']);

/** True when the message may only travel over TLS (see the header comment). */
export function tlsRequired(smtpUrl) {
  const url = new URL(smtpUrl);
  const mode = (url.searchParams.get('tls') || '').toLowerCase();
  if (mode === 'required') return true;
  if (mode === 'optional') return false;
  return !LOOPBACK.has(url.hostname.replace(/^\[|\]$/g, ''));
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const addressOf = (s) => (/<([^<>\s]+@[^<>\s]+)>/.exec(s)?.[1] ?? s).trim();

function formatFrom(from) {
  const m = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(from);
  return m && m[1] ? `${encodeHeader(m[1].replace(/^"|"$/g, ''))} <${m[2]}>` : `<${addressOf(from)}>`;
}

export function buildMessage({ from, to, subject, text, domain = 'wordroom.local' }) {
  const body = b64(text.replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n');
  return [
    `From: ${formatFrom(from)}`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomBytes(12).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}

/**
 * Sends one plain-text message.
 * @param {string} smtpUrl
 * @param {{from: string, to: string, subject: string, text: string}} msg
 */
export async function sendMail(smtpUrl, msg, { timeoutMs = 20_000, heloName = 'localhost', tlsOptions = {} } = {}) {
  const url = new URL(smtpUrl);
  if (!['smtp:', 'smtps:'].includes(url.protocol)) throw new Error('SMTP_URL must start with smtp:// or smtps://');
  if (/[\r\n]/.test(msg.to + msg.from + msg.subject)) throw new Error('header injection attempt');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const implicitTls = url.protocol === 'smtps:';
  const port = Number(url.port) || (implicitTls ? 465 : 587);
  const user = decodeURIComponent(url.username);
  const pass = decodeURIComponent(url.password);
  const loopback = LOOPBACK.has(host);
  const mustEncrypt = tlsRequired(smtpUrl);
  const tlsBase = { host, servername: net.isIP(host) ? undefined : host, ...tlsOptions };

  const conn = new SmtpConnection(await connect(implicitTls ? { ...tlsBase, port } : { host, port }, implicitTls), timeoutMs);
  let secure = implicitTls;
  try {
    const greeting = await conn.read();
    if (greeting.code !== 220) throw new Error(`SMTP greeting ${greeting.code}`);
    let ehlo = await conn.command(`EHLO ${heloName}`, [250]);
    const offers = (name) => ehlo.lines.some((l) => l.toUpperCase().startsWith(name));
    // On this machine the mail never crosses a network, and the local MTA's certificate names the host
    // (e.g. a cPanel server's own name), not "localhost": skip STARTTLS there.
    if (!secure && !loopback && offers('STARTTLS')) {
      await conn.command('STARTTLS', [220]);
      const plain = conn.socket;
      plain.removeAllListeners();
      conn.attach(await connect({ ...tlsBase, socket: plain }, true));
      secure = true;
      ehlo = await conn.command(`EHLO ${heloName}`, [250]);
    }
    if (user) {
      if (!secure && !loopback) throw new Error('SMTP server offers no TLS; refusing to send credentials in clear text');
      const authLine = ehlo.lines.find((l) => l.toUpperCase().startsWith('AUTH')) ?? '';
      if (/\bPLAIN\b/i.test(authLine) || !/\bLOGIN\b/i.test(authLine)) {
        await conn.command(`AUTH PLAIN ${b64(`\0${user}\0${pass}`)}`, [235], 'AUTH');
      } else {
        await conn.command('AUTH LOGIN', [334], 'AUTH');
        await conn.command(b64(user), [334], 'AUTH');
        await conn.command(b64(pass), [235], 'AUTH');
      }
    }
    if (!secure && mustEncrypt) {
      throw new Error('SMTP server offers no TLS; refusing to send mail in clear text (add ?tls=optional to SMTP_URL for a trusted relay)');
    }
    await conn.command(`MAIL FROM:<${addressOf(msg.from)}>`, [250], 'MAIL FROM');
    await conn.command(`RCPT TO:<${msg.to}>`, [250, 251], 'RCPT TO');
    await conn.command('DATA', [354]);
    const data = buildMessage({ ...msg, domain: heloName }).replace(/^\./gm, '..');
    await conn.command(`${data}\r\n.`, [250], 'DATA body');
    await conn.command('QUIT', [221]).catch(() => {});
  } finally {
    conn.close();
  }
}
