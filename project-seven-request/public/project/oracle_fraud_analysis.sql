-- Trace / Project 07: credit card transaction and fraud pattern analysis.
-- Run in a project schema in Oracle 12c or newer. Load the clean CSV into
-- STG_TRANSACTIONS with SQL Developer's Import Data wizard before the INSERTs.
-- Map CSV headers to staging columns in order. Ignore optional Flagged and
-- Triggered Rules columns when importing a CSV exported from the web app.

CREATE TABLE stg_transactions (
  transaction_id      VARCHAR2(64),
  transaction_ts_text  VARCHAR2(40),
  merchant_name        VARCHAR2(160),
  category             VARCHAR2(80),
  card_id              VARCHAR2(80),
  country              VARCHAR2(80),
  city                 VARCHAR2(100),
  channel              VARCHAR2(60),
  amount_text          VARCHAR2(40),
  fraud_label_text     VARCHAR2(24)
);

CREATE TABLE dim_card (
  card_key NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  card_ref VARCHAR2(80) NOT NULL UNIQUE
);

CREATE TABLE dim_merchant (
  merchant_key NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  merchant_name VARCHAR2(160) NOT NULL,
  category VARCHAR2(80) NOT NULL,
  CONSTRAINT uq_dim_merchant UNIQUE (merchant_name, category)
);

CREATE TABLE dim_location (
  location_key NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  country VARCHAR2(80) NOT NULL,
  city VARCHAR2(100) NOT NULL,
  CONSTRAINT uq_dim_location UNIQUE (country, city)
);

CREATE TABLE dim_date (
  date_key NUMBER(8) PRIMARY KEY,
  calendar_date DATE NOT NULL UNIQUE,
  year_num NUMBER(4) NOT NULL,
  month_num NUMBER(2) NOT NULL,
  day_num NUMBER(2) NOT NULL
);

CREATE TABLE fact_transactions (
  transaction_id VARCHAR2(64) PRIMARY KEY,
  transaction_ts TIMESTAMP NOT NULL,
  amount NUMBER(14, 2) NOT NULL CHECK (amount > 0),
  channel VARCHAR2(60),
  fraud_label NUMBER(1) CHECK (fraud_label IN (0, 1)),
  card_key NUMBER REFERENCES dim_card(card_key),
  merchant_key NUMBER NOT NULL REFERENCES dim_merchant(merchant_key),
  location_key NUMBER NOT NULL REFERENCES dim_location(location_key),
  date_key NUMBER(8) NOT NULL REFERENCES dim_date(date_key)
);

CREATE INDEX ix_fact_card_time ON fact_transactions(card_key, transaction_ts);
CREATE INDEX ix_fact_date ON fact_transactions(date_key);
CREATE INDEX ix_fact_label ON fact_transactions(fraud_label);

-- Load distinct dimensions. Empty card IDs remain NULL on the fact table.
INSERT INTO dim_card (card_ref)
SELECT DISTINCT TRIM(s.card_id)
FROM stg_transactions s
WHERE TRIM(s.card_id) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dim_card c WHERE c.card_ref = TRIM(s.card_id));

INSERT INTO dim_merchant (merchant_name, category)
SELECT DISTINCT NVL(TRIM(s.merchant_name), 'Anonymized merchant'),
                NVL(TRIM(s.category), 'Other')
FROM stg_transactions s
WHERE NOT EXISTS (
  SELECT 1 FROM dim_merchant m
  WHERE m.merchant_name = NVL(TRIM(s.merchant_name), 'Anonymized merchant')
    AND m.category = NVL(TRIM(s.category), 'Other')
);

INSERT INTO dim_location (country, city)
SELECT DISTINCT NVL(TRIM(s.country), 'UNKNOWN'), NVL(TRIM(s.city), 'UNKNOWN')
FROM stg_transactions s
WHERE NOT EXISTS (
  SELECT 1 FROM dim_location l
  WHERE l.country = NVL(TRIM(s.country), 'UNKNOWN')
    AND l.city = NVL(TRIM(s.city), 'UNKNOWN')
);

