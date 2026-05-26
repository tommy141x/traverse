// SMTP email utility for Cloudflare Workers
// Uses the cloudflare:sockets TCP API for direct SMTP

declare module "cloudflare:sockets" {
	export interface Socket {
		readable: ReadableStream<Uint8Array>;
		writable: WritableStream<Uint8Array>;
		startTls(): Socket;   // ← add this line
		close(): Promise<void>;
	}
	export function connect(
		address: { hostname: string; port: number },
		options?: { secureTransport?: "on" | "off" | "starttls" },
	): Socket;
}

export interface SmtpConfig {
	host: string;
	port: number;
	secure: boolean; // true = SMTPS port 465, false = STARTTLS port 587
	user: string;
	pass: string;
	fromEmail: string;
	fromName: string;
}

function b64(str: string): string {
	const bytes = new TextEncoder().encode(str);
	let bin = "";
	for (const b of bytes) bin += String.fromCharCode(b);
	return btoa(bin);
}

class SmtpSession {
	private r: ReadableStreamDefaultReader<Uint8Array>;
	private w: WritableStreamDefaultWriter<Uint8Array>;
	private dec = new TextDecoder();
	private enc = new TextEncoder();
	private buf = "";

	constructor(socket: import("cloudflare:sockets").Socket) {
		this.r = socket.readable.getReader();
		this.w = socket.writable.getWriter();
	}

	async read(): Promise<{ code: number; text: string }> {
		while (true) {
			while (this.buf.includes("\r\n")) {
				const i = this.buf.indexOf("\r\n");
				const line = this.buf.slice(0, i);
				this.buf = this.buf.slice(i + 2);
				// "NNN " = final line of response; "NNN-" = continuation
				if (line.length >= 4 && line[3] === " ") {
					return { code: parseInt(line, 10), text: line.slice(4) };
				}
			}
			const { done, value } = await this.r.read();
			if (done) throw new Error("SMTP: connection closed unexpectedly");
			this.buf += this.dec.decode(value, { stream: true });
		}
	}

	async write(data: string) {
		await this.w.write(this.enc.encode(data));
	}

	async cmd(line: string) {
		await this.write(line + "\r\n");
		return this.read();
	}

	expect(res: { code: number; text: string }, expected: number, label: string) {
		if (res.code !== expected) {
			throw new Error(`SMTP ${label}: expected ${expected}, got ${res.code} — ${res.text}`);
		}
	}

	release() {
		try { this.r.releaseLock(); } catch { /* empty */ }
		try { this.w.releaseLock(); } catch { /* empty */ }
	}

	upgrade(socket: import("cloudflare:sockets").Socket) {
		try { this.r.releaseLock(); } catch { /* empty */ }
		try { this.w.releaseLock(); } catch { /* empty */ }
		this.buf = "";
		this.r = socket.readable.getReader();
		this.w = socket.writable.getWriter();
	}
}

function buildMime(
	from: string,
	to: string,
	subject: string,
	html: string,
	text?: string,
): string {
	const boundary = `_bound${Date.now()}${Math.random().toString(36).slice(2)}`;
	const date = new Date().toUTCString();
	let out = `From: ${from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nDate: ${date}\r\nMIME-Version: 1.0\r\n`;

	if (html && text) {
		out += `Content-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n`;
		out += `--${boundary}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}\r\n\r\n`;
		out += `--${boundary}\r\nContent-Type: text/html; charset=utf-8\r\n\r\n${html}\r\n\r\n`;
		out += `--${boundary}--\r\n`;
	} else {
		const ct = html ? "text/html" : "text/plain";
		out += `Content-Type: ${ct}; charset=utf-8\r\n\r\n${html || text || ""}\r\n`;
	}
	return out;
}

export async function sendSmtpEmail(
	config: SmtpConfig,
	to: string,
	subject: string,
	html: string,
	text?: string,
): Promise<void> {
	const { connect } = await import("cloudflare:sockets");

	const socket = connect(
		{ hostname: config.host, port: config.port },
		{ secureTransport: config.secure ? "on" : "starttls" },
	);

	let activeSocket: import("cloudflare:sockets").Socket = socket;
	const smtp = new SmtpSession(socket);

	try {
		const greeting = await smtp.read();
		smtp.expect(greeting, 220, "greeting");

		const ehlo = await smtp.cmd("EHLO traverse");
		smtp.expect(ehlo, 250, "EHLO");

		if (!config.secure) {
			const starttlsRes = await smtp.cmd("STARTTLS");
			smtp.expect(starttlsRes, 220, "STARTTLS");
			activeSocket = socket.startTls();
			smtp.upgrade(activeSocket);
			const ehlo2 = await smtp.cmd("EHLO traverse");
			smtp.expect(ehlo2, 250, "EHLO after TLS");
		}

		const authInit = await smtp.cmd("AUTH LOGIN");
		smtp.expect(authInit, 334, "AUTH LOGIN");

		const userRes = await smtp.cmd(b64(config.user));
		smtp.expect(userRes, 334, "AUTH username");

		const passRes = await smtp.cmd(b64(config.pass));
		smtp.expect(passRes, 235, "AUTH password");

		const mailFrom = await smtp.cmd(`MAIL FROM:<${config.fromEmail}>`);
		smtp.expect(mailFrom, 250, "MAIL FROM");

		const rcptTo = await smtp.cmd(`RCPT TO:<${to}>`);
		smtp.expect(rcptTo, 250, "RCPT TO");

		const data = await smtp.cmd("DATA");
		smtp.expect(data, 354, "DATA");

		const fromHeader = config.fromName
			? `"${config.fromName.replace(/"/g, '\\"')}" <${config.fromEmail}>`
			: config.fromEmail;

		const body = buildMime(fromHeader, to, subject, html, text);
		await smtp.write(body + "\r\n.\r\n");

		const sent = await smtp.read();
		smtp.expect(sent, 250, "message accepted");

		await smtp.cmd("QUIT");
	} finally {
		smtp.release();
		await activeSocket.close().catch(() => { /* empty */ });
	}
}

