import { Avatar, Layout, Menu } from "antd";
import {
  AppstoreOutlined,
  BarChartOutlined,
  FileTextOutlined,
  SettingOutlined,
  ShopOutlined,
  TeamOutlined,
} from "@ant-design/icons";

const { Sider } = Layout;

const NAV_ITEMS = [
  { key: "home", icon: <AppstoreOutlined />, label: "工作台" },
  { key: "ledger", icon: <FileTextOutlined />, label: "提成结算" },
  { key: "people", icon: <TeamOutlined />, label: "顾问管理" },
  { key: "clients", icon: <ShopOutlined />, label: "客户与职位" },
  { key: "reports", icon: <BarChartOutlined />, label: "报表中心" },
  { key: "rules", icon: <SettingOutlined />, label: "规则设置" },
];

export default function SideRail() {
  return (
    <Sider className="app-sider" width={192} breakpoint="lg" collapsedWidth={0}>
      <div className="sider-logo" title="MERIT 结算台">
        <span className="sider-logo-mark">M</span>
        <span>MERIT 结算台</span>
      </div>
      <Menu theme="dark" mode="inline" selectedKeys={["ledger"]} items={NAV_ITEMS} />
      <div className="sider-user">
        <Avatar size={32} style={{ background: "#1677ff", flex: "none" }}>
          风
        </Avatar>
        <div>
          <div>风冷冷</div>
          <small>管理员</small>
        </div>
      </div>
    </Sider>
  );
}
