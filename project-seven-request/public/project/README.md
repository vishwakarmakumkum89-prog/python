# Project 07: Credit Card Transaction and Fraud Pattern Analysis

Trace is an interactive browser dashboard for screening credit card transactions, explaining rule alerts, and comparing those alerts with supplied fraud labels. It opens with a clearly marked synthetic dataset so the analysis can be explored without uploading personal data.

## Problem and KPIs

The goal is to identify unusual purchase patterns without treating a rule alert as proof of fraud. Analysts should be able to inspect each alert, measure how well the rules agree with known outcomes, and account for incomplete or duplicate source rows.

- **Flag rate:** flagged transactions / screened transactions.
- **Precision:** true positives / (true positives + false positives).
- **Recall:** true positives / (true positives + missed fraud).
- **Fraud rate:** fraud-labelled transactions / transactions with known labels.
- **True positive:** flagged and labelled fraud. **False positive:** flagged and labelled legitimate. **Missed fraud:** not flagged but labelled fraud.

Rows without labels are screened but are not used in precision or recall. When a denominator is zero, the dashboard displays `N/A` rather than an invented score. One transaction may trigger multiple rules, so rule counts can sum to more than the number of flagged transactions.

## Default detection rules

1. High-value purchase: amount at least $1,100.
2. Rapid repeat activity: the third or later purchase on the same card within 30 minutes, including the current transaction. The rolling window can cross midnight.
3. Late-night spend: amount at least $250 from 00:00 up to, but not including, 05:00 local browser time.
4. Cross-border spend: amount at least $350 outside the US home market.

Rules can be enabled, disabled, and adjusted in the Rule engine. Changes immediately re-evaluate transactions. Missing card IDs skip the velocity rule; missing countries skip the cross-border rule.

## Browser app

From the project root, run `npm install` and `npm run dev`. The app works without a server or API. Use **Import CSV** to replace the demo data, **Transactions** to search and filter, **Rule engine** to tune thresholds, and **Data quality** to audit excluded and incomplete rows. Downloads are generated locally in the browser. Review marks are session-only and do not change the supplied fraud labels.

The importer accepts a CSV with `Amount` and optional columns such as `Transaction ID`, `Timestamp` or `Date`, `Time`, `Merchant`, `Category`, `Card ID`, `Country`, `City`, `Channel`, and `Fraud Label`. It also recognizes the anonymized credit-card fraud dataset's `Time`, `Amount`, and `Class` fields. For a Kaggle-style `Time` column, elapsed seconds are aligned to the latest event for browser display; a missing card ID or geography means those rules cannot run. Import is capped at 25,000 rows for responsive client-side analysis. No CSV is uploaded to a service.

## Python cleaner

`clean_transactions.py` uses only the Python standard library. It validates positive amounts and dates, keeps the first valid occurrence of each transaction ID, masks full card numbers to their last four digits, retains incomplete optional fields, and writes a quality JSON report.

```bash
python clean_transactions.py raw.csv --output clean.csv --report quality.json
```

The stand-alone script uses a fixed January 1, 2025 anchor for anonymized elapsed `Time` values, so its results are reproducible. The browser uses a recent display anchor instead. Both preserve the differences between times.

## Oracle SQL and star schema

`oracle_fraud_analysis.sql` includes staging and dimension/fact DDL, loading statements, rule views, KPI views, and validation queries. First import the clean CSV into `STG_TRANSACTIONS` with Oracle SQL Developer's Import Data wizard, mapping the first ten CSV columns to staging columns in order. If exporting from the web app, ignore the optional `Flagged` and `Triggered Rules` columns. Then run the SQL file in a project schema on Oracle 12c or later. The script's numeric thresholds match the initial browser defaults; change the view literals after changing rules in the browser.

The model contains `FACT_TRANSACTIONS` linked to `DIM_CARD`, `DIM_MERCHANT`, `DIM_LOCATION`, and `DIM_DATE`. `schema.svg` is the accompanying star-schema diagram.

## Power BI handoff

Download **Power BI-ready CSV** from Project notes, then import it into Power BI Desktop. It includes cleaned transaction rows, flags, triggered rules, and any supplied labels. Useful report pages are activity over time, rule matches, fraud by merchant/category, and a transaction drill-through page. Add date, category, country, and rule slicers. Reconcile screened and flagged counts with the browser dashboard before presenting results.

This repository contains an interactive web dashboard and a Power BI-ready dataset export, **not** a native `.pbix` file. A GitHub repository and recorded demo video also require separate publishing/recording steps.

## Known limitations

- The included demo records and fraud labels are synthetic; findings are examples, not claims about real customers.
- Rule checks are deterministic heuristics, not a trained fraud model or a decisioning service.
- Browser times use the viewer's local timezone. Normalize timestamps to a common timezone before comparing with another system.
- Imported data is held in memory; it is not persisted after refresh.
- Never import unmasked payment card numbers into a shared dashboard.