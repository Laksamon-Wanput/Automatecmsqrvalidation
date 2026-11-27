import { expect, Locator, Page } from '@playwright/test';
import type { NewUser } from './UserFormPage';

// Agent Portal = the CMS opened through an invite link (…/cms/invite/<token>) + OTP.
// Screens checked against UAT (uat-cms-v1.2.2) on 2026-11-27.

/** Every sidebar menu a Super admin sees (after expanding groups). */
export const PORTAL_MENUS = [
  'EV Shuttle Service',
  'Shuttle bus records',
  'Passenger records',
  'Route Management',
  'QR Validation',
  'User records',
  'Campaign Criteria',
  'User Management',
  'Device Management',
];

/** Sidebar menus an account should see: only the modules / pages ticked in CMS. */
export function expectedMenus(user: NewUser): string[] {
  const menus: string[] = [];
  if (user.ev) menus.push('EV Shuttle Service', user.ev.record);
  if (user.qr) menus.push('QR Validation', user.qr.record);
  return menus;
}

export class AgentPortalPage {
  readonly otpInput: Locator;
  readonly verifyButton: Locator;
  readonly linkNotValid: Locator;
  readonly signedOut: Locator;
  readonly accountDeleted: Locator;
  readonly menuItems: Locator;

  constructor(readonly page: Page) {
    this.otpInput = page.getByLabel('6-digit sign-in code');
    this.verifyButton = page.getByRole('button', { name: 'Verify' });
    this.linkNotValid = page.getByText('Link not valid', { exact: true });
    this.signedOut = page.getByText(/^You.ve been signed out$/);
    this.accountDeleted = page.getByText('Your account has been deleted', { exact: true });
    this.menuItems = page.getByRole('menuitem');
  }

  /** Opens the invite link; ends on either the OTP screen or 'Link not valid'. */
  async openInvite(url: string) {
    await this.page.goto(url);
    await expect(this.otpInput.or(this.linkNotValid)).toBeVisible();
  }

  /** Invite link + OTP (PORTAL_OTP, default 000000) → dashboard. */
  async signIn(url: string, otp = process.env.PORTAL_OTP || '000000') {
    await this.openInvite(url);
    await expect(this.otpInput, 'invite link should show the OTP screen').toBeVisible();
    await this.otpInput.fill(otp);
    // The form may submit by itself after 6 digits; click Verify only if it is still there.
    if (await this.verifyButton.isEnabled().catch(() => false)) {
      await this.verifyButton.click({ timeout: 5_000 }).catch(() => {});
    }
    await this.page.waitForURL(/\/dashboard\//, { timeout: 20_000 });
  }

  /** Visible sidebar menus, with every collapsed group expanded first. */
  async menus(): Promise<string[]> {
    const collapsed = this.page.locator('[role=menuitem][aria-expanded="false"]');
    for (let i = 0; i < 10 && (await collapsed.count()); i++) await collapsed.first().click();
    const texts = await this.menuItems.evaluateAll((els) =>
      els
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .map((e) => (e as HTMLElement).innerText.trim().split('\n')[0].trim()),
    );
    return texts.filter(Boolean);
  }
}
