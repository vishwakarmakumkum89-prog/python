import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, BarChart3, BookOpenText,
  CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3,
  CreditCard, Database, Download, FileText, Fingerprint, Globe2, Info,
  LayoutDashboard, Menu, Moon, RotateCcw, Search, ShieldAlert, ShieldCheck,
  SlidersHorizontal, Upload, X, Zap, type LucideIcon,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  calculateMetrics, createDemoData, defaultRules, downloadFile, downloadTransactions,
  filterByPeriod, formatDateTime, formatMoney, formatNumber, formatPercent,
  getDataQuality, makeActivityData, parseCsvFile, prepareTransactions, ruleInfo, ruleKeys,
  type ActivityPoint, type DataQuality, type EvaluatedTransaction, type Metrics,
  type Period, type RuleKey, type RuleSettings, type Transaction,
} from "./lib/fraud";

type View = "overview" | "transactions" | "rules" | "quality" | "insights" | "method";

const navigation: { key: View; label: string; icon: LucideIcon }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "transactions", label: "Transactions", icon: CreditCard },
  { key: "rules", label: "Rule engine", icon: SlidersHorizontal },
  { key: "quality", label: "Data quality", icon: Database },
  { key: "insights", label: "Insights", icon: BarChart3 },
  { key: "method", label: "Project notes", icon: BookOpenText },
];

const periodLabels: Record<Period, string> = {
  7: "Last 7 days", 30: "Last 30 days", 90: "Last 90 days", all: "All time",
};

const viewLabels: Record<View, string> = {
  overview: "Overview", transactions: "Transactions", rules: "Rule engine",
  quality: "Data quality", insights: "Insights", method: "Project notes",
};