INSERT INTO dim_date (date_key, calendar_date, year_num, month_num, day_num)
SELECT DISTINCT TO_NUMBER(TO_CHAR(TO_DATE(SUBSTR(s.transaction_ts_text, 1, 10), 'YYYY-MM-DD'), 'YYYYMMDD')),
       TO_DATE(SUBSTR(s.transaction_ts_text, 1, 10), 'YYYY-MM-DD'),
       TO_NUMBER(SUBSTR(s.transaction_ts_text, 1, 4)),
       TO_NUMBER(SUBSTR(s.transaction_ts_text, 6, 2)),
       TO_NUMBER(SUBSTR(s.transaction_ts_text, 9, 2))
FROM stg_transactions s
WHERE s.transaction_ts_text IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM dim_date d
    WHERE d.calendar_date = TO_DATE(SUBSTR(s.transaction_ts_text, 1, 10), 'YYYY-MM-DD')
  );

-- Keep the first row per ID. The staging CSV should already have valid dates
-- and positive amounts if clean_transactions.py or the web export was used.
INSERT INTO fact_transactions (
  transaction_id, transaction_ts, amount, channel, fraud_label,
  card_key, merchant_key, location_key, date_key
)
SELECT s.transaction_id,
       TO_TIMESTAMP(SUBSTR(s.transaction_ts_text, 1, 19), 'YYYY-MM-DD"T"HH24:MI:SS'),
       TO_NUMBER(REPLACE(REPLACE(s.amount_text, '$', ''), ',', '')),
       s.channel,
       CASE WHEN LOWER(TRIM(s.fraud_label_text)) IN ('1', 'true', 'yes', 'fraud') THEN 1
            WHEN LOWER(TRIM(s.fraud_label_text)) IN ('0', 'false', 'no', 'legitimate') THEN 0
            ELSE NULL END,
       c.card_key, m.merchant_key, l.location_key, d.date_key
FROM (
  SELECT st.*, ROW_NUMBER() OVER (PARTITION BY st.transaction_id ORDER BY st.ROWID) AS rn
  FROM stg_transactions st
) s
LEFT JOIN dim_card c ON c.card_ref = TRIM(s.card_id)
JOIN dim_merchant m
  ON m.merchant_name = NVL(TRIM(s.merchant_name), 'Anonymized merchant')
 AND m.category = NVL(TRIM(s.category), 'Other')
JOIN dim_location l
  ON l.country = NVL(TRIM(s.country), 'UNKNOWN')
 AND l.city = NVL(TRIM(s.city), 'UNKNOWN')
JOIN dim_date d
  ON d.calendar_date = TO_DATE(SUBSTR(s.transaction_ts_text, 1, 10), 'YYYY-MM-DD')
WHERE s.rn = 1
  AND TO_NUMBER(REPLACE(REPLACE(s.amount_text, '$', ''), ',', '')) > 0
  AND NOT EXISTS (SELECT 1 FROM fact_transactions f WHERE f.transaction_id = s.transaction_id);

COMMIT;

