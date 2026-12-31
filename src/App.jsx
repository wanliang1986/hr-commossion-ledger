import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  App as AntApp,
  Badge,
  Breadcrumb,
  Button,
  Card,
  Col,
  Layout,
  Row,
  Segmented,
  Space,
  Statistic,
  Tag,
  Typography,
  theme,
} from "antd";
import {
  CalculatorOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  DownloadOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  SelectOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import SideRail from "./components/SideRail.jsx";
import RangeField from "./components/RangeField.jsx";
import PeopleSelect from "./components/PeopleSelect.jsx";
import LedgerTable from "./components/LedgerTable.jsx";
import { UploadLanding, UploadTrigger } from "./components/DataUpload.jsx";
import { parseLedgerWorkbook } from "./excel.js";
import { buildCsv, buildLeaderGroups, computeGrand, round2, sameSet, visibleGroups } from "./utils.js";

const { Header, Content } = Layout;
const { Text, Title } = Typography;

const D = (s) => dayjs(s, "YYYY-MM-DD");
const toStr = (pair) => pair.map((d) => d.format("YYYY-MM-DD"));
const shortName = (name) => (name.length > 24 ? `${name.slice(0, 12)}…${name.slice(-8)}` : name);

const STATUS = {
  idle: { color: "success", icon: <CheckCircleOutlined />, title: "试算结果已是最新" },
  dirty: { color: "warning", icon: <ExclamationCircleOutlined />, title: "筛选条件已变更" },
  updated: { color: "processing", icon: <SyncOutlined />, title: "试算结果已更新" },
};

const FORMULAS = [
  "amount = GP × 业绩占比",
  "total amount = Σ amount",
  "美金提成 = total amount × 分成比率",
  "人民币提成 = 美金提成 × 汇率",
  "应发提成 = 人民币提成 − 员工成本",
];

export default function App() {
  const { message } = AntApp.useApp();
  const { token } = theme.useToken();

  /* 数据源：上传的 Excel。未上传时为空，页面显示上传引导
     groups = sourcer 分组（组上的 split / fx / cost 供按人员维度使用；每行 rows[i] 另带一份 split / fx / cost 供按团队 leader 维度逐行使用）
     leaders = 团队 leader 维度实体（只有身份），行由 buildLeaderGroups 实时汇总 */
  const [groups, setGroups] = useState([]);
  const [leaders, setLeaders] = useState([]);
  const [meta, setMeta] = useState(null); // { fileName, validRows, skipped, dateMin, dateMax, loadedAt, ... }
  const [parsing, setParsing] = useState(false);

  const [appliedRange, setAppliedRange] = useState(null);
  const [draftRange, setDraftRange] = useState(null);
  const [appliedDim, setAppliedDim] = useState("person"); // person | leader（已生效的统计维度）
  const [draftDim, setDraftDim] = useState("person");
  const [appliedSelected, setAppliedSelected] = useState([]);
  const [draftSelected, setDraftSelected] = useState([]);
  const [phase, setPhase] = useState("idle"); // idle | updated
  const [flashing, setFlashing] = useState(false);
  const timerRef = useRef(null);

  const hasSource = groups.length > 0 && !!meta;
  const appliedRangeStr = useMemo(() => (appliedRange ? toStr(appliedRange) : null), [appliedRange]);

  /* leader 维度的行由 sourcer 组实时汇总而来：改业绩占比 / 换区间后两个维度自动保持一致 */
  const leaderGroups = useMemo(() => buildLeaderGroups(groups, leaders), [groups, leaders]);

  const dirty = useMemo(() => {
    if (!draftRange || !appliedRange) return false;
    const rangeChanged =
      !draftRange[0].isSame(appliedRange[0], "day") || !draftRange[1].isSame(appliedRange[1], "day");
    const dimChanged = draftDim !== appliedDim;
    const selectedChanged = !sameSet(new Set(draftSelected), new Set(appliedSelected));
    return rangeChanged || dimChanged || selectedChanged;
  }, [draftRange, appliedRange, draftDim, appliedDim, draftSelected, appliedSelected]);

  const visible = useMemo(() => {
    if (!appliedRangeStr) return [];
    const entities = appliedDim === "leader" ? leaderGroups : groups;
    return visibleGroups(entities, appliedSelected, appliedRangeStr);
  }, [leaderGroups, groups, appliedDim, appliedSelected, appliedRangeStr]);
  const grand = useMemo(() => computeGrand(visible), [visible]);
  const noneSelected = hasSource && appliedSelected.length === 0;
  const hasData = visible.length > 0;
  const negPay = hasData && grand.pay < -0.004;
  const isLeaderView = appliedDim === "leader";

  const statusMode = dirty ? "dirty" : phase === "updated" ? "updated" : "idle";
  const status = STATUS[statusMode];
  const statusSub =
    statusMode === "dirty"
      ? "点击确认重新试算"
      : statusMode === "updated"
        ? "刚刚完成试算"
        : meta
          ? `数据截至 ${meta.loadedAt}`
          : "";
  const unitWord = isLeaderView ? "团队 leader" : "顾问";
  const countText = hasData
    ? `${visible.length} 位${isLeaderView ? " team leader" : "顾问"} · ${grand.rowCount} 笔入职`
    : noneSelected
      ? `未选择${unitWord}`
      : `0 位${isLeaderView ? " team leader" : "顾问"} · 0 笔入职`;

  const clearConfirmTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  /* 草稿变更：回到未提交状态，等待用户点“确认” */
  const markDraftChanged = () => {
    clearConfirmTimer();
    setFlashing(false);
    setPhase("idle");
  };

  const handleDraftRange = (vals) => {
    setDraftRange(vals);
    markDraftChanged();
  };
  const handleDraftSelected = (vals) => {
    setDraftSelected(vals);
    markDraftChanged();
  };
  /* 切换统计维度：候选名单换成另一维度，草稿选择重置为该维度全部；点「确认」后才应用到表格 */
  const handleDimDraft = (dim) => {
    if (dim === draftDim) return;
    const list = dim === "leader" ? leaderGroups : groups;
    setDraftDim(dim);
    setDraftSelected(list.map((g) => g.id));
    markDraftChanged();
  };

  const handleRateChange = useCallback((gid, idx, rate) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.id !== gid ? g : { ...g, rows: g.rows.map((r, i) => (i === idx ? { ...r, rate } : r)) }
      )
    );
  }, []);

  /* 按人员维度：结算字段落在 sourcer 实体（groups）上，小计行编辑的就是这里 */
  const handleSummaryChange = useCallback((id, field, raw) => {
    let value = Number(raw);
    if (!isFinite(value)) value = 0;
    if (field === "split") value = Math.max(0, Math.min(100, value));
    else value = Math.max(0, value);
    setGroups((prev) => (prev.some((x) => x.id === id) ? prev.map((x) => (x.id === id ? { ...x, [field]: value } : x)) : prev));
  }, []);

  /* 按团队 leader 维度：结算字段落在每一笔入职记录（rows[i]）自己身上。
     只改这一行，同 sourcer 的其它行、其它团队里的同名行都不受影响；也不写回 groups 的组级参数（人员维度不受影响） */
  const handleRowChange = useCallback((gid, idx, field, raw) => {
    let value = Number(raw);
    if (!isFinite(value)) value = 0;
    if (field === "split") value = Math.max(0, Math.min(100, value));
    else value = Math.max(0, value);
    setGroups((prev) =>
      prev.map((g) =>
        g.id !== gid ? g : { ...g, rows: g.rows.map((r, i) => (i === idx ? { ...r, [field]: value } : r)) }
      )
    );
  }, []);

  const apply = (nextRange, nextSelected, nextDim = draftDim) => {
    clearConfirmTimer();
    setAppliedRange(nextRange);
    setAppliedSelected(nextSelected);
    setAppliedDim(nextDim);
    setPhase("updated");
    setFlashing(true);
    timerRef.current = setTimeout(() => {
      setFlashing(false);
      setPhase((p) => (p === "updated" ? "idle" : p));
    }, 1100);
  };

  const handleConfirm = () => apply(draftRange, draftSelected, draftDim);

  /* 上传 / 重新上传 Excel：解析成功后替换数据，区间默认覆盖表格内全部日期，维度回到按人员并全选 */
  const handlePick = async (file) => {
    if (!/\.(xls|xlsx)$/i.test(file?.name || "")) {
      message.error("仅支持 .xls 或 .xlsx 格式的 Excel 文件");
      return;
    }
    setParsing(true);
    try {
      const buf = await file.arrayBuffer();
      const { groups: nextGroups, leaders: nextLeaders, meta: m } = await parseLedgerWorkbook(buf);
      const range = [D(m.dateMin), D(m.dateMax)];
      const ids = nextGroups.map((g) => g.id);
      setGroups(nextGroups);
      setLeaders(nextLeaders);
      setMeta({ ...m, fileName: file.name, loadedAt: dayjs().format("MM-DD HH:mm") });
      setDraftDim("person");
      setAppliedDim("person");
      setDraftRange(range);
      setDraftSelected(ids);
      apply(range, ids, "person");
      if (m.lacksLeader) {
        message.warning("表格里没有找到 leader 列，团队 leader 维度会统一归入「未指定」");
      } else if (m.skipped > 0) {
        message.warning(`已载入 ${m.validRows} 条入职记录，另有 ${m.skipped} 行关键字段缺失已跳过`);
      } else {
        message.success(
          `已载入 ${file.name}：${nextGroups.length} 位 sourcer · ${nextLeaders.length} 位 team leader · ${m.validRows} 笔入职`
        );
      }
    } catch (err) {
      message.error(err?.message || "Excel 解析失败，请检查文件格式");
    } finally {
      setParsing(false);
    }
  };

  /* 空态一键恢复：保持当前已生效的统计维度，区间回到全部数据、勾选该维度全部实体 */
  const handleReset = () => {
    if (!meta) return;
    const dim = appliedDim;
    const range = [D(meta.dateMin), D(meta.dateMax)];
    const ids = (dim === "leader" ? leaderGroups : groups).map((g) => g.id);
    setDraftDim(dim);
    setDraftRange(range);
    setDraftSelected(ids);
    apply(range, ids, dim);
  };

  const handleExport = () => {
    if (!appliedRangeStr) return;
    const vis = visibleGroups(appliedDim === "leader" ? leaderGroups : groups, appliedSelected, appliedRangeStr);
    if (vis.length === 0) {
      message.warning("当前没有可导出的明细");
      return;
    }
    const { text } = buildCsv(vis, appliedDim);
    const fname = `提成结算_${appliedDim === "leader" ? "按团队leader_" : ""}${appliedRangeStr[0]}_${appliedRangeStr[1]}.csv`;
    const blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    message.success(`已导出 ${fname}`);
  };

  useEffect(() => () => clearConfirmTimer(), []);

  return (
    <Layout className="app-layout">
      <SideRail />

      <Layout>
        <Header className="app-header">
          <Breadcrumb items={[{ title: "结算中心" }, { title: "顾问提成结算" }]} />
          <Space size={12}>
            <span id="sourceBadge" title={meta?.fileName || ""}>
              <Badge
                status={hasSource ? "success" : "default"}
                text={hasSource ? `已载入 ${shortName(meta.fileName)} · ${meta.validRows} 条` : "尚未上传数据"}
              />
            </span>
            <UploadTrigger onPick={handlePick} parsing={parsing} hasData={hasSource} />
            <Button id="exportBtn" icon={<DownloadOutlined />} onClick={handleExport} disabled={!hasSource}>
              导出明细
            </Button>
          </Space>
        </Header>

        <Content className="app-content">
          <div className="page-head">
            <Title level={4} style={{ margin: 0 }}>
              顾问提成结算
            </Title>
            <Text type="secondary">
              上传入职明细 Excel 后，按入职日期区间与统计维度筛选；一位 sourcer 可含多笔入职。按人员统计时每位 sourcer 一行结算；按团队 leader 统计时每笔入职独立结算（分成比率 / 汇率 / 员工成本逐行填写，不合并、互不影响），团队行只汇总 total amount / 美金提成 / 人民币提成 / 员工成本 / 应发提成。
            </Text>
          </div>

          {!hasSource ? (
            <UploadLanding onPick={handlePick} parsing={parsing} />
          ) : (
            <>
              <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} xl={6}>
                  <Card>
                    <div data-stat="pay">
                      <Statistic
                        title="应发提成合计"
                        prefix={negPay ? "-¥" : "¥"}
                        value={hasData ? Math.abs(round2(grand.pay)) : 0}
                        precision={2}
                        valueStyle={{ color: negPay ? token.colorError : token.colorPrimary }}
                      />
                    </div>
                  </Card>
                </Col>
                <Col xs={24} sm={12} xl={6}>
                  <Card>
                    <div data-stat="rows">
                      <Statistic title="本期入职笔数" value={grand.rowCount} suffix="笔" />
                    </div>
                  </Card>
                </Col>
                <Col xs={24} sm={12} xl={6}>
                  <Card>
                    <div data-stat="people">
                      <Statistic title={isLeaderView ? "参与团队 leader" : "参与顾问"} value={visible.length} suffix="位" />
                    </div>
                  </Card>
                </Col>
                <Col xs={24} sm={12} xl={6}>
                  <Card>
                    <div data-stat="cost">
                      <Statistic title="已扣减员工成本" prefix="¥" value={round2(grand.cost)} precision={2} />
                    </div>
                  </Card>
                </Col>
              </Row>

              {/* 第一行：筛选 */}
              <Card size="small" style={{ marginTop: 16 }}>
                <div className="filter-bar" aria-label="筛选条件">
                  <div className="filter-item" id="dimensionField">
                    <Text type="secondary">统计维度</Text>
                    <Segmented
                      value={draftDim}
                      onChange={handleDimDraft}
                      options={[
                        { label: "按人员", value: "person" },
                        { label: "按团队leader", value: "leader" },
                      ]}
                    />
                  </div>
                  <RangeField
                    value={draftRange}
                    onChange={handleDraftRange}
                    dataRange={meta ? [meta.dateMin, meta.dateMax] : null}
                  />
                  <PeopleSelect
                    entities={draftDim === "leader" ? leaderGroups : groups}
                    value={draftSelected}
                    onChange={handleDraftSelected}
                    label={draftDim === "leader" ? "团队leader" : "人员名单"}
                    popupTitle={draftDim === "leader" ? "团队 leader 名单" : "人员名单"}
                    placeholder={draftDim === "leader" ? "请选择团队 leader" : "请选择顾问"}
                  />

                  <Button
                    id="confirmBtn"
                    type="primary"
                    icon={flashing ? <CheckOutlined /> : <CheckCircleOutlined />}
                    onClick={handleConfirm}
                  >
                    {flashing ? "已确认" : "确认"}
                  </Button>

                  <div className="filter-status" aria-live="polite">
                    <Tag id="statusTag" color={status.color} icon={status.icon} style={{ marginInlineEnd: 0 }}>
                      {status.title}
                    </Tag>
                    <Text id="statusSub" type="secondary" style={{ fontSize: 12 }}>
                      {statusSub}
                    </Text>
                  </div>
                </div>
              </Card>

              {/* 第二部分：表格 */}
              <Card
                className="table-card"
                style={{ marginTop: 16 }}
                styles={{ body: { padding: 0, overflow: "hidden" } }}
                title={
                  <Space size={8}>
                    <span>提成明细</span>
                    <Tag id="countTag" color="blue" style={{ marginInlineEnd: 0, fontWeight: 400 }}>
                      {countText}
                    </Tag>
                  </Space>
                }
                extra={
                  <Space size={16} className="legend" aria-label="单元格图例">
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      <SelectOutlined /> 下拉可选
                    </Text>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      <EditOutlined /> 手动填写
                    </Text>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      <CalculatorOutlined /> 自动计算
                    </Text>
                  </Space>
                }
              >
                <LedgerTable
                  visible={visible}
                  dimension={appliedDim}
                  appliedSelected={appliedSelected}
                  appliedRange={appliedRangeStr || ["", ""]}
                  onRateChange={handleRateChange}
                  onSummaryChange={handleSummaryChange}
                  onRowChange={handleRowChange}
                  onReset={handleReset}
                />
                <div className="formula-bar" aria-label="计算口径">
                  <Text type="secondary" style={{ fontSize: 12, fontWeight: 600 }}>
                    计算口径
                  </Text>
                  {FORMULAS.map((f) => (
                    <Text key={f} type="secondary" style={{ fontSize: 12 }}>
                      {f}
                    </Text>
                  ))}
                </div>
              </Card>
            </>
          )}
        </Content>
      </Layout>
    </Layout>
  );
}
