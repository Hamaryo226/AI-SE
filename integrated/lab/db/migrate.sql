-- 切替前・旧系書き込み停止中に限る。既存の異なる行を上書きしない。
BEGIN;
LOCK TABLE aise_lab.member_v1, aise_lab.member_v2, aise_lab.member_mapping IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO aise_lab.member_v2 (tenant, branch, member_id, fee_yen, contract)
SELECT tenant, branch, '0000' || member_id, fee_yen, contract FROM aise_lab.member_v1
ON CONFLICT (tenant, member_id) DO NOTHING;
INSERT INTO aise_lab.member_mapping (tenant, legacy_id, member_id)
SELECT tenant, member_id, '0000' || member_id FROM aise_lab.member_v1
ON CONFLICT (tenant, legacy_id) DO NOTHING;

DO $check$
BEGIN
    IF EXISTS (
        SELECT 1 FROM aise_lab.member_v1 v1
        FULL JOIN aise_lab.member_mapping x ON v1.tenant=x.tenant AND v1.member_id=x.legacy_id
        FULL JOIN aise_lab.member_v2 v2 ON x.tenant=v2.tenant AND x.member_id=v2.member_id
        WHERE v1.tenant IS NULL OR v2.tenant IS NULL
           OR (v1.branch, '0000' || v1.member_id, v1.fee_yen, v1.contract)
           IS DISTINCT FROM (v2.branch, v2.member_id, v2.fee_yen, v2.contract)
    ) THEN
        RAISE EXCEPTION '検証失敗。切替を中止し件数、対応表、明細を確認してください。';
    END IF;
END;
$check$;
SELECT tenant, count(*) AS rows, sum(fee_yen) AS total_yen FROM aise_lab.member_v2 GROUP BY tenant ORDER BY tenant;
COMMIT;
