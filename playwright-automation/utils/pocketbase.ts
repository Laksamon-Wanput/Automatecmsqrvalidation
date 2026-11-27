import { requireEnv } from './env';

// Read-only access to PocketBase UAT (superuser) — used to get the Agent Portal invite link
// of accounts the tests create (collection cms_invite_links, field url).
// PB_URL may be the API root (https://…/api) or the admin page (https://…/api/_/#/login).
const apiBase = () => requireEnv('PB_URL').replace(/\/_\/.*$/, '').replace(/\/+$/, '') + '/api';

let cached: { token: string; at: number } | undefined;

async function superuserToken(): Promise<string> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.token;
  const res = await fetch(`${apiBase()}/collections/_superusers/auth-with-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: requireEnv('PB_ADMIN_EMAIL'), password: requireEnv('PB_ADMIN_PASSWORD') }),
  });
  const body = (await res.json().catch(() => ({}))) as { token?: string; message?: string };
  if (!res.ok || !body.token) {
    throw new Error(`PocketBase superuser login failed (${res.status} ${body.message ?? ''}). Check PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD in .env`);
  }
  cached = { token: body.token, at: Date.now() };
  return body.token;
}

type PbRecord = Record<string, unknown> & { id: string };

async function firstRecord(collection: string, filter: string, sort = '-created'): Promise<PbRecord | undefined> {
  const qs = new URLSearchParams({ filter, sort, perPage: '1' });
  const res = await fetch(`${apiBase()}/collections/${collection}/records?${qs}`, {
    headers: { Authorization: await superuserToken() },
  });
  if (!res.ok) throw new Error(`PocketBase read ${collection} failed: ${res.status}`);
  const body = (await res.json()) as { items?: PbRecord[] };
  return body.items?.[0];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Invite link (cms_invite_links.url) of the account with this email. Waits up to `timeoutMs`. */
export async function inviteLinkUrl(email: string, timeoutMs = 15_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const account = await firstRecord('accounts', `email = "${email}"`);
    const link = account && (await firstRecord('cms_invite_links', `account = "${account.id}"`));
    if (link && typeof link.url === 'string' && link.url) return link.url;
    if (Date.now() > deadline) {
      throw new Error(account ? `No cms_invite_links record for ${email}` : `No account ${email} in PocketBase`);
    }
    await sleep(1_000);
  }
}
