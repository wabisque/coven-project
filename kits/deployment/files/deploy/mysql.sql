-- the app's database and the user the app connects as. Run once, as MySQL's administrator, on the database server:
--
--     sudo mysql < mysql.sql        (after replacing CHANGE-ME with a long random password: `openssl rand -base64 32`)
--
-- The app gets every right on its own database and none on any other, and can connect from this machine only. It doesn't need to be MySQL's root, and `doctor` says so if it is.
-- utf8mb4 so every script and emoji is kept; the migrations make the tables.

CREATE DATABASE IF NOT EXISTS coven_starter CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'coven_starter'@'127.0.0.1' IDENTIFIED BY 'CHANGE-ME';
CREATE USER IF NOT EXISTS 'coven_starter'@'localhost' IDENTIFIED BY 'CHANGE-ME';

-- Migrations create, alter and drop tables and keys; Backups read everything, including views, triggers and events (mysqldump --single-transaction needs no LOCK TABLES).
GRANT ALL PRIVILEGES ON coven_starter.* TO 'coven_starter'@'127.0.0.1';
GRANT ALL PRIVILEGES ON coven_starter.* TO 'coven_starter'@'localhost';

FLUSH PRIVILEGES;
