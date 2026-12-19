import type { WidgetMeta } from '../registry';
import { ExampleWidget } from './ExampleWidget';

/**
 * 自定义卡片入口：把组件写进这个目录，然后在这里追加一条 WidgetMeta 即可。
 * - 不想默认出现就把 defaultEnabled 设为 false，用户可在设置 →「卡片」里打开。
 * - 布局坐标用 defaultX / defaultY（0–1 的卡片中心比例）。
 * 详细步骤见 docs/custom-widgets.md。
 */
export const CUSTOM_WIDGETS: WidgetMeta[] = [
  {
    id: 'example',
    label: '示例卡片',
    component: ExampleWidget,
    defaultW: 240,
    defaultH: 170,
    minW: 200,
    minH: 140,
    maxH: 900,
    maxWidth: 480,
    defaultX: 0.5,
    defaultY: 0.6,
    defaultEnabled: false,
  },
];