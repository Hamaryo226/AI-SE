-- 使い捨ての実証専用PostgreSQLを想定。人間のDB適用承認前には実行しない。
BEGIN;
CREATE SCHEMA aise_lab;
CREATE TABLE aise_lab.member_v1 (
    tenant text NOT NULL CHECK (tenant ~ '^[A-Z]$'),
    branch text NOT NULL CHECK (branch ~ '^[0-9]{2}$'),
    member_id text NOT NULL CHECK (member_id ~ '^[0-9]{8}$'),
    fee_yen bigint NOT NULL CHECK (fee_yen BETWEEN 0 AND 9999999999),
    contract text NOT NULL UNIQUE,
    PRIMARY KEY (tenant, member_id)
);
INSERT INTO aise_lab.member_v1 VALUES
('A','01','00001234',1005,'K0001'),
('A','02','00000001',8499,'K0002'),
('B','01','00001234',5000,'K0003'),
('B','02','99999999',1100,'K0004');
COMMIT;