// ── HTML email templates ──────────────────────────────────────────────────────

export function invitationEmailHtml(opts: {
	orgName: string;
	inviterName: string;
	inviteUrl: string;
}): { html: string; text: string } {
	const { orgName, inviterName, inviteUrl } = opts;

	const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:system-ui,sans-serif;background:#0f0f0f;color:#e4e4e7;margin:0;padding:40px 20px">
  <div style="max-width:480px;margin:0 auto">
    <h1 style="font-size:24px;font-weight:900;margin:0 0 8px">${escHtml(orgName)}</h1>
    <p style="font-size:14px;color:#a1a1aa;margin:0 0 32px">You've been invited to join the workspace.</p>
    <div style="background:#18181b;border:1px solid #27272a;border-radius:12px;padding:24px;margin-bottom:24px">
      <p style="font-size:14px;margin:0 0 20px">
        <strong>${escHtml(inviterName)}</strong> has invited you to join <strong>${escHtml(orgName)}</strong>.
      </p>
      <a href="${escHtml(inviteUrl)}"
         style="display:inline-block;background:#06b6d4;color:#fff;font-size:14px;font-weight:700;padding:10px 24px;border-radius:8px;text-decoration:none">
        Accept Invitation
      </a>
    </div>
    <p style="font-size:12px;color:#52525b;margin:0">
      This invitation expires in 48 hours. If you didn't expect this, ignore this email.
    </p>
  </div>
</body>
</html>`;

	const text = `You've been invited to join ${orgName}\n\n${inviterName} has invited you to join ${orgName}.\n\nAccept your invitation here:\n${inviteUrl}\n\nThis invitation expires in 48 hours.`;

	return { html, text };
}

export function statusChangeEmailHtml(opts: {
	orgName: string;
	requestTitle: string;
	newStatus: string;
	requestUrl: string;
	comment?: string;
}): { html: string; text: string } {
	const { orgName, requestTitle, newStatus, requestUrl, comment } = opts;

	const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:system-ui,sans-serif;background:#0f0f0f;color:#e4e4e7;margin:0;padding:40px 20px">
  <div style="max-width:480px;margin:0 auto">
    <h1 style="font-size:20px;font-weight:900;margin:0 0 8px">${escHtml(orgName)}</h1>
    <p style="font-size:13px;color:#a1a1aa;margin:0 0 24px">Your request status has been updated.</p>
    <div style="background:#18181b;border:1px solid #27272a;border-radius:12px;padding:24px;margin-bottom:24px">
      <p style="font-size:13px;color:#a1a1aa;margin:0 0 6px">Request</p>
      <p style="font-size:15px;font-weight:700;margin:0 0 16px">${escHtml(requestTitle)}</p>
      <p style="font-size:13px;color:#a1a1aa;margin:0 0 6px">New Status</p>
      <p style="font-size:14px;font-weight:700;margin:0 0 20px;text-transform:uppercase;letter-spacing:0.05em">${escHtml(newStatus)}</p>
      ${comment ? `<p style="font-size:13px;color:#a1a1aa;margin:0 0 6px">Note from team</p><p style="font-size:13px;margin:0 0 20px">${escHtml(comment)}</p>` : ""}
      <a href="${escHtml(requestUrl)}"
         style="display:inline-block;background:#06b6d4;color:#fff;font-size:13px;font-weight:700;padding:9px 20px;border-radius:8px;text-decoration:none">
        View Request
      </a>
    </div>
  </div>
</body>
</html>`;

	const text = `${orgName}: Request status update\n\nYour request "${requestTitle}" has been updated to: ${newStatus}\n${comment ? `\nNote: ${comment}\n` : ""}\nView the request: ${requestUrl}`;

	return { html, text };
}

function escHtml(s: string): string {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
