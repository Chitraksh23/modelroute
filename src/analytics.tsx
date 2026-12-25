import React, { useState } from "react";
import {
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  ChevronsRight,
  Search,
  Activity,
  Clock3,
  Layers3,
  DatabaseZap,
  Check,
  ArrowUpRight,
} from "lucide-react";
import {
  type Row,
  lookup,
  models,
  duration,
  short,
  number,
  labels,
} from "./data";
import { percentile } from "./router.mjs";
export function Model({ id }: { id: string }) {
  const m = lookup(id);
  return (
    <span className="model">
      <i style={{ background: m.color }} />
      {m.name}
    </span>
  );
}
export function Badge({ status }: { status: string }) {
  return (
    <span className={"badge " + status}>
      <i />
      {labels[status]}
    </span>
  );
}
function line(values: number[], w: number, h: number, max: number) {
  const dx = w / Math.max(1, values.length - 1);
  return values
    .map((n, i) => {
      const y = h - (h * n) / max;
      if (!i) return "M0 " + y;
      const prev = h - (h * values[i - 1]) / max;
      return (
        "C" + [(i - 0.58) * dx, prev, (i - 0.42) * dx, y, i * dx, y].join(" ")
      );
    })
    .join(" ");
}
const timeLabel = (t: number, long: boolean) =>
  new Date(t).toLocaleString(
    "en-GB",
    long
      ? { day: "numeric", month: "short" }
      : { hour: "2-digit", minute: "2-digit", hour12: false },
  );
