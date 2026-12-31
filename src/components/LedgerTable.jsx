import { useMemo } from "react";
import { Avatar, Button, Empty, InputNumber, Select, Space, Table, Tag, Typography, theme } from "antd";
import { RATE_OPTIONS } from "../data.js";
import { calcGroup, computeGrand, fmt } from "../utils.js";

const { Text } = Typography;

const money = (cur, value) => `${cur}${fmt(value)}`;

/** 15 列定宽合计 = SCROLL_X；widths 顺序：分组列、另一维度列、client、candidate、onBoardDate、GP、业绩占比、amount、total amount、分成比率、美金提成、汇率、人民币提成、员工成本、应发提成 */
const COL_WIDTHS = [108, 80, 59, 76, 96, 79, 76, 79, 95, 68, 79, 56, 86, 80, 89];
const SCROLL_X = COL_WIDTHS.reduce((a, b) => a + b, 0);

/**
 * 提成明细表。
 * dimension = "person"：第一列（合并）是 sourcer，第二列是每条记录的团队 leader，右侧只在 sourcer 小计行结算；
 * dimension = "leader"：第一列（合并）是团队 leader，第二列是该记录的 sourcer，右侧每位 sourcer 各算各的
 *   （同一 sourcer 在本团队有多笔入职时纵向合并成一个结算块，块内合计），团队小计行只汇总
 *   total amount / 美金提成 / 人民币提成 / 员工成本 / 应发提成，分成比率与汇率显示「—」。
 */