function App() {
  const [raw, setRaw] = useState<Transaction[]>(createDemoData);
  const [rules, setRules] = useState<RuleSettings>(defaultRules);
  const [period, setPeriod] = useState<Period>(30);
  const [view, setView] = useState<View>("overview");
  const [source, setSource] = useState({ name: "Synthetic demo data", demo: true });
  const [invalidRows, setInvalidRows] = useState(0);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reviewedIds, setReviewedIds] = useState<Set<string>>(new Set());
  const [periodOpen, setPeriodOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const evaluated = useMemo(() => prepareTransactions(raw, rules), [raw, rules]);
  const inPeriod = useMemo(() => filterByPeriod(evaluated, period), [evaluated, period]);
  const metrics = useMemo(() => calculateMetrics(inPeriod), [inPeriod]);
  const quality = useMemo(() => getDataQuality(raw, evaluated, invalidRows), [raw, evaluated, invalidRows]);
  const activity = useMemo(() => makeActivityData(inPeriod, period), [inPeriod, period]);
  const selected = evaluated.find((transaction) => transaction.uid === selectedId) ?? null;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedId(null);
        setPeriodOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  useEffect(() => {
    document.body.style.overflow = selected || mobileOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [selected, mobileOpen]);

  const navigate = (next: View) => {
    setView(next);
    setMobileOpen(false);
    setPeriodOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const importCsv = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const imported = await parseCsvFile(file);
      setRaw(imported.records);
      setInvalidRows(imported.invalidRows);
      setWarnings(imported.warnings);
      setSource({ name: file.name, demo: false });
      setPeriod("all");
      setReviewedIds(new Set());
      setSelectedId(null);
      navigate("overview");
      setToast(`Imported ${formatNumber(imported.records.length)} transactions from ${file.name}.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "This CSV could not be imported.");
    }
    event.target.value = "";
  };

  const useDemo = () => {
    setRaw(createDemoData());
    setInvalidRows(0);
    setWarnings([]);
    setSource({ name: "Synthetic demo data", demo: true });
    setPeriod(30);
    setSelectedId(null);
    setReviewedIds(new Set());
    navigate("overview");
    setToast("Synthetic demo dataset restored.");
  };

  const updateRuleEnabled = (key: RuleKey, enabled: boolean) => {
    setRules((current) => ({ ...current, [key]: { ...current[key], enabled } }));
  };

  const updateRuleNumber = (key: RuleKey, field: "minimum" | "count" | "minutes", value: number) => {
    setRules((current) => ({ ...current, [key]: { ...current[key], [field]: value } }));
  };

  const resetRules = () => {
    setRules({
      highAmount: { ...defaultRules.highAmount }, velocity: { ...defaultRules.velocity },
      lateNight: { ...defaultRules.lateNight }, crossBorder: { ...defaultRules.crossBorder },
    });
    setToast("Rule thresholds restored to defaults.");
  };

  const exportData = (transactions: EvaluatedTransaction[], filename = "trace-transactions.csv") => {
    downloadTransactions(transactions, filename);
    setToast(`${formatNumber(transactions.length)} transactions exported as CSV.`);
  };

  const exportReport = () => {
    const lines = [
      "TRACE / PROJECT 07 - CREDIT CARD TRANSACTION AND FRAUD PATTERN ANALYSIS",
      `Generated: ${new Date().toLocaleString("en-US")}`,
      `Source: ${source.name}${source.demo ? " (synthetic demonstration data)" : ""}`,
      `Analysis window: ${periodLabels[period]}`,
      "", "PROBLEM STATEMENT",
      "Screen card transactions for unusual patterns, compare rule alerts with known fraud labels, and give analysts a clear queue to investigate.",
      "", "KPI DEFINITIONS",
      "Flag rate = rule-flagged transactions / screened transactions.",
      "Precision = labelled fraud among flagged transactions / all flagged transactions with known labels.",
      "Recall = labelled fraud among flagged transactions / all labelled fraud transactions.",
      "A transaction can match more than one rule. Unknown labels are excluded from precision and recall.",
      "", "CURRENT RESULTS",
      `Screened: ${formatNumber(metrics.total)}`,
      `Flagged: ${formatNumber(metrics.flagged)} (${formatPercent(metrics.flagRate)})`,
      `Labelled fraud: ${formatNumber(metrics.fraud)} of ${formatNumber(metrics.known)} labelled transactions`,
      `Precision: ${formatPercent(metrics.precision)}`,
      `Recall: ${formatPercent(metrics.recall)}`,
      `True positives: ${metrics.tp} | False positives: ${metrics.fp} | Missed fraud: ${metrics.fn} | True negatives: ${metrics.tn}`,
      "", "ACTIVE RULES",
      ...ruleKeys.map((key) => `${rules[key].enabled ? "ON " : "OFF"} | ${ruleInfo[key].name} | ${formatNumber(metrics.byRule[key])} matches`),
      `High-value threshold: $${rules.highAmount.minimum}`,
      `Velocity threshold: ${rules.velocity.count} purchases in ${rules.velocity.minutes} minutes`,
      `Late-night threshold: $${rules.lateNight.minimum} from 00:00 to 04:59`,
      `Cross-border threshold: $${rules.crossBorder.minimum} outside the US`,
      "", "DATA QUALITY",
      `Raw rows: ${quality.raw} | Unique valid rows: ${quality.clean}`,
      `Duplicate IDs removed: ${quality.duplicates} | Invalid rows skipped: ${quality.invalidRows}`,
      `Missing geography: ${quality.missingCountry} | Missing card ID: ${quality.missingCard} | Missing label: ${quality.missingLabel}`,
      `Transactions near day boundaries: ${quality.midnightBoundary}`,
      ...warnings.map((warning) => `Note: ${warning}`),
      "", "This report is descriptive. A rule alert is not a fraud determination.",
    ];
    downloadFile(lines.join("\n"), `trace-project-07-report-${new Date().toISOString().slice(0, 10)}.txt`);
    setToast("Analysis report downloaded.");
  };

  const toggleReviewed = (uid: string) => {
    setReviewedIds((current) => {
      const next = new Set(current);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  return (
    <div className="app-shell">
      <input ref={fileInput} className="sr-only" type="file" accept=".csv,text/csv" onChange={importCsv} aria-label="Import transactions CSV" />

      {mobileOpen && <button className="mobile-scrim" type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="brand-block">
          <div className="brand-row">
            <div className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 36 36" fill="none"><path d="M8 18c0-5.5 4.5-10 10-10h10v10c0 5.5-4.5 10-10 10H8V18Z" stroke="currentColor" strokeWidth="2.5" /><path d="M13 23 23 13M8 18h10v10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg>
            </div>
            <span className="brand-name">trace<span>.</span></span>
          </div>
          <div className="brand-caption">FRAUD INTELLIGENCE</div>
        </div>

        <div className="sidebar-nav-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navigation.slice(0, 5).map(({ key, label, icon: Icon }) => (
            <button key={key} type="button" className={`nav-item ${view === key ? "nav-item-active" : ""}`} onClick={() => navigate(key)}>
              <Icon size={18} strokeWidth={1.85} /><span>{label}</span>{view === key && <span className="nav-indicator" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-nav-label sidebar-label-secondary">REFERENCE</div>
        <nav className="sidebar-nav" aria-label="Reference navigation">
          {navigation.slice(5).map(({ key, label, icon: Icon }) => (
            <button key={key} type="button" className={`nav-item ${view === key ? "nav-item-active" : ""}`} onClick={() => navigate(key)}>
              <Icon size={18} strokeWidth={1.85} /><span>{label}</span>{view === key && <span className="nav-indicator" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="source-panel">
            <div className="source-panel-top"><span className="source-light" /> DATA SOURCE</div>
            <div className="source-name" title={source.name}>{source.name}</div>
            <div className="source-detail">{formatNumber(quality.clean)} transactions ready</div>
            <button type="button" className="source-action" onClick={() => fileInput.current?.click()}>Change dataset <ArrowUpRight size={14} /></button>
          </div>
          <div className="sidebar-footer"><span className="avatar">07</span><span><strong>Project 07</strong><small>Analyst workspace</small></span></div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={21} /></button>
            <span className="breadcrumb-muted">Workspace</span><span className="breadcrumb-divider">/</span>
            <span className="breadcrumb-muted">Project 07</span><span className="breadcrumb-divider">/</span>
            <span className="breadcrumb-current">{viewLabels[view]}</span>
          </div>
          <div className="topbar-right">
            <span className="topbar-source"><span className="live-dot" />{source.demo ? "SYNTHETIC DATA" : "IMPORTED DATA"}</span>
            <div className="period-wrap">
              <button className={`period-button ${periodOpen ? "period-button-open" : ""}`} type="button" aria-expanded={periodOpen} onClick={() => setPeriodOpen((open) => !open)}><CalendarDays size={16} strokeWidth={1.8} /><span>{periodLabels[period]}</span><ChevronDown size={15} /></button>
              {periodOpen && <div className="period-menu">{([7, 30, 90, "all"] as Period[]).map((option) => <button key={option} type="button" className={period === option ? "period-option-selected" : ""} onClick={() => { setPeriod(option); setPeriodOpen(false); }}>{periodLabels[option]}{period === option && <Check size={15} />}</button>)}</div>}
            </div>
          </div>
        </header>

        <main className="main-content">
          <AnimatePresence mode="wait">
            {view === "overview" && <OverviewPage key="overview" metrics={metrics} activity={activity} transactions={inPeriod} demo={source.demo} onImport={() => fileInput.current?.click()} onReport={exportReport} onNavigate={navigate} onSelect={setSelectedId} />}
            {view === "transactions" && <TransactionsPage key="transactions" transactions={inPeriod} onSelect={setSelectedId} onExport={exportData} />}
            {view === "rules" && <RulesPage key="rules" metrics={metrics} rules={rules} onToggle={updateRuleEnabled} onNumber={updateRuleNumber} onReset={resetRules} />}
            {view === "quality" && <QualityPage key="quality" quality={quality} metrics={calculateMetrics(evaluated)} source={source.name} warnings={warnings} onExport={() => exportData(evaluated, "trace-clean-transactions.csv")} onDemo={useDemo} demo={source.demo} />}
            {view === "insights" && <InsightsPage key="insights" transactions={inPeriod} metrics={metrics} period={period} />}
            {view === "method" && <MethodPage key="method" onExport={() => exportData(evaluated, "trace-power-bi-ready.csv")} onReport={exportReport} />}
          </AnimatePresence>
        </main>
      </div>

      <AnimatePresence>{selected && <TransactionDrawer transaction={selected} rules={rules} reviewed={reviewedIds.has(selected.uid)} onToggle={() => toggleReviewed(selected.uid)} onClose={() => setSelectedId(null)} />}</AnimatePresence>
      <AnimatePresence>{toast && <motion.div className="toast" role="status" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><span className="toast-icon"><Check size={16} /></span>{toast}<button type="button" onClick={() => setToast(null)} aria-label="Dismiss message"><X size={15} /></button></motion.div>}</AnimatePresence>
    </div>
  );
}

function PageIntro({ kicker, title, description, actions }: { kicker: string; title: string; description: string; actions?: React.ReactNode }) {
  return <div className="page-intro"><div className="page-intro-copy"><div className="eyebrow"><span className="eyebrow-line" />{kicker}</div><h1>{title}<span className="heading-period">.</span></h1><p>{description}</p></div>{actions && <div className="intro-actions">{actions}</div>}</div>;
}

function MetricBlock({ label, value, note, tone, index }: { label: string; value: string; note: string; tone?: "orange" | "green"; index: number }) {
  return <motion.div className="metric-block" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.07 * index, duration: 0.4 }}><div className="metric-label">{label}</div><div className={`metric-value ${tone ? `metric-${tone}` : ""}`}>{value}</div><div className="metric-note">{note}</div></motion.div>;
}

function ActivityTooltip({ active, payload }: { active?: boolean; payload?: { payload: ActivityPoint }[] }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return <div className="chart-tooltip"><strong>{point.fullDate}</strong><span><i className="legend-dot legend-green" />{formatNumber(point.screened)} screened</span><span><i className="legend-dot legend-coral" />{formatNumber(point.flagged)} flagged</span></div>;
}

function ActivityPanel({ data }: { data: ActivityPoint[] }) {
  return <section className="activity-panel"><div className="panel-heading"><div><div className="panel-eyebrow">TRANSACTION ACTIVITY</div><h2>Screened vs. flagged</h2></div><div className="chart-legend"><span><i className="legend-dot legend-green" />Screened</span><span><i className="legend-dot legend-coral" />Flagged</span></div></div>
    {data.length > 0 ? <div className="activity-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data} margin={{ top: 12, right: 2, left: -22, bottom: 2 }}><defs><linearGradient id="screenedFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#43b99a" stopOpacity={0.24} /><stop offset="100%" stopColor="#43b99a" stopOpacity={0.015} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#e8eeeb" strokeDasharray="4 5" /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#8a9994", fontSize: 11 }} minTickGap={27} dy={9} /><YAxis yAxisId="screened" axisLine={false} tickLine={false} tick={{ fill: "#8a9994", fontSize: 11 }} width={42} allowDecimals={false} /><YAxis yAxisId="flagged" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#cf9283", fontSize: 11 }} width={31} allowDecimals={false} /><Tooltip content={<ActivityTooltip />} cursor={{ stroke: "#a9c7bd", strokeDasharray: "4 4" }} /><Area yAxisId="screened" type="monotone" dataKey="screened" stroke="#28a985" strokeWidth={2.5} fill="url(#screenedFill)" dot={false} activeDot={{ r: 5, strokeWidth: 3, stroke: "white" }} animationDuration={1100} /><Line yAxisId="flagged" type="monotone" dataKey="flagged" stroke="#ef826e" strokeWidth={2.3} dot={false} activeDot={{ r: 5, strokeWidth: 3, stroke: "white" }} animationDuration={1300} /></AreaChart></ResponsiveContainer></div> : <EmptyState title="No activity in this window" detail="Choose another analysis window to see transactions." />}
    <div className="chart-footnote">Daily volume for shorter windows; weekly for longer windows.</div>
  </section>;
}

function RuleSignalsPanel({ metrics, onNavigate }: { metrics: Metrics; onNavigate: (view: View) => void }) {
  const maximum = Math.max(1, ...ruleKeys.map((key) => metrics.byRule[key]));
  return <section className="signals-panel"><div className="signals-top"><div className="panel-eyebrow">RULE SIGNALS</div><ShieldAlert size={20} strokeWidth={1.7} /></div><h2>What triggered<br />the alerts</h2><p>A transaction can match more than one rule.</p><div className="signal-list">{ruleKeys.map((key, index) => <div className="signal-item" key={key}><div className="signal-item-top"><span><i className={`signal-tick signal-tick-${index}`} />{ruleInfo[key].name}</span><strong>{formatNumber(metrics.byRule[key])}</strong></div><div className="signal-track"><motion.div initial={{ width: 0 }} animate={{ width: `${metrics.byRule[key] / maximum * 100}%` }} transition={{ duration: 0.7, delay: 0.13 + index * 0.1 }} className={`signal-fill signal-fill-${index}`} /></div></div>)}</div><button type="button" className="signals-link" onClick={() => onNavigate("rules")}>Tune detection rules <ArrowRight size={16} /></button></section>;
}

function LabelBadge({ label }: { label: boolean | null }) {
  return <span className={`label-badge ${label === true ? "label-fraud" : label === false ? "label-legit" : "label-unknown"}`}><span className="badge-dot" />{label === true ? "Fraud" : label === false ? "Legitimate" : "Unlabelled"}</span>;
}

function TransactionTable({ transactions, onSelect }: { transactions: EvaluatedTransaction[]; onSelect: (id: string) => void }) {
  return <div className="table-scroll"><table className="transactions-table"><thead><tr><th>TRANSACTION</th><th>DATE & LOCATION</th><th>TRIGGER</th><th>AMOUNT</th><th>GROUND TRUTH</th><th><span className="sr-only">Details</span></th></tr></thead><tbody>{transactions.map((transaction) => <tr key={transaction.uid} tabIndex={0} onClick={() => onSelect(transaction.uid)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(transaction.uid); } }} aria-label={`Open details for ${transaction.id}`}><td><div className="merchant-cell"><span className="merchant-glyph"><CreditCard size={17} strokeWidth={1.8} /></span><span className="merchant-text"><strong>{transaction.merchant}</strong><small>{transaction.id} <span className="cell-separator">/</span> {transaction.card ?? "No card ID"}</small></span></div></td><td><span className="table-primary">{formatDateTime(transaction.timestamp)}</span><span className="table-secondary">{transaction.city ? `${transaction.city}${transaction.country ? `, ${transaction.country}` : ""}` : transaction.country ?? "Unknown location"}</span></td><td>{transaction.reasons.length > 0 ? <span className="trigger-tag">{ruleInfo[transaction.reasons[0]].short}{transaction.reasons.length > 1 ? ` +${transaction.reasons.length - 1}` : ""}</span> : <span className="clear-tag">No alert</span>}</td><td className="amount-cell">{formatMoney(transaction.amount)}</td><td><LabelBadge label={transaction.label} /></td><td className="row-arrow"><ArrowUpRight size={16} /></td></tr>)}</tbody></table></div>;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><Search size={23} strokeWidth={1.5} /><strong>{title}</strong><span>{detail}</span></div>;
}

function OverviewPage({ metrics, activity, transactions, demo, onImport, onReport, onNavigate, onSelect }: { metrics: Metrics; activity: ActivityPoint[]; transactions: EvaluatedTransaction[]; demo: boolean; onImport: () => void; onReport: () => void; onNavigate: (view: View) => void; onSelect: (id: string) => void }) {
  const recentAlerts = transactions.filter((transaction) => transaction.flagged).slice(0, 5);
  return <motion.div className="page-container" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
    <PageIntro kicker="PROJECT 07 / CREDIT CARD TRANSACTION AND FRAUD PATTERN ANALYSIS" title="Fraud overview" description="Spot suspicious patterns, validate your rules, and investigate the transactions behind the numbers." actions={<><button type="button" className="button button-outline" onClick={onImport}><Upload size={17} />Import CSV</button><button type="button" className="button button-primary" onClick={onReport}><ArrowDownToLine size={17} />Export report</button></>} />
    <div className="metrics-row"><MetricBlock index={0} label="TRANSACTIONS SCREENED" value={formatNumber(metrics.total)} note="Within selected window" /><MetricBlock index={1} label="FLAGGED BY RULES" value={formatNumber(metrics.flagged)} note={`${formatPercent(metrics.flagRate)} of all transactions`} tone="orange" /><MetricBlock index={2} label="CONFIRMED FRAUD" value={metrics.known ? formatNumber(metrics.fraud) : "N/A"} note={metrics.known ? "From supplied fraud labels" : "Import labels to validate"} /><MetricBlock index={3} label="DETECTION RECALL" value={formatPercent(metrics.recall)} note={`Precision ${formatPercent(metrics.precision)}`} tone="green" /></div>
    <div className="analytics-grid"><ActivityPanel data={activity} /><RuleSignalsPanel metrics={metrics} onNavigate={onNavigate} /></div>
    <section className="recent-section"><div className="section-heading"><div><div className="panel-eyebrow">INVESTIGATION QUEUE</div><h2>Recent alerts <span className="heading-count">{formatNumber(metrics.flagged)}</span></h2><p>Rule-flagged transactions, newest first.</p></div><button className="text-link" type="button" onClick={() => onNavigate("transactions")}>View all transactions <ArrowRight size={17} /></button></div><div className="table-panel">{recentAlerts.length > 0 ? <TransactionTable transactions={recentAlerts} onSelect={onSelect} /> : <EmptyState title="No alerts in this window" detail="Try a longer window or adjust the rule thresholds." />}</div></section>
    <div className="page-footer-note"><Info size={14} /> A rule alert is a lead for review, not a fraud determination.{demo ? " Demo data is synthetic." : " Imported data stays in this browser session."}</div>
  </motion.div>;
}

function TransactionsPage({ transactions, onSelect, onExport }: { transactions: EvaluatedTransaction[]; onSelect: (id: string) => void; onExport: (rows: EvaluatedTransaction[], filename?: string) => void }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [label, setLabel] = useState("all");
  const [rule, setRule] = useState<RuleKey | "all">("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);

  const matching = useMemo(() => {
    const search = query.trim().toLowerCase();
    const rows = transactions.filter((transaction) => {
      if (status === "flagged" && !transaction.flagged) return false;
      if (status === "clear" && transaction.flagged) return false;
      if (label === "fraud" && transaction.label !== true) return false;
      if (label === "legitimate" && transaction.label !== false) return false;
      if (label === "unknown" && transaction.label !== null) return false;
      if (rule !== "all" && !transaction.reasons.includes(rule)) return false;
      if (!search) return true;
      return [transaction.id, transaction.merchant, transaction.card, transaction.city, transaction.country, transaction.category].some((value) => value?.toLowerCase().includes(search));
    });
    if (sort === "highest") rows.sort((first, second) => second.amount - first.amount);
    else if (sort === "oldest") rows.sort((first, second) => first.timestamp - second.timestamp);
    return rows;
  }, [transactions, query, status, label, rule, sort]);

  useEffect(() => setPage(1), [query, status, label, rule, sort, transactions]);
  const perPage = 10;
  const pages = Math.max(1, Math.ceil(matching.length / perPage));
  const visible = matching.slice((page - 1) * perPage, page * perPage);

  return <motion.div className="page-container" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
    <PageIntro kicker="EXPLORE / TRANSACTION LOG" title="Every transaction, in context" description="Search the activity, narrow the signal, and open any transaction for a closer look." actions={<button className="button button-primary" type="button" onClick={() => onExport(matching, "trace-filtered-transactions.csv")} disabled={matching.length === 0}><Download size={17} />Export CSV</button>} />
    <div className="filter-toolbar"><label className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search merchant, ID, or card..." aria-label="Search transactions" /></label><div className="select-group"><label><span>STATUS</span><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter alert status"><option value="all">All activity</option><option value="flagged">Flagged only</option><option value="clear">Not flagged</option></select></label><label><span>LABEL</span><select value={label} onChange={(event) => setLabel(event.target.value)} aria-label="Filter fraud label"><option value="all">All labels</option><option value="fraud">Fraud</option><option value="legitimate">Legitimate</option><option value="unknown">Unlabelled</option></select></label><label><span>RULE</span><select value={rule} onChange={(event) => setRule(event.target.value as RuleKey | "all")} aria-label="Filter detection rule"><option value="all">Any rule</option>{ruleKeys.map((key) => <option key={key} value={key}>{ruleInfo[key].short}</option>)}</select></label></div></div>
    <div className="results-heading"><span><strong>{formatNumber(matching.length)}</strong> matching transactions</span><label>Sort by <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort transactions"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="highest">Highest amount</option></select></label></div>
    <div className="table-panel full-table">{visible.length ? <TransactionTable transactions={visible} onSelect={onSelect} /> : <EmptyState title="No matching transactions" detail="Try changing the search or filters." />}</div>
    {matching.length > 0 && <div className="pagination"><span>Showing {formatNumber((page - 1) * perPage + 1)}-{formatNumber(Math.min(page * perPage, matching.length))} of {formatNumber(matching.length)}</span><div><button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => setPage((current) => current - 1)}><ChevronLeft size={17} /></button><span>Page {page} of {pages}</span><button type="button" aria-label="Next page" disabled={page === pages} onClick={() => setPage((current) => current + 1)}><ChevronRight size={17} /></button></div></div>}
  </motion.div>;
}

function NumberSetting({ label, value, min, max, prefix, suffix, disabled, onChange }: { label: string; value: number; min: number; max: number; prefix?: string; suffix?: string; disabled: boolean; onChange: (value: number) => void }) {
  return <label className={`number-setting ${disabled ? "number-setting-disabled" : ""}`}><span>{label}</span><div>{prefix && <span className="number-affix">{prefix}</span>}<input aria-label={label} type="number" min={min} max={max} value={value} disabled={disabled} onChange={(event) => { const next = Number(event.target.value); if (Number.isFinite(next) && next >= min && next <= max) onChange(next); }} />{suffix && <span className="number-affix">{suffix}</span>}</div></label>;
}

function RuleEditor({ ruleKey, rules, count, onToggle, onNumber }: { ruleKey: RuleKey; rules: RuleSettings; count: number; onToggle: (key: RuleKey, enabled: boolean) => void; onNumber: (key: RuleKey, field: "minimum" | "count" | "minutes", value: number) => void }) {
  const icons: Record<RuleKey, LucideIcon> = { highAmount: CreditCard, velocity: Zap, lateNight: Moon, crossBorder: Globe2 };
  const Icon = icons[ruleKey];
  const enabled = rules[ruleKey].enabled;
  return <div className={`rule-editor ${!enabled ? "rule-editor-off" : ""}`}><div className="rule-editor-main"><span className="rule-icon"><Icon size={20} strokeWidth={1.8} /></span><div><div className="rule-title-line"><h3>{ruleInfo[ruleKey].name}</h3><span>{formatNumber(count)} matches</span></div><p>{ruleInfo[ruleKey].description}</p></div><button type="button" role="switch" aria-label={`${enabled ? "Disable" : "Enable"} ${ruleInfo[ruleKey].name}`} aria-checked={enabled} className={`rule-toggle ${enabled ? "rule-toggle-on" : ""}`} onClick={() => onToggle(ruleKey, !enabled)}><span /></button></div><div className="rule-settings">{ruleKey === "highAmount" && <NumberSetting label="MINIMUM AMOUNT" value={rules.highAmount.minimum} min={1} max={1000000} prefix="$" disabled={!enabled} onChange={(value) => onNumber("highAmount", "minimum", value)} />}{ruleKey === "velocity" && <><NumberSetting label="PURCHASES" value={rules.velocity.count} min={2} max={20} disabled={!enabled} onChange={(value) => onNumber("velocity", "count", value)} /><NumberSetting label="WITHIN" value={rules.velocity.minutes} min={1} max={1440} suffix="min" disabled={!enabled} onChange={(value) => onNumber("velocity", "minutes", value)} /></>}{ruleKey === "lateNight" && <><NumberSetting label="MINIMUM AMOUNT" value={rules.lateNight.minimum} min={1} max={1000000} prefix="$" disabled={!enabled} onChange={(value) => onNumber("lateNight", "minimum", value)} /><span className="rule-static-note"><Clock3 size={15} />00:00 - 04:59 local time</span></>}{ruleKey === "crossBorder" && <><NumberSetting label="MINIMUM AMOUNT" value={rules.crossBorder.minimum} min={1} max={1000000} prefix="$" disabled={!enabled} onChange={(value) => onNumber("crossBorder", "minimum", value)} /><span className="rule-static-note"><Globe2 size={15} />Home market: United States</span></>}</div></div>;
}

function RulesPage({ metrics, rules, onToggle, onNumber, onReset }: { metrics: Metrics; rules: RuleSettings; onToggle: (key: RuleKey, enabled: boolean) => void; onNumber: (key: RuleKey, field: "minimum" | "count" | "minutes", value: number) => void; onReset: () => void }) {
  const active = ruleKeys.filter((key) => rules[key].enabled).length;
  return <motion.div className="page-container" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
    <PageIntro kicker="DETECTION / RULE ENGINE" title="Rules, with receipts" description="Tune four explainable signals. Every change instantly re-screens the dataset and recalculates precision and recall." actions={<button className="button button-outline" type="button" onClick={onReset}><RotateCcw size={16} />Reset defaults</button>} />
    <div className="rules-summary"><div><span>ACTIVE RULES</span><strong>{active} <small>/ 4</small></strong></div><div><span>FLAGGED TRANSACTIONS</span><strong>{formatNumber(metrics.flagged)}</strong></div><div><span>PRECISION</span><strong>{formatPercent(metrics.precision)}</strong></div><div><span>RECALL</span><strong>{formatPercent(metrics.recall)}</strong></div></div>
    <div className="rules-layout"><section className="rule-list-panel"><div className="rule-list-heading"><div className="panel-eyebrow">DETECTION CONTROLS</div><h2>Active logic</h2><p>Rules combine with OR logic: any match puts a transaction in the queue.</p></div>{ruleKeys.map((key) => <RuleEditor key={key} ruleKey={key} rules={rules} count={metrics.byRule[key]} onToggle={onToggle} onNumber={onNumber} />)}</section><aside className="validation-panel"><div className="panel-eyebrow">VALIDATION AGAINST LABELS</div><h2>How the rules perform</h2><div className="validation-big"><strong>{formatPercent(metrics.precision)}</strong><span>of flagged, labelled transactions are confirmed fraud</span></div><div className="validation-progress-label"><span>Recall</span><strong>{formatPercent(metrics.recall)}</strong></div><div className="validation-track"><div style={{ width: `${metrics.recall ?? 0}%` }} /></div><p className="validation-copy">The share of all known fraud that these rules successfully catch.</p><div className="confusion-title">EVALUATION BREAKDOWN</div><div className="confusion-grid"><div><strong>{formatNumber(metrics.tp)}</strong><span>True positives</span></div><div><strong>{formatNumber(metrics.fp)}</strong><span>False positives</span></div><div><strong>{formatNumber(metrics.fn)}</strong><span>Missed fraud</span></div><div><strong>{formatNumber(metrics.tn)}</strong><span>True negatives</span></div></div><div className="validation-note"><Info size={15} />Only transactions with known fraud labels count toward evaluation.</div></aside></div>
  </motion.div>;
}

function QualityIssue({ icon: Icon, title, detail, value, tone = "neutral" }: { icon: LucideIcon; title: string; detail: string; value: number; tone?: "neutral" | "warn" }) {
  return <div className="quality-issue"><span className={`quality-icon ${tone === "warn" ? "quality-icon-warn" : ""}`}><Icon size={18} strokeWidth={1.8} /></span><div><strong>{title}</strong><p>{detail}</p></div><span className={`quality-value ${value > 0 && tone === "warn" ? "quality-value-warn" : ""}`}>{formatNumber(value)}</span></div>;
}

function QualityPage({ quality, metrics, source, warnings, onExport, onDemo, demo }: { quality: DataQuality; metrics: Metrics; source: string; warnings: string[]; onExport: () => void; onDemo: () => void; demo: boolean }) {
  return <motion.div className="page-container" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
    <PageIntro kicker="AUDIT / DATA QUALITY" title="Know what's in the data" description="A transparent view of the records included, excluded, and missing the fields needed for a rule." actions={<button type="button" className="button button-primary" onClick={onExport}><Download size={17} />Export clean data</button>} />
    <div className="quality-source-strip"><span className="quality-source-icon"><Database size={20} /></span><div><span>CURRENT SOURCE</span><strong>{source}</strong></div><div><span>ROWS RECEIVED</span><strong>{formatNumber(quality.raw)}</strong></div><div><span>READY FOR ANALYSIS</span><strong>{formatNumber(quality.clean)}</strong></div><div><span>ROWS EXCLUDED</span><strong>{formatNumber(quality.raw - quality.clean)}</strong></div></div>
    {warnings.length > 0 && <div className="import-notes"><Info size={18} /><div><strong>Import notes</strong>{warnings.map((warning) => <p key={warning}>{warning}</p>)}</div></div>}
    <div className="quality-layout"><section className="quality-main"><div className="panel-eyebrow">DATA HEALTH CHECK</div><h2>Checks and exceptions</h2><p className="quality-intro">Issues are counted across the full dataset, regardless of the selected analysis window.</p><QualityIssue icon={Fingerprint} title="Duplicate transaction IDs" detail="The first valid occurrence is retained; later copies are excluded." value={quality.duplicates} tone="warn" /><QualityIssue icon={Globe2} title="Missing geography" detail="These rows remain in analysis but cannot match the cross-border rule." value={quality.missingCountry} tone="warn" /><QualityIssue icon={CreditCard} title="Missing card ID" detail="These rows remain in analysis but cannot be checked for velocity." value={quality.missingCard} tone="warn" /><QualityIssue icon={ShieldCheck} title="Missing fraud label" detail="These rows are screened but excluded from precision and recall." value={quality.missingLabel} tone="warn" /><QualityIssue icon={ShieldAlert} title="Invalid amount or date" detail="Rows with a non-positive amount or invalid date are skipped." value={quality.invalidRows} tone="warn" /></section><aside className="quality-side"><div className="panel-eyebrow">CLASS BALANCE</div><h2>Understand the label mix</h2><p>Check the label distribution before interpreting any detection score.</p><div className="class-number">{metrics.known ? formatPercent(metrics.fraudRate) : "N/A"}<span>labelled fraud rate</span></div><div className="class-bar"><span style={{ width: `${Math.max(metrics.fraudRate, metrics.fraud > 0 ? 1 : 0)}%` }} /></div><div className="class-legend"><span><i className="legend-dot legend-coral" />Fraud <strong>{formatNumber(metrics.fraud)}</strong></span><span><i className="legend-dot legend-pale" />Legitimate <strong>{formatNumber(metrics.known - metrics.fraud)}</strong></span></div><div className="boundary-note"><Clock3 size={19} /><div><strong>{formatNumber(quality.midnightBoundary)} boundary-time records</strong><p>Within ten minutes of midnight or the 05:00 rule cutoff. Kept for day-rollover checks.</p></div></div></aside></div>
    <div className="cleaning-method"><div><span className="panel-eyebrow">CLEANING DECISIONS</span><h2>Preserve the evidence. Explain the gaps.</h2></div><div className="cleaning-steps"><span><b>01</b> Validate positive amounts and parse dates.</span><span><b>02</b> Deduplicate on transaction ID.</span><span><b>03</b> Keep incomplete rows; skip only rules that need missing fields.</span></div></div>
    {!demo && <button type="button" className="restore-link" onClick={onDemo}>Return to the synthetic demo dataset <ArrowRight size={15} /></button>}
  </motion.div>;
}

interface HourBucket { label: string; fraudRate: number; fraud: number; total: number }

function HourTooltip({ active, payload }: { active?: boolean; payload?: { payload: HourBucket }[] }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return <div className="chart-tooltip"><strong>{point.label}</strong><span><i className="legend-dot legend-coral" />{formatNumber(point.fraud)} fraud labels</span><span><i className="legend-dot legend-green" />{formatNumber(point.total)} labelled transactions</span><span>{formatPercent(point.fraudRate)} fraud rate</span></div>;
}

function InsightsPage({ transactions, metrics, period }: { transactions: EvaluatedTransaction[]; metrics: Metrics; period: Period }) {
  const analysis = useMemo(() => {
    const buckets: HourBucket[] = ["00-04", "04-08", "08-12", "12-16", "16-20", "20-24"].map((label) => ({ label, fraudRate: 0, fraud: 0, total: 0 }));
    const categories = new Map<string, { name: string; fraud: number; total: number }>();
    let foreignFraud = 0;
    let foreignTotal = 0;
    let domesticFraud = 0;
    let domesticTotal = 0;
    transactions.forEach((transaction) => {
      if (transaction.label === null) return;
      const bucket = buckets[Math.floor(new Date(transaction.timestamp).getHours() / 4)];
      bucket.total += 1;
      if (transaction.label) bucket.fraud += 1;
      const category = categories.get(transaction.category) ?? { name: transaction.category, fraud: 0, total: 0 };
      category.total += 1;
      if (transaction.label) category.fraud += 1;
      categories.set(transaction.category, category);
      if (transaction.country) {
        if (transaction.country.toUpperCase() === "US") { domesticTotal += 1; if (transaction.label) domesticFraud += 1; }
        else { foreignTotal += 1; if (transaction.label) foreignFraud += 1; }
      }
    });
    buckets.forEach((bucket) => { bucket.fraudRate = bucket.total > 0 ? bucket.fraud / bucket.total * 100 : 0; });
    const categoryList = [...categories.values()].sort((first, second) => second.fraud - first.fraud).slice(0, 5);
    return { buckets, categoryList, foreignFraud, foreignTotal, domesticFraud, domesticTotal };
  }, [transactions]);

  const strongestHour = [...analysis.buckets].sort((first, second) => second.fraud - first.fraud)[0];
  const strongestRate = Math.max(...analysis.buckets.map((bucket) => bucket.fraudRate));
  const topCategoryCount = Math.max(1, ...analysis.categoryList.map((category) => category.fraud));

  return <motion.div className="page-container" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
    <PageIntro kicker="ANALYSIS / PATTERNS" title="Patterns worth a closer look" description={`Descriptive findings across ${period === "all" ? "the full dataset" : `the last ${period} days`} of transactions with known fraud labels.`} />
    {metrics.known === 0 ? <div className="insights-no-labels"><ShieldAlert size={26} /><h2>Fraud labels are needed for insights.</h2><p>Import a CSV with a Class, is_fraud, or label column to compare patterns against confirmed outcomes.</p></div> : <><div className="insights-lead"><div><span className="panel-eyebrow">THE BIG PICTURE</span><h2>{formatNumber(metrics.fraud)} confirmed cases.<br /><em>{formatNumber(metrics.fn)} still missed.</em></h2></div><p>Rule alerts are a starting point. Comparing every signal to the supplied labels reveals both useful catches and important blind spots.</p></div>
      <div className="insights-grid"><section className="insights-chart-panel"><div className="panel-eyebrow">TIME OF DAY</div><h2>Fraud rate by four-hour window</h2><p>Confirmed fraud as a share of labelled transactions in each window.</p><div className="hour-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={analysis.buckets} margin={{ top: 15, right: 0, left: -22, bottom: 2 }}><CartesianGrid vertical={false} stroke="#e8eeeb" strokeDasharray="4 5" /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#869691", fontSize: 11 }} dy={9} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#869691", fontSize: 11 }} tickFormatter={(value: number) => `${value}%`} /><Tooltip content={<HourTooltip />} cursor={{ fill: "#edf5f0" }} /><Bar dataKey="fraudRate" radius={[5, 5, 0, 0]} maxBarSize={47} animationDuration={900}>{analysis.buckets.map((bucket) => <Cell key={bucket.label} fill={bucket.fraudRate === strongestRate && strongestRate > 0 ? "#e88b74" : "#62b99c"} />)}</Bar></BarChart></ResponsiveContainer></div></section><section className="category-panel"><div className="panel-eyebrow">MERCHANT CATEGORIES</div><h2>Where confirmed cases appear</h2><p>Number of labelled fraud transactions by category.</p><div className="category-list">{analysis.categoryList.map((category, index) => <div className="category-row" key={category.name}><div><span>{String(index + 1).padStart(2, "0")}</span><strong>{category.name}</strong><b>{formatNumber(category.fraud)}</b></div><div className="category-track"><span style={{ width: `${category.fraud / topCategoryCount * 100}%` }} /></div></div>)}</div></section></div>
      <section className="findings-section"><div className="panel-eyebrow">ANALYST NOTES</div><h2>Three things the data tells us</h2><div className="finding"><span>01</span><div><h3>Time changes the mix.</h3><p>{strongestHour && metrics.fraud > 0 ? `The ${strongestHour.label} window accounts for ${formatPercent(strongestHour.fraud / metrics.fraud * 100)} of confirmed fraud, compared with ${formatPercent(strongestHour.total / metrics.known * 100)} of all labelled activity.` : "There are no confirmed cases in the selected window."}</p></div></div><div className="finding"><span>02</span><div><h3>Geography adds context.</h3><p>{analysis.foreignTotal > 0 && analysis.domesticTotal > 0 ? `The observed fraud rate is ${formatPercent(analysis.foreignFraud / analysis.foreignTotal * 100)} outside the US versus ${formatPercent(analysis.domesticFraud / analysis.domesticTotal * 100)} within the US. Rows without location are excluded from this comparison.` : "There is not enough location information to compare domestic and cross-border transactions."}</p></div></div><div className="finding"><span>03</span><div><h3>Measure the misses, not just the matches.</h3><p>{formatNumber(metrics.fn)} labelled fraud transactions were not flagged by the current rules. Recall is {formatPercent(metrics.recall)}; review these misses before increasing rule sensitivity.</p></div></div></section><div className="page-footer-note"><Info size={14} /> These patterns are descriptive associations, not evidence of cause or a fraud decision.</div></>}
  </motion.div>;
}

function MethodPage({ onExport, onReport }: { onExport: () => void; onReport: () => void }) {
  return <motion.div className="page-container" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
    <PageIntro kicker="PROJECT 07 / METHODOLOGY" title="The method behind the signal" description="A practical, reproducible approach to credit card transaction and fraud pattern analysis." />
    <section className="brief-hero"><span className="panel-eyebrow">PROBLEM STATEMENT</span><h2>Find the unusual.<br /><em>Keep the reasoning visible.</em></h2><p>Screen card transactions for high-value spend, rapid repeats, unusual hours, and cross-border activity. Compare the alerts to labelled fraud so an analyst can see what the rules catch, what they miss, and where the data needs cleaning.</p><div className="brief-watermark"><Activity size={150} strokeWidth={0.5} /></div></section>
    <div className="method-grid"><section className="method-section"><div className="panel-eyebrow">ANALYSIS FLOW</div><h2>From raw rows to reviewable evidence</h2><div className="method-step"><span>01</span><div><strong>Prepare</strong><p>Validate dates and amounts, remove duplicate IDs, and retain missing-field exceptions in the quality report.</p></div></div><div className="method-step"><span>02</span><div><strong>Detect</strong><p>Apply four adjustable, explainable rules. A transaction is flagged if any enabled rule matches.</p></div></div><div className="method-step"><span>03</span><div><strong>Validate</strong><p>Compare flags against known labels using a confusion matrix, precision, and recall.</p></div></div><div className="method-step"><span>04</span><div><strong>Investigate</strong><p>Drill into transactions by time, merchant, location, rule, and ground-truth label.</p></div></div></section><section className="method-section kpi-section"><div className="panel-eyebrow">KPI DICTIONARY</div><h2>Definitions, not guesswork</h2><div className="kpi-definition"><strong>Flag rate</strong><span>Rule-flagged / screened transactions</span></div><div className="kpi-definition"><strong>Precision</strong><span>True positives / (true positives + false positives)</span></div><div className="kpi-definition"><strong>Recall</strong><span>True positives / (true positives + missed fraud)</span></div><div className="kpi-definition"><strong>Fraud rate</strong><span>Labelled fraud / transactions with known labels</span></div><p className="kpi-caveat"><Info size={16} /> Rows without labels are screened but are excluded from label-based KPIs.</p></section></div>
    <section className="schema-section"><div><div className="panel-eyebrow">DATA MODEL</div><h2>A simple star schema</h2><p>Transactions sit at the center; cards, merchants, locations, and dates provide the context for drill-downs.</p></div><img src="/project/schema.svg" alt="Star schema showing fact transactions linked to card, merchant, location, and date dimensions" /></section>
    <section className="downloads-section"><div><div className="panel-eyebrow">PROJECT FILES</div><h2>Take the analysis further</h2><p>Use the companion cleaning script and Oracle SQL, or export the current analysis data for Power BI Desktop.</p></div><div className="download-list"><a href="/project/clean_transactions.py" download><FileText size={19} /><span><strong>Python cleaning script</strong><small>CSV validation and quality report</small></span><ArrowDownToLine size={17} /></a><a href="/project/oracle_fraud_analysis.sql" download><Database size={19} /><span><strong>Oracle SQL scripts</strong><small>DDL, loading notes, views and queries</small></span><ArrowDownToLine size={17} /></a><a href="/project/README.md" download><BookOpenText size={19} /><span><strong>Project README</strong><small>Setup, KPI definitions and limitations</small></span><ArrowDownToLine size={17} /></a><button type="button" onClick={onExport}><Download size={19} /><span><strong>Power BI-ready CSV</strong><small>Clean rows with flags and labels</small></span><ArrowDownToLine size={17} /></button><button type="button" onClick={onReport}><FileText size={19} /><span><strong>Current analysis report</strong><small>KPIs, rules and data-quality summary</small></span><ArrowDownToLine size={17} /></button></div></section><div className="page-footer-note"><Info size={14} /> The browser dashboard is interactive; a native .pbix file must be created separately in Power BI Desktop.</div>
  </motion.div>;
}

function TransactionDrawer({ transaction, rules, reviewed, onToggle, onClose }: { transaction: EvaluatedTransaction; rules: RuleSettings; reviewed: boolean; onToggle: () => void; onClose: () => void }) {
  const evidence: Record<RuleKey, string> = {
    highAmount: `${formatMoney(transaction.amount)} meets the ${formatMoney(rules.highAmount.minimum)} threshold.`,
    velocity: `${transaction.velocityHits} purchases on this card within ${rules.velocity.minutes} minutes (threshold: ${rules.velocity.count}).`,
    lateNight: `Occurred at ${new Date(transaction.timestamp).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}, within the 00:00-04:59 window, above ${formatMoney(rules.lateNight.minimum)}.`,
    crossBorder: `${transaction.country ?? "Unknown"} is outside the US home market; amount exceeds ${formatMoney(rules.crossBorder.minimum)}.`,
  };
  return <div className="drawer-layer"><motion.button type="button" aria-label="Close transaction details" className="drawer-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} /><motion.aside className="transaction-drawer" role="dialog" aria-modal="true" aria-label={`Transaction ${transaction.id}`} initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 31, stiffness: 310 }}><div className="drawer-top"><span>TRANSACTION DETAIL</span><button type="button" onClick={onClose} aria-label="Close details"><X size={20} /></button></div><div className="drawer-body"><div className="drawer-merchant-icon"><CreditCard size={24} strokeWidth={1.7} /></div><div className="drawer-id">{transaction.id}</div><h2>{transaction.merchant}</h2><div className="drawer-amount">{formatMoney(transaction.amount)}</div><div className="drawer-badges"><span className={`drawer-risk ${transaction.flagged ? "drawer-risk-flagged" : ""}`}><span />{transaction.flagged ? "Rule flagged" : "No rule alert"}</span><LabelBadge label={transaction.label} /></div><div className={`drawer-callout ${transaction.flagged ? "drawer-callout-risk" : ""}`}><ShieldAlert size={19} /><div><strong>{transaction.flagged ? `${transaction.reasons.length} detection ${transaction.reasons.length === 1 ? "rule" : "rules"} matched` : "No active rules matched"}</strong><p>{transaction.flagged ? "Review the evidence below before taking action." : "This transaction did not meet the current rule thresholds."}</p></div></div><div className="drawer-section-title">TRANSACTION CONTEXT</div><div className="drawer-details"><div><span>Date and time</span><strong>{formatDateTime(transaction.timestamp)}</strong></div><div><span>Card ID</span><strong>{transaction.card ?? "Not supplied"}</strong></div><div><span>Location</span><strong>{transaction.city ? `${transaction.city}${transaction.country ? `, ${transaction.country}` : ""}` : transaction.country ?? "Not supplied"}</strong></div><div><span>Channel</span><strong>{transaction.channel}</strong></div><div><span>Category</span><strong>{transaction.category}</strong></div></div><div className="drawer-section-title">WHY IT WAS {transaction.flagged ? "FLAGGED" : "NOT FLAGGED"}</div>{transaction.reasons.length > 0 ? <div className="evidence-list">{transaction.reasons.map((reason) => <div className="evidence-item" key={reason}><span className="evidence-dot" /><div><strong>{ruleInfo[reason].name}</strong><p>{evidence[reason]}</p></div></div>)}</div> : <p className="drawer-empty-evidence">The amount, timing, location, and available card activity did not cross an enabled threshold.</p>}<div className="drawer-label-note"><Info size={16} /> The supplied fraud label is ground truth for evaluation, not a decision made by these rules.</div></div><div className="drawer-footer"><button type="button" className={`button ${reviewed ? "button-reviewed" : "button-primary"}`} onClick={onToggle}>{reviewed ? <Check size={17} /> : <ShieldCheck size={17} />}{reviewed ? "Marked for review" : "Mark for review"}</button><span>{reviewed ? "Saved in this session" : "Review state is local to this session"}</span></div></motion.aside></div>;
}

export default App;