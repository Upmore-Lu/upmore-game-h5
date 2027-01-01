// 雪坡大冒险动效子项状态检测 读取根节点类名判断粒子与飘字是否开启

/**
 * @Description 判断某个动效子项是否开启
 * @param {String} game_id 游戏标识
 * @param {String} effect_key 子项标识 particles/floaters/overlay
 * @returns {Boolean} 是否开启
 */
export function is_game_effect_enabled(game_id, effect_key) {
    if( typeof document === 'undefined' || !document.documentElement ) return true;
    let class_map = {
        snow_slope_adventure: {
            particles: 'upmore-game-snow-particles-off',
            floaters: 'upmore-game-snow-floaters-off',
            overlay: 'upmore-game-snow-overlay-off',
        },
    };
    let cls = class_map[game_id] && class_map[game_id][effect_key];
    if( !cls ) return true;
    return !document.documentElement.classList.contains(cls);
}
