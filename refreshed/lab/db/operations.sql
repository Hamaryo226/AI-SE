-- 実証DB専用。source.sql と target.sql 適用後の追加案。
BEGIN;
CREATE TABLE aise_lab.cutover (
    singleton boolean PRIMARY KEY CHECK (singleton),
    mode text NOT NULL CHECK (mode IN ('LEGACY','MODERN')),
    generation bigint NOT NULL DEFAULT 0
);
INSERT INTO aise_lab.cutover(singleton,mode) VALUES (true,'LEGACY');

-- 外部送信は行わない。運用日ごとに送信候補を凍結する。
CREATE TABLE aise_lab.partner_run (business_day date PRIMARY KEY);
CREATE TABLE aise_lab.partner_outbox (
    business_day date NOT NULL REFERENCES aise_lab.partner_run(business_day),
    tenant text NOT NULL,
    member_id text NOT NULL,
    fee_yen bigint NOT NULL CHECK (fee_yen BETWEEN 0 AND 9999999999),
    state text NOT NULL CHECK (state IN ('READY','HOLD','SENT')),
    payload text,
    PRIMARY KEY (business_day,tenant,member_id),
    FOREIGN KEY (tenant,member_id) REFERENCES aise_lab.member_v2 (tenant,member_id),
    CHECK ((state='HOLD' AND payload IS NULL) OR
           (state IN ('READY','SENT') AND payload IS NOT NULL AND payload ~ '^[0-9]{18}$'
            AND right(payload,10)=lpad(fee_yen::text,10,'0')))
);
-- 保留中・送信済み・旧系運用中の候補を送信対象から除外。
CREATE VIEW aise_lab.dispatch_candidates AS
SELECT o.business_day, o.tenant, o.member_id, o.payload
FROM aise_lab.partner_outbox o
JOIN aise_lab.partner_queue q USING (tenant,member_id)
CROSS JOIN aise_lab.cutover c
WHERE c.mode='MODERN' AND o.state='READY' AND q.state='READY' AND o.payload=q.payload;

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
