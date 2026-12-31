/* 静态配置：Excel 上传后由解析器按这些默认值生成 groups */

/** 业绩占比下拉档位（%）；Excel 里出现其它值时会在该行自动补进选项 */
export const RATE_OPTIONS = [15, 20, 25, 30, 35, 40];

/** sourcer 头像配色，按 sourcer 首次出现顺序循环取用（antd 预设色系） */
export const AVATAR_PALETTE = [
  { color: "#1677ff", soft: "#e6f4ff" }, // blue
  { color: "#722ed1", soft: "#f9f0ff" }, // purple
  { color: "#13c2c2", soft: "#e6fffb" }, // cyan
  { color: "#52c41a", soft: "#f6ffed" }, // green
  { color: "#fa8c16", soft: "#fff7e6" }, // orange
  { color: "#eb2f96", soft: "#fff0f6" }, // magenta
  { color: "#2f54eb", soft: "#f0f5ff" }, // geekblue
  { color: "#faad14", soft: "#fffbe6" }, // gold
];

/* 以下三项 Excel 里没有对应列，上传后按默认值初始化：
   - 组级（groups[].split/fx/cost）：按人员维度在 sourcer 小计行修改
   - 行级（rows[].split/fx/cost）：按团队 leader 维度在每笔入职行上修改，逐行独立、互不影响 */
export const DEFAULT_SPLIT = 40; // 分成比率 %
export const DEFAULT_FX = 7.18; // 汇率
export const DEFAULT_COST = 0; // 员工成本 ¥
export const DEFAULT_RATE = 25; // 业绩占比缺省值 %
