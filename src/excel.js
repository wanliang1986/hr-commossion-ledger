import { AVATAR_PALETTE, DEFAULT_COST, DEFAULT_FX, DEFAULT_RATE, DEFAULT_SPLIT } from "./data.js";

/* xlsx 体积较大，按需加载：未上传文件前不进入首屏包。
 * dev 模式下 Vite 会把这个动态 import 预构建到 /node_modules/.vite/deps/xlsx.js?v=<hash>；
 * 如果页面的模块是在依赖预构建切换之前加载的（旧标签页 / 重启 dev server），首次 import 会因
 * 哈希对不上而报 "Failed to fetch dynamically imported module"。这里失败后隔一拍重试一次，
 * 仍失败就给出可操作的中文提示，并把缓存的 Promise 清掉以便下次点击还能重试。 */
const loadError = () => new Error("Excel 解析组件加载失败，请刷新页面（Ctrl+F5）后重试");

function importXlsx() {
  return import("xlsx").then((mod) => (mod && mod.read ? mod : mod.default));
}

let xlsxPromise = null;
function loadXlsx() {
  if (!xlsxPromise) {
    xlsxPromise = importXlsx().catch(() =>
      new Promise((resolve) => setTimeout(resolve, 500))
        .then(importXlsx)
        .catch((err) => {
          const e = loadError();
          e.cause = err;
          throw e;
        })
    );
    xlsxPromise.catch(() => {
      xlsxPromise = null;
    });
  }
  return xlsxPromise;
}

/**
 * Excel → 结算数据。
 * 真实表头（test.xls）：序号 | Client | Name | GP | 业绩占比 | Soucer | On Board Date | leader | 保证期 | 预到账时间
 *  - sourcer 列兼容 Soucer 拼写，client / name / onBoardDate / GP / 业绩占比 / leader 大小写与空格不敏感
 *  - candidate 取 Name 列；业绩占比 0.35 → 35%；onBoardDate 支持 Excel 序列号与常见日期字符串
 *  - leader 按「每条入职记录」归属（同一 sourcer 的记录可以分属不同 leader），列缺失时归入「未指定」
 *  - 列缺失、行缺关键字段时给出明确中文报错，不静默丢数据
 */

const UNASSIGNED_LEADER = "未指定";

const HEADER_ALIASES = {
  sourcer: ["sourcer", "soucer", "source", "顾问", "寻访顾问"],
  leader: ["leader", "团队leader", "teamleader", "teamlead", "团队负责人", "leader姓名", "组长"],
  client: ["client", "客户", "客户名称"],
  candidate: ["name", "candidate", "候选人", "姓名"],
  onBoardDate: ["onboarddate", "onboard", "入职日期", "入职时间"],
  gp: ["gp", "grossprofit", "毛利", "业绩"],
  rate: ["业绩占比", "rate", "占比", "业绩比例"],
};

const REQUIRED = [
  ["sourcer", "sourcer"],
  ["client", "client"],
  ["candidate", "name"],
  ["onBoardDate", "onBoardDate"],
  ["gp", "GP"],
];

const normKey = (v) =>
  String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_\-./]+/g, "");

const pad2 = (n) => String(n).padStart(2, "0");

function validYmd(y, m, d) {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function toIsoDate(v, XLSX) {
  if (v == null || v === "") return null;
  if (v instanceof Date && !isNaN(v)) {
    return validYmd(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  if (typeof v === "number") {
    if (!isFinite(v) || v < 20000 || v > 80000) return null;
    const d = XLSX.SSF.parse_date_code(v);
    return d ? validYmd(d.y, d.m, d.d) : null;
  }
  const s = String(v).trim();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) return toIsoDate(Number(s), XLSX);
  const m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m) return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  const m2 = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m2) return validYmd(Number(m2[1]), Number(m2[2]), Number(m2[3]));
  return null;
}

function toNumber(v) {
  if (typeof v === "number") return isFinite(v) ? v : NaN;
  if (v == null) return NaN;
  const s = String(v).replace(/[¥$￥,\s]/g, "");
  if (!s) return NaN;
  const n = Number(s);
  return isFinite(n) ? n : NaN;
}

/** 业绩占比归一化为百分数：0.35 → 35；带 % 或已 >1 的值按百分数原样保留 */
function toRate(v) {
  if (v == null || v === "") return null;
  let n;
  if (typeof v === "number") {
    n = v;
  } else {
    const s = String(v).trim();
    if (!s) return null;
    const hasPct = s.includes("%");
    n = Number(s.replace(/[%％,\s]/g, ""));
    if (!isFinite(n)) return null;
    if (!hasPct && n > 0 && n <= 1) n *= 100;
    return normalizeRate(n);
  }
  if (!isFinite(n) || n < 0) return null;
  if (n > 0 && n <= 1) n *= 100;
  return normalizeRate(n);
}

function normalizeRate(n) {
  const r = Math.round(n * 100) / 100;
  if (!isFinite(r) || r < 0 || r > 100) return null;
  return r;
}

/** 在某个工作表中查找表头行；返回列索引映射 */
function findHeader(rows) {
  let best = null;
  const limit = Math.min(rows.length, 15);
  for (let r = 0; r < limit; r++) {
    const cells = rows[r] || [];
    const col = {};
    cells.forEach((c, idx) => {
      const key = normKey(c);
      if (!key) return;
      Object.keys(HEADER_ALIASES).forEach((field) => {
        if (col[field] !== undefined) return;
        if (HEADER_ALIASES[field].some((a) => normKey(a) === key)) col[field] = idx;
      });
    });
    const missing = REQUIRED.filter(([f]) => col[f] === undefined).map(([, label]) => label);
    if (missing.length === 0) return { col, headerRow: r, missing };
    if (!best || missing.length < best.missing.length) best = { col, headerRow: r, missing };
  }
  return best;
}

