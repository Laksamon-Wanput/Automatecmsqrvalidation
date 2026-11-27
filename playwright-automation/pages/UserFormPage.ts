import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';

// 'Add New User' (…/user-management/create) and 'Edit User Details' (…/user-management/<id>/edit).
// Locators checked against UAT CMS (uat-cms-v1.2.2) on 2026-11-26.
export type Role = 'Admin' | 'Viewer';
export type Module = 'EV Shuttle Service' | 'QR Validation';
export type RecordType = 'Shuttle bus records' | 'Passenger records' | 'User records';

export type DateRange = { start: Date; end: Date };

export type NewUser = {
  email: string;
  role: Role;
  ev?: { record: RecordType; routes: string[]; dates?: DateRange };
  qr?: { record: RecordType; locations: string[]; dates?: DateRange };
};

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export class UserFormPage extends BasePage {
  readonly email: Locator;
  readonly addUserButton: Locator;
  readonly saveChangesButton: Locator;
  readonly deleteUserButton: Locator;
  readonly activeAccountSwitch: Locator;
  readonly dialog: Locator;

  constructor(page: Page) {
    super(page);
    this.email = page.getByPlaceholder('Enter email');
    this.addUserButton = page.getByRole('button', { name: 'Add User', exact: true }).first();
    this.saveChangesButton = page.getByRole('button', { name: 'Save changes' }).first();
    this.deleteUserButton = page.getByRole('button', { name: 'Delete User', exact: true }).first();
    this.activeAccountSwitch = page.getByRole('switch', { name: 'Active account' });
    // 'Confirm new user' / 'Confirm edit' window
    this.dialog = page.getByRole('dialog').filter({ hasText: /Confirm (new user|edit)/ });
  }

  moduleSwitch(module: Module): Locator {
    return this.page.getByRole('switch', { name: `Give access to ${module}` });
  }

  /** Each module is its own <section> card holding one 'Give access to …' switch. */
  section(module: Module): Locator {
    return this.page.locator('section').filter({ has: this.moduleSwitch(module) });
  }

  async selectRole(role: Role) {
    await this.page.getByRole('radio', { name: new RegExp(`^${role}\\b`) }).check();
  }

  async setModule(module: Module, on: boolean) {
    const toggle = this.moduleSwitch(module);
    if ((await toggle.getAttribute('aria-checked')) !== String(on)) await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', String(on));
  }

  async selectRecord(module: Module, record: RecordType) {
    await this.section(module).getByRole('checkbox', { name: new RegExp(`^${record}`, 'i') }).check();
  }

  /** 'Specific routes' / 'Specific locations' / 'Specific dates' radio of one module. */
  async chooseSpecific(module: Module, what: 'routes' | 'locations' | 'dates') {
    await this.section(module).getByRole('radio', { name: `Specific ${what}` }).check();
  }

  /** Multi-select combobox: type the name, press Enter. */
  async selectItems(module: Module, items: string[]) {
    const combo = this.section(module).getByRole('combobox');
    for (const item of items) {
      await combo.click();
      await combo.fill(item);
      await expect(this.page.getByRole('option', { name: item, exact: true })).toHaveCount(1);
      await combo.press('Enter');
      await expect(this.section(module).getByText(item, { exact: true }).first()).toBeVisible();
    }
    await combo.press('Escape');
  }

  /** Removes every selected route / location chip. */
  async clearSelectedItems(module: Module) {
    const remove = this.section(module).getByRole('button', { name: 'Remove' });
    while (await remove.count()) await remove.first().click();
  }

  /** Ant Design RangePicker: click the start and end cells (range must fit the 2 visible months). */
  async setDateRange(module: Module, range: DateRange) {
    await this.chooseSpecific(module, 'dates');
    await this.section(module).getByPlaceholder('Start date').click();
    const picker = this.page.locator('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)');
    await picker.locator(`td.ant-picker-cell-in-view[title="${ymd(range.start)}"]`).first().click();
    await picker.locator(`td.ant-picker-cell-in-view[title="${ymd(range.end)}"]`).first().click();
    await expect(this.section(module).getByPlaceholder('Start date')).toHaveValue(ymd(range.start));
    await expect(this.section(module).getByPlaceholder('End date')).toHaveValue(ymd(range.end));
  }

  /** Date is required per module: 'Specific dates' with a range, otherwise 'All dates'. */
  async setDates(module: Module, range?: DateRange) {
    if (range) return this.setDateRange(module, range);
    await this.section(module).getByRole('radio', { name: 'All dates' }).check();
  }

  async fill(user: NewUser) {
    await expect(this.email).toBeVisible();
    await this.email.fill(user.email);
    await this.selectRole(user.role);
    if (user.ev) {
      await this.setModule('EV Shuttle Service', true);
      await this.selectRecord('EV Shuttle Service', user.ev.record);
      await this.chooseSpecific('EV Shuttle Service', 'routes');
      await this.selectItems('EV Shuttle Service', user.ev.routes);
      await this.setDates('EV Shuttle Service', user.ev.dates);
    }
    if (user.qr) {
      await this.setModule('QR Validation', true);
      await this.selectRecord('QR Validation', user.qr.record);
      await this.chooseSpecific('QR Validation', 'locations');
      await this.selectItems('QR Validation', user.qr.locations);
      await this.setDates('QR Validation', user.qr.dates);
    }
  }

  async setActive(on: boolean) {
    if ((await this.activeAccountSwitch.getAttribute('aria-checked')) !== String(on)) {
      await this.activeAccountSwitch.click();
    }
    await expect(this.activeAccountSwitch).toHaveAttribute('aria-checked', String(on));
  }

  /** 'Confirm and Create' (add) / 'Confirm and Save' (edit). */
  async confirm() {
    await expect(this.dialog).toBeVisible();
    await this.dialog.getByRole('button', { name: /^Confirm and (Create|Save)$/ }).click();
    await expect(this.dialog).toBeHidden();
  }
}

export { ymd };
