-- Ledger's database and the user the app connects as (H42). Run once, as MySQL's administrator, on the database server:
--
--     sudo mysql < mysql.sql        (after replacing CHANGE-ME with a long random password: `openssl rand -base64 32`)
--
-- The app gets every right on its own database and none on any other, and can connect from this machine only. It doesn't need to be MySQL's root, and `doctor` says so if it is.
-- utf8mb4 so the Akan letters, emoji and every other script are kept; the migrations make the tables.

CREATE DATABASE IF NOT EXISTS ledger CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'ledger'@'127.0.0.1' IDENTIFIED BY 'CHANGE-ME';
CREATE USER IF NOT EXISTS 'ledger'@'localhost' IDENTIFIED BY 'CHANGE-ME';

-- Migrations create, alter and drop tables and keys; the backup reads everything, including views, triggers and events (mysqldump --single-transaction needs no LOCK TABLES).
GRANT ALL PRIVILEGES ON ledger.* TO 'ledger'@'127.0.0.1';
GRANT ALL PRIVILEGES ON ledger.* TO 'ledger'@'localhost';

FLUSH PRIVILEGES;
