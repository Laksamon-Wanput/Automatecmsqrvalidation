import { test, expect } from '../../../fixtures/test';
import type { NewUser, UserFormPage } from '../../../pages/UserFormPage';
import type { UserManagementPage } from '../../../pages/UserManagementPage';
import type { AgentPortalPage } from '../../../pages/AgentPortalPage';
import { cms, uniqueEmail } from '../../../utils/data';

// TestPlanIt run: QB - QR Validator : V1.2.3 (UAT) — folder CMS > User management > Create new user
// Each test creates its own account first, so no real account is edited or deleted.
// Log-in checks use the invite link from PocketBase (cms_invite_links.url) + OTP 000000.
// Not automated: "can access the new routes / locations only" (1191, 1193) — needs record data per route/location.

const DEACTIVATED = /deactivat|inactive/i;

type Portal = { open: () => Promise<AgentPortalPage>; inviteUrl: (email: string) => Promise<string> };

const adminEv = (): NewUser => ({
  email: uniqueEmail('edit-admin'),
  role: 'Admin',
  ev: { record: 'Passenger records', routes: cms.routes.slice(0, 1) },
  qr: { record: 'User records', locations: cms.locations.slice(0, 1) },
});
const viewerEv = (): NewUser => ({ ...adminEv(), email: uniqueEmail('edit-viewer'), role: 'Viewer' });

async function editAndSave(
  email: string,
  change: () => Promise<void>,
  { userManagement, userForm }: { userManagement: UserManagementPage; userForm: UserFormPage },
) {
  await test.step('Open User Management, find the account, click Edit', async () => {
    await userManagement.open();
    await userManagement.searchEmail(email);
    await userManagement.clickRowAction(email, 'Edit');
  });
  await test.step('Change the account', change);
  await test.step('Click Save changes, check the Confirm edit window, confirm', async () => {
    await userForm.saveChangesButton.click();
    await userForm.confirm();
  });
  await test.step(`Toast '${cms.messages.changesSaved}'`, async () => {
    await expect(userManagement.toast(cms.messages.changesSaved)).toBeVisible();
  });
}

async function statusOf(userManagement: UserManagementPage, email: string) {
  await userManagement.open();
  await userManagement.searchEmail(email);
  return userManagement.row(email);
}

async function expectCannotSignIn(portal: Portal, email: string) {
  await test.step("Account cannot log in — Agent Portal link shows 'Link not valid'", async () => {
    const p = await portal.open();
    await p.openInvite(await portal.inviteUrl(email));
    await expect(p.linkNotValid).toBeVisible();
    await expect(p.otpInput).toHaveCount(0);
  });
}

