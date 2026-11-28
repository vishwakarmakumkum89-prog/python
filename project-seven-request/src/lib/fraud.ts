import Papa from "papaparse";

export const DAY = 24 * 60 * 60 * 1000;

export type RuleKey = "highAmount" | "velocity" | "lateNight" | "crossBorder";
export type Period = 7 | 30 | 90 | "all";

export interface Transaction {
  uid: string;
  id: string;
  timestamp: number;
  merchant: string;
  category: string;
  card: string | null;
  country: string | null;
  city: string | null;
  channel: string;
  amount: number;
  label: boolean | null;
}

export interface EvaluatedTransaction extends Transaction {
  reasons: RuleKey[];
  flagged: boolean;
  velocityHits: number;
}

export interface RuleSettings {
  highAmount: { enabled: boolean; minimum: number };
  velocity: { enabled: boolean; count: number; minutes: number };
  lateNight: { enabled: boolean; minimum: number };
  crossBorder: { enabled: boolean; minimum: number };
}

export const ruleKeys: RuleKey[] = ["highAmount", "velocity", "lateNight", "crossBorder"];

export const ruleInfo: Record<RuleKey, { name: string; short: string; description: string }> = {
  highAmount: {
    name: "High-value purchase",
    short: "High value",
    description: "A purchase meets or exceeds the amount threshold.",
  },
  velocity: {
    name: "Rapid repeat activity",
    short: "Velocity",
    description: "Several purchases appear on the same card within a short window.",
  },
  lateNight: {
    name: "Late-night spend",
    short: "Late night",
    description: "A purchase from 00:00 to 04:59 exceeds the minimum amount.",
  },
  crossBorder: {
    name: "Cross-border spend",
    short: "Cross-border",
    description: "A purchase outside the US exceeds the minimum amount.",
  },
};

export const defaultRules: RuleSettings = {
  highAmount: { enabled: true, minimum: 1100 },
  velocity: { enabled: true, count: 3, minutes: 30 },
  lateNight: { enabled: true, minimum: 250 },
  crossBorder: { enabled: true, minimum: 350 },
};

export interface Metrics {
  total: number;
  flagged: number;
  fraud: number;
  known: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number | null;
  recall: number | null;
  flagRate: number;
  fraudRate: number;
  byRule: Record<RuleKey, number>;
}

export interface DataQuality {
  raw: number;
  clean: number;
  duplicates: number;
  missingCountry: number;
  missingCard: number;
  missingLabel: number;
  midnightBoundary: number;
  invalidRows: number;
}

export interface CsvImport {
  records: Transaction[];
  invalidRows: number;
  warnings: string[];
  totalRows: number;
}

const merchants = [
  { name: "Northstar Market", category: "Groceries" },
  { name: "Aster Electronics", category: "Electronics" },
  { name: "Cloudline Travel", category: "Travel" },
  { name: "Cedar Pharmacy", category: "Health" },
  { name: "Haven Home", category: "Home" },
  { name: "Westside Fuel", category: "Transport" },
  { name: "Orbit Digital", category: "Digital" },
  { name: "Luma Coffee", category: "Dining" },
  { name: "Metro Outfitters", category: "Retail" },
  { name: "Daily Supply", category: "Groceries" },
  { name: "Atlas Hotel Group", category: "Travel" },
  { name: "Studio & Stone", category: "Home" },
];

const locations: Record<string, string[]> = {
  US: ["New York", "Austin", "Chicago", "Seattle", "San Francisco"],
  CA: ["Toronto", "Vancouver"],
  GB: ["London", "Manchester"],
  DE: ["Berlin", "Munich"],
  SG: ["Singapore"],
  AU: ["Sydney", "Melbourne"],
};

