// Synthetic, in-process model. Neither connectors nor a database are invoked.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

function requireRule(ok, reason) {
  if (!ok) throw new Error(reason);
}

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const key = row => row.tenant + '/' + row.memberId;
const digits = (value, width) => typeof value === 'string' && value.length === width && /^[0-9]+$/.test(value);
const amount = value => Number.isSafeInteger(value) && value >= 0 && value <= 9_999_999_999;
const roles = ['reader', 'clerk', 'approver'];
const tenantId = value => typeof value === 'string' && /^[A-Z]$/.test(value);
const actorId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

export function fixture() {
  const content = readFileSync(new URL('legacy/members.csv', import.meta.url), 'utf8');
  return content.trim().split(/\r?\n/).slice(1).map(line => {
    const [tenant, branch, memberId, feeYen, contract] = line.split(',');
    return { tenant, branch, memberId, feeYen: Number(feeYen), contract };
  });
}

export function validateRow(row, width) {
  requireRule(tenantId(row.tenant) && digits(row.branch, 2), 'BAD_TENANT_OR_BRANCH');
  requireRule(digits(row.memberId, width), 'BAD_ID');
  requireRule(amount(row.feeYen), 'BAD_AMOUNT');
  requireRule(typeof row.contract === 'string' && /^K[0-9]{4,10}$/.test(row.contract), 'BAD_CONTRACT');
}

export function nextId(last) {
  requireRule(digits(last, 12), 'BAD_ID');
  requireRule(last !== '999999999999', 'EXHAUSTED');
  return (BigInt(last) + 1n).toString().padStart(12, '0');
}

function numericFee(row) {
  requireRule(amount(row.feeYen), 'BAD_AMOUNT');
  return row.feeYen.toString().padStart(10, '0');
}

export function legacyRecord(row) {
  validateRow(row, 8);
  return row.memberId + numericFee(row);
}

// Build both lookups once from the migration register, never by truncating a live ID.
export class NumberMap {
  #forward = new Map();
  #reverse = new Map();

