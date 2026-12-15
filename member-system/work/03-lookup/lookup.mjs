// 旧証から契約までのローカルモデル。入力はJSON相当の値、表は1回の読取で一貫した配列。
const matches = (value, pattern) => typeof value === 'string' && pattern.test(value);
const newNumber = value => matches(value, /^[0-9]{12}$/);
const version = value => Number.isSafeInteger(value) && value >= 0;

// 異常な表を「検索して0件」と誤認しない。
function readable(rows) {
  return Array.isArray(rows)
    && rows.every(row => row !== null && typeof row === 'object' && !Array.isArray(row));
}

function authorized(session) {
  return matches(session?.userId, /\S/) && version(session.generation)
    && matches(session.tenant, /^[A-Z]$/) && matches(session.branch, /^[0-9]{2}$/)
    && ['clerk', 'reader', 'approver'].includes(session.role);
}

function validRequest(request) {
  return request !== null && typeof request === 'object' && !Array.isArray(request)
    && Object.keys(request).length === 2
    && Object.hasOwn(request, 'mode') && request.mode === 'legacy'
    && Object.hasOwn(request, 'number') && matches(request.number, /^[0-9]{8}$/);
}

// 先頭行へのフォールバックを禁止。正逆とも法人内で一意な場合だけ採用する。
function only(rows) {
  return rows.length === 1 ? rows[0] : undefined;
}

function resolve(data, { tenant, branch }, legacyId) {
  if (!readable(data?.legacy)) return { status: 503 };
  const old = data.legacy.filter(r => r.tenant === tenant && r.legacyId === legacyId);
  if (!old.some(r => r.branch === branch)) return { status: 404 };
  if (!only(old)) return { status: 409 };

  const { mappings, members, origins, revision, readOnly } = data;
  if (![mappings, members, origins].every(readable)
      || !version(revision) || typeof readOnly !== 'boolean') return { status: 503 };

  const link = only(mappings.filter(r => r.tenant === tenant && r.legacyId === legacyId));
  if (!newNumber(link?.memberId)) return { status: 409 };
  const memberId = link.memberId;
  const sameMember = r => r.tenant === tenant && r.memberId === memberId;
  if (only(mappings.filter(sameMember)) !== link) return { status: 409 };

  const current = only(members.filter(sameMember));
  const origin = only(origins.filter(r => r.tenant === tenant
    && (r.legacyId === legacyId || r.memberId === memberId)));
  const { contract } = old[0];
  if (!current || current.branch !== branch || current.contract !== contract
      || !origin || origin.legacyId !== legacyId || origin.memberId !== memberId
      || origin.branch !== branch || origin.contract !== contract
      || !matches(contract, /^K[0-9]{4,10}$/)) return { status: 409 };
  // D01の新会員表では契約番号だけは全法人を通して一意。
  if (!only(members.filter(r => r.contract === contract))) return { status: 409 };

  const { feeYen } = current;
  if (!Number.isSafeInteger(feeYen) || feeYen < 0 || feeYen > 9_999_999_999) return { status: 409 };
  return { status: 200, memberId, contract, feeYen, revision, readOnly };
}

export function lookupLegacy(data, session, request) {
  if (!authorized(session)) return { status: 403 };
  if (!validRequest(request)) return { status: 400 };

  const { number } = request;
  const { userId, generation, tenant, branch, role } = session;
  const found = resolve(data, session, number);
  if (found.status !== 200) return found;

  // 各回の参照を関数内に閉じ込める。可変の入力や返却したbodyを次の認可には使わない。
  function getContract(active, memberId) {
    if (!authorized(active)) return { status: 403 };
    if (!newNumber(memberId)) return { status: 400 };
    if (active.userId !== userId || active.generation !== generation
        || active.tenant !== tenant || active.branch !== branch || active.role !== role) {
      return { status: 403 };
    }
    if (!readable(data.members)) return { status: 503 };
    if (!data.members.some(r => r.tenant === tenant && r.branch === branch && r.memberId === memberId)) {
      return { status: 404 };
    }
    if (memberId !== found.memberId) return { status: 409 };

    const latest = resolve(data, active, number);
    if (latest.status === 503) return latest;
    if (latest.status !== 200 || latest.memberId !== memberId || latest.contract !== found.contract
        || latest.feeYen !== found.feeYen || latest.revision !== found.revision
        || latest.readOnly !== found.readOnly) return { status: 409 };
    return { status: 200, body: { memberId, contract: latest.contract, feeYen: latest.feeYen } };
  }

  return {
    status: 200,
    body: { id: found.memberId, fee: found.feeYen, renew: role === 'clerk' && !found.readOnly },
    getContract,
  };
}
