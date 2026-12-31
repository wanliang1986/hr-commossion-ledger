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
 * dimension = "person"：第一列（合并）是 sourcer，第二列是每条记录的团队 leader，右侧按 sourcer 小计结算；
 * dimension = "leader"：第一列（合并）是团队 leader，第二列是该记录的 sourcer，右侧按 team leader 小计结算。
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
      rows.forEach((r, i) => {
        list.push({
          key: `${g.id}-d-${r.date}-${i}`,
          type: "detail",
          g,
          r,
          i,
          n: rows.length,
          sid: r.sid || g.id, // 源 sourcer 组 id（改业绩占比时定位回 groups）
          idx: r.sidx, // 该行在源 sourcer 组 rows 里的下标
          amount: c.amounts[i],
        });
      });
      list.push({
        key: `${g.id}-s`,
        type: "summary",
        g,
        n: rows.length,
        sourcers: new Set(rows.map((r) => r.sid || g.id)).size,
        c,
      });
    });
    return list;
  }, [visible]);

  const columns = useMemo(() => {
    const detailOnly = () => (rec) => (rec.type === "detail" ? {} : { colSpan: 0 });
    const summaryOnly = (cls) => (rec) => (rec.type === "summary" ? { className: cls } : { colSpan: 0 });
    const w = (i) => COL_WIDTHS[i];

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
            width: w(0),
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
                      {isLeader ? `含 ${rec.sourcers} 位 sourcer · 统一计入右侧结算` : "统一计入右侧结算"}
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
            width: w(1),
            onCell: detailOnly(),
            render: (_, rec) => {
              if (!rec.r) return null;
              const v = isLeader ? rec.r.sourcerName : rec.r.leader;
              return (
                <span className="cell-ellipsis" title={v}>
                  {v}
                </span>
              );
            },
          },
          {
            title: "client",
            key: "client",
            width: w(2),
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
            width: w(3),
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
            width: w(4),
            onCell: detailOnly(),
            render: (_, rec) => (rec.r ? rec.r.date : null),
          },
          {
            title: "GP",
            key: "gp",
            width: w(5),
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
            width: w(6),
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
            width: w(7),
            align: "right",
            onCell: detailOnly(),
            render: (_, rec) =>
              rec.r ? (
                <span className="money" data-cell={`amount-${rec.sid}-${rec.idx}`}>
                  {money("$", rec.amount)}
                </span>
              ) : null,
          },
        ],
      },
      {
        title: (
          <Space size={6}>
            <span>顾问结算</span>
            <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {isLeader ? "每位 team leader 一行" : "每位 sourcer 一行"}
            </Text>
          </Space>
        ),
        key: "band-settle",
        children: [
          {
            title: "total amount",
            key: "total",
            width: w(8),
            align: "right",
            onCell: (rec) => (rec.type === "detail" ? { colSpan: 7, className: "zone-blank" } : {}),
            render: (_, rec) =>
              rec.type === "summary" ? (
                <span className="money" data-cell={`total-${rec.g.id}`}>
                  {money("$", rec.c.total)}
                </span>
              ) : (
                <div style={{ textAlign: "center" }}>
                  <Text disabled>—</Text>
                </div>
              ),
          },
          {
            title: "分成比率",
            key: "split",
            width: w(9),
            align: "center",
            onCell: summaryOnly(),
            render: (_, rec) => {
              if (rec.type !== "summary") return null;
              return (
                <InputNumber
                  size="small"
                  value={rec.g.split}
                  min={0}
                  max={100}
                  controls={false}
                  changeOnWheel={false}
                  suffix="%"
                  style={{ width: "100%" }}
                  onChange={(v) => onSummaryChange(rec.g.id, "split", v)}
                  aria-label={`${rec.g.name} 的分成比率`}
                />
              );
            },
          },
          {
            title: "美金提成",
            key: "usd",
            width: w(10),
            align: "right",
            onCell: summaryOnly("money"),
            render: (_, rec) =>
              rec.type === "summary" ? (
                <span className="money" data-cell={`usd-${rec.g.id}`}>
                  {money("$", rec.c.usd)}
                </span>
              ) : null,
          },
          {
            title: "汇率",
            key: "fx",
            width: w(11),
            align: "center",
            onCell: summaryOnly(),
            render: (_, rec) => {
              if (rec.type !== "summary") return null;
              return (
                <InputNumber
                  size="small"
                  value={rec.g.fx}
                  min={0}
                  controls={false}
                  changeOnWheel={false}
                  style={{ width: "100%" }}
                  onChange={(v) => onSummaryChange(rec.g.id, "fx", v)}
                  aria-label={`${rec.g.name} 的汇率`}
                />
              );
            },
          },
          {
            title: "人民币提成",
            key: "rmb",
            width: w(12),
            align: "right",
            onCell: summaryOnly("money"),
            render: (_, rec) =>
              rec.type === "summary" ? (
                <span className="money" data-cell={`rmb-${rec.g.id}`}>
                  {money("¥", rec.c.rmb)}
                </span>
              ) : null,
          },
          {
            title: "员工成本",
            key: "cost",
            width: w(13),
            align: "center",
            onCell: summaryOnly(),
            render: (_, rec) => {
              if (rec.type !== "summary") return null;
              return (
                <InputNumber
                  size="small"
                  value={rec.g.cost}
                  min={0}
                  controls={false}
                  changeOnWheel={false}
                  prefix="¥"
                  style={{ width: "100%" }}
                  formatter={(v) => `${v ?? ""}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}
                  parser={(v) => (v ?? "").replace(/,/g, "")}
                  onChange={(v) => onSummaryChange(rec.g.id, "cost", v)}
                  aria-label={`${rec.g.name} 的员工成本`}
                />
              );
            },
          },
          {
            title: "应发提成",
            key: "pay",
            width: w(14),
            align: "right",
            onCell: (rec) => (rec.type === "summary" ? {} : { colSpan: 0 }),
            render: (_, rec) => {
              if (rec.type !== "summary") return null;
              const neg = rec.c.pay < -0.004;
              return (
                <span className="money payable" data-cell={`pay-${rec.g.id}`}>
                  <Text strong type={neg ? "danger" : undefined}>
                    {neg ? "-¥" : "¥"}
                    {fmt(rec.c.pay)}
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