export default function LedgerTable({
  visible,
  dimension = "person",
  appliedSelected,
  appliedRange,
  onRateChange,
  onSummaryChange,
  onReset,
}) {
  const { token } = theme.useToken();
  const isLeader = dimension === "leader";
  const grand = useMemo(() => computeGrand(visible), [visible]);

  const dataSource = useMemo(() => {
    const list = [];
    visible.forEach(({ g, rows }) => {
      const c = calcGroup(g, rows);
      if (isLeader) {
        // 行已按 sourcer 连续排列，这里按块展开：块首行带 rowSpan（左侧 sourcer 列与右侧 7 列结算一起合并）
        let offset = 0;
        c.blocks.forEach((b) => {
          const n = b.rows.length;
          b.rows.forEach((r, j) => {
            list.push({
              key: `${g.id}-d-${r.sid}-${r.date}-${offset + j}`,
              type: "detail",
              g,
              r,
              i: offset + j,
              n: rows.length,
              sid: r.sid, // 源 sourcer 组 id（改业绩占比时定位回 groups）
              idx: r.sidx, // 该行在源 sourcer 组 rows 里的下标
              amount: b.c.amounts[j],
              block: { first: j === 0, n, sid: b.sid, sourcer: b.sourcer, c: b.c },
            });
          });
          offset += n;
        });
      } else {
        rows.forEach((r, i) => {
          list.push({
            key: `${g.id}-d-${r.date}-${i}`,
            type: "detail",
            g,
            r,
            i,
            n: rows.length,
            sid: r.sid || g.id, // 源 sourcer 组 id
            idx: r.sidx,
            amount: c.amounts[i],
            block: null,
          });
        });
      }
      list.push({
        key: `${g.id}-s`,
        type: "summary",
        g,
        n: rows.length,
        sourcers: c.blocks ? c.blocks.length : 1,
        c,
        block: null,
      });
    });
    return list;
  }, [visible, isLeader]);

  const columns = useMemo(() => {
    const detailOnly = () => (rec) => (rec.type === "detail" ? {} : { colSpan: 0 });

    /* 右侧结算 7 列在明细行的单元格：
       - person 维度：整块留白，由 total amount 列 colSpan 7 占位（其余列 colSpan 0）
       - leader 维度：按 sourcer 块纵向合并（块首行 rowSpan = 块内笔数，其余行 rowSpan 0） */
    const mergeOnCell = (summaryCls) => (rec) => {
      if (rec.type === "summary") return summaryCls ? { className: summaryCls } : {};
      if (!isLeader) return { colSpan: 0 };
      return rec.block.first ? { rowSpan: rec.block.n } : { rowSpan: 0 };
    };
    const totalOnCell = (rec) => {
      if (rec.type === "summary") return {};
      if (!isLeader) return { colSpan: 7, className: "zone-blank" };
      return rec.block.first ? { rowSpan: rec.block.n } : { rowSpan: 0 };
    };

    /* 分成比率 / 汇率 / 员工成本三种输入框：person 维度在 sourcer 小计行，leader 维度在每个 sourcer 块的明细行，
       两边改的都是 groups 里同一个 sourcer 实体，所以两个维度天然一致 */
    const numberInput = ({ value, onChange, ariaLabel, ...rest }) => (
      <InputNumber
        size="small"
        value={value}
        controls={false}
        changeOnWheel={false}
        style={{ width: "100%" }}
        onChange={onChange}
        aria-label={ariaLabel}
        {...rest}
      />
    );

    return [
      {
        title: (
          <Space size={6}>
            <span>入职明细</span>
            <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              一名候选人一行
            </Text>
          </Space>
        ),
        key: "band-detail",
        children: [
          {
            title: isLeader ? "团队leader" : "sourcer",
            key: "entity",
            width: COL_WIDTHS[0],
            onCell: (rec) => {
              if (rec.type === "detail") {
                if (rec.i === 0) return { rowSpan: rec.n };
                return { rowSpan: 0 };
              }
              return { colSpan: 8 };
            },
            render: (_, rec) => {
              if (rec.type === "detail" && rec.i === 0) {
                return (
                  <div className="sourcer">
                    <Avatar
                      size={26}
                      style={{ background: rec.g.soft, color: rec.g.color, fontSize: 12, flex: "none" }}
                    >
                      {rec.g.name.slice(0, 1).toUpperCase()}
                    </Avatar>
                    <div className="sourcer-text">
                      <div className="sourcer-name" title={rec.g.name}>
                        {rec.g.name}
                      </div>
                      <Text type="secondary" style={{ fontSize: 12, lineHeight: "18px" }}>
                        {rec.n} 笔入职
                      </Text>
                    </div>
                  </div>
                );
              }
              if (rec.type === "summary") {
                return (
                  <Space size={8}>
                    <Tag style={{ marginInlineEnd: 0 }}>小计</Tag>
                    <Text strong>{rec.n} 笔入职汇总</Text>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {isLeader ? `含 ${rec.sourcers} 位 sourcer · 右侧各 sourcer 分别结算` : "统一计入右侧结算"}
                    </Text>
                  </Space>
                );
              }
              return null;
            },
          },
          {
            title: isLeader ? "sourcer" : "团队leader",
            key: "other-dim",
            width: COL_WIDTHS[1],
            onCell: (rec) => {
              if (rec.type !== "detail") return { colSpan: 0 };
              if (!isLeader) return {};
              // leader 维度：同一 sourcer 在本团队有多笔入职时合并成一格，和右侧结算块的合并范围对齐
              return rec.block.first ? { rowSpan: rec.block.n } : { rowSpan: 0 };
            },
            render: (_, rec) => {
              if (!rec.r) return null;
              if (!isLeader) {
                const v = rec.r.leader;
                return (
                  <span className="cell-ellipsis" title={v}>
                    {v}
                  </span>
                );
              }
              if (!rec.block || !rec.block.first) return null;
              const s = rec.block.sourcer;
              if (rec.block.n === 1) {
                return (
                  <span className="cell-ellipsis" title={s.name}>
                    {s.name}
                  </span>
                );
              }
              return (
                <div className="sourcer-block" title={`${s.name} 在本团队有 ${rec.block.n} 笔入职，右侧为其合计`}>
                  <span className="cell-ellipsis">{s.name}</span>
                  <Text type="secondary" style={{ fontSize: 12, lineHeight: "18px" }}>
                    {rec.block.n} 笔合计
                  </Text>
                </div>
              );
            },
          },
          {
            title: "client",
            key: "client",
            width: COL_WIDTHS[2],
            onCell: detailOnly(),
            render: (_, rec) =>
              rec.r ? (
                <span className="cell-ellipsis" title={rec.r.client}>
                  {rec.r.client}
                </span>
              ) : null,
          },
          {
            title: "candidate",
            key: "candidate",
            width: COL_WIDTHS[3],
            onCell: detailOnly(),
            render: (_, rec) =>
              rec.r ? (
                <span className="cell-ellipsis" title={rec.r.candidate}>
                  {rec.r.candidate}
                </span>
              ) : null,
          },
          {
            title: "onBoardDate",
            key: "onBoardDate",
            width: COL_WIDTHS[4],
            onCell: detailOnly(),
            render: (_, rec) => (rec.r ? rec.r.date : null),
          },
          {
            title: "GP",
            key: "gp",
            width: COL_WIDTHS[5],
            align: "right",
            onCell: detailOnly(),
            render: (_, rec) =>
              rec.r ? (
                <span className="money" data-cell={`gp-${rec.sid}-${rec.idx}`}>
                  {money("$", rec.r.gp)}
                </span>
              ) : null,
          },
          {
            title: "业绩占比",
            key: "rate",
            width: COL_WIDTHS[6],
            align: "center",
            onCell: detailOnly(),
            render: (_, rec) => {
              if (!rec.r) return null;
              // Excel 里可能出现非档位值（如 12%），补进选项以免下拉回显成原始数字
              const rates = RATE_OPTIONS.includes(rec.r.rate)
                ? RATE_OPTIONS
                : [...RATE_OPTIONS, rec.r.rate].sort((a, b) => a - b);
              return (
                <Select
                  size="small"
                  value={rec.r.rate}
                  options={rates.map((v) => ({ value: v, label: `${v}%` }))}
                  onChange={(v) => onRateChange(rec.sid, rec.idx, v)}
                  popupMatchSelectWidth={72}
                  style={{ width: "100%" }}
                  aria-label={`${rec.r.candidate} 的业绩占比`}
                />
              );
            },
          },
          {
            title: "amount",
            key: "amount",
            width: COL_WIDTHS[7],
            align: "right",
            onCell: detailOnly(),
            render: (_, rec) => {
              if (!rec.r) return null;
              return (
                <span className="money" data-cell={`amount-${rec.sid}-${rec.idx}`}>
                  {money("$", rec.amount)}
                </span>
              );
            },
          },
        ],
      },
      {
        title: (
          <Space size={6}>
            <span>顾问结算</span>
            <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {isLeader ? "各 sourcer 分别结算 · 团队行汇总" : "每位 sourcer 一行"}
            </Text>
          </Space>
        ),
        key: "band-settle",
        children: [
          {
            title: "total amount",
            key: "total",
            width: COL_WIDTHS[8],
            align: "right",
            onCell: totalOnCell,
            render: (_, rec) => {
              if (rec.type === "summary") {
                return (
                  <span className="money" data-cell={`total-${rec.g.id}`}>
                    {money("$", rec.c.total)}
                  </span>
                );
              }
              if (!isLeader) {
                return (
                  <div style={{ textAlign: "center" }}>
                    <Text disabled>—</Text>
                  </div>
                );
              }
              if (!rec.block.first) return null;
              return (
                <span
                  className="money"
                  data-cell={`btotal-${rec.g.id}-${rec.block.sid}`}
                  title={`${rec.block.sourcer.name} 在本团队的 total amount`}
                >
                  {money("$", rec.block.c.total)}
                </span>
              );
            },
          },
          {
            title: "分成比率",
            key: "split",
            width: COL_WIDTHS[9],
            align: "center",
            onCell: mergeOnCell(),
            render: (_, rec) => {
              if (rec.type === "summary") {
                // leader 维度的小计是多个 sourcer 的合计，分成比率各不相同，不再给输入框
                if (isLeader) return <Text disabled>—</Text>;
                return numberInput({
                  value: rec.g.split,
                  min: 0,
                  max: 100,
                  suffix: "%",
                  onChange: (v) => onSummaryChange(rec.g.id, "split", v),
                  ariaLabel: `${rec.g.name} 的分成比率`,
                });
              }
              if (!isLeader || !rec.block.first) return null;
              const s = rec.block.sourcer;
              return numberInput({
                value: s.split,
                min: 0,
                max: 100,
                suffix: "%",
                onChange: (v) => onSummaryChange(s.id, "split", v),
                ariaLabel: `${s.name} 的分成比率`,
              });
            },
          },
          {
            title: "美金提成",
            key: "usd",
            width: COL_WIDTHS[10],
            align: "right",
            onCell: mergeOnCell("money"),
            render: (_, rec) => {
              if (rec.type === "summary") {
                return (
                  <span className="money" data-cell={`usd-${rec.g.id}`}>
                    {money("$", rec.c.usd)}
                  </span>
                );
              }
              if (!isLeader || !rec.block.first) return null;
              return (
                <span className="money" data-cell={`busd-${rec.g.id}-${rec.block.sid}`}>
                  {money("$", rec.block.c.usd)}
                </span>
              );
            },
          },
          {
            title: "汇率",
            key: "fx",
            width: COL_WIDTHS[11],
            align: "center",
            onCell: mergeOnCell(),
            render: (_, rec) => {
              if (rec.type === "summary") {
                if (isLeader) return <Text disabled>—</Text>;
                return numberInput({
                  value: rec.g.fx,
                  min: 0,
                  onChange: (v) => onSummaryChange(rec.g.id, "fx", v),
                  ariaLabel: `${rec.g.name} 的汇率`,
                });
              }
              if (!isLeader || !rec.block.first) return null;
              const s = rec.block.sourcer;
              return numberInput({
                value: s.fx,
                min: 0,
                onChange: (v) => onSummaryChange(s.id, "fx", v),
                ariaLabel: `${s.name} 的汇率`,
              });
            },
          },
          {
            title: "人民币提成",
            key: "rmb",
            width: COL_WIDTHS[12],
            align: "right",
            onCell: mergeOnCell("money"),
            render: (_, rec) => {
              if (rec.type === "summary") {
                return (
                  <span className="money" data-cell={`rmb-${rec.g.id}`}>
                    {money("¥", rec.c.rmb)}
                  </span>
                );
              }
              if (!isLeader || !rec.block.first) return null;
              return (
                <span className="money" data-cell={`brmb-${rec.g.id}-${rec.block.sid}`}>
                  {money("¥", rec.block.c.rmb)}
                </span>
              );
            },
          },
          {
            title: "员工成本",
            key: "cost",
            width: COL_WIDTHS[13],
            align: "center",
            onCell: mergeOnCell(),
            render: (_, rec) => {
              if (rec.type === "summary") {
                // leader 维度小计行的员工成本 = 各 sourcer 员工成本之和，只读展示
                if (isLeader) {
                  return (
                    <span className="money" data-cell={`cost-${rec.g.id}`} title="各 sourcer 员工成本之和">
                      {money("¥", rec.c.cost)}
                    </span>
                  );
                }
                return numberInput({
                  value: rec.g.cost,
                  min: 0,
                  prefix: "¥",
                  formatter: (v) => `${v ?? ""}`.replace(/\B(?=(\d{3})+(?!\d))/g, ","),
                  parser: (v) => (v ?? "").replace(/,/g, ""),
                  onChange: (v) => onSummaryChange(rec.g.id, "cost", v),
                  ariaLabel: `${rec.g.name} 的员工成本`,
                });
              }
              if (!isLeader || !rec.block.first) return null;
              const s = rec.block.sourcer;
              return numberInput({
                value: s.cost,
                min: 0,
                prefix: "¥",
                formatter: (v) => `${v ?? ""}`.replace(/\B(?=(\d{3})+(?!\d))/g, ","),
                parser: (v) => (v ?? "").replace(/,/g, ""),
                onChange: (v) => onSummaryChange(s.id, "cost", v),
                ariaLabel: `${s.name} 的员工成本`,
              });
            },
          },
          {
            title: "应发提成",
            key: "pay",
            width: COL_WIDTHS[14],
            align: "right",
            onCell: mergeOnCell(),
            render: (_, rec) => {
              if (rec.type !== "summary" && (!isLeader || !rec.block.first)) return null;
              const pay = rec.type === "summary" ? rec.c.pay : rec.block.c.pay;
              const cell = rec.type === "summary" ? `pay-${rec.g.id}` : `bpay-${rec.g.id}-${rec.block.sid}`;
              const neg = pay < -0.004;
              return (
                <span className="money payable" data-cell={cell}>
                  <Text strong type={neg ? "danger" : undefined}>
                    {neg ? "-¥" : "¥"}
                    {fmt(pay)}
                  </Text>
                </span>
              );
            },
          },
        ],
      },
    ];
  }, [onRateChange, onSummaryChange, isLeader]);

  const noneSelected = appliedSelected.length === 0;
  const spanText = `${appliedRange[0]} 至 ${appliedRange[1]}`;
  const unitWord = isLeader ? "团队 leader" : "顾问";
  const allBtnText = isLeader ? "选择全部 team leader 并确认" : "选择全部顾问并确认";

  const emptyNode = (
    <div className="empty-wrap">
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <div>
            <div>{noneSelected ? `尚未选择${unitWord}` : "所选日期区间暂无入职记录"}</div>
            <Text type="secondary" style={{ fontSize: 13 }}>
              {noneSelected
                ? `在${isLeader ? "团队 leader 列表" : "人员名单"}中至少勾选一位${unitWord}，再点击「确认」重新试算。`
                : `${spanText} 之间没有可结算的入职记录，调整开始或结束日期后再试。`}
            </Text>
          </div>
        }
      >
        <Button type="primary" onClick={onReset}>
          {noneSelected ? allBtnText : "恢复默认区间并确认"}
        </Button>
      </Empty>
    </div>
  );

  const summaryRender = () => {
    if (visible.length === 0) return null;
    const negPay = grand.pay < -0.004;
    return (
      <Table.Summary>
        <Table.Summary.Row className="grand-row">
          <Table.Summary.Cell index={0} colSpan={8}>
            <Space size={8}>
              <Text strong>本期合计</Text>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {visible.length} {isLeader ? "位 team leader" : "位顾问"} · {grand.rowCount} 笔入职
              </Text>
            </Space>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={1} style={{ textAlign: "right" }}>
            <span className="money" data-cell="grand-total">
              {money("$", grand.total)}
            </span>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={2} style={{ textAlign: "center" }}>
            <Text disabled>—</Text>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={3} style={{ textAlign: "right" }}>
            <span className="money" data-cell="grand-usd">
              {money("$", grand.usd)}
            </span>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={4} style={{ textAlign: "center" }}>
            <Text disabled>—</Text>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={5} style={{ textAlign: "right" }}>
            <span className="money" data-cell="grand-rmb">
              {money("¥", grand.rmb)}
            </span>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={6} style={{ textAlign: "center" }}>
            <span className="money" data-cell="grand-cost">
              {money("¥", grand.cost)}
            </span>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={7} style={{ textAlign: "right" }}>
            <span
              className="money"
              data-cell="grand-pay"
              style={{ fontSize: 15, fontWeight: 600, color: negPay ? token.colorError : token.colorPrimary }}
            >
              {negPay ? "-¥" : "¥"}
              {fmt(grand.pay)}
            </span>
          </Table.Summary.Cell>
        </Table.Summary.Row>
      </Table.Summary>
    );
  };

  return (
    <Table
      className="ledger"
      columns={columns}
      dataSource={dataSource}
      pagination={false}
      size="middle"
      tableLayout="fixed"
      scroll={{ x: SCROLL_X }}
      locale={{ emptyText: emptyNode }}
      rowClassName={(rec) => (rec.type === "summary" ? "summary-row" : "detail-row")}
      summary={summaryRender}
    />
  );
}
