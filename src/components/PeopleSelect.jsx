import { useMemo } from "react";
import { Avatar, Button, Checkbox, Select, Typography } from "antd";

const { Text } = Typography;

/**
 * 维度实体多选：按人员维度时列出 sourcer，按团队 leader 维度时列出 leader。
 * 选项里只保留复选框 + 首字头像 + 姓名（不放笔数/金额等附加信息）。
 */
export default function PeopleSelect({
  entities,
  value,
  onChange,
  label = "人员名单",
  popupTitle = "人员名单",
  placeholder = "请选择顾问",
}) {
  const allSelected = entities.length > 0 && value.length === entities.length;
  const options = useMemo(() => entities.map((g) => ({ value: g.id, label: g.name })), [entities]);
  const entityMap = useMemo(() => Object.fromEntries(entities.map((g) => [g.id, g])), [entities]);

  return (
    <div className="filter-item" id="peopleField">
      <Text type="secondary">{label}</Text>
      <Select
        mode="multiple"
        allowClear
        showSearch={false}
        value={value}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        maxTagCount={2}
        maxTagPlaceholder={(omitted) => `+${omitted.length} 位`}
        style={{ width: 300 }}
        optionRender={(option) => {
          const g = entityMap[option.value];
          if (!g) return option.label;
          return (
            <span className="person-option">
              <Checkbox checked={value.includes(option.value)} onChange={() => {}} />
              <Avatar size={22} style={{ background: g.soft, color: g.color, fontSize: 12, flex: "none" }}>
                {g.name.slice(0, 1).toUpperCase()}
              </Avatar>
              <span>{g.name}</span>
            </span>
          );
        }}
        popupRender={(menu) => (
          <>
            <div className="people-pop-head">
              <Text strong style={{ fontSize: 13 }}>
                {popupTitle}
              </Text>
              <Button
                type="link"
                size="small"
                onClick={() => onChange(allSelected ? [] : entities.map((g) => g.id))}
              >
                {allSelected ? "清空" : "全选"}
              </Button>
            </div>
            {menu}
          </>
        )}
      />
    </div>
  );
}
