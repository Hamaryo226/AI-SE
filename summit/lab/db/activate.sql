-- 外部ルーターの手動切替前に、隔離DBの送信候補生成だけを有効化する。
BEGIN;
LOCK TABLE aise_lab.cutover, aise_lab.member_v1, aise_lab.member_v2,
           aise_lab.member_mapping, aise_lab.partner_outbox IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
    IF EXISTS (SELECT 1 FROM aise_lab.parity_issues)
       OR NOT EXISTS (SELECT 1 FROM aise_lab.member_v1)
       OR EXISTS (SELECT 1 FROM aise_lab.partner_outbox) THEN
        RAISE EXCEPTION '初回切替条件を満たしません。移行元、差異、連携履歴を確認してください。';
    END IF;
    UPDATE aise_lab.cutover SET mode='MODERN', generation=generation+1 WHERE singleton AND mode='LEGACY';
    IF NOT FOUND THEN RAISE EXCEPTION '旧系運用中ではありません'; END IF;
END;
$guard$;
COMMIT;
