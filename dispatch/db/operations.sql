-- 未採用。隔離した新規の合成DB用。source.sql、target.sql の後で旧 operations.sql と差し替える。
BEGIN;
CREATE TABLE aise_lab.cutover (
    singleton boolean PRIMARY KEY CHECK (singleton),
    mode text NOT NULL CHECK (mode IN ('LEGACY','MODERN')),
    generation bigint NOT NULL DEFAULT 0
);
INSERT INTO aise_lab.cutover(singleton,mode) VALUES (true,'LEGACY');

-- 独立に凍結した全件の予定明細。対象3表からの自動生成・上書きは禁止。
-- 予定を確認できない日は登録せず、日次生成を停止する。
CREATE TABLE aise_lab.partner_expected (
    business_day date NOT NULL,
    generation bigint NOT NULL CHECK (generation > 0),
    tenant text NOT NULL,
    member_id text NOT NULL,
    branch text NOT NULL,
    contract text NOT NULL,
    fee_yen bigint NOT NULL,
    legacy_fee_yen bigint,
    state text NOT NULL CHECK (state IN ('READY','HOLD')),
    payload text,
    PRIMARY KEY (business_day,tenant,member_id)
);

-- 件数には HOLD と SENT も含む。世代をまたいで同日の候補を再利用しない。
CREATE TABLE aise_lab.partner_run (
    business_day date PRIMARY KEY,
    generation bigint NOT NULL CHECK (generation > 0),
    expected_count bigint NOT NULL CHECK (expected_count > 0)
);
CREATE TABLE aise_lab.partner_outbox (
    business_day date NOT NULL REFERENCES aise_lab.partner_run(business_day),
    tenant text NOT NULL,
    member_id text NOT NULL,
    branch text NOT NULL,
    contract text NOT NULL,
    fee_yen bigint NOT NULL CHECK (fee_yen BETWEEN 0 AND 9999999999),
    legacy_fee_yen bigint CHECK (legacy_fee_yen BETWEEN 0 AND 9999999999),
    state text NOT NULL CHECK (state IN ('READY','HOLD','SENT')),
    payload text,
    PRIMARY KEY (business_day,tenant,member_id),
    FOREIGN KEY (tenant,member_id) REFERENCES aise_lab.member_v2 (tenant,member_id),
    CHECK ((state='HOLD' AND payload IS NULL AND legacy_fee_yen IS NULL) OR
           (state IN ('READY','SENT') AND legacy_fee_yen IS NOT NULL
            AND payload IS NOT NULL AND payload ~ '^[0-9]{18}$'
            AND right(payload,10)=lpad(fee_yen::text,10,'0')))
);

-- 切替後の照合。旧表の全行・対応の両端を検査する。旧月額や初回の採番規則は比較しない。
-- 対応のない新規分は、契約が旧表にないときだけ HOLD として残せる。
CREATE VIEW aise_lab.partner_generation AS
WITH members AS (
    SELECT tenant,branch,member_id,contract,fee_yen,8 AS digits FROM aise_lab.member_v1
    UNION ALL
    SELECT tenant,branch,member_id,contract,fee_yen,12 AS digits FROM aise_lab.member_v2
)
SELECT c.generation, (SELECT count(*) FROM aise_lab.member_v2) AS expected_count
FROM aise_lab.cutover c
WHERE c.singleton AND c.mode='MODERN' AND c.generation > 0
  AND (SELECT count(*) FROM aise_lab.cutover)=1
  AND EXISTS (SELECT 1 FROM aise_lab.member_v1)
  AND EXISTS (SELECT 1 FROM aise_lab.member_v2)
  AND NOT EXISTS (
      SELECT 1 FROM members
      WHERE tenant IS NULL OR length(tenant)<>1 OR ltrim(tenant,'ABCDEFGHIJKLMNOPQRSTUVWXYZ')<>''
         OR branch IS NULL OR length(branch)<>2 OR ltrim(branch,'0123456789')<>''
         OR member_id IS NULL OR length(member_id)<>digits OR ltrim(member_id,'0123456789')<>''
         OR contract IS NULL OR length(contract) NOT BETWEEN 5 AND 11
         OR substr(contract,1,1)<>'K' OR ltrim(substr(contract,2),'0123456789')<>''
         OR fee_yen IS NULL OR fee_yen NOT BETWEEN 0 AND 9999999999
  )
  AND NOT EXISTS (
      SELECT 1 FROM aise_lab.member_v1 a
      FULL JOIN aise_lab.member_mapping x ON a.tenant=x.tenant AND a.member_id=x.legacy_id
      LEFT JOIN aise_lab.member_v2 b ON x.tenant=b.tenant AND x.member_id=b.member_id
      WHERE a.tenant IS NULL OR b.tenant IS NULL
         OR a.branch IS DISTINCT FROM b.branch OR a.contract IS DISTINCT FROM b.contract
  )
  AND NOT EXISTS (
      SELECT 1 FROM aise_lab.member_v2 b
      WHERE EXISTS (SELECT 1 FROM aise_lab.member_v1 a WHERE a.contract=b.contract)
        AND NOT EXISTS (SELECT 1 FROM aise_lab.member_mapping x
                         WHERE x.tenant=b.tenant AND x.member_id=b.member_id)
  )
  AND NOT EXISTS (SELECT 1 FROM aise_lab.member_v1 GROUP BY tenant,member_id HAVING count(*)>1)
  AND NOT EXISTS (SELECT 1 FROM aise_lab.member_v2 GROUP BY tenant,member_id HAVING count(*)>1)
  AND NOT EXISTS (SELECT 1 FROM aise_lab.member_v1 GROUP BY contract HAVING count(*)>1)
  AND NOT EXISTS (SELECT 1 FROM aise_lab.member_v2 GROUP BY contract HAVING count(*)>1)
  AND NOT EXISTS (SELECT 1 FROM aise_lab.member_mapping GROUP BY tenant,legacy_id HAVING count(*)>1)
  AND NOT EXISTS (SELECT 1 FROM aise_lab.member_mapping GROUP BY tenant,member_id HAVING count(*)>1);

