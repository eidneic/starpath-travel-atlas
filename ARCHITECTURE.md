# 星迹环球旅行足迹图鉴

`src/` 是日常开发入口。页面骨架、样式、数据和交互各有独立源文件，构建脚本将它们按固定顺序合成为可双击打开的 HTML。已提交的源码快照可在本地 Git 历史中查看。

## 功能索引

路径均相对于根目录。搜索方法名可直接定位逻辑。按钮及弹窗的 HTML 在模板中，事件绑定入口是 `UI.bindElements()`。

| 要修改的功能 | 打开这个文件 | 常用定位词 |
| --- | --- | --- |
| 页面骨架、弹窗 DOM、CDN 备用源 | `src/index.template.html` | 弹窗或按钮 ID、`__starpathLoadFallback` |
| 内联样式、响应式布局、视觉兜底 | `src/css/styles.css` | 类名、CSS 变量 |
| 主题、交通方式、心情、演示数据、34 省元数据 | `src/js/data/constants.js` | `THEMES`、`DEMO_STATE`、`CHINA_34_PROVINCES` |
| 内置城市及城市去重 | `src/js/data/cities.js` | `CITY_DATABASE` |
| 机场、机场国家 ISO 映射 | `src/js/data/airports.js` | `AIRPORT_DATABASE`、`AIRPORT_COUNTRY_ISO` |
| 内置机型、航司与联盟识别 | `src/js/data/aircraft.js` | `AIRCRAFT_MODEL_DATABASE`、`AirlineRecognizer` |
| 时区、距离、省份识别、底图缓存 | `src/js/core/geo.js` | `GeoUtils`、`ProvinceHelper`、`GeoDataCache` |
| 状态、照片、存档迁移、撤销、历史恢复点 | `src/js/core/storage.js` | `AppState`、`PhotoStore`、`StorageGuardian`、`UndoManager` |
| 音效、汇率、成就计算 | `src/js/core/services.js` | `SoundEngine`、`CurrencyRateService`、`AchievementEngine` |
| 地球与平面地图、画布交互、航线绘制 | `src/js/core/map-engine.js` | `MapEngine`、`loadGeoData`、`drawAirportFlights` |
| 初始化、点击绑定、城市侧栏及详情、弹窗栈、保存状态、Toast | `src/js/ui/ui-core.js` | `bindElements`、`renderDetailDrawer`、`updateSaveIndicators`、`showToast` |
| 机场模式、航班表单、CSV、路线编排、时光机及录像 | `src/js/ui/ui-flights.js` | `openFlightModal`、`parseCsvText`、`openAirportRouteManager`、`toggleTimeMachine` |
| 电子登机牌和票夹的折扇、堆叠、平铺和年度长图 | `src/js/ui/ui-boarding-pass.js` | `drawBoardingPassToCanvas`、`renderBoardingPassWallet`、`exportWalletYearLongImage` |
| 电子护照、签证章、地标和印章详情 | `src/js/ui/ui-passport.js` | `collectPassportStamps`、`drawPassportStampLandmark` |
| 照片墙和灯箱、省图鉴、成就、航空影像、机型、老熟机、主题集邮册 | `src/js/ui/ui-galleries.js` | `openPhotoGalleryModal`、`openProvinceAtlasModal`、`openAviationGalleryModal`、`openThemeCollectionsModal` |
| 旅行档案、游记时间轴、热力年历、年度总结、飞行图表 | `src/js/ui/ui-trips.js` | `openTripManagerModal`、`collectTripTimelineData`、`renderActivityHeatmap`、`computeWrappedData` |
| 旅行计划和预算、汇率展示、地图跳转、行李清单 | `src/js/ui/ui-planner.js` | `renderTripPlannerModal`、`openMapLaunchPicker`、`renderPlannerChecklists` |
| 旅行纪念册、封面、跨页排版和导出 | `src/js/ui/ui-photobook.js` | `rebuildAndRenderPhotobook`、`drawPhotobookSpreadOnCtx` |
| 海报、JSON 备份与恢复、全局搜索 | `src/js/ui/ui-export-search.js` | `renderPosterCanvas`、`executeValidatedJsonImport`、`renderGlobalSearchResults` |
| 启动、清单、Service Worker 与安装图标 | `src/js/app.js`、`src/sw.js`、`src/pwa/` | `setupPWA`、`runAppBoot`、`serveShell` |