export function Metrics({
  rows,
  now,
  hours,
  model,
  filter,
}: {
  rows: Row[];
  now: number;
  hours: number;
  model: string;
  filter: (id: string) => void;
}) {
  const [hover, setHover] = useState(-1),
    [metric, setMetric] = useState("Requests"),
    [highlight, hi] = useState("");
  const count = hours === 168 ? 28 : 24;
  const step = (hours * 3600000) / count;
  const groups: Row[][] = Array.from({ length: count }, () => []);
  rows.forEach((r) =>
    groups[
      Math.min(
        count - 1,
        Math.max(0, count - 1 - Math.floor((now - r.time) / step)),
      )
    ].push(r),
  );
  const pct = (n: number, total: number) =>
    total ? ((100 * n) / total).toFixed(1) + "%" : "—";
  const stats = [
    {
      title: "Total requests",
      icon: Activity,
      fn: (g: Row[]) => g.length,
      format: (n: number) => number(n),
      color: "#108578",
    },
    {
      title: "P95 latency",
      icon: Clock3,
      fn: (g: Row[]) => percentile(g.map((r) => r.ms)),
      format: duration,
      color: "#8172e6",
    },
    {
      title: "Cache hit rate",
      icon: DatabaseZap,
      fn: (g: Row[]) =>
        (g.filter((x) => x.status === "cached").length / (g.length || 1)) * 100,
      format: (n: number) => n.toFixed(1) + "%",
      color: "#ce7d26",
    },
    {
      title: "Total tokens",
      icon: Layers3,
      fn: (g: Row[]) => g.reduce((n, r) => n + r.input + r.output, 0),
      format: short,
      color: "#3281cc",
    },
  ];
  const value = (g: Row[]) =>
    metric === "Requests"
      ? g.length
      : metric === "Tokens"
        ? stats[3].fn(g)
        : stats[1].fn(g);
  const series = models
    .filter((m) => model === "all" || m.id === model)
    .map((m) => ({
      ...m,
      values: groups.map((g) => value(g.filter((r) => r.model === m.id))),
      n: rows.filter((r) => r.model === m.id).length,
    }));
  const peak = Math.max(1, ...series.flatMap((s) => s.values)),
    max = Math.ceil(peak / 4) * 4;
  const val = (n: number) => (metric === "P95" ? duration(n) : short(n));
  const time = (i: number) => now - (count - 1 - i) * step;
  let offset = 0;
  return (
    <>
      <div className="metrics">
        {stats.map(({ title, icon: Icon, fn, format, color }, j) => {
          const vals = groups.map(fn),
            d = line(vals, 100, 36, Math.max(1, ...vals));
          return (
            <div className="card kpi" key={title}>
              <div className="flex caption">
                <Icon size={16} color={color} />
                {title}
              </div>
              <div className="between">
                <strong title={String(fn(rows))}>
                  {rows.length ? format(fn(rows)) : "—"}
                </strong>
                <svg viewBox="0 0 100 40" aria-hidden="true">
                  <defs>
                    <linearGradient id={"s" + j} x1="0" y1="0" x2="0" y2="1">
                      <stop stopColor={color} stopOpacity=".22" />
                      <stop offset="1" stopColor={color} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={d + " L100 40H0Z"} fill={"url(#s" + j + ")"} />
                  <path d={d} fill="none" stroke={color} strokeWidth="1.9" />
                </svg>
              </div>
            </div>
          );
        })}
      </div>
      <div className="charts">
        <div className="card chart">
          <div className="between wrap">
            <h2>Gateway traffic</h2>
            <div className="segment">
              {["Requests", "Tokens", "P95"].map((x) => (
                <button
                  key={x}
                  aria-pressed={metric === x}
                  onClick={() => setMetric(x)}
                >
                  {x}
                </button>
              ))}
            </div>
          </div>
          <div className="legends">
            {series.map((s) => (
              <button
                key={s.id}
                onMouseEnter={() => hi(s.id)}
                onMouseLeave={() => hi("")}
                onClick={() => filter(model === s.id ? "all" : s.id)}
              >
                <Model id={s.id} />
              </button>
            ))}
          </div>
          <div
            className="plot"
            role="img"
            aria-label={metric + " by model"}
            onPointerLeave={() => setHover(-1)}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              setHover(
                Math.max(
                  0,
                  Math.min(
                    count - 1,
                    Math.round(
                      ((e.clientX - box.left) / box.width) * (count - 1),
                    ),
                  ),
                ),
              );
            }}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="gridline" style={{ top: i * 25 + "%" }}>
                <span>{val((max * (4 - i)) / 4)}</span>
              </div>
            ))}
            <svg viewBox="0 0 700 200" preserveAspectRatio="none">
              {series.map((s) => {
                const d = line(s.values, 700, 200, max);
                return (
                  <g
                    key={s.id + metric}
                    opacity={!highlight || highlight === s.id ? 1 : 0.17}
                  >
                    <defs>
                      <linearGradient id={s.id} x1="0" y1="0" x2="0" y2="1">
                        <stop stopColor={s.color} stopOpacity=".24" />
                        <stop
                          offset="1"
                          stopColor={s.color}
                          stopOpacity=".015"
                        />
                      </linearGradient>
                    </defs>
                    <path d={d + " L700 200H0Z"} fill={"url(#" + s.id + ")"} />
                    <path
                      className="stroke"
                      d={d}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.3"
                      vectorEffect="non-scaling-stroke"
                      pathLength={1}
                    />
                  </g>
                );
              })}
            </svg>
            {[0, 0.25, 0.5, 0.75, 1].map((x) => (
              <span key={x} className="axis" style={{ left: x * 100 + "%" }}>
                {timeLabel(time(Math.round(x * (count - 1))), hours > 24)}
              </span>
            ))}
            {hover >= 0 && (
              <div
                className="hair"
                style={{ left: (hover / (count - 1)) * 100 + "%" }}
              >
                <div className={"tip " + (hover > count / 2 ? "flip" : "")}>
                  <small>{new Date(time(hover)).toLocaleString()}</small>
                  {series.map((s) => (
                    <div key={s.id} className="between">
                      <Model id={s.id} />
                      <b>{val(s.values[hover])}</b>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {!rows.length && (
              <span className="emptyPlot">No requests in this view</span>
            )}
          </div>
        </div>
        <div className="card mix">
          <div className="between">
            <h2>Model distribution</h2>
            <span className="tiny">{series.length} models</span>
          </div>
          <div className="ring">
            <svg viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r="51"
                stroke="#eaf0ee"
                strokeWidth="12"
                fill="none"
              />
              {series.map((s) => {
                const portion = (s.n / (rows.length || 1)) * 100,
                  start = offset;
                offset += portion;
                return (
                  <circle
                    key={s.id}
                    cx="60"
                    cy="60"
                    r="51"
                    fill="none"
                    pathLength="100"
                    stroke={s.color}
                    strokeWidth={highlight === s.id ? 15 : 12}
                    strokeDasharray={
                      Math.max(0, portion - (portion === 100 ? 0 : 1)) + " 100"
                    }
                    strokeDashoffset={-start}
                    onMouseEnter={() => hi(s.id)}
                    onMouseLeave={() => hi("")}
                    onClick={() => filter(model === s.id ? "all" : s.id)}
                  />
                );
              })}
            </svg>
            <div>
              <strong>
                {short(
                  series.find((s) => s.id === highlight)?.n ?? rows.length,
                )}
              </strong>
              <small>Requests</small>
            </div>
          </div>
          {series.map((s) => (
            <button
              className="share between"
              key={s.id}
              onClick={() => filter(model === s.id ? "all" : s.id)}
              onMouseEnter={() => hi(s.id)}
              onMouseLeave={() => hi("")}
            >
              <Model id={s.id} />
              <b>{pct(s.n, rows.length)}</b>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
export function Table({
  rows,
  open,
  full,
  show,
}: {
  rows: Row[];
  open: (r: Row) => void;
  full: boolean;
  show: () => void;
}) {
  const [query, setQ] = useState(""),
    [page, setPage] = useState(0),
    [sort, setSort] = useState<"time" | "ms" | "output">("time"),
    [dir, setDir] = useState(-1);
  const list = rows
    .filter((r) =>
      (r.id + lookup(r.model).name + labels[r.status])
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((a, b) => dir * (a[sort] - b[sort]));
  const limit = full ? 12 : 5,
    pages = Math.max(1, Math.ceil(list.length / limit)),
    current = Math.min(page, pages - 1);
  function order(k: typeof sort) {
    setDir(sort === k ? -dir : -1);
    setSort(k);
    setPage(0);
  }
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(list, null, 2)], { type: "application/json" }),
    );
    a.download = "modelroute-traces.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  return (
    <div className="card table">
      <div className="between wrap tablehead">
        <h2>{full ? "Request log" : "Recent requests"}</h2>
        {full ? (
          <div className="flex wrap">
            <label className="search">
              <Search size={16} />
              <input
                value={query}
                placeholder="Search ID, model, status"
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <button className="soft" onClick={download}>
              <ArrowDownToLine /> Export
            </button>
          </div>
        ) : (
          <button className="link" onClick={show}>
            View all <ChevronsRight />
          </button>
        )}
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Request ID</th>
              <th>Model</th>
              <th>Status</th>
              <th>
                <button onClick={() => order("ms")}>
                  Latency <ArrowUpDown />
                </button>
              </th>
              <th>
                <button onClick={() => order("output")}>
                  Tokens out <ArrowUpDown />
                </button>
              </th>
              <th>
                <button onClick={() => order("time")}>
                  Time <ArrowUpDown />
                </button>
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.slice(current * limit, current * limit + limit).map((r) => (
              <tr key={r.id} onClick={() => open(r)}>
                <td>
                  <button className="mono">{r.id}</button>
                </td>
                <td>
                  <Model id={r.model} />
                </td>
                <td>
                  <Badge status={r.status} />
                </td>
                <td>{duration(r.ms)}</td>
                <td>{r.output}</td>
                <td>
                  {new Date(r.time).toLocaleString("en-GB", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td>
                  <ArrowUpRight size={15} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && (
        <p className="empty">
          No matching requests. Try another filter or run a prompt.
        </p>
      )}
      {full && (
        <div className="between pager">
          <span>{number(list.length)} requests</span>
          <div className="flex">
            <button
              aria-label="Previous page"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft />
            </button>
            {current + 1} / {pages}
            <button
              aria-label="Next page"
              disabled={current + 1 >= pages}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
