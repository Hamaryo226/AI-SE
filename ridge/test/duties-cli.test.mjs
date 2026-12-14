import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// Independent CLI tests. Read only public examples, never import the command.
const cli = join(import.meta.dirname, '..', 'ai-se.mjs');
const rootDir = join(import.meta.dirname, '..');
const example = name => readFileSync(join(rootDir, 'relay', 'examples', name), 'utf8');
const checkpoint = example('checkpoint.json');
const spec = example('spec.json');
const sha = data => createHash('sha256').update(data).digest('hex');
const backend = { role: 'backend', actor: 'dev-1', item: 'DISPLAY', operation: 'implement' };
const qa = { role: 'qa', actor: 'quality-1', item: 'TERMS', operation: 'read' };

// Establish each synthetic proposal and its reference hash before inspection.
// Replacements in the tests below deliberately retain the earlier reference.
function proposal(assignments = [backend, qa], specText = spec, checkpointText = checkpoint) {
  const plan = JSON.stringify({ format: 'ai-se/duties/v1', specSha256: sha(specText), assignments });
  return {
    checkpoint: checkpointText, checkpointHash: sha(checkpointText), spec: specText,
    plan, planHash: sha(plan),
  };
}

function snapshot(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true }).map(entry => {
    const path = join(entry.parentPath, entry.name);
    return [path, entry.isFile() ? sha(readFileSync(path)) : null];
  }).sort();
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'duties-private-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'case-private');
  cpSync(join(rootDir, 'examples', 'story'), dir, { recursive: true });
  const history = join(dir, 'history.json');
  const check = (status, input) => {
    const save = name => {
      const path = join(root, name + '-private.json');
      writeFileSync(path, input[name]);
      return path;
    };
    const args = [cli, 'duties', 'check', dir, history, save('checkpoint'), input.checkpointHash,
      save('spec'), save('plan'), input.planHash];
    const before = snapshot(root);
    const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 15000 });
    assert.ifError(result.error);
    assert.deepEqual(snapshot(root), before, 'inspection changed the case or its inputs');
    assert.doesNotMatch(result.stdout + result.stderr,
      /duties-private-|case-private|-private\.json|dev-1|quality-1|DISPLAY|TERMS|canary42|00001234|tests-5\.json/i);
    const report = JSON.parse(result.stdout);
    assert.equal(result.status, { consistent: 0, invalid: 1, hold: 2 }[status]);
    assert.equal(report.status, status);
    assert.equal(report.executionAllowed, false);
    assert.equal(report.approvalTransferred, false);
    assert.equal(report.startNextSprint, false);
    assert.equal(report.humanAcceptance, 'pending');
  };
  return { check, dir };
}

test('ROLE-029: read → update-spec → read, even on an item owned by QA', t => {
  const { check } = fixture(t);
  const allocation = JSON.parse(spec);
  allocation.items.find(item => item.id === qa.item).owner = qa.actor;
  const owned = JSON.stringify(allocation);
  const read = proposal([backend, qa], owned);
  const update = proposal([backend, { ...qa, operation: 'update-spec' }], owned);
  check('consistent', read);
  check('hold', update);
  check('consistent', read);
  // A recognized operation granted to another role also stays out of scope.
  check('hold', proposal([backend, { ...qa, operation: 'implement' }], owned));
});

test('a reassigned sender needs a matching role even if the actor has not changed', t => {
  const { check } = fixture(t);
  const changed = JSON.parse(spec);
  changed.senders = ['frontend', 'qa'];
  changed.actors.frontend = changed.actors.backend;
  delete changed.actors.backend;
  const allocation = JSON.stringify(changed);
  check('consistent', proposal([{ ...backend, role: 'frontend' }, qa], allocation));
  check('invalid', proposal([backend, qa], allocation));
  check('invalid', proposal([backend, qa, { ...qa, role: 'reviewer', actor: 'review-3' }]));
  check('invalid', proposal([backend, { ...qa, actor: 'canary42' }]));
});

test('every row matters, including a disallowed operation between valid rows', t => {
  const { check } = fixture(t);
  const extra = { ...qa, item: 'DISPLAY' };
  const analyze = { ...qa, operation: 'analyze' };
  const isolated = { ...backend, item: 'PRINT', operation: 'isolated-test' };
  check('consistent', proposal([qa, extra, backend, analyze, isolated]));
  check('hold', proposal([qa, { ...extra, operation: 'read-canary42' }, backend, analyze, isolated]));
  check('hold', proposal([qa, { ...isolated, operation: 'implement' }, backend]));
  check('invalid', proposal([qa, backend, analyze, extra, qa]));
});

test('missing sender, missing field, extraneous field and unknown item are invalid', t => {
  const { check } = fixture(t);
  const { operation, ...incomplete } = qa;
  for (const rows of [[], [backend], [backend, incomplete],
    [backend, { ...qa, approvalTransferred: true }], [backend, { ...qa, item: 'CANARY42' }]]) {
    check('invalid', proposal(rows));
  }
});

test('checkpoint, allocation and plan fingerprints bind the exact bytes', t => {
  const { check } = fixture(t);
  const original = proposal();
  const revised = proposal([backend, { ...qa, operation: 'analyze' }]);
  check('consistent', revised);
  check('invalid', { ...revised, planHash: original.planHash });
  check('invalid', { ...original, plan: original.plan + '\n' });
  check('invalid', { ...original, spec: spec + '\n' });
  check('invalid', { ...original, checkpointHash: sha(checkpoint + '\n') });
  check('consistent', original);
});

test('a different project in the checkpoint is rejected even with matching hashes', t => {
  const { check } = fixture(t);
  const other = JSON.parse(checkpoint);
  other.scope.project = 'canary42';
  const otherText = JSON.stringify(other);
  const allocation = JSON.stringify({ ...JSON.parse(spec), checkpoint: sha(otherText) });
  check('invalid', proposal([backend, qa], allocation, otherText));
  check('consistent', proposal());
});

test('evidence must still match history, including the last test result', t => {
  const { check, dir } = fixture(t);
  const results = join(dir, 'tests-5.json');
  const original = readFileSync(results);
  const tampered = JSON.parse(original);
  tampered.results.at(-1).observed = 'canary42';
  writeFileSync(results, JSON.stringify(tampered));
  check('invalid', proposal());
  writeFileSync(results, original);
  check('consistent', proposal());
});

test('malformed JSON, duplicate keys and obsolete format do not expose input data', t => {
  const { check } = fixture(t);
  const original = proposal();
  for (const plan of [
    '{"canary42":',
    original.plan.replace('"read"', '"canary42","operation":"read"'),
    original.plan.replace('duties/v1', 'duties/v0'),
  ]) {
    check('invalid', { ...original, plan, planHash: sha(plan) });
  }
});
