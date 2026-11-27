import { test, expect } from '../../../fixtures/test';
import type { NewUser } from '../../../pages/UserFormPage';
import { AgentPortalPage, expectedMenus, PORTAL_MENUS } from '../../../pages/AgentPortalPage';
import plan from '../../../test-data/testplan-v1.2.3-user-management.json';
import { cms, uniqueEmail } from '../../../utils/data';

// TestPlanIt run: QB - QR Validator : V1.2.3 (UAT) — Agent Portal cases.
// "Open the invitation email > click Agent Portal" is replaced by reading the invite link from
// PocketBase (cms_invite_links.url); the OTP is PORTAL_OTP (000000 on UAT). The email itself is not read.

const adminEvQr = (): NewUser => ({
  email: uniqueEmail('portal-admin'),
  role: 'Admin',
  ev: { record: 'Shuttle bus records', routes: cms.routes.slice(0, 1) },
  qr: { record: 'User records', locations: cms.locations.slice(0, 1) },
});
const viewerPassenger = (): NewUser => ({
  email: uniqueEmail('portal-viewer'),
  role: 'Viewer',
  ev: { record: 'Passenger records', routes: cms.routes.slice(0, 1) },
});
const viewerQr = (): NewUser => ({
  email: uniqueEmail('portal-viewer-qr'),
  role: 'Viewer',
  qr: { record: 'User records', locations: cms.locations.slice(0, 1) },
});

const sorted = (a: string[]) => [...a].sort();

async function expectMenusFollowPermission(p: AgentPortalPage, user: NewUser) {
  const expected = expectedMenus(user);
  await test.step(`Sidebar shows only: ${expected.join(', ')}`, async () => {
    await expect.poll(async () => sorted(await p.menus())).toEqual(sorted(expected));
  });
  await test.step('Menus not given in CMS are hidden', async () => {
    const hidden = PORTAL_MENUS.filter((m) => !expected.includes(m));
    for (const m of hidden) await expect(p.page.getByRole('menuitem', { name: m, exact: true })).toHaveCount(0);
  });
}

async function signInFromInvite(portal: { open: () => Promise<AgentPortalPage>; inviteUrl: (e: string) => Promise<string> }, email: string) {
  const url = await test.step('Get the Agent Portal link of the account (cms_invite_links.url)', () => portal.inviteUrl(email));
  const p = await portal.open();
  await test.step('Open the link, fill OTP, Verify', () => p.signIn(url));
  await test.step("System redirects to dashboard 'Agent Portal'", async () => {
    await expect(p.page).toHaveURL(/\/dashboard\//);
  });
  return { p, url };
}

test.describe('Agent Portal', () => {
  test('[1243] Verify when the user submitted OTP correcttly', async ({ createUser, portal }) => {
    const user = await createUser(viewerPassenger());
    const { p } = await signInFromInvite(portal, user.email);
    await expectMenusFollowPermission(p, user);
  });

  test('[1248] Verify when the admin open portail following permission from CMS', async ({ createUser, portal }) => {
    const user = await createUser(adminEvQr());
    const { p } = await signInFromInvite(portal, user.email);
    await expectMenusFollowPermission(p, user);
  });

  test('[1249] Verify when the viewer open portail following permission from CMS', async ({ createUser, portal }) => {
    const user = await createUser(viewerQr());
    const { p } = await signInFromInvite(portal, user.email);
    await expectMenusFollowPermission(p, user);
  });

  test('[1240] Verify login on a second device when the account is already logged in', async ({ createUser, portal }) => {
    const user = await createUser(adminEvQr());
    const { p: userA, url } = await signInFromInvite(portal, user.email);
    await userA.menus(); // expand groups so another page can be clicked
    await test.step('User B signs in with the same account', async () => {
      const userB = await portal.open();
      await userB.signIn(url);
      await expect(userB.page).toHaveURL(/\/dashboard\//);
    });
    await test.step('User A clicks something on Agent Portal', async () => {
      await userA.page.getByRole('menuitem', { name: user.qr!.record, exact: true }).click();
    });
    await test.step("3. User A is navigated to 'You've been signed out'", async () => {
      await expect(userA.page).toHaveURL(/\/signed-out/);
      await expect(userA.signedOut).toBeVisible();
    });
  });

  test("[1247] Verify when the user try to sign-in with account have status 'Deactivate'", async ({ createUser, setAccountActive, portal }) => {
    const user = await createUser(adminEvQr());
    const url = await portal.inviteUrl(user.email);
    await test.step("Admin changes status to 'Deactivate'", () => setAccountActive(user.email, false));
    const p = await portal.open();
    await test.step('User tries to open the Agent Portal link', () => p.openInvite(url));
    await test.step("System displays 'Link not valid'; user has no access", async () => {
      await expect(p.linkNotValid).toBeVisible();
      await expect(p.otpInput).toHaveCount(0);
      await expect(p.page).not.toHaveURL(/\/dashboard\//);
    });
  });

  // Email template content can't be checked without reading the real email.
  for (const c of plan.cases.filter((x) => x.id === 1241 || x.id === 1242)) {
    test(`[${c.id}] ${c.name}`, async () => {
      test.info().annotations.push(
        { type: 'steps', description: c.steps.join(' > ') },
        { type: 'expected', description: c.expected },
      );
      test.fixme(true, 'Email template — needs the real invite / OTP email');
    });
  }
});
