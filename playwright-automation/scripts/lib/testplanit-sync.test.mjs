import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  findFailedStep,
  matchStep,
  pickAttachments,
  readCaseResults,
  resultNotes,
  tiptapDoc,
  tiptapText,
} from './testplanit-sync.mjs';

const doc = (text) => JSON.stringify(tiptapDoc(text));

const attachments = [
  { name: 'screenshot', path: '/r/test-finished-1.png', contentType: 'image/png' },
  { name: 'video', path: '/r/video.webm', contentType: 'video/webm' },
  { name: 'trace', path: '/r/trace.zip', contentType: 'application/zip' },
  { name: 'error-context', path: '/r/error-context.md', contentType: 'text/markdown' },
];

function report(status, results) {
  return {
    suites: [
      {
        specs: [{ title: '[1030] Verify search', file: 'user-list.spec.ts', line: 12, tests: [{ status, results }] }],
      },
    ],
  };
}

test('tiptapText reads documents, JSON strings and plain strings', () => {
  assert.equal(tiptapText(tiptapDoc('Open the page')), 'Open the page');
  assert.equal(tiptapText(doc('Open the page')), 'Open the page');
  assert.equal(tiptapText('plain'), 'plain');
  assert.equal(tiptapText(null), '');
});

test('findFailedStep skips hooks and reports the position', () => {
  const failed = findFailedStep({
    steps: [{ title: 'Before Hooks' }, { title: 'Open' }, { title: 'Save', error: { message: '\u001b[31mboom\u001b[39m' } }],
  });
  assert.deepEqual(failed, { index: 1, title: 'Save', total: 2, error: 'boom' });
  assert.equal(findFailedStep({ steps: [{ title: 'Open' }] }), null);
});

test('matchStep prefers text, then containment, then position', () => {
  const steps = [
    { id: 1, step: doc('Open User Management'), expectedResult: doc('List shows') },
    { id: 2, step: doc('Click Save changes, confirm'), expectedResult: doc("Toast 'Saved'") },
  ];
  assert.equal(matchStep(steps, { index: 0, title: "Toast 'Saved'" }), 1);
  assert.equal(matchStep(steps, { index: 0, title: 'click save changes' }), 1);
  assert.equal(matchStep(steps, { index: 1, title: 'Something else' }), 1);
  assert.equal(matchStep(steps, { index: 5, title: 'Something else' }), -1);
});

test('pickAttachments: screenshot and video always, trace and context on failure', () => {
  assert.deepEqual(
    pickAttachments({ attachments }, false).map((f) => f.name),
    ['test-finished-1.png', 'video.webm'],
  );
  assert.deepEqual(
    pickAttachments({ attachments }, true).map((f) => f.name),
    ['test-finished-1.png', 'video.webm', 'trace.zip', 'error-context.md'],
  );
});

test('readCaseResults uses the final attempt for files and the failed step', () => {
  const results = readCaseResults(
    report('unexpected', [
      { duration: 1000, error: { message: 'first' }, attachments: [{ name: 'video', path: '/r/old.webm' }], steps: [] },
      {
        duration: 2000,
        error: { message: 'second' },
        attachments,
        steps: [{ title: 'Open' }, { title: 'Save', error: { message: 'second' } }],
      },
    ]),
  );
  const outcome = results.get(1030);
  assert.equal(outcome.status, 'failed');
  assert.equal(outcome.elapsed, 3);
  assert.equal(outcome.attempts, 2);
  assert.deepEqual(outcome.failedStep, { index: 1, title: 'Save', total: 2, error: 'second' });
  assert.ok(!outcome.files.some((f) => f.name === 'old.webm'));
  assert.ok(outcome.files.some((f) => f.name === 'video.webm'));
});

test('a passed case still gets its video', () => {
  const outcome = readCaseResults(report('expected', [{ duration: 500, attachments, steps: [] }])).get(1030);
  assert.equal(outcome.status, 'passed');
  assert.deepEqual(
    outcome.files.map((f) => f.name),
    ['test-finished-1.png', 'video.webm'],
  );
});

test('resultNotes names the failed step and always writes the failure line', () => {
  const base = { playwrightStatus: 'unexpected', attempts: 3, elapsed: 9, spec: 'a.spec.ts:1 › [1] x', error: 'boom' };
  const withStep = resultNotes(
    { ...base, status: 'failed', failedStep: { index: 1, total: 2, title: 'Save', error: 'boom' } },
    { runUrl: 'https://github.com/o/r/actions/runs/1', stepLabel: '2/2: Click Save' },
  );
  assert.match(withStep, /^Failed at step 2\/2: Click Save\nboom\n/);
  assert.match(withStep, /Retries: 2/);
  assert.match(withStep, /GitHub run: https:\/\/github.com\/o\/r\/actions\/runs\/1/);

  const noStep = resultNotes({ ...base, status: 'failed', failedStep: null });
  assert.match(noStep, /^Failed \(no test.step reported the error\)\nboom/);

  const passed = resultNotes({ ...base, status: 'passed', playwrightStatus: 'expected', attempts: 1, failedStep: null });
  assert.ok(!passed.includes('Failed'));
  assert.ok(!passed.includes('Retries'));
});
