export function plan(
  text,
  mode = "auto",
  threshold = 160,
  disabled = /** @type {string[]} */ ([]),
) {
  const coding =
    /\b(sql|code|debug|python|javascript|typescript|regex|function|html|css|implement|refactor|java|rust|bash|algorithm)\b|[{}]|=>/i.test(
      text,
    );
  const long =
    text.trim().length >= threshold ||
    /\b(analy[sz]e|compare|detailed|summari[sz]e|reason|step by step|evaluate)\b/i.test(
      text,
    );
  const preferred =
    mode !== "auto" ? mode : coding ? "code" : long ? "core" : "swift";
  const order = [...new Set([preferred, "core", "swift", "code"])].filter(
    (k) => !disabled.includes(k),
  );
  return {
    preferred,
    order,
    reason:
      mode !== "auto"
        ? "Manual model selection"
        : coding
          ? "Programming keywords detected"
          : long
            ? "Complex or long prompt"
            : "Short, general-purpose prompt",
  };
}
export function similarity(a, b) {
  return a.reduce((n, v, i) => n + v * b[i], 0);
}
export function percentile(values, p = 0.95) {
  return (
    [...values].sort((a, b) => a - b)[
      Math.max(0, Math.ceil(values.length * p) - 1)
    ] || 0
  );
}
