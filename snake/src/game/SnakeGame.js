/**
 * @TypeName SnakeGame
 * @Filename SnakeGame.js
 * @Description 贪吃蛇游戏逻辑(28×28固定棋盘/四种视觉风格/滑动与键盘操作/对局会话心跳/成绩提交)
 * @Version 1.0.1
 * @Author UPMORE.Lu
 * @Company Upmore
 * @Domain www.upmore.cn
 * @CreateTime 2026-12-31 02:30:00
 * @UpdateTime 2027-01-01 12:00:00
 */
import { gameBridge } from '../platform/bridge.js'; // 公共成绩接口与本地模拟榜单适配
import { get_guest_credentials, save_guest_credentials, get_local_best, set_local_best, mark_guest_has_score } from '../platform/storage.js'; // 本地最佳成绩存储
import { is_game_sound_muted, set_game_sound_muted, unlock_game_audio, play_game_tone } from '../game/sound.js'; // 游戏独立音效工具
import { read_game_settings, get_snake_style, GAME_SETTINGS_OPEN_EVENT, GAME_SETTINGS_DRAWER_EVENT, GAME_SETTINGS_CHANGE_EVENT } from '../platform/settings.js'; // 游戏独立设置与设置事件

const COLS = 28; // 棋盘列数
const ROWS = 28; // 棋盘行数
const CELL_COUNT = COLS * ROWS; // 棋盘格子总数
const HEARTBEAT_INTERVAL_MS = 4000; // 心跳上报周期
const PARTICLE_POOL_SIZE = 24; // 粒子对象池容量
const TOUCH_SWIPE_THRESHOLD = 18; // 手机滑动触发阈值像素

// 速度模式定义
const SPEED_MODES = {
    easy: { base: 190 },
    classic: { base: 135 },
    extreme: { base: 100 },
};
const MODE_KEYS = ['easy', 'classic', 'extreme'];

// 四种游戏内视觉风格配置 仅影响棋盘区域 不影响页面其它区域
const STYLE_CONFIGS = {
    neon: {
        id: 'neon',
        bodyColors: [
            ['#a2ffe5', '#38d6ba'], ['#7cf3d9', '#2fc4b2'], ['#62e1e4', '#2ea7cf'],
            ['#61c6f5', '#3d84e3'], ['#6e9ffb', '#4c68e7'], ['#8790ff', '#665ee4'], ['#a28cff', '#755ade'],
        ],
        bodyInset: 0.13, bodyRadius: 0.3, headInset: 0.085, headRadius: 0.34,
        headColors: ['#b6ffec', '#58e7cb', '#28bfa8'],
        headHighlight: 'rgba(255, 255, 255, .34)', bodyHighlight: 'rgba(255, 255, 255, .22)',
        eyeColor: '#f7fffd', pupilColor: '#06201c', squareEyes: false,
        foodNormal: ['#fff4ee', '#ffbd63', '#ff766d'], foodGold: ['#fffce1', '#ffd166', '#ff9b30'],
        foodScale: 0.88, foodGoldScale: 0.96,
        glowGreen: [[0, 'rgba(99, 239, 209, .34)'], [0.42, 'rgba(99, 239, 209, .11)'], [1, 'rgba(99, 239, 209, 0)']],
        glowWarm: [[0, 'rgba(255, 196, 100, .32)'], [0.42, 'rgba(255, 150, 90, .1)'], [1, 'rgba(255, 150, 90, 0)']],
        bg: '#07111f',
        bgGlows: [
            { x: 0.16, y: 0.12, r: 0.82, stops: [[0, 'rgba(65, 214, 190, .11)'], [0.46, 'rgba(65, 214, 190, .025)'], [1, 'rgba(65, 214, 190, 0)']] },
            { x: 0.88, y: 0.9, r: 0.74, stops: [[0, 'rgba(86, 124, 255, .1)'], [1, 'rgba(86, 124, 255, 0)']] },
        ],
        gridColor: 'rgba(163, 210, 224, .055)', cornerColor: 'rgba(110, 242, 214, .36)', borderColor: 'rgba(255, 255, 255, .06)',
        scanlineColor: null, smooth: true,
        particleColors: ['#fff0e8', '#ffc766', '#ff9d7e', '#ff7b72'], goldParticleColors: ['#fff3b0', '#ffd166', '#ffb347', '#ff9b55'],
        floatColor: '#c4fff1', floatGold: '#ffd166', rippleColor: 'rgba(255, 168, 110, 1)', rippleGoldColor: 'rgba(255, 209, 102, 1)',
    },
    mint: {
        id: 'mint',
        bodyColors: [
            ['#9df6df', '#22b899'], ['#82ead2', '#1da98d'], ['#63dec6', '#199b84'],
            ['#49d0b8', '#168d79'], ['#3cc3ac', '#147f6e'], ['#31b49f', '#116f62'], ['#28a693', '#0f6257'],
        ],
        bodyInset: 0.16, bodyRadius: 0.32, headInset: 0.115, headRadius: 0.35,
        headColors: ['#c9fff2', '#3ed7b8', '#109d82'],
        headHighlight: 'rgba(255, 255, 255, .42)', bodyHighlight: 'rgba(255, 255, 255, .28)',
        eyeColor: '#ffffff', pupilColor: '#0c3a31', squareEyes: false,
        foodNormal: ['#fff6f0', '#ff9d86', '#ef5b52'], foodGold: ['#fff9d8', '#ffcd4d', '#f09a14'],
        foodScale: 0.84, foodGoldScale: 0.94,
        glowGreen: [[0, 'rgba(15, 154, 125, .22)'], [0.42, 'rgba(15, 154, 125, .07)'], [1, 'rgba(15, 154, 125, 0)']],
        glowWarm: [[0, 'rgba(239, 91, 82, .22)'], [0.42, 'rgba(255, 150, 90, .07)'], [1, 'rgba(255, 150, 90, 0)']],
        bg: '#f1faf4',
        bgGlows: [
            { x: 0.15, y: 0.1, r: 0.85, stops: [[0, 'rgba(117, 226, 186, .18)'], [0.5, 'rgba(117, 226, 186, .04)'], [1, 'rgba(117, 226, 186, 0)']] },
            { x: 0.88, y: 0.92, r: 0.74, stops: [[0, 'rgba(255, 210, 150, .18)'], [1, 'rgba(255, 210, 150, 0)']] },
        ],
        gridColor: 'rgba(22, 103, 86, .075)', cornerColor: 'rgba(15, 138, 112, .42)', borderColor: 'rgba(20, 92, 76, .12)',
        scanlineColor: null, smooth: true,
        particleColors: ['#fff6f0', '#ffad9c', '#ff7e6d', '#e85b52'], goldParticleColors: ['#fff9d8', '#ffd166', '#f2a93b', '#d98a12'],
        floatColor: '#0c806c', floatGold: '#b8720c', rippleColor: 'rgba(232, 91, 82, 1)', rippleGoldColor: 'rgba(242, 169, 59, 1)',
    },
    pixel: {
        id: 'pixel',
        bodyColors: [
            ['#9cff8f', '#9cff8f'], ['#63f17b', '#63f17b'], ['#49da6e', '#49da6e'],
            ['#36c15f', '#36c15f'], ['#2aa852', '#2aa852'], ['#229247', '#229247'], ['#1c7d3c', '#1c7d3c'],
        ],
        bodyInset: 0.09, bodyRadius: 0, headInset: 0.06, headRadius: 0,
        headColors: ['#7dff8a', '#7dff8a', '#7dff8a'],
        headHighlight: 'rgba(255, 255, 255, .26)', bodyHighlight: 'rgba(255, 255, 255, .18)',
        eyeColor: '#f4fff2', pupilColor: '#06200d', squareEyes: true,
        foodNormal: ['#ffd0c8', '#ff6b6b', '#d94848'], foodGold: ['#fff3b0', '#ffd166', '#d99a2b'],
        foodScale: 0.88, foodGoldScale: 0.96, pixelFood: true,
        glowGreen: [[0, 'rgba(125, 255, 138, .3)'], [0.42, 'rgba(125, 255, 138, .09)'], [1, 'rgba(125, 255, 138, 0)']],
        glowWarm: [[0, 'rgba(255, 160, 60, .26)'], [0.42, 'rgba(255, 160, 60, .08)'], [1, 'rgba(255, 160, 60, 0)']],
        bg: '#06130d',
        bgGlows: [
            { x: 0.16, y: 0.12, r: 0.82, stops: [[0, 'rgba(72, 210, 94, .13)'], [0.5, 'rgba(72, 210, 94, .03)'], [1, 'rgba(72, 210, 94, 0)']] },
            { x: 0.88, y: 0.9, r: 0.72, stops: [[0, 'rgba(255, 209, 102, .07)'], [1, 'rgba(255, 209, 102, 0)']] },
        ],
        gridColor: 'rgba(125, 255, 138, .06)', cornerColor: 'rgba(125, 255, 138, .45)', borderColor: 'rgba(125, 255, 138, .1)',
        scanlineColor: 'rgba(0, 0, 0, .15)', smooth: false,
        particleColors: ['#d8ffdc', '#9cff8f', '#7dff8a', '#ffd166'], goldParticleColors: ['#fff3b0', '#ffd166', '#ffb347', '#ffd166'],
        floatColor: '#aaffb5', floatGold: '#ffd166', rippleColor: 'rgba(125, 255, 138, 1)', rippleGoldColor: 'rgba(255, 209, 102, 1)',
    },
    paper: {
        id: 'paper',
        bodyColors: [
            ['#7ba593', '#4f8170'], ['#72a08d', '#47796a'], ['#689985', '#3f7263'],
            ['#60907c', '#396c5e'], ['#588a75', '#356659'], ['#507f6b', '#305f53'], ['#497661', '#2b574c'],
        ],
        bodyInset: 0.15, bodyRadius: 0.34, headInset: 0.105, headRadius: 0.36,
        headColors: ['#6ea08c', '#467866', '#2d5b4d'],
        headHighlight: 'rgba(255, 250, 240, .32)', bodyHighlight: 'rgba(255, 250, 240, .22)',
        eyeColor: '#fbf6ea', pupilColor: '#263c35', squareEyes: false,
        foodNormal: ['#ffe8dd', '#d95d48', '#b94231'], foodGold: ['#fff7da', '#d9a93f', '#b98420'],
        foodScale: 0.84, foodGoldScale: 0.94,
        glowGreen: [[0, 'rgba(61, 115, 97, .18)'], [0.42, 'rgba(61, 115, 97, .05)'], [1, 'rgba(61, 115, 97, 0)']],
        glowWarm: [[0, 'rgba(201, 79, 61, .19)'], [0.42, 'rgba(201, 79, 61, .05)'], [1, 'rgba(201, 79, 61, 0)']],
        bg: '#f7f1e6',
        bgGlows: [
            { x: 0.14, y: 0.1, r: 0.85, stops: [[0, 'rgba(214, 190, 146, .22)'], [0.55, 'rgba(214, 190, 146, .05)'], [1, 'rgba(214, 190, 146, 0)']] },
            { x: 0.88, y: 0.92, r: 0.72, stops: [[0, 'rgba(61, 115, 97, .08)'], [1, 'rgba(61, 115, 97, 0)']] },
        ],
        gridColor: 'rgba(99, 86, 65, .085)', cornerColor: 'rgba(61, 104, 90, .42)', borderColor: 'rgba(92, 78, 58, .14)',
        scanlineColor: null, smooth: true,
        particleColors: ['#fff4e6', '#e1a18e', '#d95d48', '#b94231'], goldParticleColors: ['#fff7da', '#d9a93f', '#c18e26', '#9c6d16'],
        floatColor: '#315f52', floatGold: '#a36a17', rippleColor: 'rgba(185, 66, 49, 1)', rippleGoldColor: 'rgba(185, 132, 32, 1)',
    },
};

