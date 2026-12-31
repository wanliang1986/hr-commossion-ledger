import { Button, Card, Space, Tag, Typography, Upload } from "antd";
import { DownloadOutlined, InboxOutlined, UploadOutlined } from "@ant-design/icons";
import { downloadTemplate } from "../excel.js";

const { Text } = Typography;

const accept = ".xls,.xlsx";

/** 顶栏的上传 / 重新上传按钮 */
export function UploadTrigger({ onPick, parsing, hasData }) {
  return (
    <span id="uploadTrigger">
      <Upload
        accept={accept}
        showUploadList={false}
        multiple={false}
        beforeUpload={(file) => {
          onPick(file);
          return false; // 不走 antd 默认上传，交给本地解析
        }}
      >
        <Button id="uploadBtn" icon={<UploadOutlined />} loading={parsing}>
          {hasData ? "重新上传" : "上传 Excel"}
        </Button>
      </Upload>
    </span>
  );
}

/** 未上传数据时的首屏引导 */
export function UploadLanding({ onPick, parsing }) {
  return (
    <Card id="uploadLanding" className="upload-card" styles={{ body: { padding: 0 } }}>
      <Upload.Dragger
        id="uploadDragger"
        accept={accept}
        showUploadList={false}
        multiple={false}
        disabled={parsing}
        className="ledger-dragger"
        beforeUpload={(file) => {
          onPick(file);
          return false;
        }}
      >
        <p className="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p className="ant-upload-text">点击或拖拽 Excel 文件到此处上传</p>
        <p className="ant-upload-hint">
          读取工作表里的入职明细；上传完成后，人员名单与提成明细会自动生成。
        </p>
      </Upload.Dragger>
      <div className="upload-foot">
        <Space size={[6, 6]} wrap>
          <Text type="secondary" style={{ fontSize: 12 }}>
            必需列
          </Text>
          <Tag style={{ marginInlineEnd: 0 }}>Soucer / sourcer</Tag>
          <Tag style={{ marginInlineEnd: 0 }}>Client</Tag>
          <Tag style={{ marginInlineEnd: 0 }}>Name</Tag>
          <Tag style={{ marginInlineEnd: 0 }}>On Board Date</Tag>
          <Tag style={{ marginInlineEnd: 0 }}>GP</Tag>
          <Text type="secondary" style={{ fontSize: 12, marginInlineStart: 8 }}>
            可选列
          </Text>
          <Tag style={{ marginInlineEnd: 0 }}>业绩占比</Tag>
          <Tag style={{ marginInlineEnd: 0 }}>leader（团队 leader）</Tag>
          <Text type="secondary" style={{ fontSize: 12 }}>
            其余列忽略
          </Text>
        </Space>
        <Button icon={<DownloadOutlined />} onClick={downloadTemplate}>
          下载模板
        </Button>
      </div>
    </Card>
  );
}
