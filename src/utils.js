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
 *  - 同一 leader 下的行按入职日期升序（同一 sourcer 的多笔也不再相邻成块：入职月份不同，分成比率 / 汇率 /
 *    员工成本可能逐笔不同，结算参数挂在每一行自己身上，不按 sourcer 合并）
 *  - 每行带上 sid（所属 sourcer 组 id）与 sourcerName（展示用）；改业绩占比 / 改结算参数都能定位回源 sourcer 组的那一行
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
  return leaders.map((l) => ({
    ...l,
    isLeader: true,
    rows: (byLeader.get(l.name) || [])
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
  }));
}

/** person 维度：整组用组上的 split / fx / cost 算一行 */
function calcSingle(g, rows) {
  const amounts = rows.map((r) => (r.gp * r.rate) / 100);
  const total = amounts.reduce((a, b) => a + b, 0);
  const usd = (total * g.split) / 100;
  const rmb = usd * g.fx;
  const pay = rmb - g.cost;
  return { amounts, total, usd, rmb, pay };
}

/** leader 维度：单笔入职用自己的 split / fx / cost 结算，互不影响 */
function calcRow(r) {
  const amount = (r.gp * r.rate) / 100;
  const usd = (amount * r.split) / 100;
  const rmb = usd * r.fx;
  return { amount, usd, rmb, cost: r.cost, pay: rmb - r.cost };
}

/**
 * 分组结算。
 *  - person 维度：分组本身就是结算对象（sourcer 实体），整组用组上的 split / fx / cost 算一行，rows = null。
 *  - leader 维度：分组只是聚合容器。每一行用该行自己的 split / fx / cost 单独结算（行上的参数由 excel.js 初始化，
 *    在 leader 维度逐行可改，彼此独立、也不写回 sourcer 实体），小计 = 各行 total / usd / rmb / cost / pay 相加。
 *    返回的 rows 与传入 rows 一一对应，供表格按行渲染。
 */
export function calcGroup(g, rows) {
  if (!g.isLeader) {
    const c = calcSingle(g, rows);
    return { ...c, cost: g.cost, rows: null };
  }
  const list = rows.map(calcRow);
  let total = 0, usd = 0, rmb = 0, cost = 0, pay = 0;
  list.forEach((c) => {
    total += c.amount;
    usd += c.usd;
    rmb += c.rmb;
    cost += c.cost;
    pay += c.pay;
  });
  return { total, usd, rmb, cost, pay, rows: list };
}

export function computeGrand(visible) {
  let total = 0, usd = 0, rmb = 0, cost = 0, pay = 0, rowCount = 0;
  visible.forEach(({ g, rows }) => {
    const c = calcGroup(g, rows);
    total += c.total;
    usd += c.usd;
    rmb += c.rmb;
    cost += c.cost;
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

/**
 * 导出当前视图（含所选维度的小计 / 合计），列顺序与页面表格一致。
 * leader 维度：每行写入该行自己的完整结算值（每笔入职独立：amount / total amount / 分成比率 / 美金提成 / 汇率 /
 * 人民币提成 / 员工成本 / 应发提成）；团队小计行只写 total amount / 美金提成 / 人民币提成 / 员工成本 / 应发提成，
 * 分成比率与汇率因各行不同而留空。
 */
export function buildCsv(visible, dim = "person") {
  const isLeader = dim === "leader";
  const lines = [CSV_HEADER.map(csvCell).join(",")];
  visible.forEach(({ g, rows }) => {
    const c = calcGroup(g, rows);
    if (!isLeader) {
      rows.forEach((r, i) => {
        lines.push([
          r.sourcerName || g.name, r.leader || "", r.client, r.candidate, r.date, round2(r.gp), r.rate + "%", round2(c.amounts[i]),
          "", "", "", "", "", "", "",
        ].map(csvCell).join(","));
      });
      lines.push([
        "", "", "小计", `${g.name} · ${rows.length} 笔入职`, "", "", "", "", round2(c.total), g.split + "%", round2(c.usd), g.fx, round2(c.rmb), round2(c.cost), round2(c.pay),
      ].map(csvCell).join(","));
      return;
    }
    rows.forEach((r, i) => {
      const s = c.rows[i];
      lines.push([
        r.sourcerName, r.leader || "", r.client, r.candidate, r.date, round2(r.gp), r.rate + "%", round2(s.amount),
        round2(s.amount), r.split + "%", round2(s.usd), r.fx, round2(s.rmb), round2(s.cost), round2(s.pay),
      ].map(csvCell).join(","));
    });
    lines.push([
      "", "", "小计", `${g.name} 团队 · ${rows.length} 笔入职`, "", "", "", "", round2(c.total), "", round2(c.usd), "", round2(c.rmb), round2(c.cost), round2(c.pay),
    ].map(csvCell).join(","));
  });
  const grand = computeGrand(visible);
  lines.push([
    "", "", "本期合计", `${visible.length} ${isLeader ? "位 team leader" : "位顾问"} · ${grand.rowCount} 笔入职`,
    "", "", "", "", round2(grand.total), "", round2(grand.usd), "", round2(grand.rmb), round2(grand.cost), round2(grand.pay),
  ].map(csvCell).join(","));
  return { text: lines.join("\r\n"), grand };
}
