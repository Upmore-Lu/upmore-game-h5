# upmore-game-snake

面向 UPMORE 游戏接入约定的独立开源贪吃蛇项目。项目是一个完全自理的静态前端游戏：玩法、界面、设置、音效、动画与语言都由游戏自身维护，平台只负责静态托管、审核展示和通用成绩服务。

## 功能

- 28×28 固定棋盘，悠闲、经典、极速三档速度模式
- 霓虹深空、薄荷晨光、像素街机、极简纸感四种棋盘视觉风格
- 普通果实与金果实计分，蛇身网格移动与平滑插值绘制
- 键盘方向键 / WASD、手机滑动与暂停续玩
- 游戏内独立设置面板：视觉风格、动画总开关、音效开关
- 中 / 英 / 日三语
- 结算时调用 `UpmoreGame` 公共成绩接口；本地独立运行时使用内置模拟榜单

## 本地运行

```bash
npm install
npm run dev
```

访问终端提示的本地地址（默认 `http://127.0.0.1:5302`）。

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
snake/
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
      SnakeGame.vue
      SnakeGame.js
      SnakeGame.scss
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

本游戏的 `board` 取速度模式标识：`easy`、`classic`、`extreme`，`score` 为当局得分，榜单按降序排序。本地独立运行时按模式分别保存模拟榜单。

心跳与玩家身份由平台宿主自动处理，游戏不接触 token、cookie 等敏感信息。未提供 `window.UpmoreGame` 时自动使用本地模拟榜单，方便独立运行调试。

## 许可

[MIT](./LICENSE)
