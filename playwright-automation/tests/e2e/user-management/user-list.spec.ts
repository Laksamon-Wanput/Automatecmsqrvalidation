import { test, expect } from '../../../fixtures/test';
import { cms } from '../../../utils/data';

// TestPlanIt run: QB - QR Validator : V1.2.3 (UAT) — folder CMS > User management > User Management
test.describe('User Management - user list', () => {
  test.beforeEach(async ({ userManagement }) => {
    await userManagement.open();
  });

  test('[1030] Verify when the admin input search field with email', async ({ userManagement }) => {
    const keyword = cms.searchEmail || (await userManagement.columnValues('Email'))[0];
    await test.step(`Fill in email '${keyword}'`, async () => {
      await userManagement.searchEmail(keyword);
    });
    await test.step('System display data correctly', async () => {
      await expect(userManagement.rows.first()).toBeVisible();
      const emails = await userManagement.columnValues('Email');
      expect(emails.length).toBeGreaterThan(0);
      for (const email of emails) expect(email.toLowerCase()).toContain(keyword.toLowerCase());
    });
  });

  test('[1077] Verify filtering by Role + Status + Module access + Route access + QR validator location', async ({ userManagement }) => {
    await test.step('Click Filter, select all 5 filters, click Apply', async () => {
      await userManagement.applyFilter(cms.filter);
    });
    await test.step('Only users that match all selected filters are shown, or no results', async () => {
      await expect(userManagement.rows.first().or(userManagement.noResults)).toBeVisible();
      if (await userManagement.noResults.isVisible()) return;
      for (const role of await userManagement.columnValues('Role')) expect(role).toBe(cms.filter.role);
      for (const status of await userManagement.columnValues('Status')) expect(status).toBe(cms.filter.status);
      // Module / route / location are only on the 'User details' screen: open each row and check.
      for (const email of await userManagement.columnValues('Email')) {
        await userManagement.clickRowAction(email, 'View');
        const details = userManagement.detailsDialog;
        await expect(details).toBeVisible();
        await expect(details).toContainText(cms.filter.moduleAccess, { ignoreCase: true });
        await expect(details).toContainText(new RegExp(`${cms.filter.routeAccess}|All routes`));
        await expect(details).toContainText(new RegExp(`${cms.filter.qrValidatorLocation}|All locations`));
        await details.getByRole('button', { name: 'Cancel' }).click();
        await expect(details).toBeHidden();
      }
    });
  });

  test('[1032] Verify when the user enters a keyword that does not match any email', async ({ userManagement }) => {
    await test.step(`Fill '${cms.noMatchKeyword}' in the search email`, async () => {
      await userManagement.searchEmail(cms.noMatchKeyword);
    });
    await test.step('The system display the no-results message', async () => {
      await expect(userManagement.noResults).toBeVisible();
      await expect(userManagement.noResultsHint).toBeVisible();
      await expect(userManagement.rows).toHaveCount(0);
    });
  });

  test('[1029] Verify when the super admin would like to seen the detail of account', async ({ userManagement }) => {
    await expect(userManagement.rows.first()).toBeVisible();
    const [email] = await userManagement.columnValues('Email');
    const [role] = await userManagement.columnValues('Role');
    const [status] = await userManagement.columnValues('Status');

    await test.step("Click 'View'", async () => {
      await userManagement.clickRowAction(email, 'View');
    });
    const details = userManagement.detailsDialog;
    await test.step("System display screen 'User details'", async () => {
      await expect(details).toBeVisible();
      await expect(details.getByRole('heading', { name: 'User details' })).toBeVisible();
    });
    await test.step("2.1 Data correctly 'Email, Role, Status'", async () => {
      await expect(details.getByText(email, { exact: true })).toBeVisible();
      await expect(details.getByText(role, { exact: true })).toBeVisible();
      await expect(details.getByText(status, { exact: true })).toBeVisible();
    });
    await test.step("2.2 Module access 'EV Shuttle Service or/and QR Validation' is displayed", async () => {
      await expect(details.getByRole('heading', { name: 'Module access' })).toBeVisible();
      await expect(details.getByRole('heading', { name: /^(EV Shuttle Service|QR Validation)$/ }).first()).toBeVisible();
    });
  });
});
