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
 *  - 行先按 sourcer 顺序（groups 顺序）排、同一 sourcer 内按入职日期升序 —— 保证同一 sourcer 的行连续，
 *    结算时才能按 sourcer 拆成块并纵向合并单元格
 *  - 每行带上 sid（所属 sourcer 组 id）、sourcerName 与 sourcer（源 sourcer 实体，结算参数取它的 split / fx / cost），
 *    这样 leader 维度里改业绩占比也能定位回源 sourcer 组的那一行
 */
export function buildLeaderGroups(groups, leaders) {
  const byLeader = new Map();
  groups.forEach((g) => {
    g.rows.forEach((r) => {
      const key = r.leader || "未指定";
      if (!byLeader.has(key)) byLeader.set(key, []);
      byLeader.get(key).push({ ...r, sid: g.id, sourcerName: g.name, sourcer: g });
    });
  });
  return leaders.map((l) => ({ ...l, isLeader: true, rows: byLeader.get(l.name) || [] }));
}

function calcSingle(g, rows) {
  const amounts = rows.map((r) => (r.gp * r.rate) / 100);
  const total = amounts.reduce((a, b) => a + b, 0);
  const usd = (total * g.split) / 100;
  const rmb = usd * g.fx;
  const pay = rmb - g.cost;
  return { amounts, total, usd, rmb, pay };
}

/**
 * 分组结算。
 *  - person 维度：分组本身就是结算对象（sourcer 实体），用组上的 split / fx / cost 算一行，blocks = null。
 *  - leader 维度：分组只是聚合容器。按 sourcer 拆块，每块各用源 sourcer 实体的 split / fx / cost 单独结算
 *    （同一 sourcer 在该 leader 下的多笔入职先合计再算，员工成本每位 sourcer 只扣一次），
 *    再把各块的 total / usd / rmb / cost / pay 相加得到团队小计；leader 实体本身不带结算参数。
 *    返回的 blocks 顺序与 rows 中 sourcer 首次出现的顺序一致，且各块的 rows 在 rows 中连续。
 */
export function calcGroup(g, rows) {
  if (!g.isLeader) {
    const c = calcSingle(g, rows);
    return { ...c, cost: g.cost, blocks: null };
  }
  const blocks = [];
  const bySid = new Map();
  rows.forEach((r) => {
    let b = bySid.get(r.sid);
    if (!b) {
      b = { sid: r.sid, sourcer: r.sourcer, rows: [] };
      bySid.set(r.sid, b);
      blocks.push(b);
    }
    b.rows.push(r);
  });
  let total = 0, usd = 0, rmb = 0, cost = 0, pay = 0;
  blocks.forEach((b) => {
    b.c = calcSingle(b.sourcer, b.rows);
    total += b.c.total;
    usd += b.c.usd;
    rmb += b.c.rmb;
    cost += b.sourcer.cost;
    pay += b.c.pay;
  });
  return { total, usd, rmb, cost, pay, blocks };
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
 * leader 维度：明细行右侧按 sourcer 各算各的（同一 sourcer 在该团队下多笔入职时只在块首行写汇总值，
 * 其余行右侧留空，避免导出后在 Excel 里求和重复计算）；团队小计行只写 total amount / 美金提成 / 人民币提成 /
 * 员工成本 / 应发提成，分成比率与汇率因各 sourcer 不同而留空。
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
    c.blocks.forEach((b) => {
      b.rows.forEach((r, i) => {
        const first = i === 0;
        lines.push([
          r.sourcerName, r.leader || "", r.client, r.candidate, r.date, round2(r.gp), r.rate + "%", round2(b.c.amounts[i]),
          first ? round2(b.c.total) : "",
          first ? b.sourcer.split + "%" : "",
          first ? round2(b.c.usd) : "",
          first ? b.sourcer.fx : "",
          first ? round2(b.c.rmb) : "",
          first ? round2(b.sourcer.cost) : "",
          first ? round2(b.c.pay) : "",
        ].map(csvCell).join(","));
      });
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
