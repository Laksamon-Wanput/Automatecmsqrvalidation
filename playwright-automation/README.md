# QR Validator - CMS · Playwright Automation

## Setup
```bash
npm install
npx playwright install chromium
cp .env.example .env   # แล้วแก้ BASE_URL / credentials
```

## Run
| Command | Description |
|---|---|
| `npm test` | รันทุก test (headless) |
| `npm run test:headed` | รันแบบเห็น browser |
| `npm run test:ui` | เปิด Playwright UI mode |
| `npm run test:debug` | debug ทีละ step |
| `npm run report` | เปิด HTML report |
| `npm run codegen` | อัด script จาก browser |

## Structure
```
playwright-automation/
├── tests/e2e/        # test specs (*.spec.ts)
├── pages/            # Page Object Models
├── fixtures/         # custom fixtures (inject page objects เข้า test)
├── utils/            # helper functions
├── test-data/        # test data (JSON)
├── playwright.config.ts
└── .env              # BASE_URL, credentials (ไม่ commit)
```

## Run Test
```
cd "/Users/wanputlaksamon/Projects/QR Validator - CMS/playwright-automation" && npx playwright test tests/e2e/user-management --headed --workers=1
```