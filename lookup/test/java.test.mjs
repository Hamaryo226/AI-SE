// Java source checks only. No JVM, servlet, Jackson, JDBC or PostgreSQL runs here.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../modern/MemberApplication.java', import.meta.url), 'utf8')
  .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

function requires(text, ...parts) {
  for (const part of parts) assert.ok(text.includes(part), '欠落または変更 ' + part)
}

function authorization(text) {
  requires(text, '@PostMapping("/api/members/lookup")', 'request.getSession(false)',
    'session.getAttribute("tenant") instanceof String tenant) || !tenant.matches("[A-Z]")',
    'session.getAttribute("branch") instanceof String branch) || !branch.matches("[0-9]{2}")',
    'session.getAttribute("role") instanceof String role)',
    '!Set.of("reader", "clerk", "approver").contains(role)',
    'return empty(HttpStatus.FORBIDDEN)', 'request.getQueryString() != null')
  assert.doesNotMatch(text, /@(?:GetMapping|RequestMapping|RequestParam|RequestHeader)|getParameter|getHeader/)
  assert.ok(text.indexOf('HttpStatus.FORBIDDEN') < text.indexOf('request.getInputStream()'))
  assert.ok(text.indexOf('request.getInputStream()') < text.indexOf('jdbc.query('))
}

function parsing(text) {
  requires(text, 'if (!isJson(request.getContentType())) return empty(HttpStatus.UNSUPPORTED_MEDIA_TYPE)',
    'MediaType.APPLICATION_JSON.equalsTypeAndSubtype(type)', 'StandardCharsets.UTF_8.newDecoder()',
    'type.getCharset() == null || StandardCharsets.UTF_8.equals(type.getCharset())',
    '.enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)',
    '.enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)', 'body = JSON.readTree(input)',
    'catch (IOException e) { return empty(HttpStatus.BAD_REQUEST)',
    '!body.isObject() || body.size() != 2',
    '!body.path("mode").isTextual() || !body.path("number").isTextual()',
    'body.get("mode").textValue()', 'body.get("number").textValue()',
    '"legacy".equals(mode) && number.matches("[0-9]{8}")) { sql = LEGACY',
    '"current".equals(mode) && number.matches("[0-9]{12}")) { sql = CURRENT',
    'sql = CURRENT; } else { return empty(HttpStatus.BAD_REQUEST)')
  assert.doesNotMatch(text, /\.asText\(|parse(?:Int|Long)\(|\.trim\(|\.strip\(/)
}

function queries(text) {
  const legacy = text.match(/String LEGACY = """ (.*?) """/)?.[1]
  const current = text.match(/String CURRENT = """ (.*?) """/)?.[1]
  assert.ok(legacy && current)
  requires(legacy, 'FROM aise_lab.member_v1 o',
    'LEFT JOIN aise_lab.member_mapping m ON m.tenant = o.tenant AND m.legacy_id = o.member_id',
    'LEFT JOIN aise_lab.member_v2 n ON n.tenant = m.tenant AND n.member_id = m.member_id',
    'AND n.branch = o.branch AND n.contract = o.contract',
    'count(*) = 1 FROM aise_lab.member_mapping r WHERE r.tenant = m.tenant AND r.member_id = m.member_id',
    'WHERE o.tenant = ? AND o.branch = ? AND o.member_id = ? LIMIT 2')
  requires(current, 'FROM aise_lab.member_v2 WHERE tenant = ? AND branch = ? AND member_id = ? LIMIT 2')
  assert.doesNotMatch(current, /member_mapping|member_v1/)
  assert.doesNotMatch(legacy + current, /\b(?:like|ilike|distinct|substring|lpad|right|union)\b|\|\|/i)
  requires(text, 'jdbc.query(sql,', 'tenant, branch, number);')
}

function response(text) {
  requires(text, 'public record Row(String id, long fee, boolean renew)',
    'rs.getObject("fee_yen", Long.class)', 'rs.getBoolean("unique_mapping")',
    'if (matches.isEmpty()) return empty(HttpStatus.NOT_FOUND)',
    'if (matches.size() != 1) return empty(HttpStatus.CONFLICT)',
    '!row.uniqueMapping() || row.id() == null || !row.id().matches("[0-9]{12}")',
    'row.fee() == null || row.fee() < 0 || row.fee() > 9_999_999_999L) { return empty(HttpStatus.CONFLICT)',
    'ResponseEntity.status(status).cacheControl(CacheControl.noStore()) .header("X-Member-Lookup", "1").build()',
    'ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.APPLICATION_JSON) .header("X-Member-Lookup", "1")',
    '.body(new Row(row.id(), row.fee(), "clerk".equals(role)))',
    'catch (DataAccessException e) { return empty(HttpStatus.SERVICE_UNAVAILABLE)')
}

test('Java 静的照合　一覧廃止とセッション認可の順序', () => authorization(source))
test('Java 静的照合　JSONの型、重複キー、末尾とモード別の桁数', () => parsing(source))
test('Java 静的照合　法人・支店・契約、双方向一意性と完全一致', () => queries(source))
test('Java 静的照合　単一応答、金額、申請可否、空エラーと保存禁止', () => response(source))

test('Java 静的照合の故障注入　メモリ上で条件を一つずつ変えて検出', () => {
  for (const [check, before, after] of [
    [authorization, 'getSession(false)', 'getSession(true)'],
    [authorization, '"approver"', '"guest"'],
    [parsing, 'enable(StreamReadFeature', 'disable(StreamReadFeature'],
    [parsing, 'StandardCharsets.UTF_8.equals(type.getCharset())', 'true'],
    [response, 'X-Member-Lookup', 'X-Other'],
    [parsing, 'enable(DeserializationFeature', 'disable(DeserializationFeature'],
    [parsing, 'body.size() != 2', 'body.size() < 2'],
    [parsing, '!body.path("number").isTextual()', 'false'],
    [parsing, 'number.matches("[0-9]{8}")', 'number.matches("[0-9]{1,8}")'],
    [queries, 'm.tenant = o.tenant AND ', ''],
    [queries, 'n.branch = o.branch AND ', ''],
    [queries, 'n.contract = o.contract', 'true'],
    [queries, 'count(*) = 1', 'count(*) >= 1'],
    [queries, 'member_id = ? LIMIT 2', 'member_id = ? LIMIT 1'],
    [queries, 'AND branch = ? AND member_id = ?', 'AND member_id LIKE ?'],
    [response, 'matches.size() != 1', 'matches.size() < 1'],
    [response, '"clerk".equals(role)', 'true'],
    [response, 'row.fee() > 9_999_999_999L', 'false'],
    [response, '.cacheControl(CacheControl.noStore())', '']
  ]) {
    const changed = source.replace(before, after)
    assert.notEqual(changed, source, before)
    assert.throws(() => check(changed), assert.AssertionError, before)
  }
})
