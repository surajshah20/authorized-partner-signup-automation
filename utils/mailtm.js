/**
 * Minimal client for the free Mail.tm disposable-email API (https://docs.mail.tm).
 * Used so the email OTP step needs no human: we create a fresh inbox per run,
 * sign up with that address, then poll the inbox and pull the 6-digit code.
 */
const crypto = require('crypto');

const API = (process.env.MAIL_TM_API || 'https://api.mail.tm').replace(/\/+$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, { method = 'GET', token, body } = {}, attempts = 4) {
  for (let i = 1; i <= attempts; i++) {
    const res = await fetch(API + path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return res.status === 204 ? null : res.json();
    // Mail.tm rate-limits (429) and occasionally 5xx: back off and retry.
    if ((res.status === 429 || res.status >= 500) && i < attempts) {
      await sleep(1500 * i);
      continue;
    }
    throw new Error(`Mail.tm ${method} ${path} -> HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

const members = (data) => (Array.isArray(data) ? data : data?.['hydra:member'] || []);

/** Creates a new inbox and returns { address, token, domain }. */
async function createInbox(prefix = 'qa.signup') {
  const domains = members(await api('/domains'));
  const domain = (domains.find((d) => d.isActive) || {}).domain;
  if (!domain) throw new Error('Mail.tm returned no active domain');

  const password = 'Inbox!' + crypto.randomBytes(8).toString('hex');
  const requested = `${prefix}.${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}@${domain}`;
  const account = await api('/accounts', { method: 'POST', body: { address: requested, password } });
  const address = (account && account.address) || requested;

  // Mail.tm can take a few seconds before a new inbox accepts logins, so retry.
  let lastErr;
  for (let i = 1; i <= 8; i++) {
    await sleep(2000);
    try {
      const { token } = await api('/token', { method: 'POST', body: { address, password } }, 1);
      return { address, token, domain };
    } catch (e) {
      lastErr = e;
      console.log(`[signup] Mail.tm login not ready yet (attempt ${i}/8)`);
    }
  }
  throw lastErr;
}

/** Pulls the first standalone 6-digit number out of an email (text or HTML). */
function extractOtp(msg) {
  const html = [].concat(msg.html || []).join(' ').replace(/<[^>]+>/g, ' ');
  const text = `${msg.subject || ''}\n${msg.text || ''}\n${html}`;
  const near = text.match(/(?:otp|code|verification)[^\d]{0,80}(\d{6})(?!\d)/i);
  if (near) return near[1];
  const any = text.match(/(?<!\d)(\d{6})(?!\d)/);
  return any ? any[1] : null;
}

/** Polls the inbox until an OTP email arrives (or timeout). */
async function waitForOtp(token, { timeoutMs = 120_000, pollMs = 3000, log = console.log } = {}) {
  const deadline = Date.now() + timeoutMs;
  const seen = new Set();
  while (Date.now() < deadline) {
    for (const m of members(await api('/messages', { token }))) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      const full = await api(`/messages/${m.id}`, { token });
      const otp = extractOtp(full);
      if (otp) {
        log(`OTP email received: "${full.subject}"`);
        return otp;
      }
    }
    await sleep(pollMs);
  }
  throw new Error(`No OTP email received within ${timeoutMs / 1000}s`);
}

module.exports = { createInbox, waitForOtp, extractOtp };
