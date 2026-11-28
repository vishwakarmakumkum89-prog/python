#!/usr/bin/env python3
"""Clean a transaction CSV and write a small, auditable quality report.

Usage: python clean_transactions.py input.csv --output clean.csv --report quality.json
Only Python's standard library is required.
"""

import argparse
import csv
import json
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path


OUTPUT_FIELDS = [
    "Transaction ID", "Timestamp", "Merchant", "Category", "Card ID",
    "Country", "City", "Channel", "Amount", "Fraud Label",
]
KAGGLE_START = datetime(2025, 1, 1)


def normalized(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def find_field(fields, *aliases):
    return next((name for name in fields if normalized(name) in aliases), None)


def parse_amount(value):
    try:
        amount = Decimal(str(value).replace("$", "").replace(",", "").strip())
        if not amount.is_finite() or amount <= 0:
            return None
        return amount.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        return None


def parse_date(date_text, time_text, index):
    if date_text:
        value = date_text.strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value) and re.match(r"\d{1,2}:\d{2}", time_text):
            value += "T" + time_text.strip()
        for candidate in (value.replace("Z", "+00:00"), value):
            try:
                parsed = datetime.fromisoformat(candidate)
                return parsed.astimezone(timezone.utc).replace(tzinfo=None) if parsed.tzinfo else parsed
            except ValueError:
                pass
        for pattern in ("%m/%d/%Y %H:%M:%S", "%m/%d/%Y", "%d/%m/%Y", "%Y-%m-%d %H:%M:%S"):
            try:
                return datetime.strptime(value, pattern)
            except ValueError:
                pass
        return None
    if time_text:
        try:
            return KAGGLE_START + timedelta(seconds=float(time_text))
        except (ValueError, OverflowError):
            return None
    return KAGGLE_START + timedelta(minutes=index)


def parse_label(value):
    text = str(value).strip().lower()
    if text in {"1", "true", "yes", "fraud", "fraudulent"}:
        return "1"
    if text in {"0", "false", "no", "legitimate", "genuine", "not fraud"}:
        return "0"
    return ""


def mask_card(value):
    text = str(value).strip()
    if text.lower() in {"unknown", "n/a", "na", "null", "none"}:
        return ""
    digits = re.sub(r"\D", "", text)
    return "Card " + digits[-4:] if 12 <= len(digits) <= 19 else text


def clean(input_path, output_path, report_path):
    with input_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        amount_field = find_field(fields, "amount", "transactionamount", "amt")
        if not amount_field:
            raise ValueError("The input CSV must have an Amount column.")

        mappings = {
            "id": find_field(fields, "transactionid", "transid", "id"),
            "date": find_field(fields, "datetime", "timestamp", "date", "transactiondate", "transactiondatetime"),
            "time": find_field(fields, "time", "transactiontime"),
            "merchant": find_field(fields, "merchant", "merchantname", "description", "name"),
            "category": find_field(fields, "category", "merchantcategory", "mcc"),
            "card": find_field(fields, "cardid", "cardnumber", "card", "accountid", "customerid", "ccnum"),
            "country": find_field(fields, "country", "merchantcountry", "locationcountry"),
            "city": find_field(fields, "city", "location", "merchantcity"),
            "channel": find_field(fields, "channel", "transactiontype", "paymentchannel"),
            "label": find_field(fields, "class", "isfraud", "fraud", "label", "fraudlabel"),
        }

        rows = []
        seen_ids = set()
        report = {
            "source": str(input_path), "raw_rows": 0, "clean_rows": 0,
            "duplicate_ids": 0, "invalid_amount_or_date": 0,
            "missing_country": 0, "missing_card_id": 0, "missing_fraud_label": 0,
            "fraud_labels": 0, "midnight_boundary_rows": 0,
        }

        for index, raw in enumerate(reader, start=1):
            report["raw_rows"] += 1
            get = lambda key: str(raw.get(mappings[key]) or "").strip() if mappings[key] else ""
            amount = parse_amount(raw.get(amount_field, ""))
            timestamp = parse_date(get("date"), get("time"), index)
            if amount is None or timestamp is None:
                report["invalid_amount_or_date"] += 1
                continue

            transaction_id = get("id") or "IMP-" + str(index).zfill(6)
            if transaction_id in seen_ids:
                report["duplicate_ids"] += 1
                continue
            seen_ids.add(transaction_id)

            card = mask_card(get("card"))
            country = get("country")
            city = get("city")
            if not country and "," in city:
                country = city.rsplit(",", 1)[-1].strip()
            if country.lower() in {"unknown", "n/a", "na", "null", "none"}:
                country = ""
            if country.lower() in {"united states", "united states of america", "usa"}:
                country = "US"
            label = parse_label(get("label"))

            report["missing_country"] += int(not country)
            report["missing_card_id"] += int(not card)
            report["missing_fraud_label"] += int(not label)
            report["fraud_labels"] += int(label == "1")
            minutes = timestamp.hour * 60 + timestamp.minute
            report["midnight_boundary_rows"] += int(
                minutes >= 23 * 60 + 50 or minutes <= 10 or 4 * 60 + 50 <= minutes <= 5 * 60 + 10
            )

            rows.append({
                "Transaction ID": transaction_id,
                "Timestamp": timestamp.isoformat(timespec="seconds"),
                "Merchant": get("merchant") or "Anonymized merchant",
                "Category": get("category") or "Other",
                "Card ID": card,
                "Country": country,
                "City": city,
                "Channel": get("channel") or "Unknown",
                "Amount": str(amount),
                "Fraud Label": label,
            })

    report["clean_rows"] = len(rows)
    known = len(rows) - report["missing_fraud_label"]
    report["fraud_rate_percent"] = round(report["fraud_labels"] / known * 100, 2) if known else None

    output_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=OUTPUT_FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Raw transaction CSV")
    parser.add_argument("--output", type=Path, help="Clean CSV path")
    parser.add_argument("--report", type=Path, help="Quality JSON path")
    args = parser.parse_args()
    output = args.output or args.input.with_name(args.input.stem + ".clean.csv")
    report = args.report or args.input.with_name(args.input.stem + ".quality.json")
    result = clean(args.input, output, report)
    print(f"Wrote {result['clean_rows']} rows to {output}")
    print(f"Wrote quality report to {report}")


if __name__ == "__main__":
    main()