export default {
    name: 'SnakeGame',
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
            dialog_visible: true,
            dialog_type: 'setup',
            setup_choice: 'classic',
            selected_mode: 'classic',
            active_mode: 'classic',
            start_loading: false,
            start_error: '',
            field_started: false,
            field_finished: false,
            submit_state: 'idle',
            submit_error: '',
            rank: 0,
            total_players: 0,
            player_type: 0,
            muted: false,
            settings_open: false,
            final_score: 0,
            final_length: 3,
            final_best: 0,
            new_record: false,
        };
    },
    computed: {
        can_pause() {
            return !!(this.field_started && !this.field_finished && !this.disabled);
        },
        is_paused() {
            return this.dialog_type === 'pause' && this.dialog_visible;
        },
        is_playing() {
            return !!(this.field_started && !this.field_finished && !this.dialog_visible && !this.settings_open && this.active);
        },
        mode_label_text() {
            let key = this.field_started ? this.active_mode : this.selected_mode;
            return this.$t('Workbench.entertainment.snake.mode_' + key);
        },
        mode_options() {
            let self = this;
            return MODE_KEYS.map(function(key) {
                return {
                    key: key,
                    label: self.$t('Workbench.entertainment.snake.mode_' + key),
                    speed_text: self.$t('Workbench.entertainment.snake.mode_speed_' + key),
                };
            });
        },
        result_score_display() {
            return this.format_number(this.final_score);
        },
        result_best_display() {
            return this.format_number(this.final_best);
        },
    },
    watch: {
        active(value) {
            if( !value ) {
                this.clear_touch_state();
                this.pause_game();
            } else if( this.G && this.G.style && this.G.css_size > 0 ) {
                this.draw_scene(1, performance.now() / 1000);
            }
        },
        is_playing(value) {
            this.$emit('playing-change', !!value);
        },
    },
    mounted() {
        this.destroyed = false;
        this.session_id = '';
        this.session_token = '';
        this.session_invalid = false;
        this.heartbeat_timer = null;
        this.touch_state = null;
        this.settings_paused_by_open = false;
        this.muted = is_game_sound_muted();
        this.G = {
            style: STYLE_CONFIGS[get_snake_style(read_game_settings())],
            style_id: get_snake_style(read_game_settings()),
            canvas: null,
            ctx: null,
            css_size: 0,
            cell_size: 0,
            dpr: 1,
            bg_canvas: null,
            sprite_head: [],
            sprite_body: [],
            sprite_food_normal: null,
            sprite_food_gold: null,
            sprite_glow_green: null,
            sprite_glow_warm: null,
            snake: [],
            prev_snake: [],
            direction: { x: 1, y: 0 },
            queue: [],
            food: { x: 10, y: 14, gold: false },
            score: 0,
            best: get_local_best(this.game_id),
            eaten: 0,
            tick_timer: 0,
            last_timestamp: 0,
            raf_id: 0,
            render_alpha: 0,
            state: 'idle',
            particles: [],
            particle_cursor: 0,
            ring: { active: false, x: 0, y: 0, life: 0, max_life: 1, gold: false },
            float_text: { active: false, x: 0, y: 0, life: 0, max_life: 1, text: '', gold: false },
            body_font_family: '',
            resize_raf: 0,
        };
        for( let i = 0; i < PARTICLE_POOL_SIZE; i++ ) {
            this.G.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max_life: 1, size: 2, color: '#ffc766' });
        }
        this.G.canvas = this.$refs.board;
        this.G.ctx = this.G.canvas.getContext('2d', { alpha: false });
        this.G.body_font_family = window.getComputedStyle(document.body).fontFamily;
        this.bound_keydown = this.on_keydown.bind(this);
        this.bound_resize = this.on_window_resize.bind(this);
        this.bound_visibility = this.on_visibility_change.bind(this);
        this.bound_settings_drawer = this.on_settings_drawer.bind(this);
        this.bound_settings_change = this.on_game_settings_change.bind(this);
        document.addEventListener('keydown', this.bound_keydown, { passive: false });
        document.addEventListener('visibilitychange', this.bound_visibility);
        window.addEventListener('resize', this.bound_resize);
        window.addEventListener(GAME_SETTINGS_DRAWER_EVENT, this.bound_settings_drawer);
        window.addEventListener(GAME_SETTINGS_CHANGE_EVENT, this.bound_settings_change);
        if( typeof ResizeObserver !== 'undefined' && this.$refs.boardWrap ) {
            this.resize_observer = new ResizeObserver(() => {
                if( this.destroyed || this.G.resize_raf ) return;
                this.G.resize_raf = window.requestAnimationFrame(() => {
                    this.G.resize_raf = 0;
                    if( this.destroyed ) return;
                    const previous_size = this.G.css_size;
                    this.rebuild_canvas_resources();
                    if( this.G.css_size <= 0 ) return;
                    if( this.G.state !== 'playing' ) {
                        this.draw_scene(1, performance.now() / 1000);
                    } else if( previous_size !== this.G.css_size ) {
                        this.G.render_alpha = Math.min(1, this.G.tick_timer / this.current_interval());
                        this.draw_scene(this.G.render_alpha, performance.now() / 1000);
                    }
                });
            });
            this.resize_observer.observe(this.$refs.boardWrap);
        }
        this.$nextTick(() => {
            this.reset_game_data(this.selected_mode);
            this.rebuild_canvas_resources();
            this.update_hud(false);
            if( this.G.css_size > 0 ) this.draw_scene(1, performance.now() / 1000);
        });
    },
    beforeUnmount() {
        this.destroyed = true;
        document.removeEventListener('keydown', this.bound_keydown);
        document.removeEventListener('visibilitychange', this.bound_visibility);
        window.removeEventListener('resize', this.bound_resize);
        window.removeEventListener(GAME_SETTINGS_DRAWER_EVENT, this.bound_settings_drawer);
        window.removeEventListener(GAME_SETTINGS_CHANGE_EVENT, this.bound_settings_change);
        this.stop_loop();
        this.stop_heartbeat();
        if( this.resize_observer ) {
            this.resize_observer.disconnect();
            this.resize_observer = null;
        }
        if( this.G && this.G.resize_raf ) {
            window.cancelAnimationFrame(this.G.resize_raf);
            this.G.resize_raf = 0;
        }
        this.$emit('playing-change', false);
    },
    methods: {
        format_number(value) {
            return Number(value || 0).toLocaleString('en-US');
        },
        /* ================= 音效 ================= */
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
        sfx(name, gold) {
            if( this.muted ) return;
            let is_pixel = this.G.style && this.G.style.id === 'pixel';
            if( name === 'move' ) {
                play_game_tone(230, 0.025, 'sine', 0.016);
            } else if( name === 'eat' ) {
                if( gold ) {
                    play_game_tone(700, 0.08, is_pixel ? 'square' : 'triangle', 0.055);
                    play_game_tone(980, 0.1, is_pixel ? 'square' : 'triangle', 0.055, null, 0.07);
                } else {
                    play_game_tone(620, 0.075, is_pixel ? 'square' : 'triangle', 0.045);
                }
            } else if( name === 'lose' ) {
                play_game_tone(300, 0.16, is_pixel ? 'square' : 'sawtooth', 0.04, 190);
                play_game_tone(190, 0.22, 'triangle', 0.045, 120, 0.13);
            }
        },
        /* ================= 视觉风格 ================= */
        open_game_settings() {
            this.settings_open = true;
            this.clear_touch_state();
            this.pause_game();
            try {
                window.dispatchEvent(new CustomEvent(GAME_SETTINGS_OPEN_EVENT, { detail: { game_id: 'snake' } }));
            } catch (error) {
                // 事件派发失败忽略
            }
        },
        on_settings_drawer(event) {
            let open = !!(event && event.detail && event.detail.open);
            this.settings_open = open;
            if( open ) {
                this.clear_touch_state();
                this.pause_game();
            }
        },
        on_game_settings_change() {
            let next_style_id = get_snake_style(read_game_settings());
            if( !next_style_id || next_style_id === this.G.style_id ) return;
            this.apply_style(next_style_id);
        },
        apply_style(style_id) {
            if( !STYLE_CONFIGS[style_id] ) return;
            let G = this.G;
            G.style_id = style_id;
            G.style = STYLE_CONFIGS[style_id];
            this.rebuild_canvas_resources();
            if( G.css_size > 0 ) {
                this.draw_scene(G.state === 'playing' ? G.render_alpha : 1, performance.now() / 1000);
            }
        },
        /* ================= 画布工具 ================= */
        current_interval() {
            let mode = this.G && this.G.state !== 'idle' ? this.active_mode : this.selected_mode;
            let base = (SPEED_MODES[mode] || SPEED_MODES.classic).base / 1000;
            return base * Math.max(0.72, 1 - this.G.eaten * 0.012);
        },
        cell_x(index) {
            return index % COLS;
        },
        cell_y(index) {
            return Math.floor(index / COLS);
        },
        ease_out_cubic(t) {
            return 1 - Math.pow(1 - t, 3);
        },
        make_canvas(width, height) {
            let node = document.createElement('canvas');
            node.width = Math.max(1, Math.round(width));
            node.height = Math.max(1, Math.round(height));
            return node;
        },
        trace_rounded_rect(target_ctx, x, y, width, height, radius) {
            if( radius <= 0.01 ) {
                target_ctx.beginPath();
                target_ctx.rect(x, y, width, height);
                return;
            }
            let r = Math.min(radius, width / 2, height / 2);
            target_ctx.beginPath();
            target_ctx.moveTo(x + r, y);
            target_ctx.arcTo(x + width, y, x + width, y + height, r);
            target_ctx.arcTo(x + width, y + height, x, y + height, r);
            target_ctx.arcTo(x, y + height, x, y, r);
            target_ctx.arcTo(x, y, x + width, y, r);
            target_ctx.closePath();
        },
        rebuild_canvas_resources() {
            let G = this.G;
            if( !G || !this.$refs.boardWrap || !G.canvas ) return;
            let size = Math.floor(this.$refs.boardWrap.clientWidth);
            if( size <= 0 ) return;
            const area = size * size;
            const cap = area > 500000 ? 1.25 : (area > 300000 ? 1.35 : 1.5);
            G.css_size = size;
            G.dpr = Math.min(window.devicePixelRatio || 1, cap);
            G.cell_size = size / COLS;
            const physical = Math.max(1, Math.round(size * G.dpr));
            if( G.canvas.width !== physical || G.canvas.height !== physical ) {
                G.canvas.width = physical;
                G.canvas.height = physical;
            }
            G.ctx.imageSmoothingEnabled = G.style.smooth !== false;
            this.build_background_sprite();
            this.build_body_sprites();
            this.build_head_sprites();
            this.build_food_sprites();
            this.build_glow_sprites();
        },
        build_background_sprite() {
            let G = this.G;
            let cfg = G.style;
            let physical = Math.max(1, Math.round(G.css_size * G.dpr));
            G.bg_canvas = this.make_canvas(physical, physical);
            let bg_ctx = G.bg_canvas.getContext('2d');
            bg_ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
            bg_ctx.fillStyle = cfg.bg;
            bg_ctx.fillRect(0, 0, G.css_size, G.css_size);
            for( let i = 0; i < cfg.bgGlows.length; i ++ ) {
                let glow = cfg.bgGlows[i];
                let cx = glow.x * G.css_size;
                let cy = glow.y * G.css_size;
                let radius = glow.r * G.css_size;
                let gradient = bg_ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
                for( let s = 0; s < glow.stops.length; s ++ ) {
                    gradient.addColorStop(glow.stops[s][0], glow.stops[s][1]);
                }
                bg_ctx.fillStyle = gradient;
                bg_ctx.fillRect(0, 0, G.css_size, G.css_size);
            }
            bg_ctx.strokeStyle = cfg.gridColor;
            bg_ctx.lineWidth = 1;
            bg_ctx.beginPath();
            for( let c = 1; c < COLS; c ++ ) {
                let pos = Math.round(c * G.cell_size) + 0.5;
                bg_ctx.moveTo(pos, 0);
                bg_ctx.lineTo(pos, G.css_size);
            }
            for( let r = 1; r < ROWS; r ++ ) {
                let pos = Math.round(r * G.cell_size) + 0.5;
                bg_ctx.moveTo(0, pos);
                bg_ctx.lineTo(G.css_size, pos);
            }
            bg_ctx.stroke();
            if( cfg.scanlineColor ) {
                bg_ctx.fillStyle = cfg.scanlineColor;
                for( let y = 0; y < G.css_size; y += 3 ) {
                    bg_ctx.fillRect(0, y, G.css_size, 1);
                }
            }
            bg_ctx.strokeStyle = cfg.cornerColor;
            bg_ctx.lineWidth = 1.5;
            bg_ctx.lineCap = 'round';
            let pad = G.cell_size * 0.36;
            let len = G.cell_size * 0.7;
            bg_ctx.beginPath();
            bg_ctx.moveTo(pad, pad + len);
            bg_ctx.lineTo(pad, pad);
            bg_ctx.lineTo(pad + len, pad);
            bg_ctx.moveTo(G.css_size - pad - len, pad);
            bg_ctx.lineTo(G.css_size - pad, pad);
            bg_ctx.lineTo(G.css_size - pad, pad + len);
            bg_ctx.moveTo(pad, G.css_size - pad - len);
            bg_ctx.lineTo(pad, G.css_size - pad);
            bg_ctx.lineTo(pad + len, G.css_size - pad);
            bg_ctx.moveTo(G.css_size - pad - len, G.css_size - pad);
            bg_ctx.lineTo(G.css_size - pad, G.css_size - pad);
            bg_ctx.lineTo(G.css_size - pad, G.css_size - pad - len);
            bg_ctx.stroke();
            bg_ctx.strokeStyle = cfg.borderColor;
            bg_ctx.lineWidth = 1;
            bg_ctx.strokeRect(0.5, 0.5, G.css_size - 1, G.css_size - 1);
        },
        build_body_sprites() {
            let G = this.G;
            let cfg = G.style;
            let cell = G.cell_size;
            let physical = Math.max(1, Math.round(cell * G.dpr));
            G.sprite_body = [];
            for( let i = 0; i < cfg.bodyColors.length; i ++ ) {
                let node = this.make_canvas(physical, physical);
                let sctx = node.getContext('2d');
                sctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
                let inset = cell * cfg.bodyInset;
                let w = cell - inset * 2;
                let radius = cell * cfg.bodyRadius;
                if( cfg.id === 'pixel' ) {
                    sctx.fillStyle = cfg.bodyColors[i][0];
                    sctx.fillRect(inset, inset, w, w);
                    sctx.fillStyle = cfg.bodyHighlight;
                    sctx.fillRect(inset + cell * 0.14, inset + cell * 0.14, cell * 0.3, cell * 0.1);
                    sctx.fillStyle = 'rgba(0, 0, 0, .16)';
                    sctx.fillRect(inset + cell * 0.14, inset + w - cell * 0.18, w - cell * 0.24, cell * 0.07);
                } else {
                    let gradient = sctx.createLinearGradient(inset, inset, cell - inset, cell - inset);
                    gradient.addColorStop(0, cfg.bodyColors[i][0]);
                    gradient.addColorStop(1, cfg.bodyColors[i][1]);
                    this.trace_rounded_rect(sctx, inset, inset, w, w, radius);
                    sctx.fillStyle = gradient;
                    sctx.fill();
                    this.trace_rounded_rect(sctx, inset + cell * 0.16, inset + cell * 0.14, cell * 0.36, cell * 0.1, cell * 0.055);
                    sctx.fillStyle = cfg.bodyHighlight;
                    sctx.fill();
                }
                G.sprite_body.push(node);
            }
        },
        build_head_sprites() {
            let G = this.G;
            let cfg = G.style;
            let cell = G.cell_size;
            let physical = Math.max(1, Math.round(cell * G.dpr));
            G.sprite_head = [];
            const eye_sets = [
                [[0.68, 0.33], [0.68, 0.67]],
                [[0.33, 0.68], [0.67, 0.68]],
                [[0.32, 0.33], [0.32, 0.67]],
                [[0.33, 0.32], [0.67, 0.32]],
            ];
            for( let dir = 0; dir < 4; dir ++ ) {
                let node = this.make_canvas(physical, physical);
                let sctx = node.getContext('2d');
                sctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
                let inset = cell * cfg.headInset;
                let w = cell - inset * 2;
                let radius = cell * cfg.headRadius;
                if( cfg.id === 'pixel' ) {
                    sctx.fillStyle = cfg.headColors[0];
                    sctx.fillRect(inset, inset, w, w);
                    sctx.fillStyle = cfg.headHighlight;
                    sctx.fillRect(inset + cell * 0.14, inset + cell * 0.14, cell * 0.34, cell * 0.1);
                } else {
                    let gradient = sctx.createLinearGradient(inset, inset, cell - inset, cell - inset);
                    gradient.addColorStop(0, cfg.headColors[0]);
                    gradient.addColorStop(0.52, cfg.headColors[1]);
                    gradient.addColorStop(1, cfg.headColors[2]);
                    this.trace_rounded_rect(sctx, inset, inset, w, w, radius);
                    sctx.fillStyle = gradient;
                    sctx.fill();
                    this.trace_rounded_rect(sctx, inset + cell * 0.15, inset + cell * 0.13, cell * 0.36, cell * 0.11, cell * 0.055);
                    sctx.fillStyle = cfg.headHighlight;
                    sctx.fill();
                }
                let eyes = eye_sets[dir];
                for( let e = 0; e < eyes.length; e ++ ) {
                    let ex = eyes[e][0] * cell;
                    let ey = eyes[e][1] * cell;
                    let px = ex;
                    let py = ey;
                    if( dir === 0 ) px += cell * 0.032;
                    if( dir === 1 ) py += cell * 0.032;
                    if( dir === 2 ) px -= cell * 0.032;
                    if( dir === 3 ) py -= cell * 0.032;
                    if( cfg.squareEyes ) {
                        let eye_size = cell * 0.17;
                        let pupil_size = cell * 0.08;
                        sctx.fillStyle = cfg.eyeColor;
                        sctx.fillRect(ex - eye_size / 2, ey - eye_size / 2, eye_size, eye_size);
                        sctx.fillStyle = cfg.pupilColor;
                        sctx.fillRect(px - pupil_size / 2, py - pupil_size / 2, pupil_size, pupil_size);
                    } else {
                        sctx.beginPath();
                        sctx.arc(ex, ey, cell * 0.105, 0, Math.PI * 2);
                        sctx.fillStyle = cfg.eyeColor;
                        sctx.fill();
                        sctx.beginPath();
                        sctx.arc(px, py, cell * 0.05, 0, Math.PI * 2);
                        sctx.fillStyle = cfg.pupilColor;
                        sctx.fill();
                    }
                }
                G.sprite_head.push(node);
            }
        },
        build_pixel_food_sprite(target_ctx, gold) {
            let G = this.G;
            let unit = G.cell_size / 16;
            let dark = gold ? '#d99a2b' : '#d94848';
            let main = gold ? '#ffd166' : '#ff6b6b';
            let light = gold ? '#fff3b0' : '#ffd0c8';
            let leaf = '#7dff8a';
            function px(x, y, w, h, color) {
                target_ctx.fillStyle = color;
                target_ctx.fillRect(x * unit, y * unit, w * unit, h * unit);
            }
            px(6, 4, 4, 1, main);
            px(5, 5, 6, 2, main);
            px(4, 7, 8, 5, main);
            px(5, 12, 6, 1, dark);
            px(7, 13, 2, 1, dark);
            px(6, 6, 2, 1, light);
            px(9, 2, 3, 2, leaf);
            px(8, 3, 1, 2, '#4caf5b');
        },
        build_food_sprites() {
            let G = this.G;
            let cfg = G.style;
            let cell = G.cell_size;
            let physical = Math.max(1, Math.round(cell * G.dpr));
            if( cfg.pixelFood ) {
                G.sprite_food_normal = this.make_canvas(physical, physical);
                let sctx = G.sprite_food_normal.getContext('2d');
                sctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
                this.build_pixel_food_sprite(sctx, false);
                G.sprite_food_gold = this.make_canvas(physical, physical);
                sctx = G.sprite_food_gold.getContext('2d');
                sctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
                this.build_pixel_food_sprite(sctx, true);
                return;
            }
            let self = this;
            function build_orb(colors) {
                let node = self.make_canvas(physical, physical);
                let sctx = node.getContext('2d');
                sctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
                let radius = cell * 0.3;
                let cx = cell / 2;
                let cy = cell / 2;
                let gradient = sctx.createRadialGradient(cx - radius * 0.35, cy - radius * 0.35, radius * 0.08, cx, cy, radius);
                gradient.addColorStop(0, colors[0]);
                gradient.addColorStop(0.55, colors[1]);
                gradient.addColorStop(1, colors[2]);
                sctx.beginPath();
                sctx.arc(cx, cy, radius, 0, Math.PI * 2);
                sctx.fillStyle = gradient;
                sctx.fill();
                sctx.beginPath();
                sctx.ellipse(cx - radius * 0.32, cy - radius * 0.38, radius * 0.24, radius * 0.16, -0.6, 0, Math.PI * 2);
                sctx.fillStyle = 'rgba(255, 255, 255, .58)';
                sctx.fill();
                sctx.strokeStyle = cfg.id === 'paper' ? 'rgba(255, 250, 240, .65)' : 'rgba(255, 255, 255, .55)';
                sctx.lineWidth = Math.max(1, cell * 0.03);
                sctx.lineCap = 'round';
                sctx.beginPath();
                sctx.moveTo(cx + radius * 0.65, cy - radius * 0.72);
                sctx.lineTo(cx + radius * 0.86, cy - radius * 0.72);
                sctx.moveTo(cx + radius * 0.755, cy - radius * 0.86);
                sctx.lineTo(cx + radius * 0.755, cy - radius * 0.58);
                sctx.stroke();
                return node;
            }
            G.sprite_food_normal = build_orb(cfg.foodNormal);
            G.sprite_food_gold = build_orb(cfg.foodGold);
        },
        build_glow_sprites() {
            let G = this.G;
            let size = Math.max(4, Math.round(G.cell_size * 2.8));
            let physical = Math.max(1, Math.round(size * G.dpr));
            let self = this;
            function build(stops) {
                let node = self.make_canvas(physical, physical);
                let sctx = node.getContext('2d');
                sctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
                let gradient = sctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
                for( let i = 0; i < stops.length; i ++ ) gradient.addColorStop(stops[i][0], stops[i][1]);
                sctx.fillStyle = gradient;
                sctx.fillRect(0, 0, size, size);
                return node;
            }
            G.sprite_glow_green = build(G.style.glowGreen);
            G.sprite_glow_warm = build(G.style.glowWarm);
        },
        draw_scene(alpha, time_sec) {
            let G = this.G;
            if( !G || !G.bg_canvas || G.css_size <= 0 ) return;
            let ctx = G.ctx;
            let cell = G.cell_size;
            let cfg = G.style;
            ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
            ctx.imageSmoothingEnabled = cfg.smooth !== false;
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            ctx.drawImage(G.bg_canvas, 0, 0, G.css_size, G.css_size);

            // 食物光晕与本体
            let food_pulse = 1 + Math.sin(time_sec * 4.2) * 0.06;
            let food_center_x = (G.food.x + 0.5) * cell;
            let food_center_y = (G.food.y + 0.5) * cell;
            let glow_size = cell * 2.8 * food_pulse;
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = G.food.gold ? 0.9 : 0.72;
            ctx.drawImage(G.sprite_glow_warm, food_center_x - glow_size / 2, food_center_y - glow_size / 2, glow_size, glow_size);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            let orb_scale = G.food.gold ? cfg.foodGoldScale : cfg.foodScale;
            let orb_size = cell * orb_scale * food_pulse;
            ctx.drawImage(G.food.gold ? G.sprite_food_gold : G.sprite_food_normal, food_center_x - orb_size / 2, food_center_y - orb_size / 2, orb_size, orb_size);

            // 蛇身
            let snake_length = G.snake.length;
            for( let i = snake_length - 1; i >= 1; i -- ) {
                let current_index = G.snake[i];
                let prev_index = G.prev_snake[i] === undefined ? current_index : G.prev_snake[i];
                let x = (this.cell_x(prev_index) + (this.cell_x(current_index) - this.cell_x(prev_index)) * alpha) * cell;
                let y = (this.cell_y(prev_index) + (this.cell_y(current_index) - this.cell_y(prev_index)) * alpha) * cell;
                let shade_index = 0;
                if( snake_length > 2 ) {
                    shade_index = Math.min(cfg.bodyColors.length - 1, Math.floor((i / (snake_length - 1)) * cfg.bodyColors.length));
                }
                ctx.drawImage(G.sprite_body[shade_index], x, y, cell, cell);
            }

            // 蛇头
            let head_index = G.snake[0] || 0;
            let prev_head_index = G.prev_snake[0] === undefined ? head_index : G.prev_snake[0];
            let head_x = (this.cell_x(prev_head_index) + (this.cell_x(head_index) - this.cell_x(prev_head_index)) * alpha) * cell;
            let head_y = (this.cell_y(prev_head_index) + (this.cell_y(head_index) - this.cell_y(prev_head_index)) * alpha) * cell;
            let head_center_x = head_x + cell / 2;
            let head_center_y = head_y + cell / 2;
            let head_glow_size = cell * 2.8;
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = G.state === 'over' ? 0.3 : 0.72;
            ctx.drawImage(G.sprite_glow_green, head_center_x - head_glow_size / 2, head_center_y - head_glow_size / 2, head_glow_size, head_glow_size);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            let head_dir_index = 0;
            if( G.direction.y === 1 ) head_dir_index = 1;
            else if( G.direction.x === -1 ) head_dir_index = 2;
            else if( G.direction.y === -1 ) head_dir_index = 3;
            ctx.drawImage(G.sprite_head[head_dir_index], head_x, head_y, cell, cell);

            // 光环
            let ring = G.ring;
            if( ring.active ) {
                let progress = 1 - ring.life / ring.max_life;
                let radius = cell * (0.3 + this.ease_out_cubic(progress) * 0.8);
                ctx.globalAlpha = Math.max(0, ring.life / ring.max_life) * 0.55;
                ctx.strokeStyle = ring.gold ? cfg.rippleGoldColor : cfg.rippleColor;
                ctx.lineWidth = Math.max(1, cell * 0.06 * (1 - progress * 0.5));
                ctx.beginPath();
                ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
                ctx.stroke();
                ctx.globalAlpha = 1;
            }

            // 粒子
            for( let p = 0; p < PARTICLE_POOL_SIZE; p ++ ) {
                let particle = G.particles[p];
                if( !particle.active ) continue;
                let opacity = Math.max(0, particle.life / particle.max_life);
                ctx.globalAlpha = opacity;
                ctx.fillStyle = particle.color;
                let draw_size = particle.size * (0.5 + opacity * 0.5);
                ctx.fillRect(particle.x - draw_size / 2, particle.y - draw_size / 2, draw_size, draw_size);
            }
            ctx.globalAlpha = 1;

            // 飘字
            let float_text = G.float_text;
            if( float_text.active ) {
                let progress = 1 - float_text.life / float_text.max_life;
                ctx.globalAlpha = Math.max(0, (1 - progress) * 1.1);
                ctx.fillStyle = float_text.gold ? cfg.floatGold : cfg.floatColor;
                ctx.font = '700 ' + Math.round(cell * 0.58) + 'px ' + G.body_font_family;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(float_text.text, float_text.x, float_text.y - progress * cell * 1.05);
                ctx.globalAlpha = 1;
            }
        },
        /* ================= HUD ================= */
        sync_hud_ref(ref_name, value) {
            let node = this.$refs[ref_name];
            if( !node ) return;
            let text = String(value);
            if( node.firstChild && node.firstChild.nodeType === 3 ) {
                if( node.firstChild.nodeValue !== text ) node.firstChild.nodeValue = text;
            } else {
                node.textContent = text;
            }
        },
        bump_score_node() {
            let node = this.$refs.scoreVal;
            if( !node || typeof node.animate !== 'function' ) return;
            try {
                node.animate([
                    { transform: 'scale(1)' },
                    { transform: 'scale(1.24)' },
                    { transform: 'scale(1)' },
                ], { duration: 240, easing: 'ease-out' });
            } catch (error) {
                // 忽略动画异常
            }
        },
        update_hud(bump_score) {
            let G = this.G;
            if( !G ) return;
            this.sync_hud_ref('scoreVal', G.score);
            this.sync_hud_ref('bestVal', G.best);
            this.sync_hud_ref('lengthVal', G.snake.length || 3);
            if( bump_score ) this.bump_score_node();
        },
        /* ================= 游戏逻辑 ================= */
        clear_effects() {
            let G = this.G;
            for( let i = 0; i < PARTICLE_POOL_SIZE; i ++ ) G.particles[i].active = false;
            G.ring.active = false;
            G.float_text.active = false;
        },
        spawn_food() {
            let G = this.G;
            let occupied = new Set(G.snake);
            let available = [];
            for( let i = 0; i < CELL_COUNT; i ++ ) {
                if( !occupied.has(i) ) available.push(i);
            }
            if( available.length === 0 ) {
                G.food = { x: -1, y: -1, gold: false };
                return;
            }
            let picked = available[Math.floor(Math.random() * available.length)];
            G.food = {
                x: this.cell_x(picked),
                y: this.cell_y(picked),
                gold: G.eaten > 0 && G.eaten % 4 === 0,
            };
        },
        reset_game_data(mode_key) {
            let G = this.G;
            if( !G ) return;
            let mode = SPEED_MODES[mode_key] ? mode_key : 'classic';
            G.active_mode = mode;
            this.active_mode = mode;
            this.clear_effects();
            G.snake = [];
            G.prev_snake = [];
            G.direction = { x: 1, y: 0 };
            G.queue = [];
            G.score = 0;
            G.eaten = 0;
            G.tick_timer = 0;
            G.render_alpha = 0;
            G.state = 'idle';
            const center_y = Math.floor(ROWS / 2);
            const head_x = Math.floor(COLS / 2) - 1;
            G.snake.push(center_y * COLS + head_x);
            G.snake.push(center_y * COLS + head_x - 1);
            G.snake.push(center_y * COLS + head_x - 2);
            G.prev_snake = G.snake.slice();
            this.spawn_food();
            this.update_hud(false);
        },
        select_setup_mode(mode_key) {
            if( !SPEED_MODES[mode_key] ) return;
            this.setup_choice = mode_key;
            this.selected_mode = mode_key;
            if( !this.field_started || this.field_finished ) {
                this.reset_game_data(mode_key);
                if( this.G.css_size > 0 ) this.draw_scene(1, performance.now() / 1000);
            }
            this.update_hud(false);
        },
        confirm_start() {
            if( this.disabled || this.start_loading ) return;
            this.start_session(this.setup_choice);
        },
        restart_same_mode() {
            if( this.disabled || this.start_loading ) return;
            this.start_session(this.active_mode || this.selected_mode);
        },
        enter_setup_mode() {
            if( this.start_loading ) return;
            this.stop_loop();
            this.stop_heartbeat();
            this.field_started = false;
            this.field_finished = false;
            this.submit_state = 'idle';
            this.submit_error = '';
            this.final_score = 0;
            this.new_record = false;
            this.dialog_type = 'setup';
            this.dialog_visible = true;
            this.start_error = '';
            this.reset_game_data(this.selected_mode);
            this.rebuild_canvas_resources();
            this.update_hud(false);
            if( this.G.css_size > 0 ) this.draw_scene(1, performance.now() / 1000);
        },
        async start_session(mode_key) {
            let G = this.G;
            if( this.disabled || this.start_loading || !this.game_id || this.destroyed ) return;
            let mode = SPEED_MODES[mode_key] ? mode_key : 'classic';
            unlock_game_audio();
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
                this.start_error = api_result.msg || this.$t('Workbench.entertainment.snake.start_fail');
                this.dialog_type = 'setup';
                this.dialog_visible = true;
                return;
            }
            let data = api_result.resultData;
            if( data.guest_id && data.guest_token ) save_guest_credentials(data.guest_id, data.guest_token);
            this.session_id = data.session_id;
            this.session_token = data.session_token;
            this.session_invalid = false;
            this.player_type = Number(data.player_type) || 0;
            let server_best = Number(data.best_score) || 0;
            let local_best = get_local_best(this.game_id);
            this.stop_loop();
            this.selected_mode = mode;
            this.setup_choice = mode;
            this.active_mode = mode;
            this.reset_game_data(mode);
            G.best = Math.max(server_best, local_best, G.best || 0);
            G.state = 'playing';
            this.field_started = true;
            this.field_finished = false;
            this.submit_state = 'idle';
            this.submit_error = '';
            this.rank = 0;
            this.total_players = 0;
            this.final_score = 0;
            this.final_length = 3;
            this.final_best = G.best;
            this.new_record = false;
            this.dialog_visible = false;
            this.dialog_type = '';
            this.update_hud(false);
            this.draw_scene(1, performance.now() / 1000);
            this.start_heartbeat();
            this.start_loop();
            this.$emit('started', Object.assign({}, data, { mode: mode, game_id: this.game_id }));
        },
        start_heartbeat() {
            this.stop_heartbeat();
            this.heartbeat_timer = window.setInterval(() => {
                if( this.destroyed || !this.session_id || !this.session_token || this.session_invalid ) return;
                if( this.field_finished && this.submit_state !== 'submitting' ) return;
                gameBridge.heartbeat({
                    session_id: this.session_id,
                    session_token: this.session_token,
                    distance: 0, coins: 0, flips: 0,
                }).then(api_result => {
                    if( this.destroyed ) return;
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
        start_loop() {
            let G = this.G;
            if( !G || G.raf_id ) return;
            G.last_timestamp = performance.now();
            G.raf_id = window.requestAnimationFrame(this.game_loop);
        },
        stop_loop() {
            let G = this.G;
            if( G && G.raf_id ) {
                window.cancelAnimationFrame(G.raf_id);
                G.raf_id = 0;
            }
        },
        game_loop(timestamp) {
            let G = this.G;
            if( !G || this.destroyed ) return;
            G.raf_id = 0;
            if( !this.field_started || this.field_finished || this.dialog_visible || this.settings_open || !this.active || G.state !== 'playing' ) {
                return;
            }
            let dt = (timestamp - G.last_timestamp) / 1000;
            if( !Number.isFinite(dt) || dt < 0 ) dt = 0;
            dt = Math.min(dt, 0.1);
            G.last_timestamp = timestamp;
            G.tick_timer += dt;
            let interval = this.current_interval();
            let step_guard = 0;
            while( G.tick_timer >= interval && step_guard < 4 && G.state === 'playing' ) {
                G.tick_timer -= interval;
                step_guard ++;
                this.logic_tick();
            }
            if( G.state !== 'playing' ) return;
            G.render_alpha = Math.min(1, G.tick_timer / interval);
            this.update_effects(dt);
            this.draw_scene(G.render_alpha, timestamp / 1000);
            G.raf_id = window.requestAnimationFrame(this.game_loop);
        },
        logic_tick() {
            let G = this.G;
            if( G.queue.length > 0 ) {
                let candidate = G.queue.shift();
                if( !(candidate.x === -G.direction.x && candidate.y === -G.direction.y) ) {
                    G.direction = candidate;
                }
            }
            let head_index = G.snake[0];
            let next_x = this.cell_x(head_index) + G.direction.x;
            let next_y = this.cell_y(head_index) + G.direction.y;
            if( next_x < 0 || next_x >= COLS || next_y < 0 || next_y >= ROWS ) {
                this.end_game();
                return;
            }
            let next_index = next_y * COLS + next_x;
            let will_eat = next_x === G.food.x && next_y === G.food.y;
            let check_length = will_eat ? G.snake.length : G.snake.length - 1;
            for( let i = 0; i < check_length; i ++ ) {
                if( G.snake[i] === next_index ) {
                    this.end_game();
                    return;
                }
            }
            G.prev_snake = G.snake.slice();
            G.snake.unshift(next_index);
            if( will_eat ) {
                let gold = G.food.gold;
                G.eaten ++;
                G.score += gold ? 30 : 10;
                let fx = (G.food.x + 0.5) * G.cell_size;
                let fy = (G.food.y + 0.5) * G.cell_size;
                this.spawn_eat_effect(fx, fy, gold);
                this.spawn_food();
                G.prev_snake.push(G.snake[G.snake.length - 1]);
                this.update_hud(true);
                this.sfx('eat', gold);
            } else {
                G.snake.pop();
            }
        },
        spawn_eat_effect(x, y, gold) {
            let G = this.G;
            let cfg = G.style;
            let colors = gold ? cfg.goldParticleColors : cfg.particleColors;
            let count = gold ? 16 : 10;
            let speed_base = G.cell_size * (gold ? 3.1 : 2.6);
            for( let i = 0; i < count; i ++ ) {
                let particle = G.particles[G.particle_cursor];
                G.particle_cursor = (G.particle_cursor + 1) % PARTICLE_POOL_SIZE;
                let angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
                let speed = speed_base * (0.45 + Math.random() * 0.65);
                particle.active = true;
                particle.x = x;
                particle.y = y;
                particle.vx = Math.cos(angle) * speed;
                particle.vy = Math.sin(angle) * speed;
                particle.max_life = 0.34 + Math.random() * 0.24;
                particle.life = particle.max_life;
                particle.size = G.cell_size * (0.1 + Math.random() * 0.08);
                particle.color = colors[i % colors.length];
            }
            G.ring.active = true;
            G.ring.x = x;
            G.ring.y = y;
            G.ring.max_life = gold ? 0.46 : 0.36;
            G.ring.life = G.ring.max_life;
            G.ring.gold = gold;
            G.float_text.active = true;
            G.float_text.x = x;
            G.float_text.y = y;
            G.float_text.max_life = gold ? 0.78 : 0.62;
            G.float_text.life = G.float_text.max_life;
            G.float_text.text = gold ? '+30' : '+10';
            G.float_text.gold = gold;
        },
        update_effects(dt) {
            let G = this.G;
            for( let i = 0; i < PARTICLE_POOL_SIZE; i ++ ) {
                let particle = G.particles[i];
                if( !particle.active ) continue;
                particle.life -= dt;
                if( particle.life <= 0 ) {
                    particle.active = false;
                    continue;
                }
                particle.x += particle.vx * dt;
                particle.y += particle.vy * dt;
                particle.vx *= 0.94;
                particle.vy *= 0.94;
            }
            if( G.ring.active ) {
                G.ring.life -= dt;
                if( G.ring.life <= 0 ) {
                    G.ring.active = false;
                    G.ring.life = 0;
                }
            }
            if( G.float_text.active ) {
                G.float_text.life -= dt;
                if( G.float_text.life <= 0 ) {
                    G.float_text.active = false;
                    G.float_text.life = 0;
                }
            }
        },
        end_game() {
            let G = this.G;
            if( !G || G.state === 'over' ) return;
            G.state = 'over';
            this.stop_loop();
            G.render_alpha = 1;
            this.field_finished = true;
            if( G.score > G.best ) {
                G.best = G.score;
                this.new_record = true;
            }
            G.best = set_local_best(this.game_id, G.best);
            this.final_score = G.score;
            this.final_length = G.snake.length;
            this.final_best = G.best;
            this.update_hud(false);
            this.draw_scene(1, performance.now() / 1000);
            this.dialog_type = 'over';
            this.dialog_visible = true;
            this.sfx('lose');
            this.submit_score();
        },
        queue_direction(dx, dy) {
            let G = this.G;
            if( !G || !this.is_playing || G.state !== 'playing' ) return;
            let last_dir = G.queue.length > 0 ? G.queue[G.queue.length - 1] : G.direction;
            if( (dx === -last_dir.x && dy === -last_dir.y) || (dx === last_dir.x && dy === last_dir.y) ) return;
            if( G.queue.length < 2 ) {
                G.queue.push({ x: dx, y: dy });
                this.sfx('move');
            }
        },
        async submit_score() {
            if( this.submit_state === 'submitting' || this.submit_state === 'done' ) return;
            let final_score = Number(this.final_score) || 0;
            if( !this.session_id || !this.session_token || this.session_invalid ) {
                this.submit_state = 'error';
                this.submit_error = this.$t('Workbench.entertainment.snake.submit_fail');
                this.stop_heartbeat();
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
                score: final_score,
                mode: this.active_mode,
            });
            if( this.destroyed || this.session_id !== submit_session_id || this.session_token !== submit_session_token ) return;
            if( !api_result.resultSuccess || !api_result.resultData ) {
                this.submit_state = 'error';
                this.submit_error = api_result.msg || this.$t('Workbench.entertainment.snake.submit_fail');
                this.stop_heartbeat();
                return;
            }
            let data = api_result.resultData;
            let server_best = Number(data.best_score) || Math.max(final_score, Number(this.G.best) || 0);
            let best_local = set_local_best(this.game_id, server_best);
            this.G.best = best_local;
            this.final_best = best_local;
            this.rank = Number(data.rank) || 0;
            this.total_players = Number(data.total_players) || 0;
            if( this.player_type === 0 ) mark_guest_has_score();
            this.submit_state = 'done';
            this.session_id = '';
            this.session_token = '';
            this.stop_heartbeat();
            this.update_hud(false);
            this.$emit('submitted', Object.assign({}, data, { mode: this.active_mode, game_id: this.game_id }));
        },
        retry_submit() {
            if( this.submit_state === 'submitting' || this.submit_state === 'done' ) return;
            this.submit_state = 'idle';
            this.submit_score();
        },
        /* ================= 暂停与输入 ================= */
        pause_game() {
            let G = this.G;
            if( !G || G.state !== 'playing' || !this.field_started || this.field_finished ) return;
            this.stop_loop();
            G.state = 'paused';
            G.render_alpha = 1;
            this.clear_touch_state();
            this.dialog_type = 'pause';
            this.dialog_visible = true;
            this.draw_scene(1, performance.now() / 1000);
        },
        resume_game() {
            let G = this.G;
            if( !G || !this.field_started || this.field_finished || this.settings_open || !this.active ) return;
            this.dialog_visible = false;
            this.dialog_type = '';
            G.state = 'playing';
            G.last_timestamp = performance.now();
            this.draw_scene(1, performance.now() / 1000);
            this.start_loop();
        },
        toggle_pause() {
            if( this.dialog_type === 'pause' && this.dialog_visible ) {
                this.resume_game();
                return;
            }
            if( this.is_playing ) this.pause_game();
        },
        on_keydown(event) {
            if( !this.active || this.settings_open ) return;
            let key = event.key;
            let code = event.code;
            let tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
            let is_input = tag === 'input' || tag === 'textarea' || (event.target && event.target.isContentEditable);
            if( is_input ) return;
            if( this.dialog_visible ) {
                if( this.dialog_type === 'pause' && (key === ' ' || code === 'Space') ) {
                    if( tag === 'button' ) return;
                    event.preventDefault();
                    this.resume_game();
                } else if( this.dialog_type === 'over' && (key === 'Enter' || key === ' ') ) {
                    if( tag === 'button' || this.submit_state === 'submitting' ) return;
                    event.preventDefault();
                    this.restart_same_mode();
                } else if( this.dialog_type === 'setup' && key === 'Enter' && !this.disabled && !this.start_loading ) {
                    if( tag === 'button' ) return;
                    event.preventDefault();
                    this.confirm_start();
                }
                return;
            }
            if( !this.is_playing ) return;
            if( key === ' ' || code === 'Space' ) {
                event.preventDefault();
                this.pause_game();
                return;
            }
            let map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down' };
            let dir = map[code] || map[key];
            if( !dir ) return;
            event.preventDefault();
            unlock_game_audio();
            if( dir === 'left' ) this.queue_direction(-1, 0);
            else if( dir === 'right' ) this.queue_direction(1, 0);
            else if( dir === 'up' ) this.queue_direction(0, -1);
            else if( dir === 'down' ) this.queue_direction(0, 1);
        },
        clear_touch_state() {
            this.touch_state = null;
        },
        find_touch(touch_list, identifier) {
            if( !touch_list ) return null;
            for( let i = 0; i < touch_list.length; i ++ ) {
                if( touch_list[i].identifier === identifier ) return touch_list[i];
            }
            return null;
        },
        on_touchstart(event) {
            if( !this.active || this.dialog_visible || this.settings_open || !this.is_playing ) return;
            if( !event.touches || event.touches.length !== 1 ) return;
            event.preventDefault();
            unlock_game_audio();
            let touch = event.touches[0];
            this.touch_state = { id: touch.identifier, x: touch.clientX, y: touch.clientY, triggered: false };
        },
        on_touchmove(event) {
            if( !this.active || this.dialog_visible || this.settings_open || !this.is_playing ) return;
            if( !this.touch_state || !event.touches ) return;
            let touch = this.find_touch(event.touches, this.touch_state.id);
            if( !touch ) return;
            event.preventDefault();
            if( this.touch_state.triggered ) return;
            let dx = touch.clientX - this.touch_state.x;
            let dy = touch.clientY - this.touch_state.y;
            if( Math.max(Math.abs(dx), Math.abs(dy)) < TOUCH_SWIPE_THRESHOLD ) return;
            this.touch_state.triggered = true;
            if( Math.abs(dx) > Math.abs(dy) ) {
                this.queue_direction(dx > 0 ? 1 : -1, 0);
            } else {
                this.queue_direction(0, dy > 0 ? 1 : -1);
            }
        },
        on_touchend(event) {
            if( !this.touch_state ) return;
            let touch = this.find_touch(event.changedTouches || [], this.touch_state.id);
            if( touch ) this.touch_state = null;
        },
        on_touchcancel() {
            this.touch_state = null;
        },
        on_visibility_change() {
            if( document.hidden ) {
                this.clear_touch_state();
                this.pause_game();
            }
        },
        on_window_resize() {
            if( this.destroyed ) return;
            let self = this;
            if( this.G && !this.G.resize_raf ) {
                this.G.resize_raf = window.requestAnimationFrame(() => {
                    if( !self.G ) return;
                    self.G.resize_raf = 0;
                    self.rebuild_canvas_resources();
                    if( self.G.css_size > 0 ) self.draw_scene(self.G.state === 'playing' ? self.G.render_alpha : 1, performance.now() / 1000);
                });
            }
        },
    },
};
