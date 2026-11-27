import { test, expect } from '../../../fixtures/test';
import type { NewUser } from '../../../pages/UserFormPage';
import type { UserManagementPage } from '../../../pages/UserManagementPage';
import type { UserFormPage } from '../../../pages/UserFormPage';
import { cms, defaultDateRange, uniqueEmail } from '../../../utils/data';
import { inviteLinkUrl } from '../../../utils/pocketbase';

// TestPlanIt run: QB - QR Validator : V1.2.3 (UAT) — folder CMS > User management > Create new user
// "System will send an email containing the link": checked as an invite link record in PocketBase;
// the email delivery itself is not checked.

async function createAndVerify(
  user: NewUser,
  expectedInConfirm: (string | RegExp)[],
  { userManagement, userForm }: { userManagement: UserManagementPage; userForm: UserFormPage },
  cleanupEmails: string[],
) {
  await test.step('Open User Management > Add new user', async () => {
    await userManagement.open();
    await userManagement.addNewUserButton.click();
  });
  await test.step('Complete Email, Role and module permissions', async () => {
    await userForm.fill(user);
  });
  await test.step('Click Add User — confirmation window shows the correct permissions', async () => {
    await userForm.addUserButton.click();
    await expect(userForm.dialog).toBeVisible();
    for (const text of expectedInConfirm) await expect(userForm.dialog.getByText(text).first()).toBeVisible();
  });
  await test.step(`Click confirm and create — toast '${cms.messages.userAdded}'`, async () => {
    await userForm.confirm();
    cleanupEmails.push(user.email);
    await expect(userManagement.toast(cms.messages.userAdded)).toBeVisible();
  });
  await test.step("Status on dashboard is 'Invited'", async () => {
    await userManagement.open();
    await userManagement.searchEmail(user.email);
    await expect(userManagement.row(user.email)).toContainText('Invited');
    await expect(userManagement.row(user.email)).toContainText(user.role);
  });
  await test.step('6.1 An Agent Portal invite link is created for the account (cms_invite_links.url)', async () => {
    expect(await inviteLinkUrl(user.email)).toMatch(/\/cms\/invite\/\S+$/);
  });
  test.info().annotations.push({ type: 'manual-check', description: 'Delivery of the invitation email itself is not checked' });
}

test.describe('User Management - create user', () => {
  test('[1103] Verify when the super admin create account admin for QR Validation success - User record - Specific locations - Specific dates', async ({ userManagement, userForm, cleanupEmails }) => {
    const user: NewUser = {
      email: uniqueEmail('admin-qr'),
      role: 'Admin',
      qr: { record: 'User records', locations: cms.locations, dates: defaultDateRange() },
    };
    await createAndVerify(user, ['QR Validation', /user records/i, ...cms.locations], { userManagement, userForm }, cleanupEmails);
  });

  test('[1099] Verify when the super admin create account admin for EV Shuttle Service success - Specific dates', async ({ userManagement, userForm, cleanupEmails }) => {
    const user: NewUser = {
      email: uniqueEmail('admin-ev'),
      role: 'Admin',
      ev: { record: 'Passenger records', routes: cms.routes.slice(0, 1), dates: defaultDateRange() },
    };
    await createAndVerify(user, ['EV Shuttle Service', /passenger records/i, ...cms.routes.slice(0, 1)], { userManagement, userForm }, cleanupEmails);
  });

  test('[1118] Verify when the super admin create account viewer for QR Validation success - User record - Specific locations - Specific dates', async ({ userManagement, userForm, cleanupEmails }) => {
    const user: NewUser = {
      email: uniqueEmail('viewer-qr'),
      role: 'Viewer',
      qr: { record: 'User records', locations: cms.locations, dates: defaultDateRange() },
    };
    await createAndVerify(user, ['Viewer', 'QR Validation', /user records/i, ...cms.locations], { userManagement, userForm }, cleanupEmails);
  });

  test('[1119] Verify when the user admin create account more than 2 module - EV Shuttle Service + QR Validation', async ({ userManagement, userForm, cleanupEmails }) => {
    const user: NewUser = {
      email: uniqueEmail('viewer-ev-qr'),
      role: 'Viewer',
      ev: { record: 'Passenger records', routes: cms.routes.slice(0, 1) },
      qr: { record: 'User records', locations: cms.locations.slice(0, 1) },
    };
    await createAndVerify(user, ['EV Shuttle Service', 'QR Validation'], { userManagement, userForm }, cleanupEmails);
  });

  test('[1114] Verify when the super admin create account viewer for EV Shuttle Service success - Specific dates', async ({ userManagement, userForm, cleanupEmails }) => {
    const user: NewUser = {
      email: uniqueEmail('viewer-ev'),
      role: 'Viewer',
      ev: { record: 'Passenger records', routes: cms.routes.slice(0, 1), dates: defaultDateRange() },
    };
    await createAndVerify(user, ['Viewer', 'EV Shuttle Service', /passenger records/i, ...cms.routes.slice(0, 1)], { userManagement, userForm }, cleanupEmails);
  });
});
