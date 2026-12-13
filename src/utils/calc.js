// The Sale Entry calculator's arithmetic: + - * / ( ) and % (a number
// followed by % is that many hundredths: 200*18% = 36). Read with a small
// parser, never eval, so whatever is typed can only ever be arithmetic.
// Returns a number, or null when the text is not a complete sum.

export function calcEvaluate(text) {
  const src = String(text || '').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/,/g, '').replace(/\s+/g, '');
  if (!src || src.length > 200) return null;
  let i = 0;
  const peek = () => src[i];
  const number = () => {
    const m = /^\d*\.?\d+|^\d+\.?/.exec(src.slice(i));
    if (!m) return null;
    i += m[0].length;
    let v = Number(m[0]);
    while (peek() === '%') { i += 1; v /= 100; }
    return v;
  };
  // factor: number | ( expr ) | -factor | +factor
  const factor = (depth) => {
    if (depth > 50) return null;
    const c = peek();
    if (c === '-' || c === '+') { i += 1; const v = factor(depth + 1); return v == null ? null : (c === '-' ? -v : v); }
    if (c === '(') {
      i += 1;
      let v = expr(depth + 1);
      if (v == null || peek() !== ')') return null;
      i += 1;
      while (peek() === '%') { i += 1; v /= 100; }
      return v;
    }
    return number();
  };
  const term = (depth) => {
    let v = factor(depth);
    while (v != null && (peek() === '*' || peek() === '/')) {
      const op = src[i]; i += 1;
      const r = factor(depth);
      if (r == null) return null;
      v = op === '*' ? v * r : (r === 0 ? null : v / r);
    }
    return v;
  };
  const expr = (depth) => {
    let v = term(depth);
    while (v != null && (peek() === '+' || peek() === '-')) {
      const op = src[i]; i += 1;
      const r = term(depth);
      if (r == null) return null;
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const v = expr(0);
  if (v == null || i !== src.length || !Number.isFinite(v)) return null;
  return Math.round(v * 1e8) / 1e8;
}

// How a result is shown: up to 2 decimals for money-sized numbers, more when
// the number is small, no trailing zeros.
export function calcShow(v) {
  if (v == null) return '';
  const abs = Math.abs(v);
  const digits = abs !== 0 && abs < 0.01 ? 6 : 2;
  return String(Number(v.toFixed(digits)));
}
