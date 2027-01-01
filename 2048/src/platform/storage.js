// 本地最佳成绩存储 独立运行时使用 localStorage 由游戏自己管理

const MODE_BEST_PREFIX = 'upmore-game-2048-best-mode-';

export function get_mode_local_best(game_id, mode) {
    let key = MODE_BEST_PREFIX + (game_id || 'game_2048') + '-' + (mode || 'default');
    try {
        return parseInt(window.localStorage.getItem(key) || '0', 10) || 0;
    } catch (error) {
        return 0;
    }
}

export function set_mode_local_best(game_id, mode, value, lower_better) {
    let old_best = get_mode_local_best(game_id, mode);
    let num = Number(value) || 0;
    if( num <= 0 ) return old_best;
    let next_best = old_best > 0 ? (lower_better ? Math.min(old_best, num) : Math.max(old_best, num)) : num;
    if( next_best !== old_best ) {
        try {
            window.localStorage.setItem(MODE_BEST_PREFIX + (game_id || 'game_2048') + '-' + (mode || 'default'), String(next_best));
        } catch (error) {
            // 存储不可用时仅返回内存值
        }
    }
    return next_best;
}
