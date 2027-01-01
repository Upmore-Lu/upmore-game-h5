// 扫雷独立设置存储与生效工具 由游戏自己维护 不依赖平台
export const GAME_ID = 'minesweeper'; // 游戏标识
export const SETTINGS_STORAGE_KEY = 'upmore-game-minesweeper-settings'; // 设置本地存储键
export const GAME_SETTINGS_CHANGE_EVENT = 'upmore:game-settings-change'; // 设置变化广播事件
export const GAME_SETTINGS_OPEN_EVENT = 'upmore:open-game-settings'; // 游戏请求打开设置事件
export const GAME_SETTINGS_DRAWER_EVENT = 'upmore:game-settings-drawer'; // 设置面板展开关闭广播事件
export const GAME_EFFECT_KEYS = ['overlay']; // 可开关动效子项

const SETTINGS_VERSION = 1; // 设置结构版本
const MOTION_CLASS = 'upmore-game-motion-mine-off'; // 动画总开关关闭类名
const EFFECT_CLASS_MAP = { // 动效子项关闭类名
    overlay: 'upmore-game-mine-overlay-off',
};

/**
 * @Description 创建默认设置
 * @returns {Object} 默认设置对象
 */
export function create_default_settings() {
    return {
        version: SETTINGS_VERSION,
        animation: true,
        overlay: true,
        font_style: 'modern',
    };
}

/**
 * @Description 判断对象是否为普通对象
 * @param {*} value 待判断值
 * @returns {Boolean}
 */
function is_plain_object(value) {
    return !!(value && typeof value === 'object' && !Array.isArray(value));
}

/**
 * @Description 规范化设置结构 缺失字段补默认值
 * @param {Object} saved 已存储设置
 * @returns {Object} 规范化设置
 */
function normalize_settings(saved) {
    let base = create_default_settings();
    if( !is_plain_object(saved) || saved.version !== SETTINGS_VERSION ) {
        return base;
    }
    base.animation = typeof saved.animation === 'boolean' ? saved.animation : base.animation;
    GAME_EFFECT_KEYS.forEach(function(effect_key) {
        base[effect_key] = typeof saved[effect_key] === 'boolean' ? saved[effect_key] : base[effect_key];
    });
    base.font_style = saved.font_style === 'classic' ? 'classic' : 'modern';
    return base;
}

/**
 * @Description 读取本地游戏独立设置
 * @returns {Object} 设置对象
 */
export function read_game_settings() {
    if( typeof window === 'undefined' ) {
        return create_default_settings();
    }
    try {
        let saved = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) || 'null');
        return normalize_settings(saved);
    } catch (error) {
        return create_default_settings();
    }
}

/**
 * @Description 写入游戏独立设置到本地存储
 * @param {Object} settings 设置对象
 * @returns {Object} 规范化后的设置
 */
export function write_game_settings(settings) {
    let normalized = normalize_settings(settings);
    if( typeof window !== 'undefined' ) {
        try {
            window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
        } catch (error) {
            // 本地存储不可用时仅当前会话生效
        }
    }
    return normalized;
}

/**
 * @Description 判断游戏动画总开关是否开启
 * @param {Object} settings 设置对象
 * @returns {Boolean}
 */
export function is_game_animation_enabled(settings) {
    if( !is_plain_object(settings) ) {
        return true;
    }
    return settings.animation !== false;
}

/**
 * @Description 判断某个动效子项是否生效 总开关关闭时子项视为关闭但保留选择
 * @param {Object} settings 设置对象
 * @param {String} effect_key 子项标识
 * @returns {Boolean}
 */
export function is_game_effect_setting_enabled(settings, effect_key) {
    if( !is_game_animation_enabled(settings) ) {
        return false;
    }
    if( !is_plain_object(settings) ) {
        return true;
    }
    return settings[effect_key] !== false;
}

/**
 * @Description 读取扫雷字体风格
 * @param {Object} settings 设置对象
 * @returns {String} modern/classic
 */
export function get_minesweeper_font_style(settings) {
    if( !is_plain_object(settings) ) {
        return 'modern';
    }
    return settings.font_style === 'classic' ? 'classic' : 'modern';
}

/**
 * @Description 把动画与子项开关应用到根节点类名
 * @param {Object} settings 设置对象
 */
export function apply_game_settings_classes(settings) {
    if( typeof document === 'undefined' || !document.documentElement ) {
        return;
    }
    let root = document.documentElement;
    root.classList.toggle(MOTION_CLASS, !is_game_animation_enabled(settings));
    GAME_EFFECT_KEYS.forEach(function(effect_key) {
        let cls = EFFECT_CLASS_MAP[effect_key];
        if( cls ) {
            root.classList.toggle(cls, !is_game_effect_setting_enabled(settings, effect_key));
        }
    });
}

/**
 * @Description 广播游戏设置变化 游戏监听后同步字体风格等表现
 * @param {Object} settings 设置对象
 */
export function dispatch_game_settings_change(settings) {
    if( typeof window === 'undefined' ) {
        return;
    }
    try {
        window.dispatchEvent(new CustomEvent(GAME_SETTINGS_CHANGE_EVENT, {
            detail: { settings: settings, game_id: GAME_ID },
        }));
    } catch (error) {
        // 事件广播失败不影响已应用的设置
    }
}
