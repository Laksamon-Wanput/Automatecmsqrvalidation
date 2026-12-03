/**
 * Pure helpers for scripts/sync-testplanit-status.mjs (ADR-0006): reading the
 * Playwright JSON report, finding the failed step and building TipTap notes.
 * No network or file access here, so they can be unit tested.
 */
import { basename } from 'node:path';

// Playwright outcome -> TestPlanIt status (flaky = passed on retry).
export const OUTCOME = { expected: 'passed', flaky: 'passed', unexpected: 'failed', skipped: 'skipped' };

// nginx in front of TestPlanIt caps request bodies at about 10 MB.
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export const stripAnsi = (text) => String(text).replace(/\u001b\[[0-9;]*m/g, '');

/** Lowercase, drop punctuation and collapse whitespace, for step matching. */
export const normalize = (text) =>
  stripAnsi(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Plain text of a TipTap document (object or JSON string) or a plain string. */
export function tiptapText(value) {
  if (value == null) return '';
  if (typeof value === 'string') {
    try {
      return tiptapText(JSON.parse(value));
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) return value.map(tiptapText).filter(Boolean).join(' ');
  if (typeof value === 'object') {
    if (typeof value.text === 'string') return value.text;
    return tiptapText(value.content ?? []);
  }
  return '';
}

/** A TipTap document with one paragraph per line. */
export function tiptapDoc(text) {
  const lines = String(text).split('\n');
  return {
    type: 'doc',
    content: lines.map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })),
  };
}

/**
 * The first top-level test.step that failed in an attempt, with its 0-based
 * position among the attempt's steps. Hooks ("Before Hooks"/"After Hooks")
 * are not steps of the test case and are ignored.
 */
export function findFailedStep(attempt) {
  const steps = (attempt?.steps ?? []).filter((s) => !/^(before|after) hooks$/i.test(s.title ?? ''));
  const index = steps.findIndex((s) => s.error);
  if (index === -1) return null;
  return { index, title: steps[index].title, total: steps.length, error: stripAnsi(steps[index].error.message ?? '') };
}

/**
 * Index of the TestPlanIt step a Playwright step title refers to: an exact
 * normalized match on the step or expected result text first, then a
 * containment match, then the step at the same position (ADR-0006 §3).
 */
export function matchStep(tpiSteps, failed) {
  const wanted = normalize(failed.title);
  const texts = tpiSteps.map((s) => [normalize(tiptapText(s.step)), normalize(tiptapText(s.expectedResult))]);
  let index = texts.findIndex(([step, expected]) => wanted && (step === wanted || expected === wanted));
  if (index === -1) {
    index = texts.findIndex(
      ([step, expected]) => wanted && ((step && (step.includes(wanted) || wanted.includes(step))) || (expected && expected.includes(wanted))),
    );
  }
  if (index === -1 && failed.index < tpiSteps.length) index = failed.index;
  return index;
}

/**
 * Files to attach for the final attempt (ADR-0006 §4): the end screenshot and
 * the video always; on failure also the trace and error context.
 */
export function pickAttachments(attempt, failed) {
  return (attempt?.attachments ?? [])
    .filter((a) => a.path)
    .filter((a) => {
      if (a.name === 'screenshot' || a.name === 'video') return true;
      return failed && (a.name === 'trace' || a.name === 'error-context');
    })
    .map((a) => ({ path: a.path, mimeType: a.contentType, name: basename(a.path) }));
}

/**
 * caseId -> outcome for every spec titled "[<caseId>] ...". A case covered by
 * several specs counts as failed if any of them failed.
 */
export function readCaseResults(report) {
  const results = new Map();
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      const caseIds = [...spec.title.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
      for (const test of spec.tests ?? []) {
        const status = OUTCOME[test.status];
        if (!status) continue;
        const attempts = test.results ?? [];
        const final = attempts.at(-1);
        const failedStep = status === 'failed' ? findFailedStep(final) : null;
        const outcome = {
          status,
          playwrightStatus: test.status,
          elapsed: Math.round(attempts.reduce((sum, r) => sum + (r.duration ?? 0), 0) / 1000),
          attempts: attempts.length,
          spec: `${spec.file}:${spec.line} › ${spec.title}`,
          error: final?.error?.message ? stripAnsi(final.error.message) : null,
          failedStep,
          files: pickAttachments(final, status === 'failed'),
        };
        for (const caseId of caseIds) {
          const prev = results.get(caseId);
          if (!prev || status === 'failed' || prev.status === 'skipped') results.set(caseId, outcome);
        }
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites ?? []) walk(suite);
  return results;
}

/**
 * Result notes (ADR-0006 §3, §5). `stepLabel` is "N/M: <name>" when the
 * failed step is known; the failure line is written even when it is not.
 */
export function resultNotes(outcome, { runUrl, stepLabel } = {}) {
  const lines = [];
  if (outcome.status === 'failed') {
    const failed = outcome.failedStep;
    const label = stepLabel ?? (failed ? `${failed.index + 1}/${failed.total}: ${failed.title}` : null);
    lines.push(label ? `Failed at step ${label}` : 'Failed (no test.step reported the error)');
    const message = outcome.failedStep?.error || outcome.error;
    if (message) lines.push(message);
    lines.push('');
  }
  lines.push(`Playwright: ${outcome.playwrightStatus} (${outcome.attempts} attempt${outcome.attempts === 1 ? '' : 's'}, ${outcome.elapsed}s)`);
  if (outcome.attempts > 1) lines.push(`Retries: ${outcome.attempts - 1}`);
  lines.push(`Spec: ${outcome.spec}`);
  if (runUrl) lines.push(`GitHub run: ${runUrl}`);
  return lines.join('\n');
}
