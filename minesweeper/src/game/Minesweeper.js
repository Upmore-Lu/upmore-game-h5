/**
 * @TypeName Minesweeper
 * @Filename Minesweeper.js
 * @Description 扫雷游戏逻辑(多档难度/经典交互/局部更新/对局会话心跳/成绩提交)
 * @Version 1.0.6
 * @Author UPMORE.Lu
 * @Company Upmore
 * @Domain www.upmore.cn
 * @CreateTime 2026-12-29 23:00:00
 * @UpdateTime 2027-01-02 02:54:01
 */
import { gameBridge } from '../platform/bridge.js'; // 公共成绩接口与本地模拟榜单适配
import { get_guest_credentials, save_guest_credentials, get_mode_local_best, set_mode_local_best, mark_guest_has_score } from '../platform/storage.js'; // 分模式本地最佳成绩存储
import { is_game_sound_muted, set_game_sound_muted, unlock_game_audio, play_game_tone, play_game_noise } from '../game/sound.js'; // 游戏独立音效工具
import { read_game_settings, get_minesweeper_font_style, GAME_SETTINGS_CHANGE_EVENT, GAME_SETTINGS_OPEN_EVENT, GAME_SETTINGS_DRAWER_EVENT } from '../platform/settings.js'; // 游戏独立设置与设置事件

const HEARTBEAT_INTERVAL_MS = 4000; // 心跳上报周期

/* ================= 经典 Windows 扫雷像素素材 ================= */
const MINE_ROWS = [
    '................',
    '.......kk.......',
    '.......kk.......',
    '..k....kk....k..',
    '...k..kkkk..k...',
    '....kkkkkkkk....',
    '...kkkkkkkkkk...',
    '..kkkkkkkkkkkk..',
    '..kkwwkkkkkkkk..',
    '..kkwwkkkkkkkk..',
    '..kkkkkkkkkkkk..',
    '...kkkkkkkkkk...',
    '....kkkkkkkk....',
    '...k..kkkk..k...',
    '..k....kk....k..',
    '.......kk.......',
];
const FLAG_ROWS = [
    '................',
    '......kk........',
    '......kkrrk.....',
    '......kkrrrrk...',
    '......kkrrrrrrk.',
    '......kkrrrrrk..',
    '......kkrrrk....',
    '......kk........',
    '......kk........',
    '......kk........',
    '......kk........',
    '......kk........',
    '...kkkkkkkk.....',
    '..kkkkkkkkkk....',
    '..kkkkkkkkkk....',
    '................',
];
const DIGIT_MAPS = {
    1: ['..##...', '.###...', '..##...', '..##...', '..##...', '..##...', '..##...', '.####..'],
    2: ['.####..', '##..##.', '....##.', '...##..', '..##...', '.##....', '##.....', '######.'],
    3: ['.####..', '##..##.', '....##.', '..###..', '....##.', '....##.', '##..##.', '.####..'],
    4: ['...##..', '..###..', '.####..', '##.##..', '##.##..', '######.', '...##..', '...##..'],
    5: ['######.', '##.....', '##.....', '#####..', '....##.', '....##.', '##..##.', '.####..'],
    6: ['..###..', '.##....', '##.....', '#####..', '##..##.', '##..##.', '##..##.', '.####..'],
    7: ['######.', '##..##.', '....##.', '...##..', '...##..', '..##...', '..##...', '..##...'],
    8: ['.####..', '##..##.', '##..##.', '.####..', '##..##.', '##..##.', '##..##.', '.####..'],
};
const DIGIT_COLORS = { 1: '#0000ff', 2: '#008000', 3: '#ff0000', 4: '#000080', 5: '#800000', 6: '#008080', 7: '#000000', 8: '#808080' };

/**
 * @Description 将像素字符行转换为经典点阵 SVG
 * @param {Array} rows 像素行
 * @param {Object} palette 字符与颜色映射
 * @returns {String} SVG字符串
 */
function pixels_svg(rows, palette) {
    let w = rows[0].length, h = rows.length;
    let s = '<svg class="m-sprite" viewBox="0 0 ' + w + ' ' + h + '" shape-rendering="crispEdges" aria-hidden="true">';
    Object.keys(palette).forEach(ch => {
        let d = '';
        for( let r = 0; r < h; r ++ ) {
            let c = 0;
            while( c < w ) {
                if( rows[r].charAt(c) === ch ) {
                    let start = c;
                    while( c < w && rows[r].charAt(c) === ch ) c ++;
                    d += 'M' + start + ' ' + r + 'h' + (c - start) + 'v1h-' + (c - start) + 'Z';
                } else {
                    c ++;
                }
            }
        }
        if( d ) s += '<path d="' + d + '" fill="' + palette[ch] + '"/>';
    });
    s += '</svg>';
    return s;
}

/**
 * @Description 生成经典扫雷数字点阵 SVG
 * @param {Number} num 数字 1-8
 * @returns {String} SVG字符串
 */
function digit_svg(num) {
    let rows = DIGIT_MAPS[num];
    if( !rows ) return '';
    let s = '<svg class="m-digit" viewBox="0 0 7 8" shape-rendering="crispEdges" aria-hidden="true"><path d="';
    for( let r = 0; r < rows.length; r ++ ) {
        let c = 0;
        while( c < 7 ) {
            if( rows[r].charAt(c) === '#' ) {
                let start = c;
                while( c < 7 && rows[r].charAt(c) === '#' ) c ++;
                s += 'M' + start + ' ' + r + 'h' + (c - start) + 'v1h-' + (c - start) + 'Z';
            } else {
                c ++;
            }
        }
    }
    s += '" fill="' + DIGIT_COLORS[num] + '"/></svg>';
    return s;
}

const MINE_SVG = pixels_svg(MINE_ROWS, { k: '#000000', w: '#ffffff' });
const FLAG_SVG = pixels_svg(FLAG_ROWS, { k: '#000000', r: '#ff0000' });
const WRONG_SVG = MINE_SVG.replace('</svg>', '') + '<path d="M2 2l12 12M14 2L2 14" stroke="#ff0000" stroke-width="2" stroke-linecap="butt"/></svg>';
const LED_SEG_MAP = { '0':'abcdef', '1':'bc', '2':'abdeg', '3':'abcdg', '4':'bcfg', '5':'acdfg', '6':'acdefg', '7':'abc', '8':'abcdefg', '9':'abcdfg' };
const LED_SEG_PATHS = { a:'M2.6 2.6h6.8', b:'M9.4 3.5v6.5', c:'M9.4 12v6.5', d:'M2.6 19.4h6.8', e:'M2.6 12v6.5', f:'M2.6 3.5v6.5', g:'M2.6 11h6.8' };

