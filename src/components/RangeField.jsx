import { useMemo } from "react";
import { DatePicker, Typography } from "antd";
import dayjs from "dayjs";

const { RangePicker } = DatePicker;
const { Text } = Typography;
const D = (s) => dayjs(s, "YYYY-MM-DD");

/**
 * 入职日期区间。预设项按「已上传数据的日期范围」生成：
 * 全部数据区间 / 最近 30 天 / 最近 90 天（以数据里最晚的入职日期为基准）。
 */
export default function RangeField({ value, onChange, dataRange }) {
  const presets = useMemo(() => {
    if (!dataRange || !dataRange[0] || !dataRange[1]) return [];
    const min = D(dataRange[0]);
    const max = D(dataRange[1]);
    const list = [{ label: "全部数据区间", value: [min, max] }];
    const d30 = max.subtract(29, "day");
    if (d30.isAfter(min)) list.push({ label: "最近 30 天", value: [d30, max] });
    const d90 = max.subtract(89, "day");
    if (d90.isAfter(min)) list.push({ label: "最近 90 天", value: [d90, max] });
    return list;
  }, [dataRange]);

  const start = value && value[0];
  const end = value && value[1];
  const days = start && end ? end.startOf("day").diff(start.startOf("day"), "day") + 1 : 0;

  return (
    <div className="filter-item" id="rangeField">
      <Text type="secondary">入职日期</Text>
      <RangePicker
        allowClear={false}
        format="YYYY-MM-DD"
        placeholder={["开始日期", "结束日期"]}
        presets={presets}
        value={value}
        style={{ width: 256 }}
        onChange={(vals) => {
          if (vals && vals[0] && vals[1]) onChange([vals[0].startOf("day"), vals[1].startOf("day")]);
        }}
        renderExtraFooter={() =>
          start && end ? (
            <Text type="secondary" style={{ fontSize: 12 }}>
              待确认 {start.format("YYYY-MM-DD")} → {end.format("YYYY-MM-DD")} · 共 {days} 天
            </Text>
          ) : null
        }
      />
    </div>
  );
}
