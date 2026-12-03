/**
 * Report each case's outcome to a TestPlanIt run from the Playwright JSON report (ADR-0006).
 *
 * @testplanit/playwright-reporter only writes JUnit results, which do not change the case
 * status column of a regular (manual) run. This records a result through
 * POST /api/test-runs/submit-result — the same route as clicking a status in the UI, so the
 * case status, the run's In Progress state, required-field checks and audit all apply — then:
 *  - on failure, marks the steps before the failed test.step Passed and that step Failed;
 *  - attaches the final attempt's screenshot and video, plus trace and error context on failure.
 *
 * Env: TESTPLANIT_URL, TESTPLANIT_API_TOKEN, TESTPLANIT_PROJECT_ID, TESTPLANIT_RUN_ID
 * Usage: node scripts/sync-testplanit-status.mjs [test-results/results.json]
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { TestPlanItClient } from '@testplanit/api';
import {
  MAX_ATTACHMENT_BYTES,
  matchStep,
  readCaseResults,
  resultNotes,
  tiptapDoc,
  tiptapText,
} from './lib/testplanit-sync.mjs';

const reportPath = process.argv[2] ?? 'test-results/results.json';
const runId = Number(process.env.TESTPLANIT_RUN_ID);
const projectId = Number(process.env.TESTPLANIT_PROJECT_ID || 3);
if (!runId) {
  console.log('TESTPLANIT_RUN_ID not set; nothing to sync');
  process.exit(0);
}

const client = new TestPlanItClient({
  baseUrl: process.env.TESTPLANIT_URL || 'https://testplanit.mtel.cloud',
  apiToken: process.env.TESTPLANIT_API_TOKEN,
});

const STATUS_NAMES = {
  passed: ['passed', 'pass', 'success'],
  failed: ['failed', 'fail', 'failure', 'error'],
  skipped: ['skipped', 'skip', 'ignored'],
};

const runUrl = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined;

// Statuses of every scope enabled in the project (not only "Automation", which the reporter uses).
async function statusIds() {
  const statuses = await client.zenstack('status', 'findMany', {
    where: { isEnabled: true, isDeleted: false, projects: { some: { projectId } } },
  });
  const ids = {};
  for (const [key, names] of Object.entries(STATUS_NAMES)) {
    const found = names
      .map((n) => statuses.find((s) => s.systemName?.toLowerCase() === n || s.name?.toLowerCase() === n))
      .find(Boolean);
    if (found) ids[key] = found.id;
  }
  console.log(`Statuses: ${JSON.stringify(ids)} (from ${statuses.map((s) => s.name).join(', ')})`);
  return ids;
}

// The project's In Progress run state; submit-result moves the run there on its first result,
// as when a tester records one in the UI. A project can have several IN_PROGRESS states
// (e.g. "Blocked" at the same order), so prefer the one named "In Progress".
async function inProgressStateId() {
  const states = await client.zenstack('workflows', 'findMany', {
    where: {
      projects: { some: { projectId } },
      scope: 'RUNS',
      workflowType: 'IN_PROGRESS',
      isEnabled: true,
      isDeleted: false,
    },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
  return (states.find((s) => /^in[\s_-]*progress$/i.test(s.name.trim())) ?? states[0])?.id ?? null;
}

// The next attempt number for the case and the case version, as the UI computes them.
async function attemptAndVersion(testRunCaseId, repositoryCaseId) {
  const [previous] = await client.zenstack('testRunResults', 'findMany', {
    where: { testRunCaseId },
    orderBy: { attempt: 'desc' },
    take: 1,
    select: { attempt: true },
  });
  const repositoryCase = await client.zenstack('repositoryCases', 'findUnique', {
    where: { id: repositoryCaseId },
    select: { currentVersion: true },
  });
  return { attempt: (previous?.attempt ?? 0) + 1, version: repositoryCase?.currentVersion ?? 1 };
}

function caseSteps(repositoryCaseId) {
  return client.zenstack('steps', 'findMany', {
    where: { testCaseId: repositoryCaseId, isDeleted: false },
    orderBy: { order: 'asc' },
    select: { id: true, step: true, expectedResult: true },
  });
}

// Passed for the steps before the failed one, Failed (with the error) for it.
async function recordStepResults(resultId, tpiSteps, failedIndex, outcome, ids) {
  for (let i = 0; i <= failedIndex; i++) {
    const failed = i === failedIndex;
    await client.zenstack('testRunStepResults', 'create', {
      data: {
        testRunResultId: resultId,
        stepId: tpiSteps[i].id,
        statusId: failed ? ids.failed : ids.passed,
        notes: tiptapDoc(failed ? outcome.failedStep?.error || outcome.error || '' : ''),
      },
    });
  }
}

async function attach(caseId, resultId, files) {
  for (const file of files) {
    if (!existsSync(file.path)) continue;
    const size = statSync(file.path).size;
    if (size > MAX_ATTACHMENT_BYTES) {
      console.log(`::warning::[${caseId}] ${file.name} is ${(size / 1048576).toFixed(1)} MB, over the upload limit; not attached`);
      continue;
    }
    await client
      .uploadAttachment(resultId, readFileSync(file.path), file.name, file.mimeType)
      .then(() => console.log(`[${caseId}] attached ${file.name}`))
      .catch((e) => console.log(`::warning::[${caseId}] could not attach ${file.name}: ${e.message}`));
  }
}

const results = readCaseResults(JSON.parse(readFileSync(reportPath, 'utf8')));
if (!results.size) {
  console.log(`No [caseId] results in ${reportPath}`);
  process.exit(0);
}

const run = await client.getTestRun(runId);
if (run?.isCompleted) {
  console.log(`::warning::TestPlanIt run ${runId} is already completed; results were not recorded`);
  process.exit(0);
}
const ids = await statusIds();
const inProgressId = await inProgressStateId();

let failures = 0;
for (const [caseId, outcome] of results) {
  try {
    const runCase = await client.findTestRunCase(runId, caseId);
    if (!runCase) {
      console.log(`[${caseId}] not in run ${runId}; skipped`);
      continue;
    }
    const statusId = ids[outcome.status];
    if (!statusId) throw new Error(`no "${outcome.status}" status in project ${projectId}`);

    // Find the TestPlanIt step the failed test.step refers to (ADR-0005 §3).
    let tpiSteps = [];
    let stepIndex = -1;
    if (outcome.status === 'failed' && outcome.failedStep) {
      tpiSteps = await caseSteps(caseId);
      stepIndex = matchStep(tpiSteps, outcome.failedStep);
    }
    const stepLabel =
      stepIndex >= 0
        ? `${stepIndex + 1}/${tpiSteps.length}: ${tiptapText(tpiSteps[stepIndex].step) || outcome.failedStep.title}`
        : undefined;

    const { attempt, version } = await attemptAndVersion(runCase.id, caseId);
    const { result } = await client.request('POST', '/api/test-runs/submit-result', {
      body: {
        testRunId: runId,
        testRunCaseId: runCase.id,
        statusId,
        elapsed: outcome.elapsed,
        notes: tiptapDoc(resultNotes(outcome, { runUrl, stepLabel })),
        attempt,
        testRunCaseVersion: version,
        inProgressStateId: inProgressId,
      },
    });

    if (stepIndex >= 0) {
      await recordStepResults(result.id, tpiSteps, stepIndex, outcome, ids).catch((e) =>
        console.log(`::warning::[${caseId}] result recorded, step results not: ${e.message}`),
      );
    }
    await attach(caseId, result.id, outcome.files);
    console.log(`[${caseId}] ${outcome.status}${stepLabel ? ` at step ${stepLabel}` : ''}`);
  } catch (e) {
    failures++;
    console.error(`[${caseId}] failed to sync: ${e.message}`);
  }
}
process.exit(failures ? 1 : 0);
