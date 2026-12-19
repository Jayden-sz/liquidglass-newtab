# 自定义卡片开发

内置的拖拽、吸附、缩放、编辑模式、朝向跟随、边缘反光、复制、显示开关都由外层 `WidgetCanvas` 与 `GlassCard` 提供，新卡片只需要写内容。

## 三步加一张卡片

1. 在 `src/widgets/custom/` 新建组件文件（可复制 `ExampleWidget.tsx` 起步）：

```tsx
import { GlassCard } from '../../components/GlassCard';
import { useAppStore } from '../../store/useAppStore';

export function MyWidget() {
  const pushToast = useAppStore((state) => state.pushToast);
  return (
    <GlassCard className="flex h-full w-full flex-col p-4" copyLabel="我的卡片">
      <p className="text-[10.5px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">
        My Card
      </p>
      <button type="button" onClick={() => pushToast({ title: '点到了', tone: 'ok' })}>
        点我
      </button>
    </GlassCard>
  );
}
```

2. 在 `src/widgets/custom/index.ts` 的 `CUSTOM_WIDGETS` 里追加一条：

```ts
{
  id: 'my-card',            // 唯一，会写进配置与存储键
  label: '我的卡片',         // 无障碍名称、编辑模式提示、复制按钮标签
  component: MyWidget,
  defaultW: 240, defaultH: 170,
  minW: 200, minH: 140,
  maxWidth: 480, maxH: 900,
  defaultX: 0.5, defaultY: 0.6,   // 卡片中心的相对坐标，0–1
  defaultEnabled: false,          // 默认不出现，用户在设置里打开
}
```

3. `npm run build` → 扩展页「重新加载」→ 新标签页。设置 → 组件里会出现这张卡的开关。

## 需要遵守的约定

- **材质用 `GlassCard`**：边框、透镜高光、边缘反光、复制按钮、光标变量都在里面。自己画一层 `div` 会失去统一的玻璃手感。
- **尺寸自适应**：卡片会被拉伸到任意宽高（最小 180×130 起）。用 `h-full w-full` + `flex` 布局，列表区加 `min-h-0 flex-1 overflow-y-auto`，不要把高度写死。
- **文案用主题变量**：`text-[rgb(var(--lg-fg-rgb))]`、`text-[rgb(var(--lg-fg-rgb)/0.6)]`。硬编码白色会在亮壁纸 + 藏青字体时看不见。
- **动效走 `useTransition(spring)`**：它同时处理「减弱动效」与速度偏好，别自己写死 duration。
- **编辑模式**：外层在编辑模式下会给卡片盖一层抓手。卡片内的按钮/输入框在编辑模式下不可点，这是预期行为。
- **持久化**：要存数据就加进 `useAppStore`，并在 `partialize` 与 `migrate` 里同步；不要把状态放在组件内还指望刷新后还在。
- **无障碍**：每个按钮要有 `aria-label` 或可见文字；`WidgetCanvas` 的 e2e 里有一条「不存在无文字无标签按钮」的断言。

## 可用的 store 能力

| 用途 | 字段 / 方法 |
| --- | --- |
| 轻提示 | `pushToast({ title, detail, tone })` |
| 打开设置 | `openSettings(true)` |
| 编辑模式 | `editMode`、`setEditMode` |
| 卡片显隐 / 尺寸 | `widgets`、`toggleWidget`、`setWidgetSize` |
| 便签 | `notes`、`addNote`、`updateNote`、`removeNote` |
| 待办 | `todo`、`addTodo`、`toggleTodo`、`removeTodo` |
| 天气 | `weather`、`setWeather` |
| 壁纸 | `bg`、`setBackground`、`syncBackground` |

## 排错

- 卡片不出现：检查 `defaultEnabled`，或到设置 → 组件里手动打开；改了 `id` 会当成新卡片。
- 位置重叠：设置 → 组件 → 重置布局，或直接在编辑模式里拖开。
- 内容溢出：把固定高度改成 `flex-1 min-h-0`，并给列表加 `overflow-y-auto no-scrollbar`。