function seededRandom(seed: number) {
  let value = seed;
  return () => {
    value += 0x6d2b79f5;
    let next = value;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function money(value: number) {
  return Math.round(value * 100) / 100;
}

export function createDemoData(): Transaction[] {
  const random = seededRandom(70217);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const records: Transaction[] = [];

  for (let index = 0; index < 4800; index += 1) {
    const daysAgo = Math.floor(random() * 90);
    const hour = random() < 0.13 ? Math.floor(random() * 6) : 6 + Math.floor(random() * 18);
    const timestamp = today.getTime() - daysAgo * DAY + hour * 3600000 + Math.floor(random() * 60) * 60000;
    const merchant = merchants[Math.floor(random() * merchants.length)];
    const amount = money(random() < 0.027 ? 900 + random() * 1900 : 8 + Math.pow(random(), 2.25) * 630);
    const country = random() < 0.105 ? ["CA", "GB", "DE", "SG", "AU"][Math.floor(random() * 5)] : "US";
    const cityOptions = locations[country];
    const city = cityOptions[Math.floor(random() * cityOptions.length)];
    const unusualHours = hour < 5 && amount >= 250;
    const fraudChance = Math.min(
      0.88,
      0.004 + (amount >= 1100 ? 0.25 : 0) + (country !== "US" && amount >= 350 ? 0.23 : 0) + (unusualHours ? 0.19 : 0),
    );
    const channelChance = random();

    records.push({
      uid: `demo-${index}`,
      id: `TX-${String(920014 + index)}`,
      timestamp,
      merchant: merchant.name,
      category: merchant.category,
      card: `Card ${String(4100 + Math.floor(random() * 220))}`,
      country: index % 157 === 0 ? null : country,
      city: index % 157 === 0 ? null : city,
      channel: channelChance < 0.47 ? "Online" : channelChance < 0.83 ? "In-store" : "Mobile",
      amount,
      label: random() < fraudChance,
    });
  }

  // Plant repeated-card bursts, including events that cross midnight.
  for (let burst = 0; burst < 18; burst += 1) {
    const daysAgo = burst === 0 ? 2 : 1 + Math.floor(random() * 85);
    const crossesMidnight = burst % 5 === 0;
    const start = today.getTime() - daysAgo * DAY + (crossesMidnight ? 23 : 9 + Math.floor(random() * 12)) * 3600000 + (crossesMidnight ? 58 : 10 + Math.floor(random() * 35)) * 60000;

    for (let step = 0; step < 4; step += 1) {
      const merchant = merchants[(burst * 3 + step) % merchants.length];
      records.push({
        uid: `burst-${burst}-${step}`,
        id: `TX-${String(950000 + burst * 4 + step)}`,
        timestamp: start + step * 2 * 60000,
        merchant: merchant.name,
        category: merchant.category,
        card: `Card ${String(8700 + burst)}`,
        country: burst % 4 === 0 ? "GB" : "US",
        city: burst % 4 === 0 ? "London" : "New York",
        channel: "Online",
        amount: money(95 + random() * 720),
        label: step >= 2 ? random() < 0.89 : random() < 0.54,
      });
    }
  }

  // These three rows make the 00:00 / 04:59 / 05:00 rule boundary testable.
  [0, 4 * 60 + 59, 5 * 60].forEach((minutes, index) => {
    records.push({
      uid: `boundary-${index}`,
      id: `TX-${960000 + index}`,
      timestamp: today.getTime() - 4 * DAY + minutes * 60000,
      merchant: "Orbit Digital",
      category: "Digital",
      card: `Card ${9200 + index}`,
      country: "US",
      city: "Austin",
      channel: "Online",
      amount: 319 + index * 20,
      label: index === 0,
    });
  });

  for (let index = 0; index < 12; index += 1) {
    const original = records[23 + index * 203];
    records.push({ ...original, uid: `${original.uid}-duplicate` });
  }

  return records;
}

export function prepareTransactions(raw: Transaction[], rules: RuleSettings): EvaluatedTransaction[] {
  const seen = new Set<string>();
  const clean = raw
    .filter((transaction) => {
      if (seen.has(transaction.id) || !Number.isFinite(transaction.amount) || transaction.amount <= 0 || !Number.isFinite(transaction.timestamp)) {
        return false;
      }
      seen.add(transaction.id);
      return true;
    })
    .sort((first, second) => first.timestamp - second.timestamp);

  const recentByCard = new Map<string, number[]>();
  const windowMs = Math.max(1, rules.velocity.minutes) * 60000;
  const evaluated = clean.map((transaction): EvaluatedTransaction => {
    const reasons: RuleKey[] = [];
    let velocityHits = 0;

    if (transaction.card) {
      const recent = recentByCard.get(transaction.card) ?? [];
      while (recent.length > 0 && recent[0] < transaction.timestamp - windowMs) recent.shift();
      recent.push(transaction.timestamp);
      recentByCard.set(transaction.card, recent);
      velocityHits = recent.length;
    }

    const hour = new Date(transaction.timestamp).getHours();
    if (rules.highAmount.enabled && transaction.amount >= rules.highAmount.minimum) reasons.push("highAmount");
    if (rules.velocity.enabled && transaction.card && velocityHits >= Math.max(2, rules.velocity.count)) reasons.push("velocity");
    if (rules.lateNight.enabled && hour < 5 && transaction.amount >= rules.lateNight.minimum) reasons.push("lateNight");
    if (rules.crossBorder.enabled && transaction.country && transaction.country.toUpperCase() !== "US" && transaction.amount >= rules.crossBorder.minimum) reasons.push("crossBorder");

    return { ...transaction, reasons, flagged: reasons.length > 0, velocityHits };
  });

  return evaluated.reverse();
}

function calendarDay(timestamp: number) {
  const date = new Date(timestamp);
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
}

export function filterByPeriod(transactions: EvaluatedTransaction[], period: Period) {
  if (period === "all" || transactions.length === 0) return transactions;
  const latestDay = Math.max(...transactions.map((transaction) => calendarDay(transaction.timestamp)));
  return transactions.filter((transaction) => calendarDay(transaction.timestamp) >= latestDay - period + 1);
}

export function calculateMetrics(transactions: EvaluatedTransaction[]): Metrics {
  const metrics: Metrics = {
    total: transactions.length,
    flagged: 0,
    fraud: 0,
    known: 0,
    tp: 0,
    fp: 0,
    fn: 0,
    tn: 0,
    precision: null,
    recall: null,
    flagRate: 0,
    fraudRate: 0,
    byRule: { highAmount: 0, velocity: 0, lateNight: 0, crossBorder: 0 },
  };

  for (const transaction of transactions) {
    if (transaction.flagged) metrics.flagged += 1;
    transaction.reasons.forEach((reason) => { metrics.byRule[reason] += 1; });
    if (transaction.label === null) continue;
    metrics.known += 1;
    if (transaction.label) metrics.fraud += 1;
    if (transaction.flagged && transaction.label) metrics.tp += 1;
    if (transaction.flagged && !transaction.label) metrics.fp += 1;
    if (!transaction.flagged && transaction.label) metrics.fn += 1;
    if (!transaction.flagged && !transaction.label) metrics.tn += 1;
  }

  metrics.precision = metrics.tp + metrics.fp > 0 ? (metrics.tp / (metrics.tp + metrics.fp)) * 100 : null;
  metrics.recall = metrics.tp + metrics.fn > 0 ? (metrics.tp / (metrics.tp + metrics.fn)) * 100 : null;
  metrics.flagRate = metrics.total > 0 ? (metrics.flagged / metrics.total) * 100 : 0;
  metrics.fraudRate = metrics.known > 0 ? (metrics.fraud / metrics.known) * 100 : 0;
  return metrics;
}

export interface ActivityPoint {
  label: string;
  fullDate: string;
  screened: number;
  flagged: number;
}

export function makeActivityData(transactions: EvaluatedTransaction[], period: Period): ActivityPoint[] {
  if (transactions.length === 0) return [];
  const days = transactions.map((transaction) => calendarDay(transaction.timestamp));
  const latestDay = Math.max(...days);
  const firstDay = period === "all" ? Math.min(...days) : latestDay - period + 1;
  const span = latestDay - firstDay + 1;
  const bucketSize = span > 45 ? 7 : 1;
  const buckets: ActivityPoint[] = [];

  for (let day = firstDay; day <= latestDay; day += bucketSize) {
    const date = new Date(day * DAY);
    buckets.push({
      label: date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
      fullDate: date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }),
      screened: 0,
      flagged: 0,
    });
  }

  for (const transaction of transactions) {
    const index = Math.floor((calendarDay(transaction.timestamp) - firstDay) / bucketSize);
    if (index < 0 || !buckets[index]) continue;
    buckets[index].screened += 1;
    if (transaction.flagged) buckets[index].flagged += 1;
  }

  return buckets;
}

