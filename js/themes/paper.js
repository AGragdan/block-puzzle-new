export const paperTheme = {
    id: 'paper',
    name: 'Небо',
    background: 0xE9F4FD,                                   // светло-голубой фон
    backgroundGradient: { top: 0xF4FBFF, bottom: 0xCEE6F7 }, // мягкий градиент по фону
    boardBg: 0xC9E2F3,                                     // поле — тот же голубой, чуть глубже
    gridColor: 0xA9CCDF,

    // Чистые цвета, как тайлы Gardenscapes
    palette: [
        0x4CAF50, // Сочный зелёный
        0xFF9800, // Тёплый оранжевый
        0x29B6F6, // Яркий голубой
        0xAB47BC, // Насыщенный фиолетовый
        0xFFC107, // Солнечный жёлтый
        0xEF5350, // Алый/коралловый
        0xEC407A, // Яркий розовый
    ],

    block: {
        cornerRadius:0.15,
        strokeColor: null,
        strokeWidth: 0,
        alpha: 1,
        shadow: { color: 0x000000, alpha: 0.15, offsetX: 2, offsetY: 3 },
        edgeHighlight: true,
        //bevel: true,
        innerStroke: null,
        innerStrokeStyle: null,
    },

    highlight: {
        valid:   { color: 0x4da0c7, alpha: 0.4 },
        invalid: { color: 0xe07a5f, alpha: 0.4 },
        line:    { color: 0xffffff, alpha: 0.45, blockColor: 0xffe066, blockAlpha: 0.6 },
    },

    // Панель HUD — чуть темнее игрового поля (для глубины/читаемости); рамка синяя
    ui: {
        panelTop: 0xB8D9EF,
        panelBottom: 0xB8D9EF,
        rim: 0x5C97BE,
        inner: 0xEAF6FE,
        gold: 0xE0A21A,
        text: 0xFFFFFF,
        glow: 0xEAF7FF,
        shadow: 0x1B3A50,
        shadowAlpha: 0.6,
    },

    priceTag: {
        fill: 0xFFF6E5,                      // тёплый крем под бумажный фон
        text: 0x6B4F2A,
        ring: { color: 0xFFFFFF, width: 1.5, alpha: 0.95 },
        shadow: { color: 0x000000, alpha: 0.25 },
    },

    floatColor: 0xFFD54F, // Яркий золотисто-жёлтый (как груша)
    dieEffect: { type: 'dissolve', duration: 400, scaleTo: 0.7 },
    flashCells: { color: 0xffe066, alpha: 0.7, duration: 400 },
};