-- Default rule thresholds match the web app. Adjust literals if thresholds
-- are changed there. The window count includes the current transaction.
CREATE OR REPLACE VIEW v_rule_flags AS
WITH activity AS (
  SELECT f.transaction_id, f.transaction_ts, f.amount, f.channel, f.fraud_label,
         c.card_ref, l.country, l.city, m.merchant_name, m.category,
         CASE WHEN f.card_key IS NOT NULL THEN
           COUNT(*) OVER (
             PARTITION BY f.card_key ORDER BY f.transaction_ts
             RANGE BETWEEN INTERVAL '30' MINUTE PRECEDING AND CURRENT ROW
           ) ELSE 0 END AS velocity_hits
  FROM fact_transactions f
  LEFT JOIN dim_card c ON c.card_key = f.card_key
  JOIN dim_merchant m ON m.merchant_key = f.merchant_key
  JOIN dim_location l ON l.location_key = f.location_key
), signals AS (
  SELECT a.*,
         CASE WHEN a.amount >= 1100 THEN 1 ELSE 0 END AS high_value_rule,
         CASE WHEN a.card_ref IS NOT NULL AND a.velocity_hits >= 3 THEN 1 ELSE 0 END AS velocity_rule,
         CASE WHEN EXTRACT(HOUR FROM a.transaction_ts) < 5 AND a.amount >= 250 THEN 1 ELSE 0 END AS late_night_rule,
         CASE WHEN a.country NOT IN ('US', 'UNKNOWN') AND a.amount >= 350 THEN 1 ELSE 0 END AS cross_border_rule
  FROM activity a
)
SELECT s.*,
       CASE WHEN high_value_rule + velocity_rule + late_night_rule + cross_border_rule > 0 THEN 1 ELSE 0 END AS flagged
FROM signals s;

CREATE OR REPLACE VIEW v_fraud_kpis AS
WITH counts AS (
  SELECT COUNT(*) AS screened,
         SUM(flagged) AS flagged,
         SUM(CASE WHEN fraud_label = 1 THEN 1 ELSE 0 END) AS labelled_fraud,
         SUM(CASE WHEN flagged = 1 AND fraud_label = 1 THEN 1 ELSE 0 END) AS true_positives,
         SUM(CASE WHEN flagged = 1 AND fraud_label = 0 THEN 1 ELSE 0 END) AS false_positives,
         SUM(CASE WHEN flagged = 0 AND fraud_label = 1 THEN 1 ELSE 0 END) AS missed_fraud,
         SUM(CASE WHEN flagged = 0 AND fraud_label = 0 THEN 1 ELSE 0 END) AS true_negatives
  FROM v_rule_flags
)
SELECT c.*,
       ROUND(100 * c.flagged / NULLIF(c.screened, 0), 1) AS flag_rate_pct,
       ROUND(100 * c.true_positives / NULLIF(c.true_positives + c.false_positives, 0), 1) AS precision_pct,
       ROUND(100 * c.true_positives / NULLIF(c.true_positives + c.missed_fraud, 0), 1) AS recall_pct
FROM counts c;

-- Queries for validation, dashboard slices, and the data-quality report.
SELECT * FROM v_fraud_kpis;

SELECT TRUNC(transaction_ts) AS transaction_day,
       COUNT(*) AS screened, SUM(flagged) AS flagged,
       SUM(CASE WHEN fraud_label = 1 THEN 1 ELSE 0 END) AS labelled_fraud
FROM v_rule_flags
GROUP BY TRUNC(transaction_ts)
ORDER BY transaction_day;

SELECT category, COUNT(*) AS screened,
       SUM(CASE WHEN fraud_label = 1 THEN 1 ELSE 0 END) AS labelled_fraud
FROM v_rule_flags
GROUP BY category
ORDER BY labelled_fraud DESC;

SELECT transaction_id, transaction_ts, amount, merchant_name, country,
       high_value_rule, velocity_rule, late_night_rule, cross_border_rule
FROM v_rule_flags
WHERE fraud_label = 1 AND flagged = 0
ORDER BY transaction_ts DESC;

SELECT COUNT(*) - COUNT(DISTINCT transaction_id) AS duplicate_ids,
       SUM(CASE WHEN TRIM(country) IS NULL THEN 1 ELSE 0 END) AS missing_country,
       SUM(CASE WHEN TRIM(card_id) IS NULL THEN 1 ELSE 0 END) AS missing_card_id
FROM stg_transactions;

SELECT transaction_id, transaction_ts, late_night_rule, velocity_hits
FROM v_rule_flags
WHERE TO_CHAR(transaction_ts, 'HH24:MI') IN ('23:58', '00:00', '04:59', '05:00')
ORDER BY transaction_ts;