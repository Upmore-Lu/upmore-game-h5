# upmore-game-2048

面向 UPMORE 游戏接入约定的独立开源 2048 项目。项目是一个完全自理的静态前端游戏：玩法、界面、设置、音效、动画与语言都由游戏自身维护，平台只负责静态托管、审核展示和通用成绩服务。

## 功能

- 4×4、5×5、8×8 与自定义 3×3 至 12×12 棋盘
- 滑动合并、方块位移动画、新块生长与合并柔光
- 2048 达成后继续挑战，支持无上限合成 4096、8192 及更高数值
- 当前分数、分尺寸本地最佳、最大方块 HUD
- 键盘方向键 / WASD、手机滑动与多指保护
- 游戏内独立设置面板：动画总开关、方块滑动、生成与合并高亮、弹窗过渡与背景模糊、音效开关、界面语言
- 中 / 英 / 日三语
- 结算时调用 `UpmoreGame` 公共成绩接口；本地独立运行时使用内置模拟榜单

## 本地运行

```bash
npm install
npm run dev
```

访问终端提示的本地地址（默认 `http://127.0.0.1:5299`）。

## 构建提交包

```bash
npm run build
```

构建产物位于 `dist/`，根目录会自动包含：

```text
index.html
manifest.json
update_log.json
assets/
基础信息.md
使用说明.md
开发说明.md
```

将 `dist/` 目录内的文件压缩为 ZIP 后即可在平台提交审核。更新代码包时请同步升级 `manifest.json` 中的 `version`，并在 `update_log_list/update_log.json` 顶部新增对应版本日志。

## 项目结构

```text
2048/
  package.json
  vite.config.js
  index.html
  manifest.json          平台提交元信息与榜单声明
  update_log_list/update_log.json  版本日志（必须，构建时复制为 dist/update_log.json）
  README.md
  LICENSE
  基础信息.md            基础信息（平台展示与开源说明）
  使用说明.md            使用说明（同步到 dist 供平台解析）
  开发说明.md            开发说明（同步到 dist 供平台解析）
  public/assets/         图标与多尺寸预览图
  src/
    main.js
    App.vue
    App.scss
    game/
      Game2048.vue
      Game2048.js
      Game2048.scss
      settings.js        游戏独立设置存储
      sound.js           独立合成音效工具
    platform/
      bridge.js          UPMORE 公共接口适配与本地模拟榜单
      storage.js         本地最佳成绩存储
    i18n/
      index.js           中英日三语
```

## 接入约定

游戏只通过 `window.UpmoreGame` 调用平台公共能力：

- `submitScore({ board, score, detail })`
- `getMyBest({ board })`
- `getLeaderboard({ board, limit })`（可选）
- `reportState('playing' | 'paused' | 'ended')`（可选）

心跳与玩家身份由平台宿主自动处理，游戏不接触 token、cookie 等敏感信息。未提供 `window.UpmoreGame` 时自动使用本地模拟榜单，方便独立运行调试。

## 许可

[MIT](./LICENSE)
