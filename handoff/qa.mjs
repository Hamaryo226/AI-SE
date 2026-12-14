// REQ-71 の合成記録のみを照合する。自由記述や照会結果を報告に転記しない。
const tests = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const fields = ['test', 'evidence', 'build', 'environment', 'mode', 'actual', 'writes'];
const target = { build: 'r3', environment: 'Q1', mode: 'live' };
const otherBranchNumber = '200000001234';
const count = n => Number.isSafeInteger(n) && n >= 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function validateDesign(design) {
  if (!record(design) || !record(design.expected) ||
      Object.keys(design.expected).length !== tests.length ||
      !(design.writes === null || design.writes === 0) ||
      !Array.isArray(design.uncovered)) throw new TypeError('Invalid test design');

  const uncovered = [];
  for (const test of tests) {
    const value = design.expected[test];
    if (!Object.hasOwn(design.expected, test)) throw new TypeError('Missing expectation');
    if (value === null) uncovered.push(test);
    else if (test === 'T7' ? !count(value) :
      typeof value !== 'string' || !/^(?:NONE|ERROR|[0-9]{12})$/.test(value)) {
      throw new TypeError('Invalid expectation');
    }
  }
  if (uncovered.length !== design.uncovered.length ||
      uncovered.some((test, i) => test !== design.uncovered[i])) {
    throw new TypeError('Inconsistent uncovered tests');
  }
}

function validateRun(run) {
  if (!record(run) || Object.keys(run).length !== fields.length ||
      !fields.every(key => Object.hasOwn(run, key)) || !tests.includes(run.test) ||
      typeof run.evidence !== 'string' || !/^EV[0-9]{2,6}$/.test(run.evidence) ||
      !Object.keys(target).every(key => nonempty(run[key])) ||
      !(nonempty(run.actual) || count(run.actual)) || !count(run.writes)) {
    throw new TypeError('Invalid test record');
  }
}

export function adjudicate(design, runs) {
  validateDesign(design);
  if (!Array.isArray(runs)) throw new TypeError('Expected test records');
  const open = tests.filter(test => design.expected[test] === null ||
    (test !== 'T7' && design.writes === null));
  const decision = { pass: [], fail: [], missing: [], open, critical: [], publicationApproved: false };
  const used = Object.fromEntries(tests.map(test => [test, []]));
  const excluded = [];
  const incidents = new Map();
  const seen = new Map();
  for (const run of runs) {
    validateRun(run);
    const { test, evidence } = run;
    const prior = seen.get(evidence);
    // 対象外の版や環境にまたがる ID の使い回しも、選別前に検出する。
    if (prior && fields.some(key => run[key] !== prior[key])) {
      throw new TypeError('Conflicting evidence ID');
    }
    seen.set(evidence, run);
    const mismatch = Object.keys(target).find(key => run[key] !== target[key]);
    if (!prior && !mismatch && (run.writes > 0 ||
        String(run.actual).normalize('NFKC').replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu,'').includes(otherBranchNumber))) {
      if (!incidents.has(test)) incidents.set(test, []);
      incidents.get(test).push(evidence);
    }
    const reason = prior ? 'duplicate' : mismatch ?? (open.includes(test) ? 'open' : null);
    if (reason) excluded.push({ test, evidence, reason });
    else used[test].push(evidence);
  }

  for (const test of tests) {
    // 結果未確定の試験でも禁止された副作用は判定できる。
    const critical = incidents.has(test);
    if (critical) decision.critical.push(test);
    if (open.includes(test)) continue;
    if (!used[test].length) {
      decision.missing.push(test);
      continue;
    }
    const expected = design.expected[test];
    // T7 は一覧の人数を照合する。照会による書込みは禁止されている。
    const writes = test === 'T7' ? 0 : design.writes;
    const records = used[test].map(id => seen.get(id));
    // 異なる証跡 ID の成功例があっても、同じ試験の失敗を打ち消さない。
    const failed = critical || records.some(run => run.actual !== expected || run.writes !== writes);
    decision[failed ? 'fail' : 'pass'].push(test);
  }
  return { decision, used, excluded, incidents: Object.fromEntries(incidents) };
}
