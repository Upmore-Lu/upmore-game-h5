// 本地最佳成绩与游客凭证存储 独立运行时使用 localStorage 由游戏自己管理

const GUEST_STORAGE_KEY = 'upmore-game-snow-slope-adventure-guest'; // 游客凭证存储键
const GUEST_HAS_SCORE_KEY = 'upmore-game-snow-slope-adventure-guest-has-score'; // 游客已提交成绩标记存储键
const BEST_STORAGE_PREFIX = 'upmore-game-snow-slope-adventure-best-'; // 本地最佳成绩存储键前缀
const MODE_BEST_STORAGE_PREFIX = 'upmore-game-snow-slope-adventure-best-mode-'; // 分模式本地最佳成绩存储键前缀

/**
 * @Description 读取游客身份凭证
 * @returns {Object|null} { id, token }
 */
export function get_guest_credentials() {
    try {
        let raw = localStorage.getItem(GUEST_STORAGE_KEY);
        if( !raw ) return null;
        let parsed = JSON.parse(raw);
        if( !parsed || !parsed.id || !parsed.token ) return null;
        return { id: String(parsed.id), token: String(parsed.token) };
    } catch (error) {
        return null;
    }
}

/**
 * @Description 保存游客身份凭证
 * @param {String} id 游客ID
 * @param {String} token 游客令牌
 */
export function save_guest_credentials(id, token) {
    if( !id || !token ) return;
    try {
        localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify({ id: String(id), token: String(token) }));
    } catch (error) {
        // 存储不可用时忽略
    }
}

/**
 * @Description 读取某游戏本地最佳成绩
 * @param {String} game_id 游戏ID
 * @returns {Number} 本地最佳分
 */
export function get_local_best(game_id) {
    if( !game_id ) return 0;
    try {
        return parseInt(localStorage.getItem(BEST_STORAGE_PREFIX + game_id) || '0', 10) || 0;
    } catch (error) {
        return 0;
    }
}

/**
 * @Description 写入某游戏本地最佳成绩(仅更大时覆盖)
 * @param {String} game_id 游戏ID
 * @param {Number} score 本次分数
 * @returns {Number} 更新后的本地最佳分
 */
export function set_local_best(game_id, score) {
    let old_best = get_local_best(game_id);
    let next_best = Math.max(old_best, Number(score) || 0);
    if( next_best > old_best && game_id ) {
        try {
            localStorage.setItem(BEST_STORAGE_PREFIX + game_id, String(next_best));
        } catch (error) {
            // 存储不可用时仅返回内存值
        }
    }
    return next_best;
}

/**
 * @Description 读取某游戏某模式本地最佳成绩
 * @param {String} game_id 游戏ID
 * @param {String} mode 模式标识
 * @returns {Number} 本地最佳成绩
 */
export function get_mode_local_best(game_id, mode) {
    if( !game_id ) return 0;
    try {
        return parseInt(localStorage.getItem(MODE_BEST_STORAGE_PREFIX + game_id + '-' + (mode || 'default')) || '0', 10) || 0;
    } catch (error) {
        return 0;
    }
}

/**
 * @Description 写入某游戏某模式本地最佳成绩(仅更大时覆盖)
 * @param {String} game_id 游戏ID
 * @param {String} mode 模式标识
 * @param {Number} value 本次成绩
 * @param {Boolean} lower_better 是否越小越好
 * @returns {Number} 更新后的本地最佳成绩
 */
export function set_mode_local_best(game_id, mode, value, lower_better) {
    let old_best = get_mode_local_best(game_id, mode);
    let num = Number(value) || 0;
    if( num <= 0 ) return old_best;
    let next_best = old_best > 0 ? (lower_better ? Math.min(old_best, num) : Math.max(old_best, num)) : num;
    if( next_best !== old_best && game_id ) {
        try {
            localStorage.setItem(MODE_BEST_STORAGE_PREFIX + game_id + '-' + (mode || 'default'), String(next_best));
        } catch (error) {
            // 存储不可用时仅返回内存值
        }
    }
    return next_best;
}

/**
 * @Description 标记已提交成绩(独立运行仅记录标记)
 */
export function mark_guest_has_score() {
    try {
        localStorage.setItem(GUEST_HAS_SCORE_KEY, '1');
    } catch (error) {
        // 忽略存储异常
    }
}
