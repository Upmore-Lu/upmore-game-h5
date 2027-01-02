/**
 * @TypeName Game2048
 * @Filename Game2048.js
 * @Description 2048独立游戏逻辑(多档棋盘尺寸/滑动合并/原地生长与合并柔光动画/游戏独立设置/公共成绩接口适配)
 * @Version 1.0.6
 * @Author UPMORE.Lu
 * @Company Upmore
 * @Domain www.upmore.cn
 * @CreateTime 2026-12-29 23:00:00
 * @UpdateTime 2027-01-02 02:54:01
 */
import { get_mode_local_best, set_mode_local_best } from '../platform/storage.js'; // 分模式本地最佳成绩
import { gameBridge } from '../platform/bridge.js'; // 公共成绩接口与本地模拟榜单适配
import { is_game_sound_muted, set_game_sound_muted, unlock_game_audio, play_game_tone } from './sound.js'; // 游戏独立音效工具
import { read_settings, write_settings, is_effect_enabled } from './settings.js'; // 游戏独立设置
import { current_locale, set_locale } from '../i18n/index.js'; // 三语切换

const MOVE_MS = 140; // 滑动过渡时长

export default {
    name: 'Game2048',
    props: {
        game_id: { type: String, default: 'game_2048' },
        active: { type: Boolean, default: true },
        disabled: { type: Boolean, default: false },
        disabled_text: { type: String, default: '' },
    },
    emits: ['started', 'submitted', 'playing-change'],
    data() {
        return {
            size_list: [4, 5, 8],
            size: 4,
            setup_choice: 4,
            custom_size: 6,
            custom_error: '',
            dialog_visible: true,
            dialog_type: 'setup',
            start_loading: false,
            start_error: '',
            score: 0,
            best: 0,
            max_tile: 0,
            field_started: false,
            field_finished: false,
            submit_state: 'idle',
            submit_error: '',
            rank: 0,
            total_players: 0,
            muted: false,
            settings: read_settings(), // 游戏自己的设置
            settings_open: false, // 游戏设置面板展开时暂停键盘与触摸输入
            locale: current_locale.value,
        };
    },
    computed: {
        can_cancel_setup() {
            return this.dialog_type === 'setup' && this.field_started && !this.field_finished;
        },
        dialog_closable() {
            return this.dialog_type !== 'setup' || this.can_cancel_setup;
        },
        is_custom_active() {
            return !this.size_list.includes(this.size);
        },
        is_playing() {
            return !!(this.field_started && !this.field_finished && !this.dialog_visible && !this.settings_open);
        },
    },
    watch: {
        active(value) {
            if( !value ) {
                this.touch_start = null;
            }
        },
        is_playing(value) {
            // 通知父级当前是否处于游玩中 供全站背景光轨暂停/恢复
            this.$emit('playing-change', !!value);
        },
    },
    mounted() {
        this.G = {
            size: 4, tiles: [], next_id: 1, els: new Map(),
            animating: false, pending_dir: null, pending_result: null,
            metrics: { pad: 8, gap: 8, tile: 80 }, move_timer: null,
            running: false, finished: false, won: false,
        };
        this.destroyed = false;
        this.touch_start = null;
        this.muted = is_game_sound_muted();
        this.settings = read_settings();
        this.bound_keydown = this.on_keydown.bind(this);
        this.bound_resize = this.on_window_resize.bind(this);
        this.bound_touchstart = this.on_touchstart.bind(this);
        this.bound_touchend = this.on_touchend.bind(this);
        this.bound_touchcancel = this.on_touchcancel.bind(this);
        document.addEventListener('keydown', this.bound_keydown, { passive: false });
        window.addEventListener('resize', this.bound_resize);
        if( this.$refs.board ) {
            this.$refs.board.addEventListener('touchstart', this.bound_touchstart, { passive: false });
            this.$refs.board.addEventListener('touchend', this.bound_touchend, { passive: true });
            this.$refs.board.addEventListener('touchcancel', this.bound_touchcancel, { passive: true });
        }
        if( typeof ResizeObserver !== 'undefined' ) {
            // 容器尺寸变化(含浏览器缩放/窗口缩窄/侧栏变化)时重算棋盘尺寸并重排方块
            this.resize_observer = new ResizeObserver(() => {
                if( this.destroyed ) return;
                if( this.resize_raf ) return;
                this.resize_raf = window.requestAnimationFrame(() => {
                    this.resize_raf = null;
                    if( !this.destroyed && this.G && this.$refs.board ) this.g_reposition_all();
                });
            });
            if( this.$refs.boardWrap ) this.resize_observer.observe(this.$refs.boardWrap);
        }
        this.$nextTick(() => {
            this.preview_size(4);
            this.dialog_type = 'setup';
            this.dialog_visible = true;
        });
    },
    beforeUnmount() {
        this.destroyed = true;
        document.removeEventListener('keydown', this.bound_keydown);
        window.removeEventListener('resize', this.bound_resize);
        if( this.$refs.board ) {
            this.$refs.board.removeEventListener('touchstart', this.bound_touchstart);
            this.$refs.board.removeEventListener('touchend', this.bound_touchend);
            this.$refs.board.removeEventListener('touchcancel', this.bound_touchcancel);
        }
        this.clear_move_timer();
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
        fmt_num(n) {
            return Number(n || 0).toLocaleString('en-US');
        },
        effect_enabled(effect_key) {
            return is_effect_enabled(this.settings, effect_key);
        },
        slide_enabled() {
            return is_effect_enabled(this.settings, 'slide');
        },
        spawn_merge_enabled() {
            return is_effect_enabled(this.settings, 'spawn_merge');
        },
        /**
         * @Description 打开游戏内独立设置面板 暂停键盘与触摸输入
         */
        open_game_settings() {
            this.settings_open = true;
            this.touch_start = null;
        },
        /**
         * @Description 关闭游戏内独立设置面板
         */
        close_settings() {
            this.settings_open = false;
            this.touch_start = null;
        },
        /**
         * @Description 切换设置项并写入本地存储
         * @param {String} key 设置键 animation/slide/spawn_merge/overlay
         */
        toggle_setting(key) {
            if( key !== 'animation' && !this.settings.animation ) return;
            let next = Object.assign({}, this.settings);
            next[key] = !this.settings[key];
            this.settings = write_settings(next);
        },
        /**
         * @Description 切换游戏内语言
         * @param {String} locale zh_cn/en/ja
         */
        change_locale(locale) {
            set_locale(locale);
            this.locale = current_locale.value;
        },
        /**
         * @Description 结算结果弹窗 若当前正显示尺寸设置弹窗则延后到关闭后再弹 避免覆盖用户操作
         * @param {String} type win/lose
         */
        show_result_dialog(type) {
            let G = this.G;
            if( !G ) return;
            if( this.dialog_visible && this.dialog_type === 'setup' ) {
                G.pending_result = type;
                return;
            }
            G.pending_result = null;
            this.dialog_type = type;
            this.dialog_visible = true;
        },
        /**
         * @Description 当前无弹窗遮挡时补弹此前被延后的结算弹窗
         */
        flush_pending_result() {
            let G = this.G;
            if( !G || !G.pending_result || this.dialog_visible ) return;
            let type = G.pending_result;
            G.pending_result = null;
            this.dialog_type = type;
            this.dialog_visible = true;
        },
        unlock_audio() {
            unlock_game_audio();
        },
        toggle_sound() {
            this.muted = !this.muted;
            set_game_sound_muted(this.muted);
            if( !this.muted ) {
                unlock_game_audio();
                play_game_tone(520, 0.06, 'triangle', 0.03, 760);
            }
        },
        sfx(name, value) {
            if( this.muted ) return;
            if( name === 'move' ) {
                play_game_tone(210, 0.045, 'triangle', 0.018, 300);
            } else if( name === 'merge' ) {
                let level = Math.min(10, Math.max(1, Math.round(Math.log2(value || 4))));
                let freq = 300 + level * 62;
                play_game_tone(freq, 0.1, 'triangle', 0.035, freq * 1.28);
            } else if( name === 'win' ) {
                play_game_tone(523, 0.13, 'triangle', 0.045);
                play_game_tone(659, 0.13, 'triangle', 0.045, null, 0.12);
                play_game_tone(784, 0.13, 'triangle', 0.045, null, 0.24);
                play_game_tone(1046, 0.24, 'triangle', 0.05, null, 0.36);
            } else if( name === 'lose' ) {
                play_game_tone(440, 0.16, 'triangle', 0.04, 330);
                play_game_tone(330, 0.2, 'triangle', 0.04, 220, 0.14);
            }
        },
        clear_move_timer() {
            if( this.G && this.G.move_timer ) {
                window.clearTimeout(this.G.move_timer);
                this.G.move_timer = null;
            }
        },
        update_hud_from_game() {
            let max = 0;
            this.G.tiles.forEach(t => { if( t.v > max ) max = t.v; });
            this.max_tile = max;
            this.score = this.G.score || 0;
            this.best = this.G.best || 0;
        },
        /* ================= 棋盘渲染与尺寸计算 ================= */
        g_measure() {
            let board = this.$refs.board;
            let G = this.G;
            if( !board || !G ) return;
            let W = board.clientWidth || 420;
            let s = G.size;
            let pad = W < 380 ? 6 : 8;
            let gap = W < 380 ? 6 : 8;
            let tile = (W - pad * 2 - gap * (s - 1)) / s;
            board.className = 'board-2048 size-' + s;
            board.style.setProperty('--size', s);
            board.style.setProperty('--pad', pad + 'px');
            board.style.setProperty('--gap', gap + 'px');
            board.style.setProperty('--tile', tile + 'px');
            G.metrics = { pad: pad, gap: gap, tile: tile };
        },
        g_tile_xy(r, c) {
            let m = this.G.metrics;
            return { x: m.pad + c * (m.tile + m.gap), y: m.pad + r * (m.tile + m.gap) };
        },
        g_set_tile_pos(tile) {
            let el = this.G.els.get(tile.id);
            if( !el ) return;
            let xy = this.g_tile_xy(tile.r, tile.c);
            el.style.setProperty('--tx', xy.x + 'px');
            el.style.setProperty('--ty', xy.y + 'px');
        },
        tile_value_class(v) {
            return v > 2048 ? 'vsuper' : ('v' + v);
        },
        g_create_tile_el(tile, spawn) {
            let el = document.createElement('div');
            el.className = 'tile-2048 ' + this.tile_value_class(tile.v);
            el.textContent = String(tile.v);
            el.setAttribute('data-id', String(tile.id));
            let xy = this.g_tile_xy(tile.r, tile.c);
            el.style.setProperty('--tx', xy.x + 'px');
            el.style.setProperty('--ty', xy.y + 'px');
            if( spawn && this.spawn_merge_enabled() ) {
                el.classList.add('is-new');
                window.setTimeout(() => {
                    if( el && el.classList ) el.classList.remove('is-new');
                }, 200);
            }
            this.G.els.set(tile.id, el);
            if( this.$refs.tiles ) this.$refs.tiles.appendChild(el);
        },
        g_set_tile_value(tile, value, pop) {
            let el = this.G.els.get(tile.id);
            tile.v = value;
            if( !el ) return;
            el.className = 'tile-2048 ' + this.tile_value_class(value);
            el.textContent = String(value);
            if( pop && this.spawn_merge_enabled() ) {
                el.classList.add('is-merged');
                window.setTimeout(() => {
                    if( el && el.classList ) el.classList.remove('is-merged');
                }, 380);
            }
        },
        g_render_slots() {
            let G = this.G;
            let slots = this.$refs.slots;
            if( !slots ) return;
            let total = G.size * G.size;
            if( slots.children.length === total && slots.getAttribute('data-size') === String(G.size) ) return;
            slots.setAttribute('data-size', String(G.size));
            let html = '';
            for( let i = 0; i < total; i ++ ) html += '<div class="g-slot"></div>';
            slots.innerHTML = html;
        },
        g_clear_tiles() {
            this.clear_move_timer();
            if( !this.G ) return;
            this.G.tiles = [];
            this.G.els = new Map();
            if( this.$refs.tiles ) this.$refs.tiles.innerHTML = '';
            this.G.animating = false;
        },
        g_reposition_all() {
            if( !this.G || !this.$refs.board ) return;
            this.g_measure();
            let board = this.$refs.board;
            board.classList.add('is-layout');
            this.G.tiles.forEach(t => this.g_set_tile_pos(t));
            void board.offsetWidth;
            board.classList.remove('is-layout');
        },
        g_add_random_tile(spawn) {
            let G = this.G;
            let total = G.size * G.size;
            let occ = {};
            G.tiles.forEach(t => { occ[t.r * G.size + t.c] = true; });
            let empties = [];
            for( let i = 0; i < total; i ++ ) if( !occ[i] ) empties.push(i);
            if( !empties.length ) return null;
            let idx = empties[Math.floor(Math.random() * empties.length)];
            let tile = {
                id: G.next_id ++,
                v: Math.random() < 0.9 ? 2 : 4,
                r: Math.floor(idx / G.size),
                c: idx % G.size,
            };
            G.tiles.push(tile);
            this.g_create_tile_el(tile, spawn);
            return tile;
        },
        valid_size(size) {
            let s = Number(size);
            if( !Number.isInteger(s) || s < 3 || s > 12 ) return 0;
            return s;
        },
        validate_custom_size() {
            let s = this.valid_size(this.custom_size);
            if( !s ) {
                this.custom_error = this.$t('g2048.custom_error_range');
                return false;
            }
            this.custom_error = '';
            return true;
        },
        preview_size(size) {
            let G = this.G;
            if( !G ) return;
            let s = this.valid_size(size) || 4;
            this.size = s;
            G.size = s;
            G.running = false;
            G.finished = false;
            G.won = false;
            G.animating = false;
            G.pending_dir = null;
            G.pending_result = null;
            this.field_started = false;
            this.field_finished = false;
            this.g_clear_tiles();
            this.g_render_slots();
            this.g_measure();
            this.G.score = 0;
            this.G.best = get_mode_local_best(this.game_id, String(s));
            this.update_hud_from_game();
        },
        /* ================= 对局流程 ================= */
        async start_session(size) {
            if( this.disabled || this.start_loading ) return;
            unlock_game_audio();
            let s = this.valid_size(size);
            if( !s ) {
                this.start_error = this.$t('g2048.custom_error_range');
                return;
            }
            this.start_loading = true;
            this.start_error = '';
            try {
                let server_best = await gameBridge.get_my_best({ board: String(s) });
                if( this.destroyed ) return;
                let local_best = get_mode_local_best(this.game_id, String(s));
                this.size = s;
                this.setup_choice = this.size_list.includes(s) ? s : 'custom';
                this.start_2048(s, Math.max(Number(server_best) || 0, local_best));
                this.dialog_visible = false;
                this.dialog_type = 'setup';
                gameBridge.report_state('playing');
                this.$emit('started', { mode: String(s), game_id: this.game_id, best_score: Number(server_best) || 0 });
            } catch (error) {
                this.start_error = this.$t('g2048.start_fail');
                this.dialog_type = 'setup';
                this.dialog_visible = true;
            } finally {
                this.start_loading = false;
            }
        },
        start_2048(size, initial_best) {
            let G = this.G;
            let s = this.valid_size(size) || 4;
            this.size = s;
            this.setup_choice = this.size_list.includes(s) ? s : 'custom';
            G.size = s;
            G.next_id = 1;
            G.tiles = [];
            G.els = new Map();
            G.score = 0;
            G.best = Number(initial_best) || get_mode_local_best(this.game_id, String(s));
            G.running = true;
            G.finished = false;
            G.won = false;
            G.animating = false;
            G.pending_dir = null;
            G.pending_result = null;
            this.field_started = true;
            this.field_finished = false;
            this.submit_state = 'idle';
            this.submit_error = '';
            this.rank = 0;
            this.total_players = 0;
            this.g_clear_tiles();
            if( this.$refs.tiles ) this.$refs.tiles.innerHTML = '';
            this.g_render_slots();
            this.g_measure();
            this.g_add_random_tile(true);
            this.g_add_random_tile(true);
            this.update_hud_from_game();
        },
        on_size_pill(s) {
            if( this.start_loading || this.disabled ) return;
            this.open_setup(s);
        },
        open_setup(size) {
            let choice;
            if( size === 'custom' ) {
                choice = 'custom';
            } else {
                let s = this.valid_size(size) || this.valid_size(this.size) || 4;
                choice = this.size_list.includes(s) ? s : 'custom';
                if( choice === 'custom' ) this.custom_size = s;
            }
            this.setup_choice = choice;
            this.custom_error = '';
            this.start_error = '';
            this.dialog_type = 'setup';
            this.dialog_visible = true;
            let G = this.G;
            if( G && (!this.field_started || this.field_finished) ) {
                if( choice === 'custom' ) {
                    if( this.validate_custom_size() ) this.preview_size(Number(this.custom_size));
                } else {
                    this.preview_size(choice);
                }
            }
        },
        select_setup_size(s) {
            this.start_error = '';
            if( s === 'custom' ) {
                this.setup_choice = 'custom';
                if( this.validate_custom_size() ) {
                    let G = this.G;
                    if( G && (!this.field_started || this.field_finished) ) {
                        this.preview_size(Number(this.custom_size));
                    }
                }
                return;
            }
            let n = this.valid_size(s) || 4;
            this.setup_choice = n;
            let G = this.G;
            if( G && (!this.field_started || this.field_finished) ) {
                this.preview_size(n);
            }
        },
        on_custom_size_input(event) {
            let raw = event && event.target ? event.target.value : '';
            this.custom_size = raw === '' ? '' : Number(raw);
            this.on_custom_size_change();
        },
        on_custom_size_change() {
            this.setup_choice = 'custom';
            let valid = this.validate_custom_size();
            if( valid ) {
                this.start_error = '';
                let G = this.G;
                if( G && (!this.field_started || this.field_finished) ) {
                    this.preview_size(Number(this.custom_size));
                }
            }
        },
        confirm_start() {
            if( this.disabled || this.start_loading ) return;
            unlock_game_audio();
            let target = this.setup_choice;
            if( target === 'custom' ) {
                if( !this.validate_custom_size() ) {
                    this.start_error = this.custom_error;
                    return;
                }
                target = Number(this.custom_size);
            }
            this.start_session(target);
        },
        restart_same_mode() {
            if( this.start_loading || this.disabled ) return;
            this.start_session(this.size);
        },
        continue_after_win() {
            this.dialog_visible = false;
            let G = this.G;
            if( !G ) return;
            // 达到2048后继续游玩 若当前局面已无路可走直接按失败结算并提交成绩
            if( !this.g_can_move() ) {
                G.finished = true;
                G.running = false;
                this.field_finished = true;
                G.pending_dir = null;
                G.pending_result = null;
                this.sfx('lose');
                this.dialog_type = 'lose';
                this.dialog_visible = true;
                this.submit_score();
                return;
            }
            this.flush_pending_result();
        },
        close_dialog() {
            if( this.dialog_type === 'setup' ) {
                if( this.can_cancel_setup ) {
                    this.dialog_visible = false;
                    this.flush_pending_result();
                }
                return;
            }
            if( this.dialog_type === 'win' ) {
                this.continue_after_win();
                return;
            }
            this.dialog_visible = false;
        },
        /* ================= 2048 移动引擎 ================= */
        g_line_cells(line, dir) {
            let s = this.G.size, out = [];
            for( let i = 0; i < s; i ++ ) {
                if( dir === 'left' ) out.push({ r: line, c: i });
                else if( dir === 'right' ) out.push({ r: line, c: s - 1 - i });
                else if( dir === 'up' ) out.push({ r: i, c: line });
                else out.push({ r: s - 1 - i, c: line });
            }
            return out;
        },
        g_can_move() {
            let G = this.G, s = G.size;
            if( G.tiles.length < s * s ) return true;
            let grid = [];
            for( let r = 0; r < s; r ++ ) grid.push(new Array(s).fill(0));
            G.tiles.forEach(t => { grid[t.r][t.c] = t.v; });
            for( let r2 = 0; r2 < s; r2 ++ ) {
                for( let c = 0; c < s; c ++ ) {
                    if( grid[r2][c] === 0 ) return true;
                    if( r2 + 1 < s && grid[r2][c] === grid[r2 + 1][c] ) return true;
                    if( c + 1 < s && grid[r2][c] === grid[r2][c + 1] ) return true;
                }
            }
            return false;
        },
        request_g_move(dir) {
            let G = this.G;
            if( !G || !G.running || G.finished || this.dialog_visible || this.settings_open || !this.active ) return;
            if( G.animating ) { G.pending_dir = dir; return; }
            this.move_2048(dir);
        },
        move_2048(dir) {
            let G = this.G;
            if( !G || !G.running || G.finished || G.animating || this.dialog_visible || this.settings_open ) return;
            let s = G.size;
            let grid = [];
            for( let r = 0; r < s; r ++ ) grid.push(new Array(s).fill(null));
            G.tiles.forEach(t => { grid[t.r][t.c] = t; });
            let changed = false, gained = 0, absorbed = [], upgrades = [];
            for( let line = 0; line < s; line ++ ) {
                let cells = this.g_line_cells(line, dir);
                let vals = [];
                cells.forEach(pos => { let t = grid[pos.r][pos.c]; if( t ) vals.push(t); });
                let list = [];
                for( let i = 0; i < vals.length; i ++ ) {
                    let cur = vals[i], next = vals[i + 1];
                    if( next && next.v === cur.v ) {
                        list.push({ lead: cur, absorb: next, value: cur.v * 2, merge: true });
                        i ++;
                    } else {
                        list.push({ lead: cur, value: cur.v, merge: false });
                    }
                }
                for( let p = 0; p < list.length; p ++ ) {
                    let entry = list[p], target = cells[p], lead = entry.lead;
                    if( lead.r !== target.r || lead.c !== target.c ) changed = true;
                    lead.r = target.r; lead.c = target.c;
                    if( entry.merge ) {
                        changed = true;
                        let ab = entry.absorb;
                        ab.r = target.r; ab.c = target.c;
                        absorbed.push(ab.id);
                        upgrades.push({ tile: lead, value: entry.value });
                        gained += entry.value;
                    }
                }
            }
            if( !changed ) return;
            this.sfx('move');
            G.animating = true;
            G.tiles.forEach(t => this.g_set_tile_pos(t));
            let finish = () => {
                if( G.move_timer ) {
                    window.clearTimeout(G.move_timer);
                    G.move_timer = null;
                }
                if( this.destroyed ) return;
                let absorbed_map = {};
                absorbed.forEach(id => {
                    absorbed_map[id] = true;
                    let el = G.els.get(id);
                    if( el && el.parentNode ) el.parentNode.removeChild(el);
                    G.els.delete(id);
                });
                G.tiles = G.tiles.filter(t => !absorbed_map[t.id]);
                upgrades.forEach(u => this.g_set_tile_value(u.tile, u.value, true));
                if( upgrades.length ) {
                    let top_value = upgrades.reduce((m, u) => Math.max(m, u.value), 0);
                    this.sfx('merge', top_value);
                }
                G.score += gained;
                if( G.score > G.best ) {
                    G.best = G.score;
                    set_mode_local_best(this.game_id, String(s), G.best, false);
                }
                this.g_add_random_tile(true);
                this.update_hud_from_game();
                G.animating = false;
                if( !G.won && G.tiles.some(t => t.v >= 2048) ) {
                    G.won = true;
                    G.pending_dir = null;
                    this.sfx('win');
                    this.show_result_dialog('win');
                    return;
                }
                if( !this.g_can_move() ) {
                    G.finished = true;
                    G.running = false;
                    this.field_finished = true;
                    G.pending_dir = null;
                    this.sfx('lose');
                    this.show_result_dialog('lose');
                    this.submit_score();
                    return;
                }
                if( G.pending_dir ) {
                    let next_dir = G.pending_dir;
                    G.pending_dir = null;
                    this.move_2048(next_dir);
                }
            };
            let ms = this.slide_enabled() ? MOVE_MS : 0;
            if( ms <= 0 ) {
                finish();
            } else {
                G.move_timer = window.setTimeout(finish, ms);
            }
        },
        async submit_score() {
            let G = this.G;
            if( !G || this.submit_state === 'submitting' || this.submit_state === 'done' ) return;
            let final_score = Number(G.score) || 0;
            let submit_mode = String(this.size);
            this.submit_state = 'submitting';
            this.submit_error = '';
            try {
                let data = await gameBridge.submit_score({
                    board: submit_mode,
                    score: final_score,
                    detail: this.size + '×' + this.size,
                });
                if( this.destroyed ) return;
                let server_best = Number(data.best) || Math.max(final_score, Number(G.best) || 0);
                let best_local = set_mode_local_best(this.game_id, submit_mode, server_best, false);
                this.best = best_local;
                G.best = best_local;
                this.rank = Number(data.rank) || 0;
                this.total_players = Number(data.total_players) || 0;
                this.submit_state = 'done';
                gameBridge.report_state('ended');
                this.$emit('submitted', Object.assign({}, data, { mode: submit_mode, game_id: this.game_id }));
            } catch (error) {
                this.submit_state = 'error';
                this.submit_error = (error && error.message) ? error.message : this.$t('g2048.submit_fail');
            }
        },
        retry_submit() {
            if( this.submit_state === 'submitting' || this.submit_state === 'done' ) return;
            this.submit_state = 'idle';
            this.submit_score();
        },
        /* ================= 键盘与触屏输入 ================= */
        on_keydown(e) {
            if( !this.active || this.dialog_visible || this.settings_open ) return;
            let tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
            if( tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable) ) return;
            let map = { ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down', KeyA:'left', KeyD:'right', KeyW:'up', KeyS:'down' };
            let dir = map[e.code];
            if( !dir ) return;
            if( !this.G || !this.G.running || this.G.finished ) return;
            e.preventDefault();
            unlock_game_audio();
            this.request_g_move(dir);
        },
        on_touchstart(e) {
            if( !this.active || this.dialog_visible || this.settings_open || !e.touches || e.touches.length !== 1 ) return;
            // 游玩滑动时阻止默认行为 避免 iOS 长按触发文本选择放大镜与系统菜单
            if( e.cancelable ) e.preventDefault();
            unlock_game_audio();
            let touch = e.touches[0];
            this.touch_start = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
        },
        on_touchend(e) {
            if( !this.active || this.settings_open || !this.touch_start || !e.changedTouches || !e.changedTouches.length ) return;
            // 只处理起始触点的抬起 忽略多指操作中其他手指的结束事件
            let touch = null;
            for( let i = 0; i < e.changedTouches.length; i ++ ) {
                if( e.changedTouches[i].identifier === this.touch_start.id ) { touch = e.changedTouches[i]; break; }
            }
            if( !touch ) return;
            let dx = touch.clientX - this.touch_start.x;
            let dy = touch.clientY - this.touch_start.y;
            this.touch_start = null;
            if( Math.max(Math.abs(dx), Math.abs(dy)) < 22 ) return;
            this.request_g_move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
        },
        on_touchcancel() {
            this.touch_start = null;
        },
        on_window_resize() {
            if( this.destroyed || !this.G || !this.$refs.board ) return;
            this.g_reposition_all();
        },
    },
};
