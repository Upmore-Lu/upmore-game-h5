// 平台公共接口适配器
// 宿主提供 window.UpmoreGame(见游戏接入指南)时走公开成绩接口
// 本地独立运行时使用本地模拟榜单 不依赖任何平台后端

const MOCK_BOARD_KEY = 'upmore-game-2048-mock-leaderboard';
const MOCK_PLAYER_NAME = '本机玩家';
const MOCK_PLAYER_ID = 'local-player';

function has_host_sdk() {
    return typeof window !== 'undefined' && window.UpmoreGame && typeof window.UpmoreGame.submitScore === 'function';
}

function parse_best_value(value) {
    if( value === null || value === undefined ) return 0;
    if( typeof value === 'number' ) return Number.isFinite(value) ? value : 0;
    if( typeof value === 'object' ) {
        let best = Number(value.best);
        return Number.isFinite(best) ? best : 0;
    }
    let num = Number(value);
    return Number.isFinite(num) ? num : 0;
}

function read_mock_board(board) {
    let boards = {};
    try {
        boards = JSON.parse(window.localStorage.getItem(MOCK_BOARD_KEY) || '{}') || {};
    } catch (error) {
        boards = {};
    }
    if( !Array.isArray(boards[board]) ) {
        let size = Math.max(3, Math.min(12, Number(board) || 4));
        boards[board] = [
            { id: 'demo-1', name: 'UPMORE.Lu', score: size === 4 ? 28640 : size * size * 580 },
            { id: 'demo-2', name: '阿远', score: size === 4 ? 18420 : size * size * 420 },
            { id: 'demo-3', name: '林深', score: size === 4 ? 9360 : size * size * 260 },
        ];
    }
    return boards;
}

function submit_mock_score(board, score) {
    let boards = read_mock_board(board);
    let records = boards[board] || [];
    let existing = records.find(item => item.id === MOCK_PLAYER_ID);
    let best = Math.max(score, existing ? Number(existing.score) || 0 : 0);
    if( existing ) {
        existing.score = best;
    } else {
        records.push({ id: MOCK_PLAYER_ID, name: MOCK_PLAYER_NAME, score: best });
    }
    records.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
    boards[board] = records;
    try {
        window.localStorage.setItem(MOCK_BOARD_KEY, JSON.stringify(boards));
    } catch (error) {
        // 存储不可用时仅返回当前排名
    }
    let rank = records.findIndex(item => item.id === MOCK_PLAYER_ID) + 1;
    return {
        best: best,
        rank: rank,
        total_players: records.length,
        total: records.length,
    };
}

export const gameBridge = {
    is_hosted() {
        return has_host_sdk();
    },
    async get_my_best(options) {
        let board = String(options && options.board ? options.board : 'default');
        if( has_host_sdk() && typeof window.UpmoreGame.getMyBest === 'function' ) {
            try {
                let result = await window.UpmoreGame.getMyBest({ board: board });
                return parse_best_value(result);
            } catch (error) {
                return 0;
            }
        }
        let boards = read_mock_board(board);
        let record = (boards[board] || []).find(item => item.id === MOCK_PLAYER_ID);
        return record ? Number(record.score) || 0 : 0;
    },
    async submit_score(payload) {
        let board = String(payload && payload.board ? payload.board : 'default');
        let score = Number(payload && payload.score) || 0;
        let detail = payload && payload.detail ? String(payload.detail) : '';
        if( has_host_sdk() ) {
            let result = await window.UpmoreGame.submitScore({ board: board, score: score, detail: detail });
            result = result || {};
            let total = result.total !== undefined ? result.total : result.total_players;
            return {
                best: result.best !== undefined ? Number(result.best) || 0 : score,
                rank: Number(result.rank) || 0,
                total_players: Number(total) || 0,
            };
        }
        return submit_mock_score(board, score);
    },
    async report_state(state) {
        if( has_host_sdk() && typeof window.UpmoreGame.reportState === 'function' ) {
            try {
                await window.UpmoreGame.reportState(state);
            } catch (error) {
                // 状态上报失败不影响游玩
            }
        }
    },
};
