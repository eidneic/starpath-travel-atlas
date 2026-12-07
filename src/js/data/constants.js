    /* ======================== 1. 视觉主题、交通方式与全局常量配置 ======================== */
    const THEME_ORDER = ['night', 'aurora', 'vintage'];

    const THEMES = {
        night: {
            name: '暗夜星辉',
            isLight: false,
            bgTop: '#040814',
            bgBottom: '#0b152b',
            showStars: true,
            atmosphereColor: 'rgba(56, 189, 248, 0.22)',
            oceanInner: '#0f2144',
            oceanOuter: '#060e20',
            graticule: 'rgba(148, 163, 184, 0.08)',
            landFill: '#182640',
            landStroke: 'rgba(148, 163, 184, 0.28)',
            provinceStroke: 'rgba(148, 163, 184, 0.24)',
            visitedCountryFill: 'rgba(245, 158, 11, 0.28)',
            visitedCountryStroke: 'rgba(251, 191, 36, 0.72)',
            visitedProvinceStroke: 'rgba(253, 224, 71, 0.42)',
            visitedProvinceFill: 'rgba(245, 158, 11, 0.38)',
            arcColor: 'rgba(251, 191, 36, 0.55)',
            arcPlane: '#fef08a',
            cityUnvisited: 'rgba(148, 163, 184, 0.52)',
            cityWishlist: '#f472b6',
            cityVisitedCore: '#fffbeb',
            cityVisitedGlow: '#fbbf24',
            cityHome: '#34d399',
            labelBg: 'rgba(8, 15, 32, 0.82)',
            labelBorder: 'rgba(251, 191, 36, 0.45)',
            labelText: '#fef3c7'
        },
        aurora: {
            name: '极光深空',
            isLight: false,
            bgTop: '#040a12',
            bgBottom: '#071d29',
            showStars: true,
            atmosphereColor: 'rgba(45, 212, 191, 0.25)',
            oceanInner: '#0c2b3a',
            oceanOuter: '#04121b',
            graticule: 'rgba(94, 234, 212, 0.08)',
            landFill: '#12313f',
            landStroke: 'rgba(94, 234, 212, 0.28)',
            provinceStroke: 'rgba(94, 234, 212, 0.24)',
            visitedCountryFill: 'rgba(45, 212, 191, 0.26)',
            visitedCountryStroke: 'rgba(94, 234, 212, 0.78)',
            visitedProvinceStroke: 'rgba(153, 246, 228, 0.42)',
            visitedProvinceFill: 'rgba(45, 212, 191, 0.36)',
            arcColor: 'rgba(56, 189, 248, 0.6)',
            arcPlane: '#a5f3fc',
            cityUnvisited: 'rgba(148, 163, 184, 0.5)',
            cityWishlist: '#e879f9',
            cityVisitedCore: '#ecfeff',
            cityVisitedGlow: '#2dd4bf',
            cityHome: '#fbbf24',
            labelBg: 'rgba(6, 22, 30, 0.84)',
            labelBorder: 'rgba(45, 212, 191, 0.48)',
            labelText: '#ccfbf1'
        },
        vintage: {
            name: '复古羊皮',
            isLight: true,
            bgTop: '#efe4cf',
            bgBottom: '#e2d0b0',
            showStars: false,
            atmosphereColor: 'rgba(180, 130, 70, 0.2)',
            oceanInner: '#e7dcc5',
            oceanOuter: '#d4c1a0',
            graticule: 'rgba(120, 92, 60, 0.14)',
            landFill: '#f5ebd6',
            landStroke: 'rgba(120, 92, 60, 0.42)',
            provinceStroke: 'rgba(120, 92, 60, 0.3)',
            visitedCountryFill: 'rgba(217, 119, 6, 0.26)',
            visitedCountryStroke: 'rgba(180, 83, 9, 0.78)',
            visitedProvinceStroke: 'rgba(180, 83, 9, 0.45)',
            visitedProvinceFill: 'rgba(217, 119, 6, 0.34)',
            arcColor: 'rgba(180, 83, 9, 0.58)',
            arcPlane: '#b45309',
            cityUnvisited: 'rgba(120, 92, 60, 0.48)',
            cityWishlist: '#db2777',
            cityVisitedCore: '#7c2d12',
            cityVisitedGlow: '#d97706',
            cityHome: '#059669',
            labelBg: 'rgba(255, 250, 240, 0.9)',
            labelBorder: 'rgba(180, 83, 9, 0.45)',
            labelText: '#451a03'
        }
    };

    const AIRPORT_MAP_COLORS = Object.freeze({
        countryFill: 'rgba(56, 189, 248, 0.17)',
        countryStroke: 'rgba(125, 211, 252, 0.48)',
        provinceFill: 'rgba(14, 165, 233, 0.38)',
        provinceStroke: 'rgba(125, 211, 252, 0.92)',
        vintage: Object.freeze({
            countryFill: 'rgba(2, 132, 199, 0.24)',
            countryStroke: 'rgba(3, 105, 161, 0.72)',
            provinceFill: 'rgba(3, 105, 161, 0.40)',
            provinceStroke: 'rgba(3, 105, 161, 0.88)'
        })
    });

    const TRANSPORT_MODES = Object.freeze({
        '':      { key: '',      emoji: '✦', label: '默认星迹', fa: 'fa-location-arrow', dash: [4, 4] },
        'plane': { key: 'plane', emoji: '✈️', label: '飞机',     fa: 'fa-plane',          dash: [5, 4] },
        'train': { key: 'train', emoji: '🚄', label: '高铁/火车', fa: 'fa-train-subway',   dash: [8, 2.5] },
        'car':   { key: 'car',   emoji: '🚗', label: '自驾/公路', fa: 'fa-car-side',       dash: [2.5, 3] },
        'ship':  { key: 'ship',  emoji: '🚢', label: '邮轮/轮渡', fa: 'fa-ship',           dash: [6, 3, 1.5, 3] },
        'walk':  { key: 'walk',  emoji: '🚶', label: '徒步/骑行', fa: 'fa-person-hiking',  dash: [1.5, 3.5] }
    });
    const TRANSPORT_ORDER = ['', 'plane', 'train', 'car', 'ship', 'walk'];

    const MOOD_TAGS = [
        '城市漫步', '自然风光', '美食之旅', '人文古迹',
        '摄影打卡', '海岛度假', '滑雪/户外', '独自旅行',
        '好友同行', '亲子家庭', '出差顺游', '还会再来'
    ];

    /* ======================== 3.3 中国 34 省级行政区标准图鉴与海岛/填海坐标容错 ======================== */
    const CHINA_34_PROVINCES = [
        { code: '31', name: '上海', full: '上海市', region: '华东', lon: 121.4737, lat: 31.2304 },
        { code: '32', name: '江苏', full: '江苏省', region: '华东', lon: 118.7969, lat: 32.0603 },
        { code: '33', name: '浙江', full: '浙江省', region: '华东', lon: 120.1551, lat: 30.2741 },
        { code: '34', name: '安徽', full: '安徽省', region: '华东', lon: 117.2272, lat: 31.8206 },
        { code: '35', name: '福建', full: '福建省', region: '华东', lon: 119.2965, lat: 26.0745 },
        { code: '36', name: '江西', full: '江西省', region: '华东', lon: 115.8582, lat: 28.6829 },
        { code: '37', name: '山东', full: '山东省', region: '华东', lon: 117.1201, lat: 36.6512 },
        { code: '11', name: '北京', full: '北京市', region: '华北', lon: 116.4074, lat: 39.9042 },
        { code: '12', name: '天津', full: '天津市', region: '华北', lon: 117.2000, lat: 39.1333 },
        { code: '13', name: '河北', full: '河北省', region: '华北', lon: 114.5149, lat: 38.0428 },
        { code: '14', name: '山西', full: '山西省', region: '华北', lon: 112.5489, lat: 37.8706 },
        { code: '15', name: '内蒙古', full: '内蒙古自治区', region: '华北', lon: 111.7492, lat: 40.8426 },
        { code: '41', name: '河南', full: '河南省', region: '华中', lon: 113.6254, lat: 34.7466 },
        { code: '42', name: '湖北', full: '湖北省', region: '华中', lon: 114.3055, lat: 30.5928 },
        { code: '43', name: '湖南', full: '湖南省', region: '华中', lon: 112.9388, lat: 28.2282 },
        { code: '44', name: '广东', full: '广东省', region: '华南', lon: 113.2644, lat: 23.1291 },
        { code: '45', name: '广西', full: '广西壮族自治区', region: '华南', lon: 108.3665, lat: 22.8170 },
        { code: '46', name: '海南', full: '海南省', region: '华南', lon: 110.1983, lat: 20.0440 },
        { code: '50', name: '重庆', full: '重庆市', region: '西南', lon: 106.5516, lat: 29.5630 },
        { code: '51', name: '四川', full: '四川省', region: '西南', lon: 104.0665, lat: 30.5728 },
        { code: '52', name: '贵州', full: '贵州省', region: '西南', lon: 106.6302, lat: 26.6470 },
        { code: '53', name: '云南', full: '云南省', region: '西南', lon: 102.8329, lat: 24.8801 },
        { code: '54', name: '西藏', full: '西藏自治区', region: '西南', lon: 91.1322, lat: 29.6604 },
        { code: '61', name: '陕西', full: '陕西省', region: '西北', lon: 108.9398, lat: 34.3416 },
        { code: '62', name: '甘肃', full: '甘肃省', region: '西北', lon: 103.8343, lat: 36.0611 },
        { code: '63', name: '青海', full: '青海省', region: '西北', lon: 101.7782, lat: 36.6171 },
        { code: '64', name: '宁夏', full: '宁夏回族自治区', region: '西北', lon: 106.2309, lat: 38.4872 },
        { code: '65', name: '新疆', full: '新疆维吾尔自治区', region: '西北', lon: 87.6168, lat: 43.8256 },
        { code: '21', name: '辽宁', full: '辽宁省', region: '东北', lon: 123.4315, lat: 41.8057 },
        { code: '22', name: '吉林', full: '吉林省', region: '东北', lon: 125.3235, lat: 43.8171 },
        { code: '23', name: '黑龙江', full: '黑龙江省', region: '东北', lon: 126.6424, lat: 45.7567 },
        { code: '81', name: '香港', full: '香港特别行政区', region: '港澳台', lon: 114.1694, lat: 22.3193 },
        { code: '82', name: '澳门', full: '澳门特别行政区', region: '港澳台', lon: 113.5439, lat: 22.1987 },
        { code: '71', name: '台湾', full: '台湾省', region: '港澳台', lon: 121.5654, lat: 25.0330 }
    ];

    // 公开演示用的虚构到访记录。
    const DEMO_STATE = {
        homeCityId: 'cn_shanghai',
        visited: {
            cn_shanghai: { date: '2024-03-06', days: 3, rating: 5, transport: '', tags: ['城市漫步'], notes: '把轮渡的倒影画进了手账。' },
            cn_chengdu: { date: '2024-03-11', days: 4, rating: 5, transport: 'plane', tags: ['美食之旅'], notes: '在细雨里喝了一杯盖碗茶。' },
            cn_kunming: { date: '2024-03-17', days: 3, rating: 4, transport: 'train', tags: ['自然风光'], notes: '傍晚的湖面像一张淡蓝色的纸。' },
            sg_singapore: { date: '2024-05-19', days: 4, rating: 5, transport: 'plane', isEntry: true, tags: ['摄影打卡'], notes: '沿着滨海步道走到灯光亮起。' },
            au_sydney: { date: '2024-05-24', days: 5, rating: 5, transport: 'plane', isEntry: true, tags: ['自然风光'], notes: '在海边等到第一阵晨风。' },
            nz_auckland: { date: '2024-05-31', days: 3, rating: 4, transport: 'plane', isEntry: true, tags: ['城市漫步'], notes: '沿港口数了六艘归来的帆船。' },
            jp_tokyo: { date: '2024-09-12', days: 5, rating: 5, transport: 'plane', isEntry: true, tags: ['城市漫步'], notes: '在街角旧书店遇见一本图册。' },
            ae_dubai: { date: '2024-10-08', days: 2, rating: 4, transport: 'plane', isEntry: true, tags: ['摄影打卡'], notes: '落日把海湾的屋顶染成铜色。' },
            it_rome: { date: '2024-10-11', days: 5, rating: 5, transport: 'plane', isEntry: true, tags: ['人文古迹'], notes: '穿过几条石板小巷，记下喷泉的声音。' },
            es_barcelona: { date: '2024-10-18', days: 4, rating: 5, transport: 'plane', isEntry: true, tags: ['人文古迹'], notes: '在老城区看阳光移过彩色窗玻璃。' },
            ca_vancouver: { date: '2025-02-06', days: 6, rating: 4, transport: 'plane', isEntry: true, tags: ['自然风光'], notes: '绕着海堤散步，远处的山刚刚落雪。' },
            us_sanfrancisco: { date: '2025-02-14', days: 4, rating: 5, transport: 'plane', isEntry: true, tags: ['城市漫步'], notes: '在薄雾散开前搭了一段缆车。' }
        },
        wishlist: {
            cn_xian: true,
            pt_lisbon: true,
            ke_nairobi: true,
            cl_santiago: true
        },
        customCities: []
    };
