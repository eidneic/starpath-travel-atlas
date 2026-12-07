# 第三方资源声明

项目源码采用 AGPL-3.0-only。随程序分发的地图数据、字体、图标和运行库沿用各自的授权。构建会将 `src/vendor/` 中的许可证与字体声明嵌入单文件 HTML。

| 资源 | 来源与授权 |
| --- | --- |
| Tailwind Play CDN 3.4.17 | [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss/tree/v3.4.17)，MIT，[随附许可证](src/vendor/tailwind-LICENSE.txt) |
| D3 7.9.2 | [D3](https://github.com/d3/d3/tree/v7.9.2)，ISC，[随附许可证](src/vendor/d3-LICENSE.txt) |
| TopoJSON Client 3.1.0 | [TopoJSON Client](https://github.com/topojson/topojson-client/tree/v3.1.0)，ISC，[随附许可证](src/vendor/topojson-client-LICENSE.txt) |
| World Atlas 2.0.2 | [World Atlas](https://github.com/topojson/world-atlas)，ISC，源图来自 Natural Earth，[随附许可证](src/vendor/world-atlas-LICENSE.txt) |
| Font Awesome Free 6.5.2 | [Font Awesome Free](https://github.com/FortAwesome/Font-Awesome/tree/6.5.2)，代码 MIT、字体 SIL OFL 1.1、图标 CC BY 4.0，[随附许可证](src/vendor/font-awesome-LICENSE.txt) |
| 内联字体 | [Google Fonts](https://github.com/google/fonts) 的 Inter、Noto Sans SC、Noto Serif SC、Ma Shan Zheng、Playfair Display 和 Great Vibes，SIL OFL 1.1，[随附声明](src/vendor/) |
| 省级示意底图 | [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) 1:10m 5.1.1，公有领域，[数据文件](src/vendor/china-provinces-natural-earth-5.1.1.geojson) |

## 省级示意底图来源

省界数据从 Admin 1 数据集按 `ADM0_A3=CHN` 选择 31 个标准省级记录，按 `ISO_3166_2` 对应应用的两位代码。从 Admin 0 Map Units 数据集按 `GU_A3` 选择 `HKG`、`MAC` 和 `TWN` 三项。保留 Polygon 与 MultiPolygon 的内外环，将坐标保留到小数点后五位，并使用应用原有的名称和代码。边界仅供个人足迹可视化。

| 输入 | SHA-256 |
| --- | --- |
| [Admin 1 States, Provinces](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip) | `efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05` |
| [Admin 0 Map Units](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_map_units.zip) | `45bebe2aaf8bf42b9daf4428594925bcb11eabd32fe9dc6e0acf681438053eb5` |