## 修改与构建

1. 按功能打开表中的源文件。涉及按钮时，用按钮 ID 在模板和 `UI.bindElements()` 中定位入口，再打开实际处理方法的文件。
2. 在根目录执行 `node scripts/build.js`。构建使用 Node.js 内置模块，读取本地资源，校验脚本后输出模块清单、文件体积和 PWA 缓存版本。
3. 执行 `node scripts/build.js --check` 可检查现有产物是否与源码逐字节一致。双击 `dist/` 中的 `星迹环球旅行足迹图鉴 - Starpath Global Travel Footprint Atlas.html` 验证本地使用，或运行 `python -m http.server 8000 --bind 127.0.0.1 --directory dist`，通过 localhost 下的同名文件网址验证 PWA。
4. 提交源码时一并提交重新生成的单文件 HTML。发布 Release 时，用这份 HTML 作为离线下载附件，并核对附件和仓库文件的 SHA-256。

`scripts/build.js` 的 `modules` 数组是合成顺序。数据先于核心，对象定义先于启动。`ui-core.js` 创建 `UI`，其余 UI 文件通过 `Object.assign(UI, { … })` 扩展同一个对象。跨模块调用继续使用 `this.方法()` 或 `UI.方法()`。增加模块时，将它登记在依赖之后、`app.js` 之前。

## 使用、发布与存档

- **离线单文件** 可单独复制中英双语文件名的 HTML。打开后，Tailwind、地图运行库、字体、图标和底图均可从页面内获取。汇率刷新和外部地图跳转沿用原有联网行为。
- **PWA** 将整个 `dist/` 发布到同一个 HTTPS 路径。HTML、清单和图标一起预缓存。GitHub Pages 工作流使用 `node scripts/build.js --pages` 生成目录入口，页面会打开同一份单文件 HTML。 [GitHub Pages 入口文件说明](https://docs.github.com/zh/pages/getting-started-with-github-pages/creating-a-github-pages-site)
- **旧存档** 在旧页面打开「海报/存档」，导出完整 JSON，再从新页面的同一入口导入。浏览器可能按 `file://` 路径隔离存储，域名、协议或端口变化也会影响可见存储。若旧产物已清理，可把新 HTML 临时复制到原来的路径和文件名，再打开副本导出。
- **存储键** 主存档 `starpath_travel_map_save_v3` 使用 archive v13。其余 localStorage 键为 `starpath_backup_meta_v1`、`starpath_history_ring_v1`、`starpath_corrupted_raw_v1`、`starpath_fx_rates_v1` 和 `starpath_recent_searches_v1`。IndexedDB 库为 `starpath_photo_atlas_v1` 和 `starpath_geo_cache_v1`。

## 内联资源来源

`src/vendor/` 存放 Tailwind Play CDN 3.4.17、D3 7.9.2、TopoJSON Client 3.1.0、Font Awesome 6.5.2、Google Fonts 字体及样式、World Atlas 2.0.2 和 Natural Earth 省界数据。字体 CSS 中的 `starpath-font:` 引用由构建脚本解析成嵌入资源，浏览器使用本地 Blob URL。第三方许可证随资源保存，并写入成品 HTML。应用总是使用内联的省界数据作为省界来源，世界底图与运行库保留 CDN 备用源。

- 地图数据及其他内联资源来源见 [第三方声明](THIRD_PARTY_NOTICES.md)。
- 浏览器存储说明。 [MDN localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