export function getDataQuality(raw: Transaction[], clean: EvaluatedTransaction[], invalidRows = 0): DataQuality {
  const valid = raw.filter((transaction) => Number.isFinite(transaction.amount) && transaction.amount > 0 && Number.isFinite(transaction.timestamp));
  return {
    raw: raw.length + invalidRows,
    clean: clean.length,
    duplicates: valid.length - new Set(valid.map((transaction) => transaction.id)).size,
    missingCountry: clean.filter((transaction) => !transaction.country).length,
    missingCard: clean.filter((transaction) => !transaction.card).length,
    missingLabel: clean.filter((transaction) => transaction.label === null).length,
    midnightBoundary: clean.filter((transaction) => {
      const date = new Date(transaction.timestamp);
      const minutes = date.getHours() * 60 + date.getMinutes();
      return minutes >= 23 * 60 + 50 || minutes <= 10 || (minutes >= 4 * 60 + 50 && minutes <= 5 * 60 + 10);
    }).length,
    invalidRows,
  };
}

const normalizeHeader = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

function normalizeCountry(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /^(unknown|n\/a|na|null|none)$/i.test(trimmed)) return null;
  if (/^(united states|united states of america|usa|us)$/i.test(trimmed)) return "US";
  if (/^(united kingdom|uk|gb)$/i.test(trimmed)) return "GB";
  if (/^canada$/i.test(trimmed)) return "CA";
  if (/^germany$/i.test(trimmed)) return "DE";
  return trimmed.length === 2 ? trimmed.toUpperCase() : trimmed;
}

