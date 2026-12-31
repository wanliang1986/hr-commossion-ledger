import { useMemo } from "react";
import { Avatar, Button, Checkbox, Select, Typography } from "antd";

const { Text } = Typography;

export default function PeopleSelect({ groups, value, onChange }) {
  const allSelected = groups.length > 0 && value.length === groups.length;
  const options = useMemo(() => groups.map((g) => ({ value: g.id, label: g.name })), [groups]);
  const groupMap = useMemo(() => Object.fromEntries(groups.map((g) => [g.id, g])), [groups]);

  return (
    <div className="filter-item" id="peopleField">
      <Text type="secondary">人员名单</Text>
      <Select
        mode="multiple"
        allowClear
        showSearch={false}
        value={value}
        onChange={onChange}
        options={options}
        placeholder="请选择顾问"
        maxTagCount={3}
        maxTagPlaceholder={(omitted) => `+${omitted.length} 人`}
        style={{ width: 320 }}
        optionRender={(option) => {
          const g = groupMap[option.value];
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
                人员名单
              </Text>
              <Button
                type="link"
                size="small"
                onClick={() => onChange(allSelected ? [] : groups.map((g) => g.id))}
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