test.describe('User Management - edit / delete account', () => {
  test("[1189] Verify when the super admin change status to 'Deactivate' of account admin", async ({ createUser, userManagement, userForm, portal }) => {
    const user = await createUser(adminEv());
    await editAndSave(user.email, () => userForm.setActive(false), { userManagement, userForm });
    await test.step('7. The account is saved as Deactivated', async () => {
      await expect(await statusOf(userManagement, user.email)).toContainText(DEACTIVATED);
    });
    await test.step('7.1 The role and permissions are kept', async () => {
      const row = userManagement.row(user.email);
      await expect(row).toContainText('Admin');
      await expect(row).toContainText(/EV Shuttle|Shuttle/i);
    });
    await expectCannotSignIn(portal, user.email);
  });

  test('[1191] Verify change route of the account', async ({ createUser, userManagement, userForm }) => {
    test.skip(cms.routesAlt.length === 0, 'Set routesAlt in test-data/cms.json (a route different from routes)');
    const user = await createUser(adminEv());
    await editAndSave(user.email, async () => {
      await userForm.selectRecord('EV Shuttle Service', 'Passenger records');
      await userForm.chooseSpecific('EV Shuttle Service', 'routes');
      await userForm.clearSelectedItems('EV Shuttle Service');
      await userForm.selectItems('EV Shuttle Service', cms.routesAlt);
    }, { userManagement, userForm });
    await test.step('8.1 The account has the new routes only', async () => {
      await (await statusOf(userManagement, user.email)).waitFor();
      await userManagement.clickRowAction(user.email, 'View');
      const details = userManagement.detailsDialog;
      await expect(details).toBeVisible();
      for (const r of cms.routesAlt) await expect(details).toContainText(r);
      for (const r of user.ev!.routes) await expect(details).not.toContainText(r);
    });
  });

  test('[1193] Verify change location of the acount', async ({ createUser, userManagement, userForm }) => {
    test.skip(cms.locationsAlt.length === 0, 'Set locationsAlt in test-data/cms.json (a location different from locations)');
    const user = await createUser(adminEv());
    await editAndSave(user.email, async () => {
      await userForm.selectRecord('QR Validation', 'User records');
      await userForm.chooseSpecific('QR Validation', 'locations');
      await userForm.clearSelectedItems('QR Validation');
      await userForm.selectItems('QR Validation', cms.locationsAlt);
    }, { userManagement, userForm });
    await test.step('8.1 The account has the new locations only', async () => {
      await (await statusOf(userManagement, user.email)).waitFor();
      await userManagement.clickRowAction(user.email, 'View');
      const details = userManagement.detailsDialog;
      await expect(details).toBeVisible();
      for (const l of cms.locationsAlt) await expect(details).toContainText(l);
      for (const l of user.qr!.locations) await expect(details).not.toContainText(l);
    });
  });

  test('[1198] Verify when the super admin would like to delete the account of admin', async ({ createUser, userManagement, cleanupEmails, page, portal }) => {
    const user = await createUser(adminEv());
    // Read the link before deleting: the invite link record may go with the account.
    const url = await portal.inviteUrl(user.email);
    const session = await test.step('Pre-condition: the user is signed in to Agent Portal', async () => {
      const p = await portal.open();
      await p.signIn(url);
      return p;
    });
    await test.step('Find the Admin account, click Delete', async () => {
      await userManagement.open();
      await userManagement.searchEmail(user.email);
      await userManagement.clickRowAction(user.email, 'Delete');
    });
    await test.step('Check the delete confirmation window, click Delete user', async () => {
      await expect(page.getByText('Are you sure you want to delete this user?')).toBeVisible();
      await userManagement.confirmDeleteButton.click();
      cleanupEmails.splice(cleanupEmails.indexOf(user.email), 1);
    });
    await test.step(`5. '${cms.messages.userDeleted}' is shown and the account is removed from the list`, async () => {
      await expect(userManagement.toast(cms.messages.userDeleted)).toBeVisible();
      await expect(await statusOf(userManagement, user.email)).toHaveCount(0);
    });
    await test.step("5.1 The deleted account can no longer log in — link shows 'Link not valid'", async () => {
      const p = await portal.open();
      await p.openInvite(url);
      await expect(p.linkNotValid).toBeVisible();
    });
    await test.step("5.2 Signed-in user sees 'Your account has been deleted'", async () => {
      await session.page.reload();
      await expect(session.page).toHaveURL(/account-deleted/);
      await expect(session.accountDeleted).toBeVisible();
    });
  });

  test("[1202] Verify when the super admin change status to 'Active' account", async ({ createUser, userManagement, userForm, portal }) => {
    const user = await createUser(viewerEv());
    await test.step('Pre-condition: the Viewer account is deactivated', async () => {
      await editAndSave(user.email, () => userForm.setActive(false), { userManagement, userForm });
      await expect(await statusOf(userManagement, user.email)).toContainText(DEACTIVATED);
    });
    await editAndSave(user.email, () => userForm.setActive(true), { userManagement, userForm });
    await test.step('The account is reactivated', async () => {
      await expect(await statusOf(userManagement, user.email)).not.toContainText(DEACTIVATED);
    });
    await test.step('User can log in to the website immediately', async () => {
      const p = await portal.open();
      await p.signIn(await portal.inviteUrl(user.email));
      await expect(p.page).toHaveURL(/\/dashboard\//);
    });
  });

  test("[1201] Verify when the super admin change status to 'Deactivate' of account viewer", async ({ createUser, userManagement, userForm, portal }) => {
    const user = await createUser(viewerEv());
    await editAndSave(user.email, () => userForm.setActive(false), { userManagement, userForm });
    await test.step('The account is saved as Deactivated', async () => {
      const row = await statusOf(userManagement, user.email);
      await expect(row).toContainText(DEACTIVATED);
      await expect(row).toContainText('Viewer');
    });
    await expectCannotSignIn(portal, user.email);
  });
});