/**
 * 解析 Excel 文件（ArrayBuffer / Uint8Array）。
 * @returns {{ groups: Array, leaders: Array, meta: { sheetName, headerRow, totalRows, validRows, skipped, dateMin, dateMax, lacksLeader } }}
 */
export async function parseLedgerWorkbook(buffer) {
  const XLSX = await loadXlsx();
  const wb = XLSX.read(buffer, { type: "array" });
  let chosen = null;
  let fallback = null;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws["!ref"]) continue;
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
    if (!rows.length) continue;
    const found = findHeader(rows);
    if (!found) continue;
    if (found.missing.length === 0) {
      chosen = { sheetName, rows, ...found };
      break;
    }
    if (!fallback || found.missing.length < fallback.missing.length) {
      fallback = { sheetName, ...found };
    }
  }

  const needText = "sourcer / client / name / onBoardDate / GP";
  if (!chosen) {
    if (fallback) {
      throw new Error(`表头缺少列：${fallback.missing.join("、")}（需要 ${needText}，可选 业绩占比、leader）`);
    }
    throw new Error(`没有找到有效的工作表或表头（需要 ${needText}，可选 业绩占比、leader）`);
  }

  const { sheetName, rows, col, headerRow } = chosen;
  const buckets = new Map();
  const leaderOrder = [];
  const lacksLeader = col.leader === undefined;
  let totalRows = 0;
  let skipped = 0;
  let dateMin = null;
  let dateMax = null;

  for (let r = headerRow + 1; r < rows.length; r++) {
    const raw = rows[r] || [];
    const pick = (field) => (col[field] === undefined ? null : raw[col[field]]);
    const keys = [col.sourcer, col.client, col.candidate, col.onBoardDate, col.gp];
    if (keys.every((i) => String(raw[i] ?? "").trim() === "")) continue; // 整行空，忽略
    totalRows++;

    const sourcer = String(pick("sourcer") ?? "").trim().replace(/\s+/g, " ");
    const leader = String(pick("leader") ?? "").trim().replace(/\s+/g, " ") || UNASSIGNED_LEADER;
    const client = String(pick("client") ?? "").trim().replace(/\s+/g, " ");
    const candidate = String(pick("candidate") ?? "").trim().replace(/\s+/g, " ");
    const date = toIsoDate(pick("onBoardDate"), XLSX);
    const gp = toNumber(pick("gp"));
    if (!sourcer || !date || !isFinite(gp)) {
      skipped++;
      continue;
    }
    const rate = toRate(pick("rate")) ?? DEFAULT_RATE;

    if (!buckets.has(sourcer)) buckets.set(sourcer, []);
    // 每笔入职自带一份结算参数（按团队 leader 维度逐行使用、互不影响，入职月份不同可分别调整）；
    // sourcer 组上另有一份组级参数，供按人员维度的小计行使用，两者互不覆盖
    buckets
      .get(sourcer)
      .push({ client: client || "—", candidate: candidate || "—", date, gp, rate, leader, split: DEFAULT_SPLIT, fx: DEFAULT_FX, cost: DEFAULT_COST });
    if (!leaderOrder.includes(leader)) leaderOrder.push(leader);
    if (dateMin === null || date < dateMin) dateMin = date;
    if (dateMax === null || date > dateMax) dateMax = date;
  }

  if (buckets.size === 0) {
    throw new Error("表格里没有可用的入职记录，请检查 sourcer、onBoardDate、GP 三列是否填写完整");
  }

  const groups = [...buckets.entries()].map(([name, list], i) => {
    const pal = AVATAR_PALETTE[i % AVATAR_PALETTE.length];
    // 同一 sourcer 的入职记录按 onBoardDate 升序展示；sidx 记住它在源数组里的下标，供跨维度改业绩占比时定位
    const sorted = list.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return {
      id: `g${i + 1}`,
      name,
      color: pal.color,
      soft: pal.soft,
      split: DEFAULT_SPLIT,
      fx: DEFAULT_FX,
      cost: DEFAULT_COST,
      rows: sorted.map((r, idx) => ({ ...r, sidx: idx })),
    };
  });

  // leader 维度实体：只含身份，行数据由 buildLeaderGroups 从 sourcer 组里实时汇总；
  // 结算参数不再挂在 leader 上，也不由 leader 统一：按团队 leader 统计时用的是每行自己的 split / fx / cost
  const leaders = leaderOrder.map((name, i) => {
    const pal = AVATAR_PALETTE[i % AVATAR_PALETTE.length];
    return { id: `L${i + 1}`, name, color: pal.color, soft: pal.soft };
  });

  return {
    groups,
    leaders,
    meta: {
      sheetName,
      headerRow: headerRow + 1,
      totalRows,
      validRows: groups.reduce((n, g) => n + g.rows.length, 0),
      skipped,
      dateMin,
      dateMax,
      lacksLeader,
    },
  };
}

/** 下载一份带示例行的上传模板，表头与 test.xls 保持一致 */
export async function downloadTemplate() {
  const XLSX = await loadXlsx();
  const aoa = [
    ["序号", "Client", "Name", "GP", "业绩占比", "Soucer", "On Board Date", "leader", "保证期", "预到账时间"],
    [1, "示例客户", "张三", 30000, 0.25, "Cris Zeng", "2026-01-15", "Lydia Dai", "3个月", "2026-04-15"],
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 6 }, { wch: 22 }, { wch: 18 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 15 }, { wch: 12 }, { wch: 10 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  XLSX.writeFile(wb, "提成结算_上传模板.xlsx");
}
