import { Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';

// CMS login: BASE_URL/login (BASE_URL ends with /cms/, so paths here are relative — no leading slash)
export class LoginPage extends BasePage {
  readonly username: Locator;
  readonly password: Locator;
  readonly submit: Locator;

  constructor(page: Page) {
    super(page);
    this.username = page.locator('#email');
    this.password = page.locator('#password');
    this.submit = page.getByRole('button', { name: 'Sign In' });
  }

  async login(username: string, password: string) {
    await this.goto('login');
    await this.username.fill(username);
    await this.password.fill(password);
    await this.submit.click();
    await this.page.waitForURL(/\/dashboard\//);
  }
}