  constructor(register) {
    for (const row of register) {
      requireRule(tenantId(row.tenant) && digits(row.legacyId, 8) && digits(row.memberId, 12), 'BAD_MAPPING');
      const oldKey = row.tenant + '/' + row.legacyId;
      requireRule(!this.#forward.has(oldKey) && !this.#reverse.has(key(row)), 'DUPLICATE_MAPPING');
      this.#forward.set(oldKey, row.memberId);
      this.#reverse.set(key(row), row.legacyId);
    }
  }

  lookupOld(row) {
    requireRule(tenantId(row.tenant) && digits(row.memberId, 12), 'BAD_LOOKUP');
    return this.#reverse.get(key(row));
  }
  lookupNew(tenant, legacyId) {
    requireRule(tenantId(tenant) && digits(legacyId, 8), 'BAD_LOOKUP');
    return this.#forward.get(tenant + '/' + legacyId);
  }
}

export function partnerRecord(row, numbers) {
  validateRow(row, 12);
  const oldId = numbers.lookupOld(row);
  if (oldId === undefined) return { state: 'HOLD', reason: 'ID_MAP_REQUIRED' };
  return { state: 'READY', record: oldId + numericFee(row) };
}

export function legacyScreen(actor, row) {
  validateRow(row, 8);
  if (actor.tenant !== row.tenant || actor.branch !== row.branch || !roles.includes(actor.role)) return null;
  return { id: row.memberId, fee: row.feeYen, renew: actor.role === 'clerk' };
}

export function screen(actor, row) {
  validateRow(row, 12);
  if (!roles.includes(actor.role) || row.tenant !== actor.tenant || row.branch !== actor.branch) return null;
  return { id: row.memberId, fee: row.feeYen, renew: actor.role === 'clerk' };
}

function transform(old) {
  return { ...old, memberId: old.memberId.padStart(12, '0') };
}

function mapping(old) {
  return { tenant: old.tenant, legacyId: old.memberId, memberId: old.memberId.padStart(12, '0') };
}

function validateBatch(source) {
  const ids = new Set(), contracts = new Set();
  for (const row of source) {
    validateRow(row, 8);
    requireRule(!ids.has(key(row)), 'DUPLICATE_MEMBER');
    requireRule(!contracts.has(row.contract), 'DUPLICATE_CONTRACT');
    ids.add(key(row));
    contracts.add(row.contract);
  }
}

// Snapshot + prefix can be serialized to simulate a process restart. Reject drift before resuming.
export function migrate(source, previous = null, chunk = Math.max(1, source.length)) {
  validateBatch(source);
  requireRule(Number.isSafeInteger(chunk) && chunk > 0, 'BAD_CHUNK');
  const snapshot = digest(source);
  const staged = previous?.rows ?? [];
  if (previous !== null) {
    requireRule(previous.snapshot === snapshot, 'SOURCE_CHANGED');
    const prefix = source.slice(0, staged.length);
    requireRule(Array.isArray(previous.rows) && staged.length <= source.length &&
      isDeepStrictEqual(staged, prefix.map(transform)) && isDeepStrictEqual(previous.register, prefix.map(mapping)),
      'BAD_CHECKPOINT');
  }
  const rows = structuredClone(staged).concat(source.slice(staged.length, staged.length + chunk).map(transform));
  return { snapshot, rows, register: source.slice(0, rows.length).map(mapping), complete: rows.length === source.length };
}

export function rollback(checkpoint, backup) {
  requireRule(checkpoint.snapshot === digest(backup), 'BACKUP_CHANGED');
  const verified = migrate(backup);
  requireRule(isDeepStrictEqual(verified, checkpoint), 'TARGET_CHANGED');
  return structuredClone(backup);
}

function closePeriod(period) {
  requireRule(typeof period === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(period), 'BAD_PERIOD');
}

export class Renewals {
  #requests = new Map();
  #latest = new Map();
  #audit = [];
  get history() { return structuredClone(this.#audit); }

  request(actor, row, period) {
    closePeriod(period);
    requireRule(actorId(actor.id) && screen(actor, row)?.renew, 'FORBIDDEN');
    const month = [key(row), period].join('/');
    const previous = this.#latest.get(month);
    requireRule(previous === undefined || this.#requests.get(previous)?.state === 'RETURNED', 'DUPLICATE_REQUEST');
    // A returned request must stay closed even when its replacement uses the same contract.
    const ref = [key(row), row.contract, period, this.#requests.size + 1].join('/');
    this.#requests.set(ref, { tenant: row.tenant, branch: row.branch, by: actor.id, state: 'PENDING' });
    this.#latest.set(month, ref);
    this.#audit.push({ ref, actor: actor.id, state: 'PENDING' });
    return ref;
  }

  decide(actor, ref, state) {
    const request = this.#requests.get(ref);
    requireRule(actorId(actor.id) && actor.role === 'approver' && request?.tenant === actor.tenant &&
      request?.branch === actor.branch && request.by !== actor.id, 'FORBIDDEN');
    requireRule(request.state === 'PENDING' && ['RETURNED', 'ACCEPTED'].includes(state), 'BAD_TRANSITION');
    request.state = state;
    this.#audit.push({ ref, actor: actor.id, state });
  }
}

// All amounts are synthetic integer yen. v2 discount is rounded down per invoice.
export function issue(row, period, day, version = 2) {
  validateRow(row, 12);
  closePeriod(period);
  requireRule(version === 1 || version === 2, 'BAD_VERSION');
  requireRule(Number.isInteger(day) && day >= 1 && day <= 25, 'AFTER_CUTOFF');
  const total = version === 1 ? row.feeYen : row.feeYen - Math.floor(row.feeYen / 10);
  return Object.freeze({ id: key(row) + '/' + period, total, due: total, version, state: 'ISSUED' });
}

export function settle(invoice, yen) {
  requireRule(invoice.state === 'ISSUED' && amount(yen) && yen > 0 && yen <= invoice.due, 'PAYMENT_REJECTED');
  const due = invoice.due - yen;
  return Object.freeze({ ...invoice, due, state: due === 0 ? 'PAID' : 'ISSUED' });
}

export function cancel(invoice) {
  requireRule(invoice.state === 'ISSUED' && invoice.total === invoice.due, 'PAID_OR_PARTIAL');
  return Object.freeze({ ...invoice, due: 0, state: 'CANCELLED' });
}

export function parsePartner(line) {
  requireRule(digits(line, 18), 'BAD_FIXED_WIDTH');
  return { id: line.slice(0, 8), feeYen: Number(line.slice(8)) };
}

export class ImportLedger {
  #records = new Map();
  #numbers;
  constructor(numbers) { this.#numbers = numbers; }

  receive(tenant, requestId, line) {
    requireRule(tenantId(tenant) &&
      typeof requestId === 'string' && /^[A-Za-z0-9-]{1,32}$/.test(requestId), 'BAD_RECEIPT');
    const id = tenant + '/' + requestId;
    const parsed = parsePartner(line);
    if (this.#records.has(id)) {
      requireRule(this.#records.get(id) === line, 'CONFLICTING_REPLAY');
      return { state: 'REPLAY' };
    }
    const memberId = this.#numbers.lookupNew(tenant, parsed.id);
    requireRule(memberId !== undefined, 'ID_MAP_REQUIRED');
    this.#records.set(id, line);
    return { state: 'RECEIVED', tenant, memberId, feeYen: parsed.feeYen };
  }
}

export function reconcile(source, target, register) {
  validateBatch(source);
  const numbers = new NumberMap(register);
  const differences = [];
  const byKey = new Map();
  for (const row of target) {
    validateRow(row, 12);
    if (byKey.has(key(row))) differences.push(['duplicate', key(row)]);
    byKey.set(key(row), row);
  }
  for (const old of source) {
    const id = old.tenant + '/0000' + old.memberId;
    const row = byKey.get(id);
    if (!row) { differences.push(['missing', id]); continue; }
    byKey.delete(id);
    for (const field of ['branch', 'feeYen', 'contract'])
      if (row[field] !== old[field]) differences.push([field, id]);
    if (partnerRecord(row, numbers).record !== legacyRecord(old)) differences.push(['external', id]);
    for (const role of [...roles, 'outsider']) {
      for (const [tenant, branch] of [[old.tenant, old.branch], ['other', old.branch], [old.tenant, '00']]) {
        const actor = { role, tenant, branch };
        const before = legacyScreen(actor, old);
        const expected = before && { ...before, id: '0000' + before.id };
        if (!isDeepStrictEqual(screen(actor, row), expected)) differences.push(['display-permission', id, role, tenant, branch]);
      }
    }
  }
  for (const id of byKey.keys()) differences.push(['extra', id]);
  if (register.length !== source.length) differences.push(['mapping-count', register.length]);
  const total = rows => rows.reduce((sum, row) => sum + BigInt(row.feeYen), 0n).toString();
  return { count: [source.length, target.length], feeYen: [total(source), total(target)], differences };
}

// Alternative nightly joins, preserving input contract order.
export function nightly(members, contracts, indexed = true) {
  const ids = new Set(), contractIds = new Set();
  for (const row of members) {
    validateRow(row, 12);
    requireRule(!ids.has(key(row)), 'DUPLICATE_MEMBER');
    ids.add(key(row));
  }
  for (const row of contracts) {
    requireRule(tenantId(row.tenant) && digits(row.memberId, 12), 'BAD_CONTRACT_KEY');
    requireRule(!contractIds.has(row.contract), 'DUPLICATE_CONTRACT');
    contractIds.add(row.contract);
  }
  const index = indexed ? new Map(members.map(row => [key(row), row])) : null;
  return contracts.map(contract => {
    const member = indexed ? index.get(key(contract)) : members.find(row =>
      row.tenant === contract.tenant && row.memberId === contract.memberId);
    requireRule(member && member.contract === contract.contract, 'UNMATCHED_CONTRACT');
    return [member.tenant, member.memberId, member.contract, member.feeYen].join(',');
  });
}
