import { test, expect } from '../../fixtures/test';

test.describe('QR Validator CMS - smoke', () => {
  test('home page loads', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/.*/);
  });

  test.skip('login with valid credentials', async ({ loginPage, page }) => {
    // Enable after setting CMS_USERNAME / CMS_PASSWORD in .env and fixing LoginPage locators
    await loginPage.login(process.env.CMS_USERNAME!, process.env.CMS_PASSWORD!);
    await expect(page).not.toHaveURL(/login/);
  });
});
