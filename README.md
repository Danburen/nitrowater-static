# nitrowater-static

NitroWater 的静态门户站点，专门为中国大陆用户打造。

这是一个纯静态工具箱入口，目前包含：

- **插件文档**：VeloChatX 的说明、配置与指令
- **离线工具箱**：压缩、转换等常用服务器工具，直接在浏览器本地运行

文档和工具箱都是独立部署的静态站点，本项目只负责导航、备案信息展示和引流。没有后端、没有登录、没有数据库。

## 相关链接

完整项目、源码与更新请见主仓库：

**https://github.com/Danburen/nitrowater**

## 本地运行

```bash
npm install
npm run dev     # http://localhost:5273
npm run build   # 构建产物输出到 dist/
```

站点外链通过构建期环境变量配置（如 `VITE_DOCS_URL`、`VITE_TOOLS_URL`），默认值见 `src/config/links.ts`。
## License

MIT
