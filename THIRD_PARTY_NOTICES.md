# Third-Party Notices / 第三方声明

LiquidGlass NewTab 自身以 **MIT License** 发布（见 [`LICENSE`](LICENSE)）。本项目不包含任何需要付费、账号或在线服务的运行时依赖；扩展产物 `dist/` 内打包的开源组件如下，均以其原许可证分发。

## 随扩展打包的运行时依赖

| 组件 | 版本 | 许可证 | 用途 | 主页 |
| --- | --- | --- | --- | --- |
| react | 18.3.1 | MIT | UI 运行时 | https://github.com/facebook/react |
| react-dom | 18.3.1 | MIT | DOM 渲染 | https://github.com/facebook/react |
| scheduler | 0.23.2 | MIT | React 调度器（随 react-dom 引入） | https://github.com/facebook/react |
| framer-motion | 11.18.2 | MIT | 弹簧与过渡动画 | https://github.com/motiondivision/motion |
| motion-dom | 11.18.1 | MIT | framer-motion 的 DOM 动画底层 | https://github.com/motiondivision/motion |
| motion-utils | 11.18.1 | MIT | framer-motion 的公共工具 | https://github.com/motiondivision/motion |
| zustand | 5.1.0 | MIT | 本地状态管理 | https://github.com/pmndrs/zustand |

以上均为 MIT License：允许自由使用、复制、修改、合并、发布、分发、再许可与销售，须保留版权与许可声明，软件按「原样」提供、不附带任何担保。完整条款见各依赖包内的 `LICENSE` 文件与 https://opensource.org/license/mit 。

## 构建期工具（不进入扩展产物）

| 组件 | 版本 | 许可证 |
| --- | --- | --- |
| vite | 6.4.6 | MIT |
| @vitejs/plugin-react | 4.7.0 | MIT |
| typescript | 5.9.3 | Apache-2.0 |
| tailwindcss | 3.4.19 | MIT |
| postcss | 8.5.35 | MIT |
| autoprefixer | 10.7.1 | MIT |
| eslint | 9.39.4 | MIT |
| eslint-plugin-react-hooks | 5.2.0 | MIT |
| typescript-eslint | 8.75.0 | MIT |
| globals | 15.15.0 | MIT |
| @types/chrome | 0.0.287 | MIT |
| @types/node | 22.20.8 | MIT |
| @types/react | 18.3.32 | MIT |
| @types/react-dom | 18.3.7 | MIT |

## 设计参考（未复制代码）

README「设计参考」中列出的 StyleKit 风格页、`saicaca/fuwari`、`guanmo-ai/ui-moments` 仅作为视觉与交互语言参考，未包含其源码或衍生代码，因此不构成再分发。搜索联想、图标 SVG、线稿追踪与权限台账脚本均为本仓库自有实现。

## 许可一致性

- 项目根 `LICENSE`：MIT License。
- 本文件：随包运行时依赖全部为 MIT。
- `README.md`「许可证」一节与 `permissions-ledger.json` 的 `license` 字段均声明 MIT。
- 若未来修改项目许可证，需同步更新以上三处（`tools/verify-permissions.mjs` 会在构建前校验）。