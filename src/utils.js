const nf = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfInput = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const fmt = (n) => nf.format(round2(Math.abs(n)));
export const fmtInput = (n) => nfInput.format(round2(Math.abs(n)));
export const trimNum = (n) => String(round2(n));

export function sameSet(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

/** 只保留入职日期落在 [start, end] 内的明细行（闭区间，ISO 字符串可直接比较） */
export function rowsInRange(g, range) {
  const [start, end] = range;
  return g.rows.filter((r) => r.date >= start && r.date <= end);
}

export function visibleGroups(groups, selected, range) {
  const sel = new Set(selected);
  return groups
    .filter((g) => sel.has(g.id))
    .map((g) => ({ g, rows: rowsInRange(g, range) }))
    .filter((item) => item.rows.length > 0);
}

export function calcGroup(g, rows) {
  const amounts = rows.map((r) => (r.gp * r.rate) / 100);
  const total = amounts.reduce((a, b) => a + b, 0);
  const usd = (total * g.split) / 100;
  const rmb = usd * g.fx;
  const pay = rmb - g.cost;
  return { amounts, total, usd, rmb, pay };
}

export function computeGrand(visible) {
  let total = 0, usd = 0, rmb = 0, cost = 0, pay = 0, rowCount = 0;
  visible.forEach(({ g, rows }) => {
    const c = calcGroup(g, rows);
    total += c.total;
    usd += c.usd;
    rmb += c.rmb;
    cost += g.cost;
    pay += c.pay;
    rowCount += rows.length;
  });
  return { total, usd, rmb, cost, pay, rowCount };
}

export function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export const CSV_HEADER = [
  "sourcer", "client", "candidate", "onBoardDate", "GP", "业绩占比", "amount",
  "total amount", "分成比率", "美金提成", "汇率", "人民币提成", "员工成本", "应发提成",
];

export function buildCsv(visible) {
  const lines = [CSV_HEADER.map(csvCell).join(",")];
  visible.forEach(({ g, rows }) => {
    const c = calcGroup(g, rows);
    rows.forEach((r, i) => {
      lines.push([g.name, r.client, r.candidate, r.date, round2(r.gp), r.rate + "%", round2(c.amounts[i]), "", "", "", "", "", "", ""].map(csvCell).join(","));
    });
    lines.push(["", "小计", `${g.name} · ${rows.length} 笔入职`, "", "", "", "", round2(c.total), g.split + "%", round2(c.usd), g.fx, round2(c.rmb), round2(g.cost), round2(c.pay)].map(csvCell).join(","));
  });
  const grand = computeGrand(visible);
  lines.push(["", "本期合计", `${visible.length} 位顾问 · ${grand.rowCount} 笔入职`, "", "", "", "", round2(grand.total), "", round2(grand.usd), "", round2(grand.rmb), round2(grand.cost), round2(grand.pay)].map(csvCell).join(","));
  return { text: lines.join("\r\n"), grand };
}