function face_svg(type) {
    let eye = '<circle cx="8.7" cy="10" r="1.25" fill="#000"/><circle cx="15.3" cy="10" r="1.25" fill="#000"/>';
    let mouth = '<path d="M7.8 14.6c1.4 2.7 7 2.7 8.4 0" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round"/>';
    if( type === 'surprised' ) {
        eye = '<circle cx="8.7" cy="10" r="1.35" fill="#000"/><circle cx="15.3" cy="10" r="1.35" fill="#000"/>';
        mouth = '<circle cx="12" cy="16" r="2" fill="#000"/>';
    } else if( type === 'dead' ) {
        eye = '<path d="M7.3 8.6l2.8 2.8M10.1 8.6l-2.8 2.8M13.9 8.6l2.8 2.8M16.7 8.6l-2.8 2.8" stroke="#000" stroke-width="1.6" stroke-linecap="round"/>';
        mouth = '<path d="M7.9 17.4c1.7-2.3 6.5-2.3 8.2 0" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round"/>';
    } else if( type === 'cool' ) {
        eye = '<path d="M5.8 9.4h5.3v2.1c0 1.2-.9 2-2.1 2h-1.2c-1 0-2-.8-2-2V9.4Zm7.1 0h5.3v2.1c0 1.2-1 2-2 2H14.9c-1.2 0-2-.8-2-2V9.4Z" fill="#000"/><path d="M11.1 10.5h1.8" stroke="#000" stroke-width="1.3"/>';
        mouth = '<path d="M8.2 15c1.3 2.2 6.3 2.2 7.6 0" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round"/>';
    }
    return '<svg viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#ffff00" stroke="#000" stroke-width="1.6"/>' + eye + mouth + '</svg>';
}

function led_html(value) {
    let n = Math.floor(Math.max(0, Math.min(999, value)));
    let str = String(n).padStart(3, '0');
    let out = '';
    for( let i = 0; i < 3; i ++ ) {
        let on = LED_SEG_MAP[str.charAt(i)] || '';
        let base = '', lit = '';
        for( let seg in LED_SEG_PATHS ) {
            base += '<path d="' + LED_SEG_PATHS[seg] + '" stroke="#3b0d08" stroke-width="2" stroke-linecap="round" fill="none"/>';
            if( on.indexOf(seg) >= 0 ) {
                lit += '<path d="' + LED_SEG_PATHS[seg] + '" stroke="#ff2f1c" stroke-width="2" stroke-linecap="round" fill="none"/>';
            }
        }
        out += '<svg class="led-digit" viewBox="0 0 12 22">' + base + lit + '</svg>';
    }
    return out;
}

