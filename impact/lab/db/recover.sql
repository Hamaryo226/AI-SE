-- 切替直後の読み取り専用検証期間だけが対象。旧表・対応表・送信候補は消さない。
BEGIN;
LOCK TABLE aise_lab.cutover, aise_lab.member_v1, aise_lab.member_v2,
           aise_lab.member_mapping, aise_lab.partner_outbox IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
    IF EXISTS (SELECT 1 FROM aise_lab.parity_issues)
       OR NOT EXISTS (SELECT 1 FROM aise_lab.member_v1)
       OR EXISTS (SELECT 1 FROM aise_lab.partner_outbox WHERE state='SENT') THEN
        RAISE EXCEPTION '差異または送信履歴を確認。自動での切り戻しを保留します。';
    END IF;
    UPDATE aise_lab.cutover SET mode='LEGACY', generation=generation+1 WHERE singleton AND mode='MODERN';
    IF NOT FOUND THEN RAISE EXCEPTION '新系運用中ではありません'; END IF;
    IF EXISTS (SELECT 1 FROM aise_lab.dispatch_candidates) THEN
        RAISE EXCEPTION '送信候補が残っています';
    END IF;
END;
$guard$;
COMMIT;
