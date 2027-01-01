# upmore-games-h5

UPMORE 自研 H5 小游戏开源总仓。本仓库只存放纯 HTML5 游戏，每个游戏以短目录名独立存放，源码、说明文档、构建配置、版本日志、构建产物 `dist/`、游戏规则与素材随游戏目录一起维护；仅忽略不提交 `node_modules/` 等本地依赖与缓存目录。

后续如果出现 3D、Unity、桌面端等不同类型或体量的游戏，再按运行类型单独建仓（例如 `upmore-games-3d`、`upmore-games-desktop`），不混入本仓库。

## 游戏目录

| 目录 | 游戏 | 平台标识 | 本地端口 | 说明文档 |
| --- | --- | --- | --- | --- |
| `2048/` | 2048 | `game_2048` | 5299 | [README](./2048/README.md) |
| `minesweeper/` | 扫雷 | `minesweeper` | 5301 | [README](./minesweeper/README.md) |
| `snake/` | 贪吃蛇 | `snake` | 5302 | [README](./snake/README.md) |
| `snow-slope-adventure/` | 雪坡大冒险 | `snow_slope_adventure` | 5303 | [README](./snow-slope-adventure/README.md) |

## 目录约定

```text
upmore-games-h5/
├── README.md
├── .gitignore
├── 2048/                 # 游戏短名目录 与开源链接对应
│   ├── manifest.json     # 平台接入元信息
│   ├── update_log_list/  # 版本日志目录（update_log.json 放此目录 构建复制到 dist 根目录）
│   ├── 基础信息.md        # 基础信息（平台展示与开源说明）
│   ├── 使用说明.md        # 使用说明（构建复制到 dist 根目录）
│   ├── 开发说明.md        # 开发说明（构建复制到 dist 根目录）
│   ├── dist/             # 构建产物（随仓库提交 可直接部署或查看）
│   ├── 项目规则_2048.md   # 游戏专属开发规则（随仓库公开）
│   ├── public/assets/    # 图标与多尺寸预览图
│   ├── src/              # 游戏源码
│   ├── package.json
│   └── vite.config.js
├── minesweeper/          # 扫雷 结构同上
├── snake/                # 贪吃蛇 结构同上
├── snow-slope-adventure/ # 雪坡大冒险 结构同上
└── ...                   # 后续 H5 游戏按相同结构加入
```

- 游戏目录名使用短名（如 `2048/`、`minesweeper/`、`snow-slope-adventure/`），包名使用 `upmore-game-<slug>`。
- 每个游戏项目的 `vite.config.js` 配置独立端口，避免本地同时启动多个项目时端口冲突。
- `node_modules/` 等依赖与缓存目录不提交；`dist/` 构建产物与 `项目规则_*.md` 随仓库公开提交，方便直接查看、部署与了解实现约定：进入游戏目录执行 `npm install`，本地开发执行 `npm run dev`，构建执行 `npm run build`（产物位于该游戏目录 `dist/`，修改源码、配置或版本后必须重新构建并提交最新 `dist/`）。
- 游戏源码遵循 UPMORE 的接入约定，通过 `window.UpmoreGame` 调用平台公共能力，不直接依赖平台内部实现；游戏设置、音效、动画、三语与本地最佳成绩均由游戏自身维护。
- 游戏版本更新时同步修改该游戏 `manifest.json` 的 `version` 与 `update_log_list/update_log.json` 的最新记录，并重新构建提交 `dist/`。

## 开源链接约定

游戏在 UPMORE 平台配置的开源地址指向本仓库对应游戏目录，例如：

- GitHub：`https://github.com/Upmore-Lu/upmore-games-h5/tree/main/2048`
- Gitee：`https://gitee.com/upmore_lu_admin/upmore-game-h5/tree/main/2048`

其它游戏把末尾目录名替换为对应短名即可，两个平台统一使用 `main` 分支。

## 许可

各游戏的许可协议以对应游戏目录下的 `LICENSE` 为准。