-- 初回凍結・同日再試行・候補抽出で共用する全件。target.sql の現月額による固定長を使う。
CREATE VIEW aise_lab.partner_source AS
SELECT b.tenant,b.member_id,b.branch,b.contract,b.fee_yen,a.fee_yen AS legacy_fee_yen,q.state,q.payload
FROM aise_lab.member_v2 b
JOIN aise_lab.partner_queue q USING (tenant,member_id)
LEFT JOIN aise_lab.member_mapping x ON b.tenant=x.tenant AND b.member_id=x.member_id
LEFT JOIN aise_lab.member_v1 a ON x.tenant=a.tenant AND x.legacy_id=a.member_id
WHERE EXISTS (SELECT 1 FROM aise_lab.partner_generation);

-- 対象3表と別管理の予定を全件照合する。保留行も比較し、世代の混在を許さない。
CREATE VIEW aise_lab.partner_checked_schedule AS
SELECT e.business_day,g.generation,g.expected_count
FROM aise_lab.partner_expected e
CROSS JOIN aise_lab.partner_generation g
LEFT JOIN aise_lab.partner_source s ON s.tenant=e.tenant AND s.member_id=e.member_id
GROUP BY e.business_day,g.generation,g.expected_count
HAVING count(*)=g.expected_count
   AND count(DISTINCT e.contract)=g.expected_count
   AND sum(CASE WHEN s.tenant IS NULL OR e.generation IS DISTINCT FROM g.generation
          OR e.branch IS DISTINCT FROM s.branch OR e.contract IS DISTINCT FROM s.contract
          OR e.fee_yen IS DISTINCT FROM s.fee_yen OR e.legacy_fee_yen IS DISTINCT FROM s.legacy_fee_yen
          OR e.payload IS DISTINCT FROM s.payload OR e.state IS DISTINCT FROM s.state
       THEN 1 ELSE 0 END)=0;

-- 同一件数・一意キー・保存行の全項目の一致で日単位の完全一致を確かめる。
CREATE VIEW aise_lab.partner_matched_days AS
SELECT r.business_day,r.generation
FROM aise_lab.partner_run r
JOIN aise_lab.partner_checked_schedule g ON g.business_day=r.business_day
     AND g.generation=r.generation AND g.expected_count=r.expected_count
WHERE (SELECT count(*) FROM aise_lab.partner_outbox o WHERE o.business_day=r.business_day)=r.expected_count
  AND NOT EXISTS (
      SELECT 1 FROM aise_lab.partner_outbox o WHERE o.business_day=r.business_day
      GROUP BY o.tenant,o.member_id HAVING count(*)>1
  )
  AND NOT EXISTS (
      SELECT 1 FROM aise_lab.partner_outbox o
      LEFT JOIN aise_lab.partner_source s ON s.tenant=o.tenant AND s.member_id=o.member_id
      WHERE o.business_day=r.business_day
        AND (s.tenant IS NULL OR o.branch IS DISTINCT FROM s.branch
             OR o.contract IS DISTINCT FROM s.contract OR o.fee_yen IS DISTINCT FROM s.fee_yen
             OR o.legacy_fee_yen IS DISTINCT FROM s.legacy_fee_yen
             OR o.payload IS DISTINCT FROM s.payload
             OR (CASE WHEN o.state='SENT' THEN 'READY' ELSE o.state END) IS DISTINCT FROM s.state)
  );

-- 業務日を指定して再照合した結果を確認するための候補のみ。送信許可ではない。
CREATE VIEW aise_lab.dispatch_candidates AS
SELECT o.business_day, o.tenant, o.member_id, o.payload
FROM aise_lab.partner_outbox o
JOIN aise_lab.partner_matched_days d ON d.business_day=o.business_day
WHERE o.state='READY';

-- 初回切替の仕様に基づく完全外部結合。新規分は差異として残し、切り戻しを保留する。
CREATE VIEW aise_lab.parity_issues AS
WITH checks AS (
    SELECT coalesce(a.tenant,b.tenant) AS tenant, a.member_id AS legacy_id, b.member_id AS member_id,
           CASE
             WHEN a.tenant IS NULL THEN 'ONLY_MODERN'
             WHEN b.tenant IS NULL THEN 'ONLY_LEGACY'
             WHEN b.member_id <> '0000' || a.member_id THEN 'WRONG_MAPPING'
             WHEN (a.branch,a.fee_yen,a.contract) IS DISTINCT FROM (b.branch,b.fee_yen,b.contract)
               THEN 'ROW_DIFF'
             WHEN q.state IS DISTINCT FROM 'READY'
               OR q.payload IS DISTINCT FROM a.member_id || lpad(a.fee_yen::text,10,'0')
               THEN 'PARTNER_DIFF'
           END AS reason
    FROM aise_lab.member_v1 a
    FULL JOIN aise_lab.member_mapping x ON (a.tenant,a.member_id)=(x.tenant,x.legacy_id)
    FULL JOIN aise_lab.member_v2 b ON (x.tenant,x.member_id)=(b.tenant,b.member_id)
    LEFT JOIN aise_lab.partner_queue q ON (b.tenant,b.member_id)=(q.tenant,q.member_id)
)
SELECT * FROM checks WHERE reason IS NOT NULL;
COMMIT;