function parseLabel(value: string): boolean | null {
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "fraud", "fraudulent"].includes(normalized)) return true;
  if (["0", "false", "no", "legitimate", "genuine", "not fraud"].includes(normalized)) return false;
  return null;
}

export function parseCsvFile(file: File): Promise<CsvImport> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: (result) => {
        try {
          const fields = result.meta.fields ?? [];
          const findField = (...names: string[]) => fields.find((field) => names.includes(normalizeHeader(field)));
          const amountField = findField("amount", "transactionamount", "amt");
          if (!amountField) throw new Error("Your CSV needs an Amount column.");

          const idField = findField("transactionid", "transid", "id", "transactionnumber");
          const dateField = findField("datetime", "timestamp", "date", "transactiondate", "transactiondatetime", "createdat");
          const timeField = findField("time", "transactiontime");
          const merchantField = findField("merchant", "merchantname", "description", "name");
          const categoryField = findField("category", "merchantcategory", "mcc");
          const cardField = findField("cardid", "cardnumber", "card", "accountid", "customerid", "ccnum");
          const countryField = findField("country", "merchantcountry", "locationcountry");
          const cityField = findField("city", "location", "merchantcity");
          const channelField = findField("channel", "transactiontype", "paymentchannel");
          const labelField = findField("class", "isfraud", "fraud", "label", "fraudlabel", "istransactionfraud");
          const rows = result.data.slice(0, 25000);
          const get = (row: Record<string, string>, field?: string) => field ? String(row[field] ?? "").trim() : "";
          const numericTimes = timeField && !dateField ? rows.map((row) => Number(get(row, timeField))).filter(Number.isFinite) : [];
          const maxTime = numericTimes.length > 0 ? Math.max(...numericTimes) : 0;
          const anchor = new Date();
          anchor.setHours(12, 0, 0, 0);
          let invalidRows = 0;
          const records: Transaction[] = [];

          rows.forEach((row, index) => {
            const amount = Number(get(row, amountField).replace(/[$,\s]/g, ""));
            if (!Number.isFinite(amount) || amount <= 0) {
              invalidRows += 1;
              return;
            }

            const dateText = get(row, dateField);
            const timeText = get(row, timeField);
            let timestamp: number;
            if (dateText) {
              const serial = Number(dateText);
              if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
                timestamp = (serial - 25569) * DAY;
              } else {
                timestamp = Date.parse(dateText && /^\d{4}-\d{2}-\d{2}$/.test(dateText) && /^\d{1,2}:\d{2}/.test(timeText) ? `${dateText}T${timeText}` : dateText);
              }
            } else if (timeText && Number.isFinite(Number(timeText))) {
              // Kaggle's anonymized fraud dataset stores seconds since its first transaction.
              timestamp = anchor.getTime() - (maxTime - Number(timeText)) * 1000;
            } else if (timeText) {
              timestamp = Date.parse(timeText);
            } else {
              timestamp = anchor.getTime() - (rows.length - index) * 60000;
            }

            if (!Number.isFinite(timestamp)) {
              invalidRows += 1;
              return;
            }

            const rawCard = /^(unknown|n\/a|na|null|none)$/i.test(get(row, cardField)) ? "" : get(row, cardField);
            const card = rawCard ? /^\d{12,19}$/.test(rawCard.replace(/[\s-]/g, "")) ? `Card ${rawCard.replace(/\D/g, "").slice(-4)}` : rawCard : null;
            const city = get(row, cityField) || null;
            const cityParts = city?.split(",") ?? [];
            const country = normalizeCountry(get(row, countryField) || (cityParts.length > 1 ? cityParts[cityParts.length - 1] : ""));

            records.push({
              uid: `import-${index}`,
              id: get(row, idField) || `IMP-${String(index + 1).padStart(6, "0")}`,
              timestamp,
              merchant: get(row, merchantField) || "Anonymized merchant",
              category: get(row, categoryField) || "Other",
              card,
              country,
              city,
              channel: get(row, channelField) || "Unknown",
              amount: money(amount),
              label: labelField ? parseLabel(get(row, labelField)) : null,
            });
          });

          if (records.length === 0) throw new Error("No valid transactions were found in this CSV.");
          const warnings: string[] = [];
          if (result.data.length > 25000) warnings.push("Only the first 25,000 rows were imported.");
          if (result.errors.length > 0) warnings.push(`${result.errors.length} CSV parsing warning(s) were reported. Check your source file if counts look unexpected.`);
          if (!dateField && !timeField) warnings.push("No date column found. Row order was used as the transaction time.");
          if (!cardField) warnings.push("No card ID found. The velocity rule cannot evaluate these rows.");
          if (!countryField) warnings.push("No country found. The cross-border rule cannot evaluate these rows.");
          if (!labelField) warnings.push("No fraud label found. Precision and recall are unavailable.");
          resolve({ records, invalidRows, warnings, totalRows: result.data.length });
        } catch (error) {
          reject(error);
        }
      },
      error: (error) => reject(error),
    });
  });
}

