import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Route,
  FlaskConical,
  ScrollText,
  Terminal,
  Menu,
  X,
  Play,
  ChevronDown,
  SlidersHorizontal,
  Sparkles,
  CalendarDays,
  Boxes,
  ArrowRight,
  PanelLeft,
  ArrowUpRight,
  CircleHelp,
  RotateCcw,
  Check,
  Copy,
  LoaderCircle,
  Square,
  Trash2,
  Save,
  Workflow,
  Cpu,
  HardDrive,
  CodeXml,
  Globe,
  FileJson,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-mono/latin-500.css";
import {
  models,
  type Config,
  type Row,
  defaults,
  plan,
  lookup,
  samples,
  labels,
  run,
  cancel,
  duration,
  flush,
} from "./data";
import { Model, Metrics, Table, Badge } from "./analytics";
import "./style.css";

const tabs = ["Overview", "Playground", "Routing", "Traces", "API setup"];
const icons = [LayoutDashboard, FlaskConical, Route, ScrollText, Terminal];
const allModels = models.map((m) => [m.id, m.name]);
const getTab = () =>
  Math.max(
    0,
    tabs
      .map((x) => x.toLowerCase().replace(" ", "-"))
      .indexOf(location.hash.slice(1)),
  );
function Select({
  value,
  options,
  onChange,
  label,
  icon,
}: {
  value: string;
  options: string[][];
  onChange: (s: string) => void;
  label: string;
  icon?: React.ReactNode;
}) {
  return (
    <label className="select">
      {icon}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([v, x]) => (
          <option value={v} key={v}>
            {x}
          </option>
        ))}
      </select>
      <ChevronDown />
    </label>
  );
}
function Switch({
  on,
  toggle,
  label,
}: {
  on: boolean;
  toggle: () => void;
  label: string;
}) {
  return (
    <button
      aria-label={label}
      className="switch"
      role="switch"
      aria-checked={on}
      onClick={toggle}
    >
      <i />
    </button>
  );
}
function useSaved<T>(
  key: string,
  initial: T,
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [v, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem("mr:" + key) ?? "null") ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("mr:" + key, JSON.stringify(v));
    } catch {}
  }, [v, key]);
  return [v, set];
}
function Flow({
  order,
  active = false,
}: {
  order: string[];
  active?: boolean;
}) {
  return (
    <div className={"flow " + (active ? "moving" : "")}>
      <svg
        viewBox="0 0 600 220"
        role="img"
        aria-label="Request path from client to chosen model"
      >
        <path d="M45 110H286" className="wire selected" />
        {models.map((m, i) => (
          <g key={m.id} style={{ color: m.color }}>
            <path
              d={
                "M285 110 C390 110 343 " +
                (i * 75 + 35) +
                " 441 " +
                (i * 75 + 35)
              }
              className={"wire " + (order[0] === m.id ? "selected" : "")}
            />
            <rect
              x="438"
              y={i * 75 + 13}
              rx="11"
              width="154"
              height="44"
              fill={order[0] === m.id ? m.color : "#263733"}
            />
            <text x="515" y={i * 75 + 40} fill="white" textAnchor="middle">
              {m.name}
            </text>
          </g>
        ))}
        <rect x="6" y="88" width="100" height="44" rx="12" fill="#324641" />
        <text x="56" y="115" fill="white" textAnchor="middle">
          Request
        </text>
        <rect x="183" y="83" width="135" height="54" rx="13" fill="#c1f679" />
        <text x="251" y="115" fill="#183222" textAnchor="middle">
          ModelRoute
        </text>
      </svg>
    </div>
  );
}
const repo = "https://github.com/Chitraksh23/modelroute";
const prompts = [
  "Give me three creative names for a coffee shop.",
  "Compare solar and wind energy in three bullet points.",
  "Write a Python function that counts words in a sentence.",
];
function App() {
  const [tab, setTab] = useState(getTab),
    [drawer, drawerSet] = useState(false),
    [side, setSide] = useState(false);
  const [demo, setDemo] = useState(true),
    [now, tick] = useState(Date.now),
    [dataset] = useState(() => samples(Date.now()));
  const [records, setRecords] = useSaved<Row[]>("logs", []),
    [cfg, setCfg] = useSaved<Config>("config", defaults);
  const [hours, period] = useState("24"),
    [model, filter] = useState("all"),
    [state, outcome] = useState("all"),
    [detail, inspect] = useState<Row | null>(null);
  const [prompt, write] = useState(prompts[0]),
    [mode, select] = useState("auto"),
    [limit, setLimit] = useState(48),
    [compare, pair] = useState(false),
    [second, choose] = useState("core");
  const [versions, version] = useSaved<string[]>("versions", []),
    [busy, working] = useState(false),
    [status, stage] = useState(""),
    [answers, update] = useState<{ text: string; row?: Row }[]>([]);
  const [toast, tell] = useState(""),
    [help, showHelp] = useState(false);
  const [imported, importRows] = useState<Row[] | null>(null);
  const [test, setTest] = useState(prompts[2]),
    [source, setSource] = useState("sample");
  const timer = useRef(0),
    stop = useRef(false);
  const overlay = useRef<HTMLDialogElement>(null);
  function notice(msg: string) {
    tell(msg);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => tell(""), 3400);
  }
  function go(n: number) {
    location.hash = tabs[n].toLowerCase().replace(" ", "-");
    setTab(n);
    setSide(false);
    window.scrollTo(0, 0);
  }
  function reset() {
    period("24");
    filter("all");
    outcome("all");
  }
  function changeSource(s: string) {
    setSource(s);
    setDemo(s === "sample");
    reset();
    tick(Date.now());
  }
  function close() {
    inspect(null);
    showHelp(false);
  }
  useEffect(() => {
    if (detail || help) overlay.current?.showModal();
    else overlay.current?.close();
  }, [detail, help]);
  useEffect(() => {
    const f = () => {
      setTab(getTab());
      setSide(false);
    };
    window.addEventListener("hashchange", f);
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSide(false);
    };
    window.addEventListener("keydown", k);
    const t = setInterval(() => tick(Date.now()), 30000);
    return () => {
      clearInterval(t);
      window.removeEventListener("hashchange", f);
      window.removeEventListener("keydown", k);
    };
  }, []);
  const base = source === "api" ? imported || [] : demo ? dataset : records;
  const rows = base.filter(
    (r) =>
      r.time >= now - Number(hours) * 3600000 &&
      (model === "all" || r.model === model) &&
      (state === "all" || r.status === state),
  );
  function config(p: Partial<Config>) {
    flush();
    setCfg({ ...cfg, ...p });
  }
  const enabled = allModels.filter(([v]) => !cfg.disabled.includes(v));
  const routing = (text: string, manual = "auto") =>
    plan(text, manual, cfg.threshold, cfg.disabled);
  const next = routing(prompt, mode);
  const active = next.order[0];
  const targets = compare ? [active, second] : [active];
  async function execute() {
    if (!prompt.trim() || busy) return;
    if (compare && (active === second || cfg.disabled.includes(second)))
      return notice("Choose two different enabled models.");
    working(true);
    stop.current = false;
    update([]);
    changeSource("browser");
    stage("Preparing…");
    for (let i = 0; i < targets.length; i++) {
      if (stop.current) break;
      let value = { text: "", row: undefined as Row | undefined };
      const refresh = () => {
        const copy = { ...value };
        update((old) => [...old.slice(0, i), copy]);
      };
      refresh();
      try {
        const res = await run(
          prompt.trim(),
          i ? second : mode,
          limit,
          compare ? { ...cfg, fallback: false, cache: "Off" } : cfg,
          stage,
          (s) => {
            value.text += s;
            refresh();
          },
          (r) => {
            value.row = r;
            refresh();
            setRecords((old) => [r, ...old].slice(0, 1000));
            tick(Date.now());
          },
        );
        value.text = res.answer;
      } catch (e: any) {
        value.text =
          (value.text ? value.text + "\n" : "") +
          "Request stopped · " +
          e.message;
      }
      refresh();
    }
    working(false);
    stage("");
  }
  function copy(text: string) {
    navigator.clipboard
      .writeText(text)
      .then(() => notice("Copied"))
      .catch(() => notice("Select the text and copy manually."));
  }
  async function readTraces(file: File) {
    try {
      if (file.size > 3e6) throw Error();
      const data = JSON.parse(await file.text());
      if (
        !Array.isArray(data) ||
        !data.length ||
        !data.every(
          (x) =>
            typeof x.id === "string" &&
            lookup(x.model) &&
            lookup(x.requested) &&
            Object.keys(labels).includes(x.status) &&
            [x.time, x.input, x.output, x.ms].every(Number.isFinite) &&
            Array.isArray(x.attempts) &&
            x.attempts.every((v: string) => !!lookup(v)) &&
            typeof x.cache === "string" &&
            (!x.reason || typeof x.reason === "string"),
        )
      )
        throw Error();
      importRows(data.slice(0, 1000));
      changeSource("api");
      period("168");
      go(3);
    } catch {
      notice("Use a ModelRoute JSON trace export under 3 MB.");
    }
  }
  const curl =
    'curl http://127.0.0.1:8765/v1/chat/completions -H "Authorization: Bearer $MR_API_KEY" -H "Content-Type: application/json" -d ' +
    JSON.stringify({
      model: "auto",
      messages: [{ role: "user", content: "What is a gateway?" }],
      max_tokens: 48,
    }).replace(/^|$/g, "'");
  const route = routing(test);
  return (
    <div
      className={"layout " + (drawer ? "narrow " : "") + (side ? "opened" : "")}
    >
      {side && (
        <button
          className="cover"
          onClick={() => setSide(false)}
          aria-label="Close navigation"
        />
      )}
      <aside>
        <div className="brand">
          <img src="./symbol.svg" alt="" />
          <span>ModelRoute</span>
        </div>
        <div className="navlabel">Workspace</div>
        <nav>
          {tabs.map((name, i) => {
            const Icon = icons[i];
            return (
              <button
                key={name}
                title={name}
                onClick={() => go(i)}
                aria-current={tab === i ? "page" : undefined}
              >
                <Icon />
                <span>{name}</span>
                {i === 1 && busy && <LoaderCircle className="spin" />}
              </button>
            );
          })}
        </nav>
        <div className="foot">
          <div className="device">
            <Cpu />
            <div>
              <strong>Local inference</strong>
              <small>Runs on your device</small>
            </div>
          </div>
          <a href={repo} target="_blank" rel="noreferrer">
            <CodeXml />
            <span>GitHub repository</span>
            <ArrowUpRight />
          </a>
          <button onClick={() => showHelp(true)}>
            <CircleHelp />
            <span>How it works</span>
          </button>
        </div>
      </aside>
      <main>
        <header>
          <div className="flex">
            <button
              className="desktop"
              aria-label="Toggle sidebar"
              onClick={() => drawerSet(!drawer)}
            >
              <PanelLeft />
            </button>
            <button
              className="mobile"
              aria-label="Menu"
              onClick={() => setSide(true)}
            >
              <Menu />
            </button>
            <span className="crumb">ModelRoute</span>
            <span className="slash">/</span>
            <b>{tabs[tab]}</b>
          </div>
          <div className="flex">
            <span className="online">
              <i />
              {busy ? "Running" : "Browser ready"}
            </span>
            <button
              className="round"
              onClick={() => showHelp(true)}
              aria-label="Help"
            >
              <CircleHelp />
            </button>
          </div>
        </header>
        <div className="content" key={tab}>
          <div className="heading between wrap">
            <div>
              <h1>
                {
                  [
                    "Gateway overview",
                    "Playground",
                    "Routing policies",
                    "Request traces",
                    "Local API",
                  ][tab]
                }
              </h1>
              <p>
                {
                  [
                    "Explore request volume, performance and model usage.",
                    "Run a prompt locally or compare two models.",
                    "Control how this browser selects and retries models.",
                    "Inspect individual requests, cache hits and failovers.",
                    "Connect your apps to the Python gateway on your computer.",
                  ][tab]
                }
              </p>
            </div>
            {tab !== 1 && (
              <button className="primary" onClick={() => go(1)}>
                <Play size={15} fill="currentColor" />
                Open playground
              </button>
            )}
          </div>
          {(tab === 0 || tab === 3) && (
            <>
              <div className="toolbar between wrap">
                <div className="segment source">
                  {[
                    ["sample", "Sample data"],
                    ["browser", "My requests"],
                    ...(imported ? [["api", "API import"]] : []),
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => changeSource(id)}
                      aria-pressed={source === id}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="filters flex wrap">
                  <Select
                    label="Time range"
                    icon={<CalendarDays />}
                    value={hours}
                    options={[
                      ["1", "Last hour"],
                      ["6", "Last 6 hours"],
                      ["24", "Last 24 hours"],
                      ["168", "Last 7 days"],
                    ]}
                    onChange={period}
                  />
                  <Select
                    label="Model filter"
                    icon={<Boxes />}
                    value={model}
                    options={[["all", "All models"], ...allModels]}
                    onChange={filter}
                  />
                  <Select
                    label="Outcome filter"
                    value={state}
                    icon={<SlidersHorizontal />}
                    options={[
                      ["all", "All outcomes"],
                      ...Object.entries(labels),
                    ]}
                    onChange={outcome}
                  />
                  {(hours !== "24" || model !== "all" || state !== "all") && (
                    <button
                      className="round"
                      onClick={reset}
                      aria-label="Reset filters"
                    >
                      <RotateCcw />
                    </button>
                  )}
                </div>
              </div>
              {tab === 0 && (
                <Metrics
                  rows={rows}
                  now={now}
                  hours={+hours}
                  model={model}
                  filter={filter}
                />
              )}
              <Table
                key={[source, state, hours, model].join()}
                rows={rows}
                open={inspect}
                full={tab === 3}
                show={() => go(3)}
              />
              <div className="between wrap note">
                <span>
                  {demo
                    ? "Simulated traffic for exploration. Run a prompt to see real measurements."
                    : source === "api"
                      ? "Imported snapshot · kept in memory"
                      : "Local history · request metadata only"}
                </span>
                {source === "browser" && records.length > 0 && (
                  <button
                    onClick={() => {
                      if (confirm("Clear all local request metadata?"))
                        setRecords([]);
                    }}
                  >
                    <Trash2 />
                    Clear history
                  </button>
                )}
              </div>
            </>
          )}
          {tab === 1 && (
            <>
              <div className="split">
                <div className="card pad">
                  <div className="between">
                    <h2>New request</h2>
                    <div className="flex">
                      Compare{" "}
                      <Switch
                        on={compare}
                        label="Compare models"
                        toggle={() => {
                          if (busy) return;
                          if (!compare)
                            choose(
                              enabled.find(([id]) => id !== active)?.[0] ||
                                active,
                            );
                          pair(!compare);
                        }}
                      />
                    </div>
                  </div>
                  <fieldset disabled={busy}>
                    <div className="inputs">
                      <label>
                        Model
                        <Select
                          label="Model"
                          options={[["auto", "Auto route"], ...enabled]}
                          value={mode}
                          onChange={select}
                        />
                      </label>
                      {compare && (
                        <label>
                          Opponent
                          <Select
                            label="Second model"
                            options={enabled}
                            value={second}
                            onChange={choose}
                          />
                        </label>
                      )}
                    </div>
                    <div className="between">
                      <label htmlFor="prompt">Prompt</label>
                      <small>{prompt.length} / 2500</small>
                    </div>
                    <textarea
                      id="prompt"
                      maxLength={2500}
                      rows={6}
                      value={prompt}
                      onChange={(e) => write(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter")
                          execute();
                      }}
                    />
                    <div className="flex wrap chips">
                      {prompts.map((p, i) => (
                        <button key={p} onClick={() => write(p)}>
                          {["Creative", "Analysis", "Code"][i]}
                        </button>
                      ))}
                      <button
                        onClick={() => {
                          if (prompt.trim()) {
                            version(
                              [
                                prompt,
                                ...versions.filter((v) => v !== prompt),
                              ].slice(0, 10),
                            );
                            notice("Saved on this device");
                          }
                        }}
                      >
                        <Save />
                        Save version
                      </button>
                    </div>
                    {versions.length > 0 && (
                      <div className="flex">
                        <Select
                          label="Saved versions"
                          value=""
                          options={[
                            ["", "Load a saved version"],
                            ...versions.map((v, i) => [
                              String(i),
                              "v" +
                                (versions.length - i) +
                                " · " +
                                v.slice(0, 28),
                            ]),
                          ]}
                          onChange={(s) => {
                            if (s) write(versions[+s]);
                          }}
                        />
                        <button
                          aria-label="Clear saved prompts"
                          onClick={() => {
                            if (confirm("Clear saved prompt versions?"))
                              version([]);
                          }}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    )}
                    <div className="between">
                      <label htmlFor="limit">Max new tokens</label>
                      <b>{limit}</b>
                    </div>
                    <input
                      type="range"
                      id="limit"
                      min="8"
                      max="160"
                      step="8"
                      value={limit}
                      onChange={(e) => setLimit(+e.target.value)}
                    />
                  </fieldset>
                  <p className="note">
                    First run downloads{" "}
                    {targets.map((t) => lookup(t).size).join(" + ")} from
                    Hugging Face.{" "}
                    {compare
                      ? "Sequential runs without caching or fallback."
                      : cfg.fallback
                        ? "Retries may download another model."
                        : ""}{" "}
                    No API fees.
                  </p>
                  {busy ? (
                    <button
                      className="primary wide"
                      onClick={() => {
                        stop.current = true;
                        cancel();
                      }}
                    >
                      <Square />
                      Stop generation
                    </button>
                  ) : (
                    <button
                      className="primary wide"
                      disabled={!prompt.trim()}
                      onClick={execute}
                    >
                      <Play fill="currentColor" />
                      {compare ? "Run comparison" : "Run prompt"}
                    </button>
                  )}
                </div>
                <div className="column">
                  <div className="card routecard">
                    <div className="between">
                      <h2>Route preview</h2>
                      <Workflow />
                    </div>
                    <Flow order={next.order} active={busy} />
                    <p>
                      {next.reason} · {lookup(active).name}
                    </p>
                  </div>
                  <div className="card pad">
                    <div className="between">
                      <h2>Output</h2>
                      {busy && <LoaderCircle className="spin" />}
                    </div>
                    <p role="status">{status}</p>
                    {!answers.length && (
                      <div className="empty">
                        <Sparkles />
                        <p>Generated responses will appear here.</p>
                      </div>
                    )}
                    {answers.map((a, i) => (
                      <div key={i} className="answer">
                        <div className="between">
                          <Model id={a.row?.model || targets[i] || active} />
                          <button
                            aria-label="Copy response"
                            onClick={() => copy(a.text)}
                          >
                            <Copy />
                          </button>
                        </div>
                        <pre>{a.text}</pre>
                        {a.row && (
                          <button
                            className="link"
                            onClick={() => inspect(a.row!)}
                          >
                            {duration(a.row.ms)} · {a.row.output} tokens ·{" "}
                            {labels[a.row.status]} <ArrowUpRight />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
          {tab === 2 && (
            <div className="split">
              <div className="column">
                <div className="card routecard">
                  <h2>Routing simulator</h2>
                  <Flow order={route.order} active />
                  <input
                    aria-label="Simulate a prompt"
                    value={test}
                    onChange={(e) => setTest(e.target.value)}
                  />
                  <p>
                    {route.reason} · {lookup(route.order[0]).name}
                  </p>
                </div>
                <div className="card pad">
                  <h2>Model pool</h2>
                  {models.map((m, i) => (
                    <div className="setting" key={m.id}>
                      <div>
                        <Model id={m.id} />
                        <p>
                          {m.role} · {m.size} · INT8
                        </p>
                      </div>
                      <Switch
                        label={m.name}
                        on={!cfg.disabled.includes(m.id)}
                        toggle={() => {
                          if (enabled.length === 1 && enabled[0][0] === m.id)
                            return notice("Keep at least one model enabled.");
                          config({
                            disabled: cfg.disabled.includes(m.id)
                              ? cfg.disabled.filter((x) => x !== m.id)
                              : [...cfg.disabled, m.id],
                          });
                          select("auto");
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className="card pad settings">
                <div className="between">
                  <h2>Browser policy</h2>
                  <button className="link" onClick={() => config(defaults)}>
                    <RotateCcw />
                    Reset
                  </button>
                </div>
                <div className="setting">
                  <div>
                    <b>Automatic fallback</b>
                    <p>
                      Retry on another model before the first streamed token.
                    </p>
                  </div>
                  <Switch
                    label="Automatic fallback"
                    on={cfg.fallback}
                    toggle={() => config({ fallback: !cfg.fallback })}
                  />
                </div>
                <div className="setting wrap">
                  <div>
                    <b>Response cache</b>
                    <p>
                      Semantic matching loads MiniLM (~23 MB) and can return
                      answers to similar prompts. Avoid sensitive data.
                    </p>
                  </div>
                  <Select
                    label="Response cache"
                    options={["Exact", "Semantic", "Off"].map((k) => [k, k])}
                    value={cfg.cache}
                    onChange={(s) => config({ cache: s })}
                  />
                </div>
                {(
                  [
                    [
                      "threshold",
                      "Long prompt threshold",
                      60,
                      500,
                      10,
                      "chars",
                    ],
                    ["ttl", "Cache lifetime", 1, 60, 1, "min"],
                    ["rpm", "Request limit", 2, 60, 1, "/ min"],
                    ["rate", "Reference price", 0, 10, 0.1, "USD / 1M tokens"],
                  ] as const
                ).map(([key, label, min, max, step, suffix]) => (
                  <div className="range" key={key}>
                    <div className="between">
                      <b>{label}</b>
                      <span>
                        {cfg[key]} {suffix}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={label}
                      min={min}
                      max={max}
                      step={step}
                      value={cfg[key]}
                      onChange={(e) => config({ [key]: +e.target.value })}
                    />
                  </div>
                ))}
                <p className="note">
                  Changes save on this device and invalidate cached answers.
                  Reference prices are hypothetical. Local inference costs ₹0 in
                  API fees.
                </p>
                <button
                  className="soft"
                  onClick={() => {
                    flush();
                    notice("Response cache cleared");
                  }}
                >
                  <Trash2 />
                  Clear cache
                </button>
              </div>
            </div>
          )}
          {tab === 4 && (
            <div className="split">
              <div className="card pad guide">
                <h2>Run the gateway</h2>
                <p>
                  GitHub Pages runs the browser workspace. For a local HTTP
                  endpoint, download the repository and start FastAPI on your
                  own machine.
                </p>
                <a
                  href={repo}
                  target="_blank"
                  rel="noreferrer"
                  className="link"
                >
                  Repository & instructions <ArrowUpRight />
                </a>
                <h3>1. Start locally</h3>
                <p>
                  From the repository with Python 3.12 and Node 22+ installed:
                </p>
                <pre>
                  npm ci --ignore-scripts{"\n"}python -m pip install -r
                  requirements.txt{"\n"}python -m uvicorn gateway.app:app --port
                  8765
                </pre>
                <h3>2. Send a chat request</h3>
                <p>
                  Set MR_API_KEY in your shell to the temporary key printed at
                  startup. Example for Bash:
                </p>
                <pre>{curl}</pre>
                <button className="soft" onClick={() => copy(curl)}>
                  <Copy />
                  Copy request
                </button>
              </div>
              <div className="column">
                <div className="card pad guide">
                  <h2>Endpoints</h2>
                  {[
                    "POST /v1/chat/completions",
                    "GET /v1/models",
                    "GET /v1/traces",
                    "GET /metrics",
                    "GET /health",
                  ].map((x) => (
                    <pre key={x}>{x}</pre>
                  ))}
                </div>
                <div className="card pad guide">
                  <h2>Inspect gateway traces</h2>
                  <p>
                    Save a JSON snapshot from the authenticated traces endpoint.
                    Imported records are visible only in this tab.
                  </p>
                  <pre>
                    curl -H "Authorization: Bearer $MR_API_KEY"
                    http://127.0.0.1:8765/v1/traces -o traces.json
                  </pre>
                  <label className="soft">
                    <FileJson />
                    Import traces
                    <input
                      hidden
                      type="file"
                      accept=".json"
                      onChange={(e) => {
                        if (e.target.files?.[0]) readTraces(e.target.files[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
      <dialog
        ref={overlay}
        onCancel={close}
        onClick={(e) => {
          if (e.target === overlay.current) close();
        }}
      >
        <div className="inside">
          <div className="between">
            <h2>{help ? "About ModelRoute" : "Request details"}</h2>
            <button className="round" aria-label="Close" onClick={close}>
              <X />
            </button>
          </div>
          {detail && (
            <>
              <div className="between">
                <code>{detail.id}</code>
                <Badge status={detail.status} />
              </div>
              <h3>Execution path</h3>
              <div className="flex wrap">
                {detail.attempts.length
                  ? detail.attempts.map((k) => <Model key={k} id={k} />)
                  : "Cache lookup"}
              </div>
              <p>{detail.reason || "Simulated or imported request"}</p>
              {Object.entries({
                Time: new Date(detail.time).toLocaleString(),
                Requested: lookup(detail.requested).name,
                "Served by": lookup(detail.model).name,
                Duration: duration(detail.ms),
                "Input tokens": detail.input,
                "Output tokens": detail.output,
                Cache: detail.cache,
                "Reference value (USD)": (
                  ((detail.input + detail.output) * cfg.rate) /
                  1e6
                ).toFixed(6),
              }).map(([key, v]) => (
                <div className="setting" key={key}>
                  <span>{key}</span>
                  <b>{v}</b>
                </div>
              ))}
              <p className="note">
                Reference value is an estimate using your configured price. No
                charges are incurred.
              </p>
            </>
          )}
          {help && (
            <div className="guide">
              <h3>Explore sample traffic</h3>
              <p>
                All overview data starts as a simulated week. Click a model on
                the chart or open a request for its trace.
              </p>
              <h3>Try real inference</h3>
              <p>
                Open Playground and run a prompt. The worker downloads model
                weights from Hugging Face, then generates locally on your CPU.
                These small models can be inaccurate. First runs include
                download time.
              </p>
              <h3>Privacy</h3>
              <p>
                Browser prompts stay on this device. Responses and cache live in
                memory. Trace metadata and explicitly saved prompts persist in
                this browser until cleared. Use API setup for the separate local
                server.
              </p>
            </div>
          )}
        </div>
      </dialog>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
