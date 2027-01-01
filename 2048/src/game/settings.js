// 2048 独立游戏设置存储 由游戏自己维护 不由平台管理

export const SETTINGS_STORAGE_KEY = 'upmore-game-2048-settings';
export const SETTINGS_VERSION = 1;

export function create_default_settings() {
    return {
        version: SETTINGS_VERSION,
        animation: true,
        slide: true,
        spawn_merge: true,
        overlay: true,
    };
}

function normalize_settings(saved) {
    let base = create_default_settings();
    if( !saved || typeof saved !== 'object' || saved.version !== SETTINGS_VERSION ) {
        return base;
    }
    ['animation', 'slide', 'spawn_merge', 'overlay'].forEach(key => {
        base[key] = typeof saved[key] === 'boolean' ? saved[key] : base[key];
    });
    return base;
}

export function read_settings() {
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

export function write_settings(settings) {
    let normalized = normalize_settings(settings);
    try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    } catch (error) {
        // 存储不可用时仅保留内存状态
    }
    return normalized;
}

export function is_effect_enabled(settings, effect_key) {
    if( !settings || settings.animation === false ) {
        return false;
    }
    return settings[effect_key] !== false;
}
