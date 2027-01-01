# upmore-game-minesweeper

面向 UPMORE 游戏接入约定的独立开源扫雷项目。项目是一个完全自理的静态前端游戏：玩法、界面、设置、音效、动画与语言都由游戏自身维护，平台只负责静态托管、审核展示和通用成绩服务。

## 功能

- 基础 9×9、中级 16×16、专家 16×30、满屏与自定义 5×5 至 60×60 棋盘
- 经典 Windows 扫雷像素界面与点阵数字，局部更新渲染
- 插旗模式、右键标记、数字快速展开与经典笑脸重开
- 分难度本地最佳用时记录（用时越短越好）
- 游戏内独立设置面板：字体风格、动画总开关、弹窗过渡与背景模糊、音效开关
- 中 / 英 / 日三语
- 结算时调用 `UpmoreGame` 公共成绩接口；本地独立运行时使用内置模拟榜单

## 本地运行

```bash
npm install
npm run dev
```

访问终端提示的本地地址（默认 `http://127.0.0.1:5301`）。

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
minesweeper/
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
      Minesweeper.vue
      Minesweeper.js
      Minesweeper.scss
      sound.js           独立合成音效工具
    platform/
      bridge.js          UPMORE 公共接口适配与本地模拟榜单
      storage.js         本地最佳成绩存储
      settings.js        游戏独立设置存储与生效工具
    i18n/
      index.js           三语切换与文案读取
      messages/          中英日文案
```

## 接入约定

游戏只通过 `window.UpmoreGame` 调用平台公共能力：

- `submitScore({ board, score, detail })`
- `getMyBest({ board })`
- `getLeaderboard({ board, limit })`（可选）
- `reportState('playing' | 'paused' | 'ended')`（可选）

本游戏的 `score` 为通关用时秒数，榜单按升序排序。`board` 取难度标识：`easy`、`medium`、`hard`，满屏与自定义模式在宿主环境下分别归入 `full`、`custom` 榜单，精确尺寸与雷数写入 `detail`；本地独立运行时按完整模式标识分榜。

心跳与玩家身份由平台宿主自动处理，游戏不接触 token、cookie 等敏感信息。未提供 `window.UpmoreGame` 时自动使用本地模拟榜单，方便独立运行调试。

## 许可

[MIT](./LICENSE)
