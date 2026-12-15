# nitrowater-static

NitroWater 的静态门户站点，专门为中国大陆用户打造。

这是一个纯静态工具与实验入口，目前包含：

- **插件文档**：VeloChatX 的说明、配置与指令
- **离线工具箱**：压缩、转换等常用服务器工具，直接在浏览器本地运行
- **实验室**：Voronoi 图、Delaunay 三角剖分、柏林噪声地形、Minecraft 式小镇生成与 Nitro Battle Demo（`/play/`）

文档、工具箱和实验室都是独立部署的静态站点或入口，本项目负责导航、备案信息展示和引流。没有后端、没有登录、没有数据库。

## 实验室

`/play` 是实验聚合页。整站是单入口 SPA，Vue Router 使用 history 路由提供干净路径；nginx 与 GitHub Pages 的 `404.html` 负责深链接回退：

| 路径 | 内容 |
| --- | --- |
| `/play` | 实验室聚合页 |
| `/play/terrain-generator/voronoi` | Voronoi 图、Delaunay 三角剖分与 A* 寻路，可切换环面 / 平面边界，并可选叠加生物群系地形层 |
| `/play/terrain-generator/noise` | 柏林噪声地形：多八度噪声、生物群系与季节积雪 |
| `/play/maze/prim` | 随机化 Prim 迷宫：随机起点逐步开凿通路，生成连通无环迷宫 |
| `/play/town` | 区块小镇生成：结构锚点 + 晶格空间殖民，按区块加载且跨区块连续；叠加生物群系地形与溯源河流（spring tracing + 流量叠加） |
| `/play/demo/nitro-battle/` | Nitro Battle：独立静态包 Demo（外部部署） |

Demo 源码位于 `src/play/`，统一入口为根目录 `index.html`；算法实现按包拆在 `src/algorithms/`（`noise`、`voronoi`、`pathfinding`、`terrain`、`maze`、`town`）。新增 demo 的目录、注册和页面骨架规范见 `src/play/README.md`。地形生成会等到画布进入视口后才执行，避免拖慢门户首屏。

Nitro Battle 的入口地址由 `VITE_NITRO_BATTLE_URL` 配置，默认指向主站 edge 挂载的 `https://nitrowater.cn/play/demo/nitro-battle/`（见 `deploy/docker/docker-compose.yml`）。

## 相关链接

完整项目、源码与更新请见主仓库：

**https://github.com/Danburen/nitrowater**

## 本地运行

```bash
npm install
npm run dev     # http://localhost:5273
npm run build   # 构建产物输出到 dist/
```

站点外链通过构建期环境变量配置（如 `VITE_DOCS_URL`、`VITE_TOOLS_URL`、`VITE_NITRO_BATTLE_URL`），默认值见 `src/config/links.ts`。
## License

MIT
