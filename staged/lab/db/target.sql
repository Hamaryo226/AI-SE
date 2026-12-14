-- 提案DDL。v1の読み書き先は切り替えない。
BEGIN;
CREATE TABLE aise_lab.member_v2 (
    tenant text NOT NULL CHECK (tenant ~ '^[A-Z]$'),
    branch text NOT NULL CHECK (branch ~ '^[0-9]{2}$'),
    member_id text NOT NULL CHECK (member_id ~ '^[0-9]{12}$'),
    fee_yen bigint NOT NULL CHECK (fee_yen BETWEEN 0 AND 9999999999),
    contract text NOT NULL UNIQUE,
    PRIMARY KEY (tenant, member_id)
);
CREATE TABLE aise_lab.member_mapping (
    tenant text NOT NULL,
    legacy_id text NOT NULL,
    member_id text NOT NULL,
    PRIMARY KEY (tenant, legacy_id),
    UNIQUE (tenant, member_id),
    FOREIGN KEY (tenant, legacy_id) REFERENCES aise_lab.member_v1(tenant, member_id),
    FOREIGN KEY (tenant, member_id) REFERENCES aise_lab.member_v2(tenant, member_id)
);
-- 一覧には保留行を残す。送信側にはREADYのみが候補。通信は行わない。
CREATE VIEW aise_lab.partner_queue AS
SELECT m.tenant, m.member_id,
       CASE WHEN x.legacy_id IS NULL THEN 'HOLD' ELSE 'READY' END AS state,
       x.legacy_id || lpad(m.fee_yen::text, 10, '0') AS payload
FROM aise_lab.member_v2 m
LEFT JOIN aise_lab.member_mapping x USING (tenant, member_id);
COMMIT;
