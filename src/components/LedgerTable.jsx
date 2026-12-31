import { useMemo } from "react";
import { Avatar, Button, Empty, InputNumber, Select, Space, Table, Tag, Typography, theme } from "antd";
import { RATE_OPTIONS } from "../data.js";
import { calcGroup, computeGrand, fmt } from "../utils.js";

const { Text } = Typography;

const money = (cur, value) => `${cur}${fmt(value)}`;

export default function LedgerTable({
  visible,
  appliedSelected,
  appliedRange,
  onRateChange,
  onSummaryChange,
  onReset,
}) {
  const { token } = theme.useToken();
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
          idx: g.rows.indexOf(r),
          n: rows.length,
          amount: c.amounts[i],
        });
      });
      list.push({ key: `${g.id}-s`, type: "summary", g, n: rows.length, c });
    });
    return list;
  }, [visible]);

  const columns = useMemo(() => {
    const detailOnly = () => (rec) => (rec.type === "detail" ? {} : { colSpan: 0 });
    const summaryOnly = (cls) => (rec) => (rec.type === "summary" ? { className: cls } : { colSpan: 0 });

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
            title: "sourcer",
            key: "sourcer",
            width: 112,
            onCell: (rec) => {
              if (rec.type === "detail") {
                if (rec.i === 0) return { rowSpan: rec.n };
                return { rowSpan: 0 };
              }
              return { colSpan: 7 };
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
                      统一计入右侧结算
                    </Text>
                  </Space>
                );
              }
              return null;
            },
          },
          {
            title: "client",
            key: "client",
            width: 87,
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
            width: 87,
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
            width: 98,
            onCell: detailOnly(),
            render: (_, rec) => (rec.r ? rec.r.date : null),
          },
          {
            title: "GP",
            key: "gp",
            width: 84,
            align: "right",
            onCell: detailOnly(),
            render: (_, rec) =>
              rec.r ? (
                <span className="money" data-cell={`gp-${rec.g.id}-${rec.idx}`}>
                  {money("$", rec.r.gp)}
                </span>
              ) : null,
          },
          {
            title: "业绩占比",
            key: "rate",
            width: 84,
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
                  onChange={(v) => onRateChange(rec.g.id, rec.idx, v)}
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
            width: 80,
            align: "right",
            onCell: detailOnly(),
            render: (_, rec) =>
              rec.r ? (
                <span className="money" data-cell={`amount-${rec.g.id}-${rec.idx}`}>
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
              每位 sourcer 一行
            </Text>
          </Space>
        ),
        key: "band-settle",
        children: [
          {
            title: "total amount",
            key: "total",
            width: 95,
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
            width: 68,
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
            width: 81,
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
            width: 58,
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
            width: 90,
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
            width: 86,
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
            width: 96,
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
  }, [onRateChange, onSummaryChange]);

  const noneSelected = appliedSelected.length === 0;
  const spanText = `${appliedRange[0]} 至 ${appliedRange[1]}`;

  const emptyNode = (
    <div className="empty-wrap">
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <div>
            <div>{noneSelected ? "尚未选择顾问" : "所选日期区间暂无入职记录"}</div>
            <Text type="secondary" style={{ fontSize: 13 }}>
              {noneSelected
                ? "在人员名单中至少勾选一位顾问，再点击「确认」重新试算。"
                : `${spanText} 之间没有可结算的入职记录，调整开始或结束日期后再试。`}
            </Text>
          </div>
        }
      >
        <Button type="primary" onClick={onReset}>
          {noneSelected ? "选择全部顾问并确认" : "恢复默认区间并确认"}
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
          <Table.Summary.Cell index={0} colSpan={7}>
            <Space size={8}>
              <Text strong>本期合计</Text>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {visible.length} 位顾问 · {grand.rowCount} 笔入职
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
      scroll={{ x: 1206 }}
      locale={{ emptyText: emptyNode }}
      rowClassName={(rec) => (rec.type === "summary" ? "summary-row" : "detail-row")}
      summary={summaryRender}
    />
  );
}
