import { test as base, expect, BrowserContext } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { UserManagementPage } from '../pages/UserManagementPage';
import { NewUser, UserFormPage } from '../pages/UserFormPage';
import { AgentPortalPage } from '../pages/AgentPortalPage';
import { cms } from '../utils/data';
import { inviteLinkUrl } from '../utils/pocketbase';

type Portal = {
  /** New browser (no Super admin session) for an Agent Portal user. Closed after the test. */
  open: () => Promise<AgentPortalPage>;
  /** Invite link of an account, read from PocketBase cms_invite_links.url. */
  inviteUrl: (email: string) => Promise<string>;
};

type Fixtures = {
  loginPage: LoginPage;
  userManagement: UserManagementPage;
  userForm: UserFormPage;
  /** Creates a user through the CMS UI. Users created this way are deleted after the test. */
  createUser: (user: NewUser) => Promise<NewUser>;
  /** Emails to delete after the test (for users created inside the test body). */
  cleanupEmails: string[];
  /** Turns 'Active account' on/off through Edit > Save changes > Confirm and Save. */
  setAccountActive: (email: string, on: boolean) => Promise<void>;
  portal: Portal;
};

export const test = base.extend<Fixtures>({
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  userManagement: async ({ page }, use) => {
    await use(new UserManagementPage(page));
  },
  userForm: async ({ page }, use) => {
    await use(new UserFormPage(page));
  },

  cleanupEmails: async ({ userManagement }, use) => {
    const emails: string[] = [];
    await use(emails);
    if (process.env.KEEP_CREATED_USERS === 'true') return;
    for (const email of emails) {
      // Best effort: a failed cleanup must not fail the test result.
      try {
        await userManagement.open();
        await userManagement.searchEmail(email);
        if (!(await userManagement.row(email).count())) continue;
        await userManagement.clickRowAction(email, 'Delete');
        await userManagement.confirmDeleteButton.click();
        await expect(userManagement.row(email)).toHaveCount(0);
      } catch (e) {
        console.warn(`Cleanup failed for ${email}: ${(e as Error).message}`);
      }
    }
  },

  createUser: async ({ userManagement, userForm, cleanupEmails }, use) => {
    await use(async (user) => {
      await userManagement.open();
      await userManagement.addNewUserButton.click();
      await userForm.fill(user);
      await userForm.addUserButton.click();
      await userForm.confirm();
      cleanupEmails.push(user.email);
      await expect(userManagement.toast(cms.messages.userAdded)).toBeVisible();
      return user;
    });
  },

  setAccountActive: async ({ userManagement, userForm }, use) => {
    await use(async (email, on) => {
      await userManagement.open();
      await userManagement.searchEmail(email);
      await userManagement.clickRowAction(email, 'Edit');
      await userForm.setActive(on);
      await userForm.saveChangesButton.click();
      await userForm.confirm();
      await expect(userManagement.toast(cms.messages.changesSaved)).toBeVisible();
    });
  },

  portal: async ({ browser }, use, testInfo) => {
    const contexts: BrowserContext[] = [];
    await use({
      open: async () => {
        const ctx = await browser.newContext({
          storageState: { cookies: [], origins: [] },
          viewport: { width: 1440, height: 900 },
        });
        contexts.push(ctx);
        return new AgentPortalPage(await ctx.newPage());
      },
      inviteUrl: (email) => inviteLinkUrl(email),
    });
    const failed = testInfo.status !== testInfo.expectedStatus;
    for (const [i, ctx] of contexts.entries()) {
      if (failed) {
        for (const p of ctx.pages()) {
          const shot = await p.screenshot().catch(() => undefined);
          if (shot) await testInfo.attach(`agent-portal-${i + 1}`, { body: shot, contentType: 'image/png' });
        }
      }
      await ctx.close().catch(() => {});
    }
  },
});

export { expect };
