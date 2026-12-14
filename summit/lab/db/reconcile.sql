-- 一つのスナップショット内で集計と明細を確認する。
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT mode,generation FROM aise_lab.cutover;
WITH a AS (
  SELECT tenant,count(*) AS n,sum(fee_yen) AS yen FROM aise_lab.member_v1 GROUP BY tenant
), b AS (
  SELECT tenant,count(*) AS n,sum(fee_yen) AS yen FROM aise_lab.member_v2 GROUP BY tenant
)
SELECT tenant,a.n AS old_n,b.n AS new_n,a.yen AS old_yen,b.yen AS new_yen,
       (a.n,a.yen) IS NOT DISTINCT FROM (b.n,b.yen) AS same
FROM a FULL JOIN b USING (tenant) ORDER BY tenant;
SELECT tenant,legacy_id,member_id,reason FROM aise_lab.parity_issues ORDER BY tenant,legacy_id,member_id;
SELECT business_day,tenant,state,count(*) AS n FROM aise_lab.partner_outbox
GROUP BY business_day,tenant,state ORDER BY business_day,tenant,state;
COMMIT;
