import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';

// Locators checked against UAT CMS (uat-cms-v1.2.2) on 2026-11-26.
// Path is relative to BASE_URL (which ends with /cms/).
export const USER_MANAGEMENT_PATH = process.env.USER_MANAGEMENT_PATH || 'dashboard/user-management';

export type UserFilter = {
  role?: string;
  status?: string;
  moduleAccess?: string;
  routeAccess?: string;
  qrValidatorLocation?: string;
};

export class UserManagementPage extends BasePage {
  readonly search: Locator;
  readonly filterButton: Locator;
  readonly addNewUserButton: Locator;
  readonly table: Locator;
  readonly rows: Locator;
  readonly noResults: Locator;
  readonly noResultsHint: Locator;

  constructor(page: Page) {
    super(page);
    this.search = page.getByPlaceholder('Email');
    // Name becomes 'Filter 3' once filters are applied (badge with the count)
    this.filterButton = page.getByRole('button', { name: /^Filter( \d+)?$/ });
    this.addNewUserButton = page.getByRole('button', { name: 'Add New User' });
    this.table = page.locator('.ant-table');
    this.rows = this.table.locator('tbody tr.ant-table-row');
    // Empty state is two paragraphs: 'No results found.' + 'Try using a different keyword ...'
    this.noResults = page.getByText('No results found.', { exact: true });
    this.noResultsHint = page.getByText('Try using a different keyword or adjusting the filter values.', { exact: true });
  }

  async open() {
    await this.goto(USER_MANAGEMENT_PATH);
    await expect(this.addNewUserButton).toBeVisible();
    await expect(this.rows.first().or(this.noResults)).toBeVisible();
  }

  row(email: string): Locator {
    return this.rows.filter({ hasText: email });
  }

  /** The search filters as you type; waits until the list reflects the keyword. */
  async searchEmail(keyword: string) {
    await this.search.fill(keyword);
    const needle = keyword.toLowerCase();
    await expect(async () => {
      if (await this.noResults.isVisible()) return;
      const texts = await this.rows.allInnerTexts();
      expect(texts.length).toBeGreaterThan(0);
      for (const t of texts) expect(t.toLowerCase()).toContain(needle);
    }).toPass({ timeout: 15_000 });
  }

  async columnHeaders(): Promise<string[]> {
    return (await this.table.locator('thead th').allInnerTexts()).map((t) => t.trim());
  }

  /** Every visible cell text of one column, by header name. */
  async columnValues(header: string): Promise<string[]> {
    const headers = await this.columnHeaders();
    const index = headers.findIndex((h) => h.toLowerCase() === header.toLowerCase());
    if (index < 0) throw new Error(`Column '${header}' not found. Headers: ${headers.join(', ')}`);
    return (await this.rows.locator(`td:nth-child(${index + 1})`).allInnerTexts()).map((t) => t.trim());
  }

  /** Filter panel: every option is a checkbox with a label. */
  async applyFilter(filter: UserFilter) {
    await this.filterButton.click();
    const panel = this.page.getByRole('dialog').filter({ has: this.page.getByRole('button', { name: 'Apply' }) });
    await expect(panel).toBeVisible();
    await this.page.waitForLoadState('networkidle');
    const values = Object.values(filter).filter((v): v is string => !!v);
    // The panel re-renders while route/location options load and can drop a tick: re-check until all stick.
    await expect(async () => {
      for (const v of values) {
        const cb = panel.getByRole('checkbox', { name: v, exact: true });
        if (!(await cb.isChecked())) await cb.check();
      }
      await this.page.waitForTimeout(500);
      for (const v of values) {
        expect(await panel.getByRole('checkbox', { name: v, exact: true }).isChecked(), `filter '${v}' ticked`).toBe(true);
      }
    }).toPass({ timeout: 15_000 });
    await panel.getByRole('button', { name: 'Apply' }).click();
    await expect(panel).toBeHidden();
    await expect(this.filterButton).toHaveAccessibleName(`Filter ${values.length}`);
    await this.page.waitForLoadState('networkidle');
  }

  async clickRowAction(email: string, action: 'View' | 'Edit' | 'Delete') {
    const row = this.row(email);
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: action, exact: true }).click();
  }

  /** 'User details' dialog opened by View. */
  get detailsDialog(): Locator {
    return this.page.getByRole('dialog').filter({ hasText: 'User details' });
  }

  /** Confirm button of 'Are you sure you want to delete this user?'. */
  get confirmDeleteButton(): Locator {
    return this.page.getByRole('button', { name: 'Delete user', exact: true });
  }

  toast(text: string | RegExp): Locator {
    return this.page.getByText(text).first();
  }
}
