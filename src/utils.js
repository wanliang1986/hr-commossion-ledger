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

/**
 * 团队 leader 维度：把 sourcer 组里的每条入职记录按 row.leader 重新归组。
 *  - leader 顺序沿用 Excel 里首次出现的顺序（leaders 数组顺序）
 *  - 同一 leader 下的行按入职日期升序；每行带上 sid（所属 sourcer 组 id）与 sourcerName，
 *    这样 leader 维度里改业绩占比也能定位回源 sourcer 组的那一行
 *  - 返回结构与 groups 相同（含 split / fx / cost），可直接交给 visibleGroups / calcGroup 使用
 */
export function buildLeaderGroups(groups, leaders) {
  const byLeader = new Map();
  groups.forEach((g) => {
    g.rows.forEach((r) => {
      const key = r.leader || "未指定";
      if (!byLeader.has(key)) byLeader.set(key, []);
      byLeader.get(key).push({ ...r, sid: g.id, sourcerName: g.name });
    });
  });
  return leaders.map((l) => {
    const rows = (byLeader.get(l.name) || [])
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return { ...l, rows };
  });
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
  "sourcer", "团队leader", "client", "candidate", "onBoardDate", "GP", "业绩占比", "amount",
  "total amount", "分成比率", "美金提成", "汇率", "人民币提成", "员工成本", "应发提成",
];

/** 导出当前视图（含所选维度的小计 / 合计），列顺序与页面表格一致 */
export function buildCsv(visible, dim = "person") {
  const isLeader = dim === "leader";
  const lines = [CSV_HEADER.map(csvCell).join(",")];
  visible.forEach(({ g, rows }) => {
    const c = calcGroup(g, rows);
    rows.forEach((r, i) => {
      lines.push([
        r.sourcerName || g.name, r.leader || "", r.client, r.candidate, r.date, round2(r.gp), r.rate + "%", round2(c.amounts[i]),
        "", "", "", "", "", "", "",
      ].map(csvCell).join(","));
    });
    const label = isLeader ? `${g.name} 团队 · ${rows.length} 笔入职` : `${g.name} · ${rows.length} 笔入职`;
    lines.push([
      "", "", "小计", label, "", "", "", "", round2(c.total), g.split + "%", round2(c.usd), g.fx, round2(c.rmb), round2(g.cost), round2(c.pay),
    ].map(csvCell).join(","));
  });
  const grand = computeGrand(visible);
  lines.push([
    "", "", "本期合计", `${visible.length} ${isLeader ? "位 team leader" : "位顾问"} · ${grand.rowCount} 笔入职`,
    "", "", "", "", round2(grand.total), "", round2(grand.usd), "", round2(grand.rmb), round2(grand.cost), round2(grand.pay),
  ].map(csvCell).join(","));
  return { text: lines.join("\r\n"), grand };
}
