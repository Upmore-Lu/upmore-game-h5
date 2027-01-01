// 贪吃蛇独立设置存储与生效工具 由游戏自己维护 不依赖平台
export const GAME_ID = 'snake'; // 游戏标识
export const SETTINGS_STORAGE_KEY = 'upmore-game-snake-settings'; // 设置本地存储键
export const GAME_SETTINGS_CHANGE_EVENT = 'upmore:game-settings-change'; // 设置变化广播事件
export const GAME_SETTINGS_OPEN_EVENT = 'upmore:open-game-settings'; // 游戏请求打开设置事件
export const GAME_SETTINGS_DRAWER_EVENT = 'upmore:game-settings-drawer'; // 设置面板展开关闭广播事件
export const SNAKE_STYLES = ['neon', 'mint', 'pixel', 'paper']; // 贪吃蛇视觉风格列表
export const GAME_EFFECT_KEYS = []; // 贪吃蛇暂无可开关的独立动效子项

const SETTINGS_VERSION = 1; // 设置结构版本
const MOTION_CLASS = 'upmore-game-motion-snake-off'; // 动画总开关关闭类名

/**
 * @Description 创建默认设置
 * @returns {Object} 默认设置对象
 */
export function create_default_settings() {
    return {
        version: SETTINGS_VERSION,
        animation: true,
        style: 'neon',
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
    base.style = SNAKE_STYLES.includes(saved.style) ? saved.style : base.style;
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
 * @Description 读取贪吃蛇视觉风格
 * @param {Object} settings 设置对象
 * @returns {String} neon/mint/pixel/paper
 */
export function get_snake_style(settings) {
    if( !is_plain_object(settings) ) {
        return 'neon';
    }
    return SNAKE_STYLES.includes(settings.style) ? settings.style : 'neon';
}

/**
 * @Description 把动画总开关应用到根节点类名
 * @param {Object} settings 设置对象
 */
export function apply_game_settings_classes(settings) {
    if( typeof document === 'undefined' || !document.documentElement ) {
        return;
    }
    let root = document.documentElement;
    root.classList.toggle(MOTION_CLASS, !is_game_animation_enabled(settings));
}

/**
 * @Description 广播游戏设置变化 游戏监听后刷新棋盘视觉风格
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
