# 星迹 · 环球旅行足迹图鉴

在 3D 地球上点亮到过的城市，画出自己的飞行路线，把每一次旅程整理成可回看的旅行手账。星迹图鉴可以在浏览器里打开，也可以保存为单文件，带到没有网络的地方使用。

**内置 707 个城市与景区、409 座机场，支持添加自定义地点。** 从周末周边游到跨洲航线，都能用同一份图鉴记录。

![暗夜星辉主题下的 3D 地球和示例航线](docs/screenshots/night-globe.png)

[在线打开](https://eidneic.github.io/starpath-travel-atlas/) · [打开单文件](https://eidneic.github.io/starpath-travel-atlas/%E6%98%9F%E8%BF%B9%E7%8E%AF%E7%90%83%E6%97%85%E8%A1%8C%E8%B6%B3%E8%BF%B9%E5%9B%BE%E9%89%B4%20-%20Starpath%20Global%20Travel%20Footprint%20Atlas.html) · [本地打包](#本地开发)

## 可以做什么

- **点亮足迹**　在 3D 地球或 2D 地图上查看去过的地方。为同一城市记录多次到访，收藏想去的地方，查看 34 省级图鉴。
- **记录飞行**　录入起降机场、航班号和机型，查看飞行里程、机场和航司分布。热力航线支持自选配色中心，也可按航司配色。
- **整理旅行**　管理游记、照片、行李清单和多币种预算，制作登机牌、电子护照、海报和旅行纪念册。
- **切换主题**　暗夜星辉突出星空和航线，极光深空以冷色光影呈现，复古羊皮采用暖调纸面和墨色。

| 复古羊皮主题 | 航班统计 | 手机端足迹地图 |
| --- | --- | --- |
| ![复古主题下的全球足迹地图](docs/screenshots/retro-atlas.png) | ![跨洲航线与统计抽屉](docs/screenshots/flight-dashboard.png) | ![375 像素宽的极光主题地球](docs/screenshots/mobile-view.png) |

截图展示覆盖六大洲、40 座城市和 30 段航班的虚构旅程。首次打开时的内置样例也为虚构。

## 开始使用

### 在线打开或保存单文件

打开 [在线图鉴](https://eidneic.github.io/starpath-travel-atlas/) 即可使用。若要保存离线副本，在电脑上打开 [单文件页面](https://eidneic.github.io/starpath-travel-atlas/%E6%98%9F%E8%BF%B9%E7%8E%AF%E7%90%83%E6%97%85%E8%A1%8C%E8%B6%B3%E8%BF%B9%E5%9B%BE%E9%89%B4%20-%20Starpath%20Global%20Travel%20Footprint%20Atlas.html)，按 `Ctrl+S`（macOS 按 `⌘S`），在有格式选项时选择「仅 HTML」。以后双击保存的 HTML 即可离线使用，分享离线版时也可以直接发送这份文件。

### 记录第一座城市和一段航班

1. 在顶部搜索城市，打开详情后选「点亮这座城市」或「新增到访」，填写日期、交通方式及可选备注。
2. 切到机场模式，选「新增航班」，填写起降机场、日期与航班号。舱位、机型和影像可按需填写。热力航线旁可输入并选择配色中心城市，默认上海。手机端在「工具」里选择。
3. 用右上角主题入口切换暗夜、极光与羊皮主题。

### 备份和恢复

1. 打开「海报/存档」，选择完整存档，下载 JSON。请把它放在自己的备份位置，完整存档可能包含行程、照片和预算。
2. 转移设备、浏览器或网址时，在新位置打开同一入口，选择导入 JSON。需要保留两处已有数据时选智能合并；要用备份恢复整份记录时选完整覆盖，操作前先导出当前记录。

### 安装到手机主屏幕

在手机浏览器打开 [在线图鉴](https://eidneic.github.io/starpath-travel-atlas/)。Android Chrome 可从菜单选「添加到主屏幕」或「安装」。iPhone Safari 可在「分享」菜单选「添加到主屏幕」。首次联网打开后，应用会缓存页面、底图和安装资源，方便下次离线打开。

## 数据隐私

足迹、航班、照片和预算只保存在当前浏览器的本地存储中。应用不会把这些记录上传到服务器，GitHub Pages 只提供应用页面。设备、浏览器、网站地址或离线文件路径变化后，请用完整 JSON 转移记录。查看实时汇率和备用资源可能需要联网。主动打开第三方地图时，该地图服务会收到你选择的地点。

## 本地开发

使用 Node.js 24。构建使用 Node.js 内置模块和仓库随附的资源。

```sh
node scripts/build.js
node scripts/build.js --check
```

双击 `dist/` 中的 `星迹环球旅行足迹图鉴 - Starpath Global Travel Footprint Atlas.html` 预览。若要部署目录首页与 PWA，执行 `node scripts/build.js --pages`，然后将整个 `dist/` 部署到同一个 HTTPS 路径。源码位置和修改入口见 [架构索引](ARCHITECTURE.md)。

## 开源许可

Copyright © 2026 eidneic。项目源码采用 [GNU AGPL 3.0](LICENSE)（`AGPL-3.0-only`）。内联库、字体、图标和地图数据沿用各自的许可，详见 [第三方资源声明](THIRD_PARTY_NOTICES.md)。
