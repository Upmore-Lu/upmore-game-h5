// 平台公共接口适配器
// 宿主提供 window.UpmoreGame(见游戏接入指南)时走公开成绩接口
// 本地独立运行时使用本地模拟榜单 不依赖任何平台后端

const MOCK_BOARD_KEY = 'upmore-game-minesweeper-mock-leaderboard';
const MOCK_PLAYER_NAME = '本机玩家';
const MOCK_PLAYER_ID = 'local-player';
const LOWER_BETTER = true; // 扫雷用时越短越好
const DEMO_NAMES = ['UPMORE.Lu', '阿远', '林深'];
const DEMO_BOARDS = { // 各难度演示榜单 单位为通关用时秒数
    easy: [18, 26, 41],
    medium: [64, 85, 112],
    hard: [158, 196, 245],
    full: [210, 268, 340],
    custom: [120, 168, 236],
};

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

function compare_score(a, b) {
    let left = Number(a) || 0;
    let right = Number(b) || 0;
    return LOWER_BETTER ? (left - right) : (right - left);
}

function read_mock_board(board) {
    let boards = {};
    try {
        boards = JSON.parse(window.localStorage.getItem(MOCK_BOARD_KEY) || '{}') || {};
    } catch (error) {
        boards = {};
    }
    if( !Array.isArray(boards[board]) ) {
        let seeds = DEMO_BOARDS[board] || [30, 55, 90];
        boards[board] = seeds.map(function(score, index) {
            return {
                id: 'demo-' + (index + 1),
                name: DEMO_NAMES[index] || ('玩家' + (index + 1)),
                score: score,
            };
        });
    }
    return boards;
}

function submit_mock_score(board, score) {
    let boards = read_mock_board(board);
    let records = boards[board] || [];
    let existing = records.find(item => item.id === MOCK_PLAYER_ID);
    let old_best = existing ? Number(existing.score) || 0 : 0;
    let best = existing ? (LOWER_BETTER ? Math.min(old_best, score) : Math.max(old_best, score)) : score;
    if( existing ) {
        existing.score = best;
    } else {
        records.push({ id: MOCK_PLAYER_ID, name: MOCK_PLAYER_NAME, score: best });
    }
    records.sort((a, b) => compare_score(a.score, b.score));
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
    };
}

function resolve_board(payload) {
    let mode = String(payload && payload.mode ? payload.mode : 'easy');
    // 满屏与自定义模式在宿主环境归入已声明榜单 本地模拟按精确模式分榜
    if( has_host_sdk() ) {
        if( mode.indexOf('full:') === 0 ) return 'full';
        if( mode.indexOf('custom:') === 0 ) return 'custom';
    }
    return mode;
}

function resolve_raw_mode(payload) {
    // 保留满屏与自定义模式的精确行列雷数 供宿主写入原内置成绩表并按原格式展示
    let mode = String(payload && payload.mode ? payload.mode : 'easy');
    return mode || 'easy';
}

function resolve_detail(payload) {
    let detail = payload && payload.detail ? String(payload.detail) : '';
    if( detail ) return detail;
    let mode = String(payload && payload.mode ? payload.mode : '');
    return mode || 'easy';
}

export const gameBridge = {
    is_hosted() {
        return has_host_sdk();
    },
    async start(payload) {
        let board = resolve_board(payload);
        let raw_mode = resolve_raw_mode(payload);
        let best_score = 0;
        if( has_host_sdk() && typeof window.UpmoreGame.getMyBest === 'function' ) {
            try {
                best_score = parse_best_value(await window.UpmoreGame.getMyBest({ board: board, mode: raw_mode }));
            } catch (error) {
                best_score = 0;
            }
        } else {
            let boards = read_mock_board(board);
            let record = (boards[board] || []).find(item => item.id === MOCK_PLAYER_ID);
            best_score = record ? Number(record.score) || 0 : 0;
        }
        let stamp = Date.now();
        return {
            resultSuccess: true,
            resultData: {
                session_id: 'local-session-' + stamp + '-' + Math.floor(Math.random() * 100000),
                session_token: 'local-token-' + stamp.toString(36) + '-' + Math.floor(Math.random() * 100000).toString(36),
                player_type: 1, // 独立运行按已登录玩家处理 不展示平台游客提示
                best_score: best_score,
                start_time: stamp,
                guest_id: null,
                guest_token: null,
            },
            msg: '',
        };
    },
    async heartbeat() {
        // 独立运行没有服务端会话校验 心跳直接返回成功
        return { resultSuccess: true, resultData: { alive: true }, msg: '' };
    },
    async submit(payload) {
        let board = resolve_board(payload);
        let raw_mode = resolve_raw_mode(payload);
        let score = Math.max(0, Math.round(Number(payload && payload.score) || 0));
        let detail = resolve_detail(payload);
        let prev_best = 0;
        if( has_host_sdk() && typeof window.UpmoreGame.getMyBest === 'function' ) {
            try {
                prev_best = parse_best_value(await window.UpmoreGame.getMyBest({ board: board }));
            } catch (error) {
                prev_best = 0;
            }
        } else {
            let boards = read_mock_board(board);
            let record = (boards[board] || []).find(item => item.id === MOCK_PLAYER_ID);
            prev_best = record ? Number(record.score) || 0 : 0;
        }
        let is_new_best = prev_best <= 0 ? score > 0 : (LOWER_BETTER ? score < prev_best : score > prev_best);
        if( has_host_sdk() ) {
            let result = await window.UpmoreGame.submitScore({ board: board, mode: raw_mode, score: score, detail: detail });
            result = result || {};
            let total = result.total !== undefined ? result.total : result.total_players;
            return {
                resultSuccess: true,
                resultData: {
                    score: score,
                    best_score: result.best !== undefined ? Number(result.best) || score : score,
                    is_new_best: is_new_best,
                    rank: Number(result.rank) || 0,
                    total_players: Number(total) || 0,
                },
                msg: '',
            };
        }
        let mock = submit_mock_score(board, score);
        return {
            resultSuccess: true,
            resultData: {
                score: score,
                best_score: mock.best,
                is_new_best: is_new_best,
                rank: mock.rank,
                total_players: mock.total_players,
            },
            msg: '',
        };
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