export const formatNumber = (value: number) => new Intl.NumberFormat("en-US").format(value);
export const formatMoney = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(value);
export const formatPercent = (value: number | null) => value === null ? "N/A" : `${value.toFixed(1)}%`;
export const formatDate = (timestamp: number) => new Date(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const formatDateTime = (timestamp: number) => new Date(timestamp).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export function downloadFile(contents: string, filename: string, type = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTransactions(transactions: EvaluatedTransaction[], filename = "trace-transactions.csv") {
  const header = ["Transaction ID", "Timestamp", "Merchant", "Category", "Card ID", "Country", "City", "Channel", "Amount", "Fraud Label", "Flagged", "Triggered Rules"];
  const rows = transactions.map((transaction) => [
    transaction.id,
    new Date(transaction.timestamp).toISOString(),
    transaction.merchant,
    transaction.category,
    transaction.card ?? "",
    transaction.country ?? "",
    transaction.city ?? "",
    transaction.channel,
    transaction.amount.toFixed(2),
    transaction.label === null ? "" : transaction.label ? "1" : "0",
    transaction.flagged ? "1" : "0",
    transaction.reasons.map((reason) => ruleInfo[reason].name).join("; "),
  ]);
  // Prefix spreadsheet formulas so exported source text cannot execute in Excel.
  const escape = (value: string) => {
    const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  downloadFile([header, ...rows].map((row) => row.map((value) => escape(String(value))).join(",")).join("\n"), filename, "text/csv;charset=utf-8");
}