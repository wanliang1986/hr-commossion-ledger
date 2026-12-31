/* 采用 antd 默认主题（品牌蓝 #1677ff / 默认圆角 / 默认字号），
   仅收紧表格单元格横向内边距，让 14 列在 1440 宽的 200 侧栏布局里一屏放下、不横向滚动 */
export const themeConfig = {
  components: {
    Table: {
      cellPaddingInline: 10,
      cellPaddingInlineMD: 6,
      cellPaddingInlineSM: 6,
      cellPaddingBlockMD: 8,
    },
  },
};
