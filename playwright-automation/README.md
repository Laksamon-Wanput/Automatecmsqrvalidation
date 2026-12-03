# QR Validator - CMS · Playwright Automation

## Setup
```bash
npm install
npx playwright install chromium
cp .env.example .env   # then edit BASE_URL / credentials
```

## Run
| Command | Description |
|---|---|
| `npm test` | Run all tests (headless) |
| `npm run test:headed` | Run with a visible browser |
| `npm run test:ui` | Open Playwright UI mode |
| `npm run test:debug` | Debug step by step |
| `npm run report` | Open the HTML report |
| `npm run codegen` | Record a script from the browser |

## Structure
```
playwright-automation/
├── tests/e2e/        # test specs (*.spec.ts)
├── pages/            # Page Object Models
├── fixtures/         # custom fixtures (inject page objects into tests)
├── utils/            # helper functions
├── test-data/        # test data (JSON)
├── playwright.config.ts
└── .env              # BASE_URL, credentials (not committed)
```

## Run Test
```
cd "/Users/wanputlaksamon/Projects/QR Validator - CMS/playwright-automation" && npx playwright test tests/e2e/user-management --headed --workers=1
```
## TestPlanIt automation contract
Every repo that TestPlanIt can trigger must follow this (ADR-0005 in the TestPlanIt repo) so the **Test all / Test selected** buttons on the test run page work with every repo.

**1. The workflow accepts `workflow_dispatch` with these inputs**

| input | Example | Meaning |
|---|---|---|
| `testplanit_run_id` | `40` | The run to send results back to |
| `case_ids` | `1027,1030` | Repository case IDs to run, comma-separated |
| `run_name` | `QB - QR Validator V1.2.3` | Run name, shown in the log |

If `case_ids` is empty but `testplanit_run_id` is set, read the run's cases from `/api/model/testRunCases/findMany` instead (used when triggered manually from GitHub).

**2. Test names** must contain `[<caseId>]`, e.g. `test('[1030] Verify ...')`. The workflow converts `case_ids` into `--grep "\[1027\]|\[1030\]"`. Cases with no matching test stay Untested and are listed in the job summary.

**3. Step names**: use `test.step('<same text as the step in TestPlanIt>')` so a failure can be pinned to a step. If names don't match, step order is used instead.

**4. Repo secrets / vars**
- secret `TESTPLANIT_TOKEN`: a write-enabled TestPlanIt API token
- vars `TESTPLANIT_URL` and `TESTPLANIT_PROJECT_ID`

**5. Reporting results back** with `scripts/sync-testplanit-status.mjs` (ADR-0006): records results via `POST /api/test-runs/submit-result`, marks failed steps, and attaches a screenshot + video for every case (failed cases also get the trace and `error-context.md`). Files over 10 MB are not attached, but the status is still recorded.

**6. Configure in TestPlanIt**: Project → Settings → **Automation** → Add target. Enter the repo, workflow file, branch and a GitHub token (fine-grained, this repo only, **Actions: Read and write** permission), then click Test connection.

Test the script helpers: `npm run test:scripts`
