import models from "../public/catalog.json";
import { plan, similarity } from "./router.mjs";
export { models, plan };
export type Row = {
  id: string;
  time: number;
  model: string;
  status: string;
  ms: number;
  input: number;
  output: number;
  requested: string;
  cache: string;
  attempts: string[];
  reason?: string;
};
export const defaults = {
  threshold: 160,
  disabled: [] as string[],
  cache: "Exact",
  fallback: true,
  rpm: 12,
  rate: 0.5,
  ttl: 10,
};
export type Config = typeof defaults;
export const lookup = (k: string) => models.find((m) => m.id === k)!;
export const statuses = ["ok", "cached", "fallback", "error"];
export const labels: Record<string, string> = {
  ok: "Success",
  cached: "Cached",
  fallback: "Fallback",
  error: "Failed",
};
export const number = (n: number) => n.toLocaleString("en-US");
export const short = (n: number) =>
  n >= 1000000
    ? (n / 1e6).toFixed(2) + "M"
    : n >= 1000
      ? (n / 1000).toFixed(1) + "k"
      : String(n);
export const duration = (n: number) =>
  n >= 1000 ? (n / 1000).toFixed(2) + "s" : Math.round(n) + "ms";
export function samples(now: number) {
  let seed = 421;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows: Row[] = [];
  for (let i = 0; i < 22000; i++) {
    const offset = r() * 168;
    const wave =
      0.57 +
      0.17 * Math.cos(offset * 0.89) +
      0.15 * Math.sin(offset * 2.2) +
      0.08 * Math.sin(offset * 4.7);
    if (r() > wave) continue;
    const time = Math.floor(now - offset * 3600000),
      w = r() + Math.sin(offset * 0.62) * 0.08;
    const model = w < 0.5 ? "swift" : w < 0.81 ? "core" : "code",
      n = r(),
      status =
        n < 0.016
          ? "error"
          : n < 0.075
            ? "fallback"
            : n < 0.305
              ? "cached"
              : "ok";
    const requested =
      status === "fallback" ? (model === "swift" ? "core" : "swift") : model;
    rows.push({
      time,
      model,
      requested,
      status,
      id: "sim_" + i.toString(16).padStart(6, "0"),
      ms: Math.round(
        status === "cached"
          ? 8 + r() * 45
          : (model === "swift" ? 410 : model === "core" ? 805 : 1260) *
              (0.5 + r() * 1.45),
      ),
      input: Math.ceil(r() * 340),
      output: status === "error" ? 0 : Math.ceil(r() * 160),
      cache: status === "cached" ? (r() > 0.32 ? "exact" : "semantic") : "miss",
      attempts:
        status === "cached"
          ? []
          : status === "fallback"
            ? [requested, model]
            : [model],
    });
  }
  return rows.sort((a, b) => b.time - a.time);
}
let worker: Worker | undefined, abort: (() => void) | undefined;
export function cancel() {
  abort?.();
}
function infer(
  task: object,
  progress: (n: number) => void,
  delta: (s: string) => void,
) {
  return new Promise<any>((res, rej) => {
    const stop = (s: string) => {
      clearTimeout(timer);
      worker?.terminate();
      worker = undefined;
      abort = undefined;
      rej(new Error(s));
    };
    const timer = setTimeout(
      () => stop("Timed out loading or running the model."),
      300000,
    );
    abort = () => stop("Cancelled");
    worker ??= new Worker(new URL("worker.mjs", document.baseURI), {
      type: "module",
    });
    worker.onerror = () => stop("Model worker unavailable");
    worker.onmessage = ({ data: m }) => {
      if (m.progress != null) progress(m.progress);
      if (m.delta) delta(m.delta);
      if (m.error) stop(m.error);
      if (m.done) {
        clearTimeout(timer);
        abort = undefined;
        res(m.done);
      }
    };
    worker.postMessage(task);
  });
}
const cache = new Map<
  string,
  { time: number; res: any; v?: number[]; group: string }
>();
export const flush = () => cache.clear();
let requests: number[] = [];
export async function run(
  text: string,
  mode: string,
  limit: number,
  cfg: Config,
  update: (s: string) => void,
  delta: (s: string) => void,
  log: (r: Row) => void,
) {
  const start = Date.now();
  requests = requests.filter((t) => t > start - 60000);
  if (requests.length >= cfg.rpm)
    throw Error(
      "Rate limit reached. Wait a minute or adjust the routing policy.",
    );
  requests.push(start);
  const route = plan(text, mode, cfg.threshold, cfg.disabled as never[]),
    first = route.order[0];
  if (!first) throw Error("Enable a model in Routing.");
  const attempts: string[] = [];
  let model = first,
    cacheType = "miss",
    status = "error",
    res: any,
    v: number[] | undefined,
    partial = false;
  const group = JSON.stringify([first, limit]),
    key = group + text;
  try {
    for (const [k, item] of cache)
      if (start - item.time > cfg.ttl * 60000) cache.delete(k);
    let hit = cfg.cache === "Off" ? undefined : cache.get(key);
    if (hit) cacheType = "exact";
    if (
      !hit &&
      cfg.cache === "Semantic" &&
      model !== "code" &&
      !/\d/.test(text)
    ) {
      update("Embedding prompt…");
      try {
        v = (
          await infer(
            { embed: text },
            (n) => update("MiniLM · " + n + "%"),
            () => {},
          )
        ).vector;
        let best = 0.965;
        for (const item of cache.values())
          if (item.v && item.group === group) {
            const score = similarity(v, item.v);
            if (score > best) {
              best = score;
              hit = item;
              cacheType = "semantic";
            }
          }
      } catch (e: any) {
        if (e.message === "Cancelled") throw e;
      }
    }
    if (hit) {
      status = "cached";
      res = hit.res;
      delta(res.answer);
      return res;
    }
    for (const k of cfg.fallback ? route.order : [first]) {
      model = k;
      attempts.push(k);
      update("Loading " + lookup(k).name + "…");
      try {
        res = await infer(
          {
            repo: lookup(k).repo,
            limit,
            messages: [{ role: "user", content: text }],
          },
          (n) => update(lookup(k).name + " · " + n + "%"),
          (s) => {
            partial = true;
            update("Generating · " + lookup(k).name);
            delta(s);
          },
        );
        status = k === route.preferred ? "ok" : "fallback";
        if (cfg.cache !== "Off" && k === first) {
          if (cache.size >= 100) cache.delete(cache.keys().next().value!);
          cache.set(key, { res, time: Date.now(), group, v });
        }
        return res;
      } catch (e: any) {
        if (
          e.message === "Cancelled" ||
          partial ||
          !cfg.fallback ||
          k === route.order.at(-1)
        )
          throw e;
      }
    }
  } finally {
    log({
      model,
      requested: route.preferred,
      attempts,
      id: "req_" + crypto.randomUUID().slice(0, 8),
      ms: Date.now() - start,
      time: Date.now(),
      input: res?.input || 0,
      output: res?.output || 0,
      status,
      cache: cacheType,
      reason: route.reason,
    });
  }
}
