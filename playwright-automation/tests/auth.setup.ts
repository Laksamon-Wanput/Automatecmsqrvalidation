import { test as setup, expect } from '@playwright/test';
import fs from 'fs';
import { LoginPage } from '../pages/LoginPage';
import { requireEnv } from '../utils/env';

export const SUPERADMIN_STATE = '.auth/superadmin.json';

// Logs in once as Super admin and saves the session for every CMS spec.
// If the CMS login needs OTP/SSO, save the session by hand instead:
//   npx playwright codegen --save-storage=.auth/superadmin.json $BASE_URL
// and set REUSE_AUTH_STATE=true in .env.
setup('login as super admin', async ({ page }) => {
  if (process.env.REUSE_AUTH_STATE === 'true' && fs.existsSync(SUPERADMIN_STATE)) {
    setup.skip(true, `Reusing ${SUPERADMIN_STATE}`);
  }
  const login = new LoginPage(page);
  await login.login(requireEnv('CMS_USERNAME'), requireEnv('CMS_PASSWORD'));
  await expect(page).not.toHaveURL(/login/);
  await page.context().storageState({ path: SUPERADMIN_STATE });
});