export default {
    name: 'Minesweeper',
    props: {
        game_id: { type: String, default: '' },
        active: { type: Boolean, default: true },
        access_token: { type: String, default: '' },
        disabled: { type: Boolean, default: false },
        disabled_text: { type: String, default: '' },
    },
    emits: ['started', 'submitted', 'playing-change'],
    data() {
        return {
            mode_list: [
                { key: 'easy', rows: 9, cols: 9, mines: 10 },
                { key: 'medium', rows: 16, cols: 16, mines: 40 },
                { key: 'hard', rows: 16, cols: 30, mines: 99 },
                { key: 'full', rows: 0, cols: 0, mines: 0 },
            ],
            custom_cols: 16, // 自定义宽度列数
            custom_rows: 16, // 自定义高度行数
            custom_mines: 40, // 自定义雷数
            custom_error: '', // 自定义参数校验提示
            current_mode: 'easy', // 当前对局难度
            board_mode: 'easy', // 当前棋盘预览难度
            full_preset_cache: null, // 满屏预设缓存(随屏幕计算并生成含尺寸与雷数的模式key)
            setup_choice: 'easy', // 弹窗中选中的难度
            dialog_visible: true, // 弹窗显示
            dialog_type: 'setup', // setup/result
            start_loading: false, // 创建会话中
            start_error: '', // 开始失败提示
            flag_mode: false, // 是否插旗模式
            face: 'normal', // smiley 表情
            elapsed: 0, // 当前用时秒
            field_started: false, // 棋盘是否已开始
            field_finished: false, // 棋盘是否已结束
            result_won: false, // 本局是否胜利
            new_best: false, // 是否刷新最佳
            submit_state: 'idle', // idle/submitting/done/error
            submit_error: '', // 提交失败提示
            rank: 0, // 总榜排名
            total_players: 0, // 上榜人数
            best_score: 0, // 当前难度最佳用时秒数
            player_type: 1, // 玩家身份 0游客 1登录
            muted: false, // 音效静音状态
            font_style: 'modern', // 棋盘数字字体风格 modern现代/classic经典 由全站游戏独立设置驱动
            overflow_x: false, // 棋盘横向是否超出可视区域
            overflow_y: false, // 棋盘纵向是否超出可视区域
            small_tip_visible: false, // 小屏棋盘溢出提示条是否显示
            small_tip_dismissed: {}, // 各难度已关闭溢出提示的标记
            settings_open: false, // 全站设置抽屉是否展开 展开时暂停计时与输入
            touch_device: false, // 是否触屏/窄屏设备 用于切换操作提示文案
        };
    },
    computed: {
        preset_info() {
            return this.mode_config(this.board_mode);
        },
        current_preset_info() {
            return this.mode_config(this.current_mode);
        },
        setup_options() {
            let list = this.mode_list.map(item => this.mode_config(item.key));
            let custom = this.resolve_custom_config();
            list.push({ key: 'custom', rows: custom.rows, cols: custom.cols, mines: custom.mines });
            return list;
        },
        face_html() {
            return face_svg(this.face);
        },
        can_cancel_setup() {
            return this.dialog_type === 'setup' && this.field_started && !this.field_finished;
        },
        dialog_closable() {
            return this.dialog_type === 'result' || this.can_cancel_setup;
        },
        best_display() {
            return this.best_score > 0 ? this.fmt_time(this.best_score) : '—';
        },
        is_playing() {
            return !!(this.field_started && !this.field_finished && !this.dialog_visible && !this.settings_open);
        },
    },
    watch: {
        active(value) {
            if( !value ) {
                this.clear_pointer_state();
            }
        },
        disabled(value) {
            if( value && this.M ) {
                this.clear_pointer_state();
            }
        },
        is_playing(value) {
            // 通知父级当前是否处于游玩中 供全站背景光轨暂停/恢复
            this.$emit('playing-change', !!value);
        },
    },
    mounted() {
        this.muted = is_game_sound_muted();
        this.font_style = get_minesweeper_font_style(read_game_settings());
        this.touch_device = typeof window !== 'undefined' && ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth <= 760);
        this.bound_game_settings_change = this.on_game_settings_change.bind(this);
        this.bound_settings_drawer = this.on_settings_drawer.bind(this);
        this.M = {
            preset: this.mode_config('easy'), cells: [], els: [], rows: 9, cols: 9, mines: 10,
            started: false, running: false, finished: false, won: false, first_reveal: true,
            flags: 0, opened: 0, elapsed: 0, timer_id: null,
            pressed: null, active_pointer: null, chord_idx: null, touch_idx: null,
            long_fired: false, result_timer: null,
        };
        this.session_id = '';
        this.session_token = '';
        this.session_invalid = false;
        this.heartbeat_timer = null;
        this.destroyed = false;
        this.long_timer = null;
        this.result_timer = null;
        this.bound_pointer_up = this.on_document_pointerup.bind(this);
        this.bound_pointer_cancel = this.on_document_pointercancel.bind(this);
        this.bound_resize = this.on_window_resize.bind(this);
        document.addEventListener('pointerup', this.bound_pointer_up);
        document.addEventListener('pointercancel', this.bound_pointer_cancel);
        window.addEventListener('resize', this.bound_resize);
        window.addEventListener(GAME_SETTINGS_CHANGE_EVENT, this.bound_game_settings_change);
        window.addEventListener(GAME_SETTINGS_DRAWER_EVENT, this.bound_settings_drawer);
        if( typeof ResizeObserver !== 'undefined' ) {
            // 容器尺寸变化(含浏览器缩放/窗口缩窄/侧栏变化)时重算棋盘尺寸与滚动条显隐
            this.resize_observer = new ResizeObserver(() => {
                if( this.destroyed ) return;
                if( this.resize_raf ) return;
                this.resize_raf = window.requestAnimationFrame(() => {
                    this.resize_raf = null;
                    if( !this.destroyed && this.M && this.$refs.board ) this.apply_cell_size();
                });
            });
            if( this.$refs.arena ) this.resize_observer.observe(this.$refs.arena);
        }
        this.$nextTick(() => {
            this.reset_field('easy', false);
            this.dialog_type = 'setup';
            this.dialog_visible = true;
        });
    },
    beforeUnmount() {
        this.destroyed = true;
        document.removeEventListener('pointerup', this.bound_pointer_up);
        document.removeEventListener('pointercancel', this.bound_pointer_cancel);
        window.removeEventListener('resize', this.bound_resize);
        window.removeEventListener(GAME_SETTINGS_CHANGE_EVENT, this.bound_game_settings_change);
        window.removeEventListener(GAME_SETTINGS_DRAWER_EVENT, this.bound_settings_drawer);
        this.stop_heartbeat();
        this.clear_result_timer();
        this.clear_long_timer();
        if( this.M ) {
            this.stop_mine_timer();
        }
        if( this.resize_observer ) {
            this.resize_observer.disconnect();
            this.resize_observer = null;
        }
        if( this.resize_raf ) {
            window.cancelAnimationFrame(this.resize_raf);
            this.resize_raf = null;
        }
        this.$emit('playing-change', false);
    },
    methods: {
        mode_config(key) {
            if( key === 'full' ) return this.full_preset();
            if( key && key.indexOf('full:') === 0 ) {
                let parsed_full = this.parse_full_mode(key);
                if( parsed_full ) return parsed_full;
            }
            if( key && key.indexOf('custom:') === 0 ) {
                let parsed = this.parse_custom_mode(key);
                if( parsed ) return parsed;
            }
            return this.mode_list.find(item => item.key === key) || this.mode_list[0];
        },
        mode_label(key) {
            if( key === 'full' || (key && key.indexOf('full:') === 0) ) return this.$t('Workbench.entertainment.mine.mode_full');
            if( key === 'custom' || (key && key.indexOf('custom:') === 0) ) return this.$t('Workbench.entertainment.mine.mode_custom');
            return this.$t('Workbench.entertainment.mine.mode_' + key);
        },
        /**
         * @Description 判断难度预设按钮是否处于当前选中态 满屏包含具体尺寸模式key
         * @param {String} key 预设难度key
         * @returns {Boolean}
         */
        is_mode_active(key) {
            if( key === 'full' ) return this.board_mode === 'full' || String(this.board_mode || '').indexOf('full:') === 0;
            return this.board_mode === key;
        },
        clamp_num(v, lo, hi) {
            return Math.max(lo, Math.min(hi, v));
        },
        full_preset() {
            if( this.full_preset_cache ) return this.full_preset_cache;
            return this.refresh_full_preset();
        },
        refresh_full_preset() {
            let arena = this.$refs.arena;
            let avail_w = arena && arena.clientWidth > 80 ? Math.min(800, arena.clientWidth - 44) : Math.min(800, Math.max(280, window.innerWidth - 90));
            let avail_h = Math.min(640, Math.max(320, Math.round(window.innerHeight * 0.58)));
            let cell = 18;
            let cols = this.clamp_num(Math.floor(avail_w / cell), 9, 60);
            let rows = this.clamp_num(Math.floor(avail_h / cell), 9, 60);
            let mines = Math.min(999, rows * cols - 9, Math.max(10, Math.round(rows * cols * 0.18)));
            // 满屏模式按实际尺寸与雷数生成模式key 榜单按尺寸区分展示并各自保留最佳
            this.full_preset_cache = { key: 'full:' + rows + 'x' + cols + ':' + mines, rows: rows, cols: cols, mines: mines };
            return this.full_preset_cache;
        },
        parse_full_mode(key) {
            let match = /^full:(\d{1,2})x(\d{1,2}):(\d{1,4})$/.exec(String(key || ''));
            if( !match ) return null;
            let rows = Number(match[1]), cols = Number(match[2]), mines = Number(match[3]);
            if( rows < 9 || rows > 60 || cols < 9 || cols > 60 ) return null;
            let area = rows * cols;
            let expected_mines = Math.min(999, area - 9, Math.max(10, Math.round(area * 0.18)));
            if( mines !== expected_mines ) return null;
            return { key: 'full:' + rows + 'x' + cols + ':' + mines, rows: rows, cols: cols, mines: mines };
        },
        parse_custom_mode(key) {
            let match = /^custom:(\d{1,2})x(\d{1,2}):(\d{1,4})$/.exec(String(key || ''));
            if( !match ) return null;
            let rows = Number(match[1]), cols = Number(match[2]), mines = Number(match[3]);
            if( rows < 5 || rows > 60 || cols < 5 || cols > 60 ) return null;
            if( mines < 1 || mines > Math.min(999, rows * cols - 9) ) return null;
            return { key: 'custom:' + rows + 'x' + cols + ':' + mines, rows: rows, cols: cols, mines: mines };
        },
        resolve_custom_config() {
            let cols = Math.floor(Number(this.custom_cols) || 0);
            let rows = Math.floor(Number(this.custom_rows) || 0);
            let mines = Math.floor(Number(this.custom_mines) || 0);
            cols = this.clamp_num(cols || 16, 5, 60);
            rows = this.clamp_num(rows || 16, 5, 60);
            mines = this.clamp_num(mines || 40, 1, Math.min(999, rows * cols - 9));
            return { key: 'custom:' + rows + 'x' + cols + ':' + mines, rows: rows, cols: cols, mines: mines };
        },
        custom_mode_key() {
            let cfg = this.resolve_custom_config();
            return cfg.key;
        },
        validate_custom_inputs() {
            let cols = Number(this.custom_cols), rows = Number(this.custom_rows), mines = Number(this.custom_mines);
            let ok_int = Number.isInteger(cols) && Number.isInteger(rows) && Number.isInteger(mines);
            if( !ok_int || cols < 5 || cols > 60 || rows < 5 || rows > 60 ) {
                this.custom_error = this.$t('Workbench.entertainment.mine.custom_error_size');
                return false;
            }
            let max_mines = Math.min(999, rows * cols - 9);
            if( mines < 1 || mines > max_mines ) {
                this.custom_error = this.$t('Workbench.entertainment.mine.custom_error_mines', { max: max_mines });
                return false;
            }
            this.custom_error = '';
            return true;
        },
        on_custom_input(field, event) {
            let raw = event && event.target ? event.target.value : '';
            this[field] = raw === '' ? '' : Number(raw);
            this.on_custom_change();
        },
        on_custom_change() {
            let valid = this.validate_custom_inputs();
            if( valid ) {
                this.start_error = '';
                let M = this.M;
                if( M && (!M.started || M.finished) ) {
                    this.reset_field(this.custom_mode_key(), false);
                }
            }
        },
        fmt_time(sec) {
            let s = Math.max(0, Math.floor(Number(sec) || 0));
            return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
        },
        set_flag_mode(value) {
            this.flag_mode = !!value;
        },
        /**
         * @Description 响应游戏独立设置变化 同步字体风格并重绘棋盘数字
         * @param {CustomEvent} event 设置变化事件
         */
        on_game_settings_change(event) {
            let settings = event && event.detail && event.detail.settings ? event.detail.settings : read_game_settings();
            let next_font_style = get_minesweeper_font_style(settings);
            if( next_font_style === this.font_style ) return;
            this.font_style = next_font_style;
            let M = this.M;
            if( M && M.cells && M.els ) {
                for( let i = 0; i < M.cells.length; i ++ ) {
                    this.m_paint(i);
                }
            }
        },
        /**
         * @Description 请求打开全站设置抽屉并直达扫雷游戏设置页
         */
        open_game_settings() {
            this.settings_open = true;
            this.clear_pointer_state();
            try {
                window.dispatchEvent(new CustomEvent(GAME_SETTINGS_OPEN_EVENT, { detail: { game_id: 'minesweeper' } }));
            } catch (error) {
                // 事件派发失败忽略
            }
        },
        on_settings_drawer(event) {
            let open = !!(event && event.detail && event.detail.open);
            this.settings_open = open;
            if( open ) this.clear_pointer_state();
        },
        toggle_sound() {
            this.muted = !this.muted;
            set_game_sound_muted(this.muted);
            if( !this.muted ) {
                unlock_game_audio();
                this.sfx('open');
            }
        },
        sfx(name) {
            if( this.muted ) return;
            if( name === 'open' ) play_game_tone(620, 0.035, 'square', 0.016, 760);
            else if( name === 'flag' ) play_game_tone(880, 0.05, 'triangle', 0.022, 660);
            else if( name === 'boom' ) {
                play_game_noise(0.45, 0.07);
                play_game_tone(150, 0.44, 'sawtooth', 0.05, 42);
            } else if( name === 'win' ) {
                play_game_tone(523, 0.12, 'triangle', 0.045);
                play_game_tone(659, 0.12, 'triangle', 0.045, null, 0.11);
                play_game_tone(784, 0.12, 'triangle', 0.045, null, 0.22);
                play_game_tone(1046, 0.22, 'triangle', 0.05, null, 0.33);
            }
        },
        clear_result_timer() {
            if( this.result_timer ) {
                window.clearTimeout(this.result_timer);
                this.result_timer = null;
            }
        },
        clear_long_timer() {
            if( this.long_timer ) {
                window.clearTimeout(this.long_timer);
                this.long_timer = null;
            }
        },
        clear_pointer_state() {
            let M = this.M;
            if( !M ) return;
            this.clear_long_timer();
            if( M.pressed !== null && M.cells[M.pressed] ) {
                let prev = M.pressed;
                M.pressed = null;
                this.m_paint(prev);
            }
            M.active_pointer = null;
            M.chord_idx = null;
            M.touch_idx = null;
            M.long_fired = false;
            M.drag_start = null;
            if( !M.finished ) this.face = 'normal';
        },
        /**
         * @Description 计算格子尺寸并在窄屏下保证面板不溢出
         */
        apply_cell_size() {
            let M = this.M;
            let arena = this.$refs.arena;
            let arena_w = arena ? arena.clientWidth : 0;
            let avail_w = arena_w > 80 ? Math.min(800, arena_w - 44) : Math.min(800, window.innerWidth - 90);
            let fit_w = Math.floor(avail_w / M.preset.cols);
            let fit_h = Math.floor(560 / M.preset.rows);
            let min_cell = (M.preset.cols > 30 || M.preset.rows > 30) ? 12 : 16;
            let cell = Math.max(min_cell, Math.min(26, fit_w, fit_h));
            let board = this.$refs.board;
            if( board ) {
                board.style.setProperty('--cols', M.preset.cols);
                board.style.setProperty('--cell', cell + 'px');
            }
            this.$nextTick(() => this.update_scrollbars());
        },
        /**
         * @Description 检测棋盘是否横向或纵向溢出并同步滚动条显隐与小屏提示
         * @param {Number} pass 布局重测次数 防止滚动条出现改变可用空间后未复测
         */
        update_scrollbars(pass = 0) {
            if( this.destroyed ) return;
            let scroll = this.$refs.scroll;
            if( !scroll ) return;
            let ox = scroll.scrollWidth > scroll.clientWidth + 1;
            let oy = scroll.scrollHeight > scroll.clientHeight + 1;
            let changed = false;
            if( ox !== this.overflow_x ) {
                this.overflow_x = ox;
                changed = true;
            }
            if( oy !== this.overflow_y ) {
                this.overflow_y = oy;
                changed = true;
            }
            let mode_key = this.M && this.M.preset ? this.M.preset.key : '';
            if( ox || oy ) {
                if( !this.small_tip_dismissed[mode_key] ) this.small_tip_visible = true;
            } else {
                this.small_tip_visible = false;
            }
            this.$nextTick(() => {
                if( this.destroyed ) return;
                if( changed && pass < 4 ) {
                    this.update_scrollbars(pass + 1);
                    return;
                }
                this.sync_scroll_thumbs();
            });
        },
        /**
         * @Description 按当前滚动位置更新自定义滚动条滑块尺寸与位置
         */
        sync_scroll_thumbs() {
            if( this.destroyed ) return;
            let scroll = this.$refs.scroll;
            if( !scroll ) return;
            let htrack = this.$refs.htrack;
            let hthumb = this.$refs.hthumb;
            if( this.overflow_x && htrack && hthumb ) {
                let track_w = htrack.clientWidth;
                let max_scroll = scroll.scrollWidth - scroll.clientWidth;
                if( track_w > 0 ) {
                    let thumb_w = Math.max(24, Math.round(track_w * scroll.clientWidth / Math.max(1, scroll.scrollWidth)));
                    thumb_w = Math.min(track_w, thumb_w);
                    hthumb.style.width = thumb_w + 'px';
                    let pos = max_scroll > 0 ? (scroll.scrollLeft / max_scroll) * (track_w - thumb_w) : 0;
                    hthumb.style.transform = 'translateX(' + pos + 'px)';
                }
            }
            let vtrack = this.$refs.vtrack;
            let vthumb = this.$refs.vthumb;
            if( this.overflow_y && vtrack && vthumb ) {
                let track_h = vtrack.clientHeight;
                let max_scroll = scroll.scrollHeight - scroll.clientHeight;
                if( track_h > 0 ) {
                    let thumb_h = Math.max(24, Math.round(track_h * scroll.clientHeight / Math.max(1, scroll.scrollHeight)));
                    thumb_h = Math.min(track_h, thumb_h);
                    vthumb.style.height = thumb_h + 'px';
                    let pos = max_scroll > 0 ? (scroll.scrollTop / max_scroll) * (track_h - thumb_h) : 0;
                    vthumb.style.transform = 'translateY(' + pos + 'px)';
                }
            }
        },
        /**
         * @Description 点击滚动条箭头按固定步长滚动棋盘
         * @param {String} axis x或y
         * @param {Number} dir 方向 -1或1
         */
        scroll_by(axis, dir) {
            let scroll = this.$refs.scroll;
            if( !scroll ) return;
            if( axis === 'x' ) scroll.scrollLeft += dir * 72;
            else scroll.scrollTop += dir * 72;
        },
        /**
         * @Description 拖动自定义滚动条滑块滚动棋盘
         * @param {String} axis x或y
         * @param {PointerEvent} event 指针事件
         */
        on_thumb_down(axis, event) {
            let scroll = this.$refs.scroll;
            if( !scroll || this.dialog_visible || this.settings_open ) return;
            let is_x = axis === 'x';
            if( is_x ? !this.overflow_x : !this.overflow_y ) return;
            let track = is_x ? this.$refs.htrack : this.$refs.vtrack;
            let thumb = is_x ? this.$refs.hthumb : this.$refs.vthumb;
            if( !track || !thumb ) return;
            let start_pos = is_x ? event.clientX : event.clientY;
            let start_scroll = is_x ? scroll.scrollLeft : scroll.scrollTop;
            let track_len = is_x ? track.clientWidth : track.clientHeight;
            let thumb_len = is_x ? thumb.offsetWidth : thumb.offsetHeight;
            let max_scroll = is_x ? (scroll.scrollWidth - scroll.clientWidth) : (scroll.scrollHeight - scroll.clientHeight);
            let on_move = (ev) => {
                let delta = (is_x ? ev.clientX : ev.clientY) - start_pos;
                let len = track_len - thumb_len;
                let val = len > 0 ? start_scroll + delta / len * max_scroll : 0;
                if( is_x ) scroll.scrollLeft = val;
                else scroll.scrollTop = val;
            };
            let on_up = () => {
                window.removeEventListener('pointermove', on_move);
                window.removeEventListener('pointerup', on_up);
                window.removeEventListener('pointercancel', on_up);
            };
            window.addEventListener('pointermove', on_move);
            window.addEventListener('pointerup', on_up);
            window.addEventListener('pointercancel', on_up);
        },
        /**
         * @Description 点击滚动条轨道跳转到对应位置
         * @param {String} axis x或y
         * @param {PointerEvent} event 指针事件
         */
        on_track_down(axis, event) {
            let scroll = this.$refs.scroll;
            if( !scroll || this.dialog_visible || this.settings_open ) return;
            let is_x = axis === 'x';
            if( is_x ? !this.overflow_x : !this.overflow_y ) return;
            let track = is_x ? this.$refs.htrack : this.$refs.vtrack;
            let thumb = is_x ? this.$refs.hthumb : this.$refs.vthumb;
            if( !track || !thumb ) return;
            let rect = track.getBoundingClientRect();
            let track_len = is_x ? rect.width : rect.height;
            let thumb_len = is_x ? thumb.offsetWidth : thumb.offsetHeight;
            let len = track_len - thumb_len;
            let pos = (is_x ? event.clientX - rect.left : event.clientY - rect.top) - thumb_len / 2;
            let ratio = len > 0 ? Math.max(0, Math.min(1, pos / len)) : 0;
            let max_scroll = is_x ? (scroll.scrollWidth - scroll.clientWidth) : (scroll.scrollHeight - scroll.clientHeight);
            if( is_x ) scroll.scrollLeft = ratio * max_scroll;
            else scroll.scrollTop = ratio * max_scroll;
        },
        /**
         * @Description 关闭小屏棋盘溢出提示并按当前难度记忆
         */
        close_small_tip() {
            this.small_tip_visible = false;
            let mode_key = this.M && this.M.preset ? this.M.preset.key : '';
            this.small_tip_dismissed[mode_key] = true;
        },
        on_window_resize() {
            if( this.M && this.$refs.board ) {
                this.apply_cell_size();
            }
        },
        render_leds() {
            let M = this.M;
            let left = Math.max(0, M.mines - M.flags);
            if( this.$refs.ledMines ) this.$refs.ledMines.innerHTML = led_html(left);
            if( this.$refs.ledTime ) this.$refs.ledTime.innerHTML = led_html(Math.min(999, M.elapsed));
        },
        build_board() {
            let M = this.M;
            let total = M.rows * M.cols;
            let frag = document.createDocumentFragment();
            M.els = new Array(total);
            for( let i = 0; i < total; i ++ ) {
                let el = document.createElement('div');
                el.className = 'm-cell';
                el.setAttribute('data-i', String(i));
                el._cls = 'm-cell';
                el._html = '';
                frag.appendChild(el);
                M.els[i] = el;
            }
            let board = this.$refs.board;
            if( board ) {
                board.innerHTML = '';
                board.appendChild(frag);
            }
            this.apply_cell_size();
        },
        /**
         * @Description 重置棋盘状态
         * @param {String} mode_key 难度
         * @param {Boolean} started 是否已开始可操作
         */
        reset_field(mode_key, started) {
            let M = this.M;
            let preset = this.mode_config(mode_key);
            this.stop_mine_timer();
            this.clear_result_timer();
            this.clear_long_timer();
            M.preset = preset;
            M.rows = preset.rows; M.cols = preset.cols; M.mines = preset.mines;
            M.started = !!started;
            M.running = false; M.finished = false; M.won = false;
            M.first_reveal = true; M.flags = 0; M.opened = 0; M.elapsed = 0;
            M.pressed = null; M.active_pointer = null; M.chord_idx = null; M.touch_idx = null; M.long_fired = false; M.drag_start = null;
            M.cells = [];
            let total = preset.rows * preset.cols;
            for( let i = 0; i < total; i ++ ) {
                M.cells.push({ mine: false, open: false, flag: false, adj: 0, boom: false });
            }
            this.board_mode = preset.key;
            this.field_started = !!started;
            this.field_finished = false;
            if( started ) {
                this.current_mode = preset.key;
            }
            this.elapsed = 0;
            this.face = 'normal';
            this.result_won = false;
            this.new_best = false;
            this.submit_state = 'idle';
            this.submit_error = '';
            this.rank = 0;
            this.total_players = 0;
            if( started ) {
                this.best_score = this.best_score || 0;
            } else {
                this.best_score = get_mode_local_best(this.game_id, preset.key);
            }
            this.$nextTick(() => {
                if( this.destroyed || !this.M ) return;
                this.build_board();
                this.render_leds();
            });
        },
        m_paint(i) {
            let M = this.M;
            let c = M.cells[i], el = M.els[i];
            if( !c || !el ) return;
            let cls = 'm-cell', html = '';
            if( c.open ) {
                cls += ' is-open';
                if( c.mine ) {
                    cls += ' is-mine';
                    if( c.boom ) cls += ' is-boom';
                    html = MINE_SVG;
                } else if( c.adj > 0 ) {
                    cls += ' n' + c.adj;
                    html = this.font_style === 'classic' ? digit_svg(c.adj) : String(c.adj);
                }
            } else if( M.finished && !M.won && c.mine ) {
                if( c.flag ) { cls += ' is-flag'; html = FLAG_SVG; }
                else { cls += ' is-open is-mine'; html = MINE_SVG; }
            } else if( c.flag ) {
                cls += ' is-flag';
                html = FLAG_SVG;
            }
            if( M.finished && !M.won && c.flag && !c.mine ) {
                cls += ' is-open is-wrong';
                html = WRONG_SVG;
            }
            if( M.pressed === i && !c.open && !c.flag ) {
                cls += ' is-pressed';
                html = '';
            }
            if( el._cls !== cls ) { el.className = cls; el._cls = cls; }
            if( el._html !== html ) { el.innerHTML = html; el._html = html; }
        },
        neighbors(idx) {
            let p = this.M.preset, r = Math.floor(idx / p.cols), c = idx % p.cols, out = [];
            for( let dr = -1; dr <= 1; dr ++ ) {
                for( let dc = -1; dc <= 1; dc ++ ) {
                    if( dr === 0 && dc === 0 ) continue;
                    let nr = r + dr, nc = c + dc;
                    if( nr >= 0 && nr < p.rows && nc >= 0 && nc < p.cols ) out.push(nr * p.cols + nc);
                }
            }
            return out;
        },
        place_mines(safe_idx) {
            let M = this.M;
            let p = M.preset, total = p.rows * p.cols;
            let excluded = {}; excluded[safe_idx] = true;
            this.neighbors(safe_idx).forEach(i => { excluded[i] = true; });
            if( total - Object.keys(excluded).length < p.mines ) excluded = {};
            let pool = [];
            for( let i = 0; i < total; i ++ ) if( !excluded[i] ) pool.push(i);
            for( let i = pool.length - 1; i > 0; i -- ) {
                let j = Math.floor(Math.random() * (i + 1));
                let t = pool[i]; pool[i] = pool[j]; pool[j] = t;
            }
            pool.slice(0, p.mines).forEach(idx => { M.cells[idx].mine = true; });
            for( let k = 0; k < total; k ++ ) {
                if( M.cells[k].mine ) { M.cells[k].adj = 0; continue; }
                let ns = this.neighbors(k), cnt = 0;
                for( let q = 0; q < ns.length; q ++ ) if( M.cells[ns[q]].mine ) cnt ++;
                M.cells[k].adj = cnt;
            }
        },
        start_mine_timer() {
            let M = this.M;
            if( M.timer_id ) return;
            M.timer_id = window.setInterval(() => {
                if( M.running && !M.finished && !this.dialog_visible && !this.settings_open && this.active ) {
                    if( M.elapsed < 999 ) {
                        M.elapsed ++;
                        this.elapsed = M.elapsed;
                        this.render_leds();
                    }
                }
            }, 1000);
        },
        stop_mine_timer() {
            let M = this.M;
            if( M && M.timer_id ) {
                window.clearInterval(M.timer_id);
                M.timer_id = null;
            }
        },
        reveal_cell(idx) {
            let M = this.M;
            let c = M.cells[idx];
            if( !c || c.open || c.flag || M.finished ) return;
            if( M.first_reveal ) {
                M.first_reveal = false;
                this.place_mines(idx);
                M.running = true;
                this.start_mine_timer();
            }
            if( c.mine ) {
                c.open = true;
                c.boom = true;
                this.end_mine(false);
                return;
            }
            this.sfx('open');
            let stack = [idx];
            while( stack.length ) {
                let cur = stack.pop();
                let cc = M.cells[cur];
                if( cc.open || cc.flag || cc.mine ) continue;
                cc.open = true;
                M.opened ++;
                this.m_paint(cur);
                if( cc.adj === 0 ) {
                    let ns = this.neighbors(cur);
                    for( let n = 0; n < ns.length; n ++ ) {
                        let ni = ns[n], nc = M.cells[ni];
                        if( !nc.open && !nc.flag && !nc.mine ) stack.push(ni);
                    }
                }
            }
            if( M.opened >= M.rows * M.cols - M.mines ) {
                this.end_mine(true);
            }
        },
        toggle_flag(idx) {
            let M = this.M;
            let c = M.cells[idx];
            if( !c || c.open || M.finished || !M.started ) return;
            if( !c.flag && M.flags >= M.mines ) return;
            c.flag = !c.flag;
            M.flags += c.flag ? 1 : -1;
            this.m_paint(idx);
            this.render_leds();
            this.sfx('flag');
        },
        chord_cell(idx) {
            let M = this.M;
            let c = M.cells[idx];
            if( !c || !c.open || c.adj === 0 || M.finished ) return;
            let ns = this.neighbors(idx), flags = 0;
            for( let i = 0; i < ns.length; i ++ ) if( M.cells[ns[i]].flag ) flags ++;
            if( flags !== c.adj ) return;
            for( let j = 0; j < ns.length; j ++ ) {
                let n = ns[j], nc = M.cells[n];
                if( !nc.flag && !nc.open ) {
                    if( nc.mine ) {
                        nc.open = true;
                        nc.boom = true;
                        this.end_mine(false);
                        return;
                    }
                    this.reveal_cell(n);
                    if( M.finished ) return;
                }
            }
        },
        end_mine(won) {
            let M = this.M;
            if( M.finished ) return;
            M.finished = true;
            M.won = won;
            M.running = false;
            this.field_finished = true;
            this.result_won = won;
            this.stop_mine_timer();
            this.clear_long_timer();
            M.pressed = null; M.chord_idx = null; M.touch_idx = null; M.long_fired = false;
            if( M.elapsed === 0 ) M.elapsed = 1;
            this.elapsed = M.elapsed;
            let local_best = get_mode_local_best(this.game_id, this.current_mode);
            this.best_score = local_best > 0 ? local_best : 0;
            this.new_best = false;
            if( won ) {
                for( let i = 0; i < M.cells.length; i ++ ) {
                    if( M.cells[i].mine ) M.cells[i].flag = true;
                }
                M.flags = M.mines;
                this.best_score = Math.min(local_best > 0 ? local_best : M.elapsed, M.elapsed);
                if( local_best === 0 || M.elapsed < local_best ) {
                    this.new_best = true;
                    this.best_score = set_mode_local_best(this.game_id, this.current_mode, M.elapsed, true);
                }
            } else {
                // 失败不提交成绩 停止心跳并清理会话 避免无意义上报
                this.stop_heartbeat();
                this.session_id = '';
                this.session_token = '';
            }
            for( let j = 0; j < M.cells.length; j ++ ) this.m_paint(j);
            this.render_leds();
            this.face = won ? 'cool' : 'dead';
            this.sfx(won ? 'win' : 'boom');
            if( won ) {
                this.submit_score();
            }
            this.clear_result_timer();
            this.result_timer = window.setTimeout(() => {
                this.result_timer = null;
                if( this.destroyed || !this.M || !this.M.finished ) return;
                this.dialog_type = 'result';
                this.dialog_visible = true;
            }, 600);
        },
        async submit_score() {
            let M = this.M;
            if( !M || this.submit_state === 'submitting' || this.submit_state === 'done' ) return;
            if( !this.session_id || !this.session_token || this.session_invalid ) {
                this.submit_state = 'error';
                this.submit_error = this.$t('Workbench.entertainment.mine.submit_fail');
                return;
            }
            this.submit_state = 'submitting';
            this.submit_error = '';
            let submit_session_id = this.session_id;
            let submit_session_token = this.session_token;
            let api_result = await gameBridge.submit({
                session_id: submit_session_id,
                session_token: submit_session_token,
                distance: 0, coins: 0, flips: 0,
                score: M.elapsed,
                mode: this.current_mode,
            });
            if( this.destroyed || this.session_id !== submit_session_id || this.session_token !== submit_session_token ) return;
            if( !api_result.resultSuccess || !api_result.resultData ) {
                this.submit_state = 'error';
                this.submit_error = api_result.msg || this.$t('Workbench.entertainment.mine.submit_fail');
                return;
            }
            let data = api_result.resultData;
            let server_best = Number(data.best_score) || Number(data.score) || M.elapsed;
            this.best_score = set_mode_local_best(this.game_id, this.current_mode, server_best, true);
            this.new_best = !!data.is_new_best;
            this.rank = Number(data.rank) || 0;
            this.total_players = Number(data.total_players) || 0;
            if( this.player_type === 0 ) mark_guest_has_score();
            this.submit_state = 'done';
            this.session_id = '';
            this.session_token = '';
            this.$emit('submitted', Object.assign({}, data, { mode: this.current_mode, game_id: this.game_id }));
        },
        retry_submit() {
            if( this.submit_state === 'submitting' || this.submit_state === 'done' ) return;
            this.submit_state = 'idle';
            this.submit_score();
        },
        /* ================= 会话与流程 ================= */
        async start_session(mode_key) {
            if( this.disabled || this.start_loading || !this.game_id ) return;
            if( mode_key === 'custom' ) {
                if( !this.validate_custom_inputs() ) return;
                mode_key = this.custom_mode_key();
            }
            let mode = mode_key || this.current_mode || 'easy';
            if( mode === 'full' ) {
                this.refresh_full_preset();
                mode = this.full_preset().key;
            } else if( mode && mode.indexOf('full:') === 0 ) {
                let parsed_full = this.parse_full_mode(mode);
                if( parsed_full ) mode = parsed_full.key;
            }
            this.clear_result_timer();
            this.start_loading = true;
            this.start_error = '';
            let guest = get_guest_credentials();
            let api_result = await gameBridge.start({
                access_token: this.access_token || null,
                game_id: this.game_id,
                mode: mode,
                guest_id: guest ? guest.id : null,
                guest_token: guest ? guest.token : null,
            });
            this.start_loading = false;
            if( this.destroyed ) return;
            if( !api_result.resultSuccess || !api_result.resultData ) {
                this.start_error = api_result.msg || this.$t('Workbench.entertainment.mine.start_fail');
                this.dialog_type = 'setup';
                this.dialog_visible = true;
                return;
            }
            let data = api_result.resultData;
            if( data.guest_id && data.guest_token ) {
                save_guest_credentials(data.guest_id, data.guest_token);
            }
            this.session_id = data.session_id;
            this.session_token = data.session_token;
            this.session_invalid = false;
            this.player_type = Number(data.player_type) || 0;
            let server_best = Number(data.best_score) || 0;
            let local_best = get_mode_local_best(this.game_id, mode);
            this.best_score = server_best > 0 ? (local_best > 0 ? Math.min(server_best, local_best) : server_best) : local_best;
            this.reset_field(mode, true);
            this.dialog_visible = false;
            this.dialog_type = 'setup';
            this.start_heartbeat();
            this.$emit('started', Object.assign({}, data, { mode: mode, game_id: this.game_id }));
        },
        start_heartbeat() {
            this.stop_heartbeat();
            this.heartbeat_timer = window.setInterval(() => {
                if( !this.session_id || this.session_invalid ) return;
                // 标签切走/对话框打开时对局仍在进行 继续心跳保活 避免服务端会话过期
                if( this.M && this.M.finished && this.submit_state !== 'submitting' ) return;
                gameBridge.heartbeat({
                    session_id: this.session_id,
                    session_token: this.session_token,
                    distance: 0, coins: 0, flips: 0,
                }).then(api_result => {
                    if( !api_result.resultSuccess ) {
                        let msg = api_result.msg || '';
                        if( msg.indexOf('失效') >= 0 || msg.indexOf('结束') >= 0 || msg.indexOf('超时') >= 0 || msg.indexOf('校验失败') >= 0 ) {
                            this.session_invalid = true;
                            this.start_error = msg;
                        }
                    }
                }).catch(() => {});
            }, HEARTBEAT_INTERVAL_MS);
        },
        stop_heartbeat() {
            if( this.heartbeat_timer ) {
                window.clearInterval(this.heartbeat_timer);
                this.heartbeat_timer = null;
            }
        },
        open_setup(mode_key) {
            // 结算延迟弹窗期间打开难度选择时取消原结算弹窗 避免 600ms 后覆盖当前弹窗
            this.clear_result_timer();
            let key = mode_key || this.current_mode || 'easy';
            let choice = key;
            if( key && key.indexOf('custom:') === 0 ) {
                choice = 'custom';
                let parsed = this.parse_custom_mode(key);
                if( parsed ) {
                    this.custom_cols = parsed.cols;
                    this.custom_rows = parsed.rows;
                    this.custom_mines = parsed.mines;
                }
            }
            if( key === 'full' || (key && key.indexOf('full:') === 0) ) {
                this.refresh_full_preset();
                choice = this.full_preset().key;
            }
            this.setup_choice = choice;
            this.start_error = '';
            this.custom_error = '';
            this.dialog_type = 'setup';
            this.dialog_visible = true;
            this.clear_pointer_state();
            let M = this.M;
            if( M && (!M.started || M.finished) ) {
                if( choice === 'custom' ) {
                    if( this.validate_custom_inputs() ) {
                        this.reset_field(this.custom_mode_key(), false);
                    }
                } else {
                    this.reset_field(choice, false);
                }
            }
        },
        select_setup_mode(mode_key) {
            this.clear_result_timer();
            this.setup_choice = mode_key;
            this.start_error = '';
            let M = this.M;
            if( mode_key === 'custom' ) {
                this.custom_error = '';
                this.validate_custom_inputs();
            } else if( mode_key === 'full' ) {
                this.refresh_full_preset();
                this.setup_choice = this.full_preset().key;
                mode_key = this.setup_choice;
            } else if( mode_key && mode_key.indexOf('full:') === 0 ) {
                let parsed_full = this.parse_full_mode(mode_key);
                if( parsed_full ) {
                    this.setup_choice = parsed_full.key;
                    mode_key = parsed_full.key;
                }
            }
            if( M && (!M.started || M.finished) ) {
                if( mode_key === 'custom' ) {
                    if( this.validate_custom_inputs() ) {
                        this.reset_field(this.custom_mode_key(), false);
                    }
                } else {
                    this.reset_field(mode_key, false);
                }
            }
        },
        confirm_start() {
            if( this.disabled || this.start_loading ) return;
            unlock_game_audio();
            if( this.setup_choice === 'custom' ) {
                if( !this.validate_custom_inputs() ) {
                    this.start_error = this.custom_error;
                    return;
                }
                this.start_session(this.custom_mode_key());
                return;
            }
            if( this.setup_choice === 'full' ) {
                this.refresh_full_preset();
                this.start_session(this.full_preset().key);
                return;
            }
            this.start_session(this.setup_choice);
        },
        restart_same_mode() {
            if( this.start_loading ) return;
            this.start_session(this.current_mode);
        },
        close_dialog() {
            if( this.dialog_type === 'result' ) {
                this.dialog_visible = false;
                return;
            }
            let M = this.M;
            if( M && M.started && !M.finished ) {
                this.dialog_visible = false;
                this.face = 'normal';
                this.clear_pointer_state();
            }
        },
        on_smiley_click() {
            if( this.dialog_visible || this.start_loading || this.disabled ) return;
            this.start_session(this.current_mode);
        },
        /* ================= 指针交互 ================= */
        cell_idx_from_event(e) {
            let el = e.target && e.target.closest ? e.target.closest('.m-cell') : null;
            return el ? Number(el.getAttribute('data-i')) : -1;
        },
        on_board_touchstart(e) {
            // 触摸棋盘时阻止默认行为 避免 iOS 长按触发文本选择放大镜与复制菜单
            if( e && e.cancelable ) e.preventDefault();
        },
        on_board_pointerdown(e) {
            let M = this.M;
            if( !this.active || this.dialog_visible || this.settings_open || this.disabled || !M.started || M.finished ) return;
            // 触摸时忽略第二根手指 避免覆盖当前长按/拖动状态
            if( e.pointerType !== 'mouse' && M.active_pointer !== null && M.active_pointer !== e.pointerId ) return;
            unlock_game_audio();
            let idx = this.cell_idx_from_event(e);
            if( idx < 0 ) return;
            let c = M.cells[idx];
            M.drag_start = null;
            if( e.pointerType === 'mouse' ) {
                if( e.button === 2 ) {
                    e.preventDefault();
                    this.toggle_flag(idx);
                    return;
                }
                if( e.button !== 0 ) return;
                e.preventDefault();
                if( this.flag_mode ) {
                    this.toggle_flag(idx);
                    return;
                }
                if( !c.open && !c.flag ) {
                    M.pressed = idx;
                    M.chord_idx = null;
                    M.active_pointer = e.pointerId;
                    this.m_paint(idx);
                    this.face = 'surprised';
                } else if( c.open && !c.mine && c.adj > 0 ) {
                    M.pressed = idx;
                    M.chord_idx = idx;
                    M.active_pointer = e.pointerId;
                    this.face = 'surprised';
                }
            } else {
                if( this.flag_mode ) {
                    e.preventDefault();
                    this.toggle_flag(idx);
                    return;
                }
                if( c.open ) {
                    if( c.adj > 0 ) { e.preventDefault(); this.chord_cell(idx); }
                    return;
                }
                e.preventDefault();
                let scroll = this.$refs.scroll;
                M.drag_start = { x: e.clientX, y: e.clientY, left: scroll ? scroll.scrollLeft : 0, top: scroll ? scroll.scrollTop : 0, moved: false };
                M.touch_idx = idx;
                M.active_pointer = e.pointerId;
                M.long_fired = false;
                // 已插旗格子仅进入长按计时 不显示按下态 轻点不翻开 长按可取消旗子
                M.pressed = c.flag ? null : idx;
                if( !c.flag ) {
                    this.m_paint(idx);
                    this.face = 'surprised';
                }
                this.clear_long_timer();
                this.long_timer = window.setTimeout(() => {
                    this.long_timer = null;
                    if( !this.destroyed && M.touch_idx === idx && !M.finished && M.cells[idx] && !M.cells[idx].open ) {
                        M.long_fired = true;
                        this.toggle_flag(idx);
                    }
                }, 420);
            }
        },
        on_board_pointermove(e) {
            let M = this.M;
            if( !this.active || !M || this.settings_open ) return;
            if( e.pointerType !== 'mouse' ) {
                // 触摸拖动棋盘手动滚动 超过阈值后取消本次格子点击与长按插旗
                let drag = M.drag_start;
                if( !drag || M.active_pointer !== e.pointerId ) return;
                let dx = e.clientX - drag.x;
                let dy = e.clientY - drag.y;
                if( !drag.moved ) {
                    if( Math.max(Math.abs(dx), Math.abs(dy)) < 8 ) return;
                    drag.moved = true;
                    this.clear_long_timer();
                    M.long_fired = false;
                    if( M.pressed !== null ) {
                        let prev = M.pressed;
                        M.pressed = null;
                        this.m_paint(prev);
                    }
                    M.touch_idx = null;
                    if( !M.finished ) this.face = 'normal';
                }
                let scroll = this.$refs.scroll;
                if( scroll ) {
                    scroll.scrollLeft = drag.left - dx;
                    scroll.scrollTop = drag.top - dy;
                }
                return;
            }
            if( M.pressed === null || M.chord_idx !== null ) return;
            if( !(e.buttons & 1) ) return;
            let idx = this.cell_idx_from_event(e);
            let target = idx >= 0 ? M.cells[idx] : null;
            let new_idx = (target && !target.open && !target.flag) ? idx : -1;
            if( new_idx === M.pressed ) return;
            let prev = M.pressed;
            if( prev >= 0 && M.cells[prev] && !M.cells[prev].open && !M.cells[prev].flag ) {
                M.pressed = null;
                this.m_paint(prev);
            }
            M.pressed = new_idx >= 0 ? new_idx : null;
            if( new_idx >= 0 ) this.m_paint(new_idx);
        },
        on_document_pointerup(e) {
            let M = this.M;
            if( !M || e.pointerId !== M.active_pointer ) return;
            M.drag_start = null;
            let was_pressed = M.pressed;
            let chord_idx = M.chord_idx;
            M.chord_idx = null;
            M.active_pointer = null;
            if( M.pressed !== null ) {
                let p = M.pressed;
                M.pressed = null;
                if( p >= 0 && M.cells[p] ) this.m_paint(p);
            }
            if( !M.started || M.finished || this.dialog_visible || !this.active ) return;
            if( e.pointerType === 'mouse' ) {
                if( e.button !== 0 ) { this.face = 'normal'; return; }
                if( chord_idx !== null ) {
                    let cidx = this.cell_idx_from_event(e);
                    if( cidx === chord_idx ) this.chord_cell(chord_idx);
                    if( !M.finished ) this.face = 'normal';
                    return;
                }
                let idx = this.cell_idx_from_event(e);
                if( idx >= 0 && idx === was_pressed ) {
                    let c = M.cells[idx];
                    if( c && !c.open && !c.flag ) this.reveal_cell(idx);
                }
                if( !M.finished ) this.face = 'normal';
            } else {
                this.clear_long_timer();
                if( M.long_fired ) {
                    M.long_fired = false;
                    M.touch_idx = null;
                    if( !M.finished ) this.face = 'normal';
                    return;
                }
                let idx2 = this.cell_idx_from_event(e);
                M.touch_idx = null;
                if( idx2 >= 0 && idx2 === was_pressed ) {
                    let c2 = M.cells[idx2];
                    if( c2 && !c2.open && !c2.flag ) this.reveal_cell(idx2);
                }
                if( !M.finished ) this.face = 'normal';
            }
        },
        on_document_pointercancel(e) {
            let M = this.M;
            if( !M || e.pointerId !== M.active_pointer ) return;
            this.clear_long_timer();
            if( M.pressed !== null ) {
                let p = M.pressed;
                M.pressed = null;
                if( p >= 0 && M.cells[p] ) this.m_paint(p);
            }
            M.active_pointer = null;
            M.chord_idx = null;
            M.touch_idx = null;
            M.long_fired = false;
            M.drag_start = null;
            if( !M.finished ) this.face = 'normal';
        },
    },
};
