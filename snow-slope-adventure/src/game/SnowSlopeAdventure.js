/**
 * @TypeName SnowSlopeAdventure
 * @Filename SnowSlopeAdventure.js
 * @Description 雪坡大冒险游戏逻辑(Canvas 2D 场景/跳跃后空翻俯冲/雪崩追击/对局会话心跳提交/全屏适配)
 * @Version 1.1.0
 * @Author UPMORE.Lu
 * @Company Upmore
 * @Domain www.upmore.cn
 * @CreateTime 2026-12-28 23:20:00
 * @UpdateTime 2027-01-02 02:54:01
 */
import { gameBridge } from '../platform/bridge.js'; // 公共成绩接口与本地模拟榜单适配
import { get_guest_credentials, save_guest_credentials, get_local_best, set_local_best, mark_guest_has_score } from '../platform/storage.js'; // 本地最佳成绩存储
import { is_game_effect_enabled } from '../platform/motion.js'; // 游戏独立动效子项检测
import { is_game_sound_muted, set_game_sound_muted, unlock_game_audio, play_game_tone } from '../game/sound.js'; // 游戏独立音效工具
import { GAME_SETTINGS_OPEN_EVENT, GAME_SETTINGS_DRAWER_EVENT } from '../platform/settings.js'; // 游戏独立设置与设置抽屉事件

const HEARTBEAT_INTERVAL_MS = 4000; // 心跳上报周期
const MAGNET_DURATION_SECONDS = 12; // 磁铁持续时长
const SHIELD_DURATION_SECONDS = 6; // 护盾持续时长
const FLIP_HOLD_THRESHOLD_SECONDS = 0.18; // 起跳后继续按住多久开始后空翻(轻点只跳不误翻)
const FLIP_ROTATE_SPEED = 11.5; // 后空翻角速度(rad/s)
const FLIP_RECOVER_SPEED = 4.8; // 松开早退后回正角速度(rad/s) 原指数回正过快改为匀速平滑回正
const LANDING_ANGLE_TOLERANCE = Math.PI / 3; // 落地允许的最大姿态偏差(60度) 超出判定落地未站稳
const PLAYER_SUPPORT_POINTS = [ // 雪板与人物轮廓关键点(单位U) 用于落地对齐与摔倒翻滚时支撑贴地 避免穿入雪面
    [-32, -12], [-32, -8], [-20, -12], [-20, -8], [-10, -12], [-10, -4], [6, -4], [6, -22], [-10, -22],
    [-8, -38], [8, -38], [-8, -32], [8, -32], [-6, -34], [6, -34],
    [-16, -4], [-16, 0], [14, -4], [14, 0], [18, -8], [18, -4], [10, -8],
];
const FLIP_COUNT_LEAD_RATIO = 0.1; // 后空翻计分提前比例(转满约324度即计一周)
const SHIELD_UNLOCK_DISTANCE = 520; // 护盾解锁距离(米)
const MONSTER_STAGE_LIST = [ // 怪物分阶段解锁(距离单位米 起点起概率为满概率一半并随距离升到满概率)
    { type: 'snowball', start: 120, end: 300, max_chance: 0.13 },
    { type: 'wolf', start: 300, end: 520, max_chance: 0.13 },
    { type: 'bird', start: 520, end: 740, max_chance: 0.12 },
];
const MAX_MAGNET_FLYING_COINS = 8; // 磁铁同时飞行金币上限
const MAGNET_TRAIL_POINTS = 2; // 每枚金币拖尾点数上限
const MAGNET_TRAIL_INTERVAL = 0.06; // 拖尾点采样间隔(秒)
const MAX_FLOATERS = 12; // 同屏飘字数量上限
const COIN_SFX_MIN_INTERVAL = 0.1; // 金币音效最小间隔(秒)
const ALPHA_PALETTE_STEPS = 8; // 预生成透明度颜色档位 避免每帧拼接rgba字符串
const MAGNET_TRAIL_OUTER_COLORS = [];
const MAGNET_TRAIL_INNER_COLORS = [];
const SNOW_DUST_LIGHT_COLORS = [];
const SNOW_DUST_DARK_COLORS = [];
for( let i = 0; i < ALPHA_PALETTE_STEPS; i ++ ) {
    let ratio = (i + 1) / ALPHA_PALETTE_STEPS;
    MAGNET_TRAIL_OUTER_COLORS.push('rgba(255,209,102,' + (ratio * 0.45).toFixed(2) + ')');
    MAGNET_TRAIL_INNER_COLORS.push('rgba(255,241,184,' + (ratio * 0.35).toFixed(2) + ')');
    SNOW_DUST_LIGHT_COLORS.push('rgba(242,251,255,' + (ratio * 0.62).toFixed(2) + ')');
    SNOW_DUST_DARK_COLORS.push('rgba(191,233,247,' + (ratio * 0.62).toFixed(2) + ')');
}

export default {
    name: 'SnowSlopeAdventure',
    props: {
        game_id: { type: String, default: '' }, // 游戏ID
        active: { type: Boolean, default: true }, // 当前标签是否激活 切走自动暂停
        access_token: { type: String, default: '' }, // 登录令牌
        disabled: { type: Boolean, default: false }, // 是否禁止游玩(游戏不可用)
        disabled_text: { type: String, default: '' }, // 禁止游玩提示文案
    },
    emits: ['started', 'submitted', 'playing-change'],
    data() {
        return {
            game_state: 'ready', // ready/starting/playing/paused/result
            is_fullscreen: false, // 是否处于全屏
            start_error: '', // 开始失败提示
            submit_state: 'idle', // idle/submitting/done/error
            submit_error: '', // 提交失败提示
            player_type: 1, // 当前玩家身份 0游客 1登录用户
            hud: { score: 0, distance: 0, coins: 0, flips: 0, best: 0, danger: false, muted: false, diving: false, shield: false, magnet: 0 }, // HUD 展示数据
            result: { score: 0, distance: 0, coins: 0, flips: 0, best_score: 0, is_new_best: false, rank: 0, total_players: 0, guest: false, guest_login_tip: '', crash_reason: '' }, // 结算数据
        };
    },
    watch: {
        active(value) {
            // 切到其他工作区标签或页面自动暂停 切回保持暂停
            if( !value ) {
                if( this.game_state === 'playing' ) {
                    this.pause_game();
                } else {
                    this.stop_loop();
                }
            } else {
                // 切回标签后窗口尺寸可能已变化 补一次尺寸适配并刷新画布
                this.$nextTick(() => this.resize());
                if( this.game_state === 'playing' ) {
                    this.start_loop();
                }
            }
        },
        disabled(value) {
            if( value && (this.game_state === 'playing' || this.game_state === 'paused') ) {
                this.pause_game();
            }
        },
        game_state(value) {
            // 通知父级当前是否处于游玩中 供全站背景光轨暂停/恢复
            this.$emit('playing-change', value === 'playing');
        },
    },
    mounted() {
        this.ctx = null;
        this.G = null;
        this.raf_id = 0;
        this.last_time = 0;
        this.global_time = 0;
        this.session_id = '';
        this.session_token = '';
        this.session_invalid = false;
        this.heartbeat_timer = null;
        this.W = 0;
        this.H = 0;
        this.DPR = 1;
        this.U = 1;
        this.playerScreenX = 120;
        this.snowflakes = [];
        this.snowflake_groups = [];
        this.stars = [];
        this.twinkle_stars = [];
        this.bg_canvas = null;
        this.jump_pointers = new Set();
        this.dive_pointers = new Set();
        this.key_jump = false;
        this.key_dive = false;
        this.fullscreen_fallback = false;
        this.last_hud = {};
        this.last_hud_sync_time = 0;
        this.terrain_x_cache = [];
        this.terrain_y_cache = [];
        this.mountain_x_cache = [];
        this.mountain_y_cache = [];
        this.session_start_ts = 0;
        this.hud.muted = is_game_sound_muted();
        this.hud.best = get_local_best(this.game_id);
        this.bound_loop = this.loop.bind(this);
        this.bound_keydown = this.on_keydown.bind(this);
        this.bound_keyup = this.on_keyup.bind(this);
        this.bound_visibility = this.on_visibility_change.bind(this);
        this.bound_fullscreen = this.on_fullscreen_change.bind(this);
        this.bound_window_resize = this.resize.bind(this);
        this.bound_pointer_up = this.on_global_pointer_up.bind(this);
        this.bound_blur = this.on_window_blur.bind(this);
        this.bound_settings_drawer = this.on_settings_drawer.bind(this);
        window.addEventListener('keydown', this.bound_keydown, { passive: false });
        window.addEventListener('keyup', this.bound_keyup);
        window.addEventListener('pointerup', this.bound_pointer_up);
        window.addEventListener('pointercancel', this.bound_pointer_up);
        window.addEventListener('blur', this.bound_blur);
        window.addEventListener(GAME_SETTINGS_DRAWER_EVENT, this.bound_settings_drawer);
        document.addEventListener('visibilitychange', this.bound_visibility);
        document.addEventListener('fullscreenchange', this.bound_fullscreen);
        window.addEventListener('resize', this.bound_window_resize);
        this.$nextTick(() => {
            this.init_canvas();
            this.reset_game();
            this.sync_danger_top();
            if( typeof ResizeObserver !== 'undefined' && this.$refs.stage ) {
                this.resize_observer = new ResizeObserver(() => {
                    if( !this.active ) return;
                    this.resize();
                });
                this.resize_observer.observe(this.$refs.stage);
            }
            this.draw(this.global_time);
        });
    },
    beforeUnmount() {
        window.removeEventListener('keydown', this.bound_keydown);
        window.removeEventListener('keyup', this.bound_keyup);
        window.removeEventListener('pointerup', this.bound_pointer_up);
        window.removeEventListener('pointercancel', this.bound_pointer_up);
        window.removeEventListener('blur', this.bound_blur);
        window.removeEventListener(GAME_SETTINGS_DRAWER_EVENT, this.bound_settings_drawer);
        document.removeEventListener('visibilitychange', this.bound_visibility);
        document.removeEventListener('fullscreenchange', this.bound_fullscreen);
        window.removeEventListener('resize', this.bound_window_resize);
        if( this.resize_observer ) {
            this.resize_observer.disconnect();
            this.resize_observer = null;
        }
        this.stop_heartbeat();
        this.stop_loop();
        this.$emit('playing-change', false);
        this.G = null;
        this.ctx = null;
        this.bg_canvas = null;
    },
    methods: {
        /* ================= 画布与地形 ================= */
        /**
         * @Description 初始化画布与静态数据
         */
        init_canvas() {
            let canvas = this.$refs.canvas;
            let stage = this.$refs.stage;
            if( !canvas || !stage ) return;
            this.ctx = canvas.getContext('2d', { alpha: false });
            if( this.ctx ) this.ctx.imageSmoothingEnabled = false;
            this.resize();
        },
        /**
         * @Description 尺寸变化重算画布与比例系数
         */
        resize() {
            let canvas = this.$refs.canvas;
            let stage = this.$refs.stage;
            if( !canvas || !stage ) return;
            let rect = stage.getBoundingClientRect();
            let W = Math.max(320, Math.round(rect.width));
            let H = Math.max(260, Math.round(rect.height));
            // 画布像素倍率按面积自适应上限 避免高分屏大画布每帧填充像素量过高
            let base_dpr = window.devicePixelRatio || 1;
            let limit = 1.5;
            let css_area = W * H;
            if( css_area > 700000 ) limit = 1.25;
            else if( css_area > 420000 ) limit = 1.35;
            let DPR = Math.min(limit, base_dpr);
            this.W = W;
            this.H = H;
            this.DPR = DPR;
            canvas.width = Math.round(W * DPR);
            canvas.height = Math.round(H * DPR);
            if( this.ctx ) {
                this.ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
                this.ctx.imageSmoothingEnabled = false;
            }
            this.U = this.clamp(H / 600, 0.7, 1.2);
            this.playerScreenX = this.clamp(Math.max(94 * this.U, W * 0.24), 86, 260);
            this.init_snow_and_stars();
            this.build_draw_cache();
            this.build_sprite_cache();
            if( this.G ) this.refresh_scene_caches();
            if( this.G && this.G.player.onGround && !this.G.crashed ) {
                let riding = this.ramp_riding_at(this.G.worldX);
                if( riding ) {
                    let u = this.clamp((this.G.worldX - riding.cache_x0) / (riding.cache_x1 - riding.cache_x0), 0, 1);
                    this.G.player.y = riding.cache_y0 + (riding.cache_y1 - riding.cache_y0) * u;
                    this.G.player.rot = riding.cache_tilt;
                } else {
                    this.G.player.y = this.terrain_y(this.G.worldX);
                    this.G.player.rot = this.ground_tilt(this.terrain_slope(this.G.worldX));
                }
            }
            if( this.G ) {
                let maxGap = this.playerScreenX + 120 * this.U;
                if( this.G.gap > maxGap ) this.G.gap = maxGap;
            }
            this.$nextTick(() => this.sync_danger_top());
            this.draw(this.global_time);
        },
        /**
         * @Description 缓存像素风静态夜空与像素月亮背景层 尺寸变化时重建
         */
        build_draw_cache() {
            if( !this.ctx || !this.W || !this.H ) return;
            let W = this.W;
            let H = this.H;
            let U = this.U;
            let DPR = this.DPR;
            let bg = document.createElement('canvas');
            bg.width = Math.max(1, Math.round(W * DPR));
            bg.height = Math.max(1, Math.round(H * DPR));
            let bctx = bg.getContext('2d', { alpha: false });
            if( !bctx ) {
                this.bg_canvas = null;
                return;
            }
            bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
            // 像素风夜空平涂与顶部深色横带
            bctx.fillStyle = '#0b1a2e';
            bctx.fillRect(0, 0, W, H);
            bctx.fillStyle = '#102540';
            bctx.fillRect(0, 0, W, Math.max(4, Math.round(10 * U)));
            // 像素月亮 与卡片预览同款阶梯圆块
            let block = Math.max(6, Math.round(8 * U));
            let rows = ['.####.', '######', '######', '######', '######', '.####.'];
            let origin_x = Math.round((W * 0.82 - (6 * block) / 2) / block) * block;
            let origin_y = Math.round((H * 0.2 - (rows.length * block) / 2) / block) * block;
            bctx.fillStyle = '#f4e3a1';
            for( let r = 0; r < rows.length; r ++ ) {
                for( let c = 0; c < 6; c ++ ) {
                    if( rows[r].charAt(c) === '#' ) {
                        bctx.fillRect(origin_x + c * block, origin_y + r * block, block, block);
                    }
                }
            }
            // 静态星星预渲染进底图 只保留少量闪烁星逐帧绘制
            if( this.stars ) {
                for( let i = 0; i < this.stars.length; i ++ ) {
                    let star = this.stars[i];
                    if( star.twinkle ) continue;
                    bctx.globalAlpha = Math.max(0.2, Math.min(0.8, 0.45 + Math.sin(star.phase) * 0.25));
                    bctx.fillStyle = star.color || '#d9f3ff';
                    bctx.fillRect(Math.round(star.x), Math.round(star.y), star.size, star.size);
                }
                bctx.globalAlpha = 1;
            }
            this.bg_canvas = bg;
        },
        /**
         * @Description 创建离屏像素精灵 逻辑坐标以(min_x,min_y)为左上角 绘制时按DPR整数像素渲染
         */
        create_sprite(min_x, min_y, width, height, paint) {
            if( width <= 0 || height <= 0 ) return null;
            let DPR = this.DPR || 1;
            let canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.ceil(width * DPR));
            canvas.height = Math.max(1, Math.ceil(height * DPR));
            let c = canvas.getContext('2d');
            if( !c ) return null;
            c.imageSmoothingEnabled = false;
            c.setTransform(DPR, 0, 0, DPR, 0, 0);
            c.translate(-min_x, -min_y);
            paint(c);
            return { canvas: canvas, x: min_x, y: min_y, w: width, h: height };
        },
        /**
         * @Description 以坡面底部为原点绘制离屏像素精灵 支持按地形倾角旋转
         */
        draw_sprite(ctx, sprite, sx, sy, tilt) {
            if( !sprite ) return;
            ctx.save();
            ctx.translate(Math.round(sx), Math.round(sy));
            if( tilt ) ctx.rotate(tilt);
            ctx.drawImage(sprite.canvas, sprite.x, sprite.y, sprite.w, sprite.h);
            ctx.restore();
        },
        /**
         * @Description 预渲染树木/岩石/雪球怪/冰鸟/雪狼/道具等像素图形到离屏Canvas
         * @Hint 尺寸变化或DPR变化时重建 运行时每帧用drawImage替代大量fillRect与clip/路径描边
         */
        build_sprite_cache() {
            if( !this.U || !this.DPR ) return;
            let U = this.U;
            let sprites = { trees: {}, rocks: {}, bird: [], wolf: [], snowball: null, pickup_magnet: null, pickup_shield: null };
            // 1.松树与岩石按像素块大小 b 预渲染 覆盖当前缩放范围
            for( let b = 2; b <= 6; b ++ ) {
                sprites.trees[b] = [0, 1].map((leaf_idx) => this.create_sprite(-5 * b, -19 * b, 10 * b, 19 * b, (c) => {
                    c.fillStyle = 'rgba(12,40,56,.22)';
                    c.fillRect(-5 * b, -b, 10 * b, b);
                    c.fillStyle = '#1f8062';
                    c.fillRect(-b, -6 * b, 3 * b, 6 * b);
                    c.fillStyle = leaf_idx === 0 ? '#1f8062' : '#1a6f58';
                    c.fillRect(-4 * b, -11 * b, 8 * b, 5 * b);
                    c.fillRect(-3 * b, -15 * b, 6 * b, 4 * b);
                    c.fillRect(-2 * b, -19 * b, 4 * b, 4 * b);
                    c.fillStyle = '#e9f8ff';
                    let sn = Math.max(2, Math.round(1.4 * b));
                    c.fillRect(-4 * b, -11 * b, 8 * b, sn);
                    c.fillRect(-3 * b, -15 * b, 6 * b, sn);
                    c.fillRect(-2 * b, -19 * b, 4 * b, sn);
                }));
                sprites.rocks[b] = this.create_sprite(-6 * b, -8 * b, 12 * b, 8 * b, (c) => {
                    c.fillStyle = 'rgba(12,40,56,.22)';
                    c.fillRect(-6 * b, -b, 12 * b, b);
                    c.fillStyle = '#6b7888';
                    c.fillRect(-6 * b, -4 * b, 12 * b, 4 * b);
                    c.fillStyle = '#7f8d9c';
                    c.fillRect(-4 * b, -7 * b, 8 * b, 3 * b);
                    c.fillStyle = '#93a4b4';
                    c.fillRect(-2 * b, -8 * b, 4 * b, 2 * b);
                    c.fillStyle = '#e7f6ff';
                    c.fillRect(-4 * b, -7 * b, 8 * b, Math.max(2, Math.round(1.3 * b)));
                    c.fillRect(-2 * b, -8 * b, 4 * b, Math.max(2, Math.round(1.2 * b)));
                });
            }
            // 2.滚动雪球 以当前U的默认半径预渲染 旋转交给Canvas变换
            let sr = 15 * U;
            let spad = Math.max(2, Math.round(2 * U));
            let snowball_sprite = this.create_sprite(-sr - spad, -sr - spad, (sr + spad) * 2, (sr + spad) * 2, (c) => {
                c.fillStyle = '#cfe9f5';
                c.beginPath();
                c.arc(0, 0, sr, 0, Math.PI * 2);
                c.fill();
                c.fillStyle = '#f7fdff';
                c.beginPath();
                c.arc(-sr * 0.06, -sr * 0.06, sr * 0.94, 0, Math.PI * 2);
                c.fill();
                c.fillStyle = '#ffffff';
                c.beginPath();
                c.arc(-sr * 0.3, -sr * 0.32, sr * 0.34, 0, Math.PI * 2);
                c.fill();
                c.strokeStyle = 'rgba(169,216,234,.75)';
                c.lineWidth = Math.max(1.5, Math.round(sr * 0.16));
                c.lineCap = 'round';
                c.beginPath();
                c.arc(0, 0, sr * 0.58, 0, 1.05);
                c.stroke();
                c.beginPath();
                c.arc(0, 0, sr * 0.58, Math.PI, Math.PI + 0.85);
                c.stroke();
                c.strokeStyle = 'rgba(255,255,255,.85)';
                c.beginPath();
                c.arc(0, 0, sr * 0.34, 0.4, 1.35);
                c.stroke();
                c.fillStyle = 'rgba(255,255,255,.95)';
                let ns = Math.max(1.5, Math.round(sr * 0.13));
                for( let k = 0; k < 3; k ++ ) {
                    let a = k * 2.094;
                    let nx = Math.cos(a) * sr * 0.74;
                    let ny = Math.sin(a) * sr * 0.74;
                    c.fillRect(Math.round(nx - ns / 2), Math.round(ny - ns / 2), ns, ns);
                }
            });
            sprites.snowball = snowball_sprite ? { r: sr, sprite: snowball_sprite } : null;
            // 3.低空冰鸟 按翅膀上下两帧预渲染
            let bu = 3 * U;
            let bpad = Math.max(1, Math.round(0.4 * bu));
            sprites.bird = [1, -1].map((flap) => this.create_sprite(-7 * bu - bpad, -5 * bu - bpad, 14 * bu + bpad * 2, 10 * bu + bpad * 2, (c) => {
                let u = bu;
                c.fillStyle = '#9fdcf2';
                c.fillRect(4 * u, -u, 3 * u, 2 * u);
                c.fillStyle = '#e9f8ff';
                c.fillRect(-4 * u, -2 * u, 8 * u, 5 * u);
                c.fillStyle = '#cfe9f5';
                c.fillRect(-3 * u, 2 * u, 6 * u, 2 * u);
                let wy = flap > 0 ? -5 * u : 1 * u;
                let wh = 4 * u;
                c.fillStyle = '#b6e6f7';
                c.fillRect(-7 * u, wy, 4 * u, wh);
                c.fillRect(3 * u, wy, 4 * u, wh);
                c.fillStyle = '#eaf8ff';
                c.fillRect(-6 * u, wy, 2.4 * u, Math.max(u, wh - 2 * u));
                c.fillRect(3.6 * u, wy, 2.4 * u, Math.max(u, wh - 2 * u));
                c.fillStyle = '#ffffff';
                c.fillRect(-6 * u, -4 * u, 6 * u, 4 * u);
                c.fillStyle = '#163852';
                c.fillRect(-5 * u, -3 * u, 1.3 * u, 1.5 * u);
                c.fillRect(-3 * u, -3 * u, 1.3 * u, 1.5 * u);
                c.fillStyle = '#ffd166';
                c.fillRect(-7 * u, -2.3 * u, 1.5 * u, 1.4 * u);
            }));
            // 4.冰原雪狼 按6帧奔跑循环预渲染
            let wk = U * 1.05;
            let wolf_min_x = -38 * wk;
            let wolf_min_y = -40 * wk;
            let wolf_w = 84 * wk;
            let wolf_h = 50 * wk;
            for( let fi = 0; fi < 6; fi ++ ) {
                let legPhase = fi * Math.PI * 2 / 6;
                sprites.wolf.push(this.create_sprite(wolf_min_x, wolf_min_y, wolf_w, wolf_h, (c) => {
                    let k = wk;
                    let l1 = Math.sin(legPhase) * 5 * k;
                    let l2 = Math.sin(legPhase + Math.PI) * 5 * k;
                    c.fillStyle = 'rgba(12,40,56,.25)';
                    c.beginPath();
                    c.ellipse(0, 1 * U, 28 * k, 4 * k, 0, 0, Math.PI * 2);
                    c.fill();
                    c.fillStyle = '#8fd3ec';
                    c.beginPath();
                    c.moveTo(18 * k, -20 * k);
                    c.lineTo(34 * k, -28 * k + Math.sin(legPhase) * 2 * k);
                    c.lineTo(26 * k, -15 * k);
                    c.closePath();
                    c.fill();
                    c.fillStyle = '#bfeeff';
                    c.fillRect(-14 * k, -8 * k + l1, 4 * k, 9 * k);
                    c.fillRect(8 * k, -8 * k + l2, 4 * k, 9 * k);
                    c.fillStyle = '#e9f8ff';
                    c.fillRect(-8 * k, -8 * k + l2, 4 * k, 9 * k);
                    c.fillRect(14 * k, -8 * k + l1, 4 * k, 9 * k);
                    c.fillStyle = '#e9f8ff';
                    c.fillRect(-20 * k, -24 * k, 38 * k, 14 * k);
                    c.fillStyle = '#f7fdff';
                    c.fillRect(-14 * k, -26 * k, 28 * k, 8 * k);
                    c.fillStyle = '#bfeeff';
                    c.fillRect(-18 * k, -13 * k, 34 * k, 5 * k);
                    c.fillStyle = '#f7fdff';
                    c.fillRect(-30 * k, -30 * k, 15 * k, 12 * k);
                    c.beginPath();
                    c.moveTo(-30 * k, -30 * k);
                    c.lineTo(-36 * k, -22 * k);
                    c.lineTo(-30 * k, -20 * k);
                    c.closePath();
                    c.fill();
                    c.fillStyle = '#8fd3ec';
                    c.beginPath();
                    c.moveTo(-22 * k, -30 * k);
                    c.lineTo(-20 * k, -38 * k);
                    c.lineTo(-15 * k, -30 * k);
                    c.closePath();
                    c.moveTo(-14 * k, -30 * k);
                    c.lineTo(-11 * k, -37 * k);
                    c.lineTo(-7 * k, -28 * k);
                    c.closePath();
                    c.fill();
                    c.fillStyle = '#54d9f2';
                    c.fillRect(-24 * k, -27 * k, 3 * k, 2 * k);
                    c.fillStyle = '#163852';
                    c.fillRect(-23 * k, -27 * k, 1.5 * k, 2 * k);
                    c.fillStyle = '#8fd3ec';
                    c.fillRect(-10 * k, -28 * k, 5 * k, 3 * k);
                    c.fillRect(0, -29 * k, 5 * k, 3 * k);
                    for( let d = 0; d < 3; d ++ ) {
                        let prog = ((legPhase * 0.16 + d * 0.33) % 1);
                        c.fillStyle = 'rgba(242,252,255,' + (0.6 * (1 - prog)) + ')';
                        let ds = Math.max(2, Math.round(2.5 * k));
                        c.fillRect(Math.round((26 + prog * 16) * k), Math.round((-4 - prog * 8) * k), ds, ds);
                    }
                }));
            }
            // 5.磁铁道具
            let pu = Math.max(1, Math.round(2 * U));
            sprites.pickup_magnet = this.create_sprite(-13 * pu, -13 * pu, 26 * pu, 26 * pu, (c) => {
                let u = pu;
                c.fillStyle = 'rgba(134,221,255,.18)';
                c.fillRect(-10 * u, -10 * u, 20 * u, 20 * u);
                c.fillStyle = 'rgba(134,221,255,.1)';
                c.fillRect(-13 * u, -13 * u, 26 * u, 26 * u);
                c.fillStyle = '#dcebf4';
                c.fillRect(-6 * u, -6 * u, 4 * u, 9 * u);
                c.fillRect(2 * u, -6 * u, 4 * u, 9 * u);
                c.fillRect(-6 * u, 3 * u, 12 * u, 4 * u);
                c.fillStyle = '#f87454';
                c.fillRect(-6 * u, -7 * u, 4 * u, 4 * u);
                c.fillRect(2 * u, -7 * u, 4 * u, 4 * u);
                c.fillStyle = '#ffffff';
                c.fillRect(-5 * u, -6 * u, u, 3 * u);
                c.fillRect(3 * u, -6 * u, u, 3 * u);
                c.fillStyle = 'rgba(134,221,255,.85)';
                c.fillRect(-8 * u, 0, 2 * u, 2 * u);
                c.fillRect(6 * u, 0, 2 * u, 2 * u);
            });
            // 6.护盾道具本体 光晕与闪烁保留轻量矩形绘制
            let ps = Math.max(1.35, 1.9 * U);
            let shield_sprite = this.create_sprite(-9 * ps, -10 * ps, 18 * ps, 21.5 * ps, (c) => {
                let s = ps;
                let heater = function (scale) {
                    c.beginPath();
                    c.moveTo(-8 * s * scale, -9 * s * scale);
                    c.lineTo(8 * s * scale, -9 * s * scale);
                    c.lineTo(8 * s * scale, 1 * s * scale);
                    c.quadraticCurveTo(7.5 * s * scale, 6.5 * s * scale, 0, 10.5 * s * scale);
                    c.quadraticCurveTo(-7.5 * s * scale, 6.5 * s * scale, -8 * s * scale, 1 * s * scale);
                    c.closePath();
                };
                heater(1);
                c.fillStyle = '#e9f8ff';
                c.fill();
                heater(0.82);
                c.fillStyle = '#36b9a4';
                c.fill();
                c.save();
                heater(0.82);
                c.clip();
                c.fillStyle = '#4fe0c4';
                c.fillRect(-9 * s, -10 * s, 18 * s, 8 * s);
                c.fillStyle = 'rgba(233,255,249,.28)';
                c.beginPath();
                c.moveTo(-8.5 * s, -8.5 * s);
                c.lineTo(0, -8.5 * s);
                c.lineTo(-5 * s, 4 * s);
                c.lineTo(-8.5 * s, 4 * s);
                c.closePath();
                c.fill();
                c.restore();
                c.strokeStyle = '#f2fffd';
                c.lineWidth = Math.max(1, Math.round(1.3 * U));
                for( let k = 0; k < 3; k ++ ) {
                    let ang = k * Math.PI / 3 + Math.PI / 2;
                    let ex = Math.cos(ang) * 4.4 * s;
                    let ey = Math.sin(ang) * 4.4 * s;
                    c.beginPath();
                    c.moveTo(-ex, -1.3 * s - ey);
                    c.lineTo(ex, -1.3 * s + ey);
                    c.stroke();
                }
                c.fillStyle = '#e9fff9';
                c.fillRect(-0.8 * s, -2.1 * s, 1.6 * s, 1.6 * s);
            });
            sprites.pickup_shield = shield_sprite ? { s: ps, sprite: shield_sprite } : null;
            this.sprites = sprites;
        },
        init_snow_and_stars() {
            let W = this.W;
            let H = this.H;
            this.snowflakes = [];
            let group_map = {};
            let count = this.clamp(Math.round((W * H) / 16000), 26, 70);
            for( let i = 0; i < count; i ++ ) {
                let r = this.rand(0.6, 2.4) * (i % 5 === 0 ? 1.3 : 1);
                let depth = this.rand(0.35, 1);
                let color = i % 4 === 0 ? '#9ed9f2' : '#d9f3ff';
                let bucket = Math.min(3, Math.floor((depth - 0.35) / 0.65 * 4));
                let alpha = 0.35 + ((bucket + 0.5) / 4) * 0.65;
                let fl = {
                    x: Math.random() * W,
                    y: Math.random() * H,
                    r: r,
                    size: Math.max(2, Math.round(r * 1.4)),
                    vx: this.rand(-16, -4),
                    vy: this.rand(20, 52),
                    drift: this.rand(0, Math.PI * 2),
                    depth: depth,
                    color: color,
                    alpha: alpha,
                };
                this.snowflakes.push(fl);
                let key = color + '|' + bucket;
                if( !group_map[key] ) group_map[key] = { color: color, alpha: alpha, flakes: [] };
                group_map[key].flakes.push(fl);
            }
            // 雪花按颜色与深度分桶 绘制时每桶只切一次globalAlpha与fillStyle 减少状态切换
            this.snowflake_groups = Object.keys(group_map).map((key) => group_map[key]);
            this.stars = [];
            this.twinkle_stars = [];
            let star_count = Math.round(W / 26);
            let star_size = Math.max(2, Math.round(3 * this.U));
            for( let i = 0; i < star_count; i ++ ) {
                let star = {
                    x: Math.round(Math.random() * W),
                    y: Math.round(Math.random() * H * 0.52),
                    r: this.rand(0.6, 1.7),
                    phase: Math.random() * 6.28,
                    color: Math.random() < 0.3 ? '#9ed9f2' : '#d9f3ff',
                    twinkle: i % 3 === 0,
                    size: (i % 5 === 0) ? star_size + 1 : star_size,
                };
                this.stars.push(star);
                if( star.twinkle ) this.twinkle_stars.push(star);
            }
        },
        clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); },
        rand(a, b) { return a + Math.random() * (b - a); },
        norm_angle(a) {
            while( a > Math.PI ) a -= Math.PI * 2;
            while( a < -Math.PI ) a += Math.PI * 2;
            return a;
        },
        terrain_y(wx) {
            let p = wx / this.U;
            let base = this.H * 0.63;
            // 地形振幅统一按 U 归一化 采用连续大起伏雪坡(参考滑雪大冒险 Ski Safari 节奏)
            let amp = 110 * this.U;
            return base + (Math.sin(p / 300) * 0.58 + Math.sin(p / 160 + 1.1) * 0.32 + Math.sin(p / 85 + 0.5) * 0.10) * amp;
        },
        terrain_slope(wx) {
            let p = wx / this.U;
            let k = 110;
            return k * (Math.cos(p / 300) * 0.58 / 300 + Math.cos(p / 160 + 1.1) * 0.32 / 160 + Math.cos(p / 85 + 0.5) * 0.10 / 85);
        },
        ground_tilt(slope) {
            return this.clamp(Math.atan(slope) * 0.72, -0.48, 0.48);
        },
        /**
         * @Description 计算并缓存障碍物随坡度旋转后的碰撞盒(与绘制尺寸一致 以坡面底部为原点)
         * @Hint 生成障碍时与画布尺寸变化时调用 避免每帧创建临时对象
         */
        update_obstacle_hitbox(ob) {
            if( !ob ) return;
            let b = Math.max(2, Math.round(3 * ob.scale * this.U));
            ob.hit_scale = b;
            ob.hit_tilt = this.ground_tilt(this.terrain_slope(ob.x));
            ob.ground_y = this.terrain_y(ob.x);
            if( ob.type === 'tree' ) {
                // 树按像素轮廓分三层收窄 底部树冠半宽4b高11b 中层半宽3b高4b 顶部半宽2b高4b 与绘制形状对齐
                if( !ob.hit_boxes ) ob.hit_boxes = [];
                ob.hit_boxes.length = 3;
                ob.hit_boxes[0] = { half_w: 4 * b, height: 11 * b, base: 0 };
                ob.hit_boxes[1] = { half_w: 3 * b, height: 4 * b, base: 11 * b };
                ob.hit_boxes[2] = { half_w: 2 * b, height: 4 * b, base: 15 * b };
            } else {
                if( !ob.hit_boxes ) ob.hit_boxes = [];
                ob.hit_boxes.length = 1;
                ob.hit_boxes[0] = { half_w: 6 * b, height: 8 * b, base: 0 };
            }
        },
        /**
         * @Description 判断障碍分层碰撞盒是否命中玩家碰撞框
         * @Hint 树按三层轮廓盒检测 岩石单层矩形 均随所在坡度旋转
         */
        obstacle_hits_player(ob, player_x, player_half_w, player_bottom_y, player_top_y) {
            if( !ob || !ob.hit_boxes ) return false;
            let tilt = ob.hit_tilt;
            let sin = Math.sin(tilt);
            let cos = Math.cos(tilt);
            for( let i = 0; i < ob.hit_boxes.length; i ++ ) {
                let box = ob.hit_boxes[i];
                let cx = ob.x + box.base * sin;
                let cy = ob.ground_y - box.base * cos;
                if( this.rotated_rect_hits_box(cx, cy, box.half_w, box.height, tilt, player_x, player_half_w, player_bottom_y, player_top_y) ) return true;
            }
            return false;
        },
        /**
         * @Description 判断随坡度旋转的障碍矩形与玩家轴对齐碰撞框是否重叠(分离轴检测)
         * @Hint 障碍局部矩形 x∈[-half_w,half_w] y∈[-height,0] 绕底部按tilt旋转 纯标量计算无数组分配
         */
        rotated_rect_hits_box(center_x, center_y, half_w, height, tilt, player_x, player_half_w, player_bottom_y, player_top_y) {
            let cos = Math.cos(tilt);
            let sin = Math.sin(tilt);
            let px0 = player_x - player_half_w;
            let px1 = player_x + player_half_w;
            // 1.世界X轴快速粗筛(旋转后包围盒)
            let ext_x = Math.abs(half_w * cos) + Math.abs(height * sin);
            if( center_x + ext_x <= px0 || center_x - ext_x >= px1 ) return false;
            // 2.世界Y轴快速粗筛
            let oy0 = center_y - half_w * sin;
            let oy1 = center_y + half_w * sin;
            let oy2 = oy1 - height * cos;
            let oy3 = oy0 - height * cos;
            let ob_y_min = Math.min(oy0, oy1, oy2, oy3);
            let ob_y_max = Math.max(oy0, oy1, oy2, oy3);
            if( ob_y_max <= player_top_y || ob_y_min >= player_bottom_y ) return false;
            // 3.障碍局部X轴投影(法向量(c,s))
            let ob_lx_center = center_x * cos + center_y * sin;
            let plx0 = px0 * cos + player_top_y * sin;
            let plx1 = px1 * cos + player_top_y * sin;
            let plx2 = px1 * cos + player_bottom_y * sin;
            let plx3 = px0 * cos + player_bottom_y * sin;
            let p_lx_min = Math.min(plx0, plx1, plx2, plx3);
            let p_lx_max = Math.max(plx0, plx1, plx2, plx3);
            if( ob_lx_center + half_w <= p_lx_min || ob_lx_center - half_w >= p_lx_max ) return false;
            // 4.障碍局部Y轴投影(法向量(-s,c))
            let ob_ly_max = -center_x * sin + center_y * cos;
            let ply0 = -px0 * sin + player_top_y * cos;
            let ply1 = -px1 * sin + player_top_y * cos;
            let ply2 = -px1 * sin + player_bottom_y * cos;
            let ply3 = -px0 * sin + player_bottom_y * cos;
            let p_ly_min = Math.min(ply0, ply1, ply2, ply3);
            let p_ly_max = Math.max(ply0, ply1, ply2, ply3);
            if( ob_ly_max <= p_ly_min || ob_ly_max - height >= p_ly_max ) return false;
            return true;
        },
        /**
         * @Description 预测玩家滑行到目标世界坐标时的地面速度
         * @Hint 按当前速度与时间推进普通滑行速度曲线 用于障碍生成前判断该位置是否可跳过
         */
        predict_speed_at(target_x) {
            let G = this.G;
            if( !G || !G.player ) return 300 * this.U;
            let x = G.worldX;
            let speed = G.speed;
            let time = G.time;
            if( target_x <= x ) return speed;
            let dt = 0.05;
            let guard = 0;
            while( x < target_x && guard < 800 ) {
                let normalBase = (300 + Math.min(250, time * 4.6)) * this.U;
                let slope = this.terrain_slope(x);
                let terrainFactor = this.clamp(1 + slope * 0.62, 0.78, 1.22);
                let targetSpeed = normalBase * terrainFactor;
                speed += (targetSpeed - speed) * Math.min(1, dt * 4.2);
                x += speed * dt;
                time += dt;
                guard ++;
            }
            return speed;
        },
        /**
         * @Description 校验指定位置与速度下地面障碍能否被一次起跳完整越过
         * @Hint 遍历障碍前方多个起跳点模拟起跳轨迹与分层碰撞盒 用于陡上坡高速段避免生成必死树木
         */
        can_clear_obstacle_at(x, kind, scale, speed) {
            let U = this.U;
            let ob = { type: kind, x: x, scale: scale };
            this.update_obstacle_hitbox(ob);
            let playerHalfW = 10 * U;
            let playerHeight = 44 * U;
            let sinT = Math.sin(ob.hit_tilt);
            let cosT = Math.cos(ob.hit_tilt);
            let reach = 0;
            for( let i = 0; i < ob.hit_boxes.length; i ++ ) {
                let box = ob.hit_boxes[i];
                let offsetX = Math.abs(box.base * sinT);
                let extX = box.half_w * Math.abs(cosT) + box.height * Math.abs(sinT);
                if( offsetX + extX > reach ) reach = offsetX + extX;
            }
            let passX = x + reach + playerHalfW + 2 * U;
            let dt = 1 / 30;
            let maxDx = 420 * U;
            for( let dx = 4 * U; dx <= maxDx; dx += 4 * U ) {
                let wx = x - dx;
                let y = this.terrain_y(wx);
                let vy = -620 * U;
                let landed = false;
                let cleared = true;
                let passed = false;
                for( let step = 0; step < 180; step ++ ) {
                    if( !landed ) {
                        vy += 1400 * U * dt;
                        y += vy * dt;
                        wx += speed * dt;
                        let ground = this.terrain_y(wx);
                        if( vy > 0 && y >= ground ) {
                            y = ground;
                            landed = true;
                        }
                    } else {
                        wx += speed * dt;
                        y = this.terrain_y(wx);
                    }
                    if( this.obstacle_hits_player(ob, wx, playerHalfW, y, y - playerHeight) ) {
                        cleared = false;
                        break;
                    }
                    if( wx > passX ) {
                        passed = true;
                        break;
                    }
                    if( landed ) {
                        cleared = false;
                        break;
                    }
                }
                if( cleared && passed ) return true;
            }
            return false;
        },

        /* ================= 音效 ================= */
        ensure_audio() {
            if( this.hud.muted ) return null;
            return unlock_game_audio();
        },
        tone(freq, dur, type, vol, slideTo, delay) {
            if( this.hud.muted ) return;
            play_game_tone(freq, dur, type, vol, slideTo, delay);
        },
        sfx(name) {
            if( name === 'jump' ) this.tone(440, 0.14, 'triangle', 0.055, 660);
            else if( name === 'flip' ) { this.tone(320, 0.2, 'triangle', 0.045, 720); this.tone(520, 0.18, 'sine', 0.035, 880, 0.08); }
            else if( name === 'coin' ) { this.tone(880, 0.09, 'square', 0.04, 1320); }
            else if( name === 'crash' ) { this.tone(190, 0.42, 'sawtooth', 0.07, 60); }
            else if( name === 'warn' ) this.tone(220, 0.18, 'square', 0.03, 180);
            else if( name === 'dive' ) this.tone(360, 0.14, 'sawtooth', 0.032, 150);
            else if( name === 'pickup' ) { this.tone(660, 0.1, 'triangle', 0.04, 990); this.tone(990, 0.12, 'sine', 0.035, 1320, 0.07); }
            else if( name === 'shield' ) { this.tone(440, 0.16, 'triangle', 0.04, 660); this.tone(660, 0.2, 'sine', 0.035, 880, 0.08); }
            else if( name === 'shield_break' ) { this.tone(320, 0.28, 'sawtooth', 0.05, 110); }
            else if( name === 'wolf' ) this.tone(210, 0.16, 'sawtooth', 0.03, 340);
            else if( name === 'bird' ) this.tone(980, 0.12, 'sawtooth', 0.028, 620);
        },
        toggle_mute() {
            this.hud.muted = !this.hud.muted;
            set_game_sound_muted(this.hud.muted);
            if( !this.hud.muted ) this.ensure_audio();
        },
        /**
         * @Description 请求打开全站设置抽屉并直达雪坡大冒险游戏设置页
         */
        open_game_settings() {
            // 打开全站设置抽屉前先暂停当前对局 避免玩家调设置时角色继续滑行
            if( this.game_state === 'playing' ) this.pause_game();
            try {
                window.dispatchEvent(new CustomEvent(GAME_SETTINGS_OPEN_EVENT, { detail: { game_id: 'snow_slope_adventure' } }));
            } catch (error) {
                // 事件派发失败忽略
            }
        },

        /* ================= 对局生命周期 ================= */
        /**
         * @Description 重置一局游戏数据
         */
        reset_game() {
            let worldX = this.playerScreenX;
            this.G = {
                scrollX: 0,
                worldX: worldX,
                speed: 300 * this.U,
                time: 0,
                distance: 0,
                score: 0,
                coins: 0,
                flips: 0,
                flipAngle: 0,
                flipCounted: 0,
                flipBaseRot: 0,
                dive: false,
                gap: this.playerScreenX + 40 * this.U,
                maxGap: this.playerScreenX + 120 * this.U,
                nextObstacleX: worldX + 900 * this.U,
                nextItemX: worldX + 3200 * this.U,
                clear_hazard_until_x: 0,
                obstacles: [],
                coinList: [],
                ramps: [],
                items: [],
                monsters: [],
                shield: false,
                shieldTimer: 0,
                invulnTimer: 0,
                magnetTimer: 0,
                magnetPullSeq: 0,
                magnet_coin_pending: 0,
                magnet_coin_pending_score: 0,
                coin_sfx_timer: 0,
                particles: [],
                floaters: [],
                shake: 0,
                crashed: false,
                crashTimer: 0,
                player: {
                    x: worldX,
                    y: this.terrain_y(worldX),
                    vy: 0,
                    rot: this.ground_tilt(this.terrain_slope(worldX)),
                    onGround: true,
                    flipHeld: false,
                    flipHolding: false,
                    flipHoldTime: 0,
                    recovering: false,
                    airTime: 0,
                },
                dustTimer: 0,
                warnTimer: 0,
            };
            for( let i = 0; i < 6; i ++ ) {
                let cx = worldX + (160 + i * 46) * this.U;
                this.G.coinList.push({ x: cx, ground_y: this.terrain_y(cx), yOffset: 30 * this.U + Math.sin(i / 5 * Math.PI) * 24 * this.U, phase: i * 0.7, collected: false });
            }
            this.last_hud = {};
            this.last_hud_sync_time = 0;
            this.update_hud(true);
            if( this.ctx ) this.draw(this.global_time);
        },
        /**
         * @Description 请求开始对局会话并进入游戏
         */
        async begin_play() {
            this.ensure_audio();
            if( this.disabled || this.game_state === 'starting' ) return;
            if( !this.game_id ) return;
            this.start_error = '';
            this.session_invalid = false;
            this.game_state = 'starting';
            this.ensure_audio();
            let guest = get_guest_credentials();
            let api_result = await gameBridge.start({
                access_token: this.access_token || null,
                game_id: this.game_id,
                guest_id: guest ? guest.id : null,
                guest_token: guest ? guest.token : null,
            });
            if( !api_result.resultSuccess || !api_result.resultData ) {
                this.start_error = api_result.msg || this.$t('Workbench.entertainment.game.start_fail');
                this.game_state = 'ready';
                this.$upmore_message(this.start_error, 3500, false, '20px', 10001, null, { type: 'warning' });
                return;
            }
            let data = api_result.resultData;
            if( data.guest_id && data.guest_token ) {
                save_guest_credentials(data.guest_id, data.guest_token);
            }
            this.session_id = data.session_id;
            this.session_token = data.session_token;
            this.session_start_ts = data.start_time || Date.now();
            this.player_type = Number(data.player_type) || 0;
            this.reset_game();
            this.hud.best = Math.max(get_local_best(this.game_id), Number(data.best_score) || 0);
            this.update_hud(true);
            this.result.guest = this.player_type === 0;
            this.submit_state = 'idle';
            this.submit_error = '';
            this.clear_input_state();
            this.global_time = 0;
            this.last_time = 0;
            this.game_state = 'playing';
            this.start_loop();
            this.start_heartbeat();
            this.$emit('started', data);
        },
        /**
         * @Description 暂停游戏
         */
        pause_game() {
            if( this.game_state !== 'playing' || !this.G ) return;
            this.game_state = 'paused';
            this.clear_input_state();
            if( this.G.player && !this.G.player.onGround ) this.G.player.recovering = true;
            this.update_hud(true);
            this.stop_loop();
        },
        /**
         * @Description 清理跳跃/俯冲的触屏与键盘按住状态 防止暂停或失焦后粘连
         */
        clear_input_state() {
            if( this.jump_pointers ) this.jump_pointers.clear();
            if( this.dive_pointers ) this.dive_pointers.clear();
            this.key_jump = false;
            this.key_dive = false;
            if( this.G && this.G.player ) {
                this.G.dive = false;
                this.G.player.flipHeld = false;
                this.G.player.flipHolding = false;
                this.G.player.flipHoldTime = 0;
            }
            this.hud.diving = false;
        },
        on_window_blur() {
            this.clear_input_state();
            if( this.game_state === 'playing' ) this.pause_game();
        },
        on_settings_drawer(event) {
            if( event && event.detail && event.detail.open && this.game_state === 'playing' ) {
                this.pause_game();
            }
        },
        /**
         * @Description 暂停继续切换
         */
        toggle_pause() {
            if( !this.active ) return;
            if( this.game_state === 'playing' ) {
                this.pause_game();
            } else if( this.game_state === 'paused' ) {
                this.game_state = 'playing';
                this.last_time = 0;
                this.ensure_audio();
                this.start_loop();
            }
        },
        /**
         * @Description 重新开始一局(结算后或暂停时)
         */
        restart_game() {
            if( this.game_state === 'paused' || this.game_state === 'result' || this.game_state === 'ready' ) {
                this.stop_heartbeat();
                this.session_id = '';
                this.session_token = '';
                this.result = { score: 0, distance: 0, coins: 0, flips: 0, best_score: 0, is_new_best: false, rank: 0, total_players: 0, guest: false, guest_login_tip: '', crash_reason: '' };
                this.reset_game();
                this.begin_play();
            }
        },
        on_visibility_change() {
            if( document.hidden ) {
                if( this.game_state === 'playing' ) this.pause_game();
            } else if( this.game_state === 'playing' ) {
                this.ensure_audio();
            }
        },
        /**
         * @Description 心跳定时上报
         */
        start_heartbeat() {
            this.stop_heartbeat();
            this.heartbeat_timer = window.setInterval(() => {
                // 暂停期间继续上报心跳 避免长时间暂停后服务端会话过期导致本局成绩无法提交
                if( (this.game_state !== 'playing' && this.game_state !== 'paused') || !this.G || !this.session_id || this.session_invalid ) return;
                gameBridge.heartbeat({
                    session_id: this.session_id,
                    session_token: this.session_token,
                    distance: Math.floor(this.G.distance),
                    coins: this.G.coins,
                    flips: this.G.flips,
                }).then((api_result) => {
                    if( !api_result.resultSuccess && (this.game_state === 'playing' || this.game_state === 'paused') ) {
                        let msg = api_result.msg || '';
                        if( msg.indexOf('失效') >= 0 || msg.indexOf('结束') >= 0 || msg.indexOf('超时') >= 0 || msg.indexOf('校验失败') >= 0 ) {
                            this.session_invalid = true;
                            this.start_error = msg;
                            if( this.game_state === 'playing' ) this.pause_game();
                            this.$upmore_message(msg, 3500, false, '20px', 10001, null, { type: 'error' });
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

        /* ================= 操作输入 ================= */
        on_keydown(event) {
            if( !this.active ) return;
            let tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
            if( tag === 'input' || tag === 'textarea' || (event.target && event.target.isContentEditable) ) return;
            let code = event.code;
            if( code === 'Space' || code === 'Enter' || code === 'NumpadEnter' ) {
                if( this.game_state === 'result' ) {
                    event.preventDefault();
                    if( event.repeat || this.submit_state === 'submitting' ) return;
                    this.restart_game();
                    return;
                }
                if( (code === 'Enter' || code === 'NumpadEnter') && this.game_state === 'ready' ) {
                    event.preventDefault();
                    if( !event.repeat ) this.begin_play();
                    return;
                }
            }
            if( code === 'Space' || code === 'ArrowUp' || code === 'KeyW' || code === 'ArrowDown' || code === 'KeyS' ) {
                this.ensure_audio();
            }
            if( code === 'Space' || code === 'ArrowUp' || code === 'KeyW' ) {
                if( this.game_state === 'playing' || this.game_state === 'ready' || this.game_state === 'paused' ) event.preventDefault();
                if( code === 'Space' && this.game_state === 'ready' ) {
                    if( !event.repeat ) this.begin_play();
                    return;
                }
                if( this.game_state !== 'playing' || !this.G ) return;
                if( event.repeat ) return;
                this.key_jump = true;
                this.on_action_press();
            } else if( code === 'ArrowDown' || code === 'KeyS' ) {
                if( this.game_state === 'playing' ) event.preventDefault();
                if( event.repeat ) return;
                this.key_dive = true;
                this.dive_down();
            } else if( code === 'KeyP' || code === 'Escape' ) {
                if( code === 'Escape' && (document.fullscreenElement || this.fullscreen_fallback) ) {
                    // 全屏时 Esc 优先退出全屏 暂停仍用 P 或暂停按钮
                    event.preventDefault();
                    if( document.fullscreenElement ) document.exitFullscreen().catch(() => {});
                    else this.exit_fallback_fullscreen();
                    return;
                }
                if( this.game_state === 'playing' || this.game_state === 'paused' ) {
                    event.preventDefault();
                    this.toggle_pause();
                }
            }
        },
        on_keyup(event) {
            let code = event.code;
            if( code === 'Space' || code === 'ArrowUp' || code === 'KeyW' ) {
                this.key_jump = false;
                if( !this.jump_pointers.size ) this.release_flip();
            } else if( code === 'ArrowDown' || code === 'KeyS' ) {
                this.key_dive = false;
                if( !this.dive_pointers.size ) this.dive_up();
            }
        },
        on_stage_pointerdown(event) {
            if( this.game_state !== 'playing' || !this.G ) return;
            if( event.pointerType === 'mouse' && event.button !== 0 ) return;
            let target = event.target;
            if( target && target.closest && target.closest('.dive-btn,.snow-icon-btn,.overlay-card') ) return;
            this.ensure_audio();
            if( event.cancelable ) event.preventDefault();
            if( event.pointerId !== undefined ) this.jump_pointers.add(event.pointerId);
            this.on_action_press();
        },
        on_stage_touchstart(event) {
            if( this.game_state !== 'playing' || !this.G ) return;
            let target = event && event.target;
            // 右上角控制按钮与俯冲按钮与遮罩卡片不拦截默认行为 否则 iOS Safari 会取消后续点击导致按钮无响应
            if( target && target.closest && target.closest('.dive-btn,.snow-icon-btn,.overlay-card') ) return;
            // 游玩时拦截触摸默认行为 阻止 iOS 长按后空翻期间触发文本选择放大镜与系统菜单
            if( event && event.cancelable ) event.preventDefault();
            this.ensure_audio();
        },
        on_global_pointer_up(event) {
            let id = event && event.pointerId;
            if( id !== undefined && this.dive_pointers.has(id) ) {
                this.dive_pointers.delete(id);
                if( !this.dive_pointers.size && !this.key_dive ) this.dive_up();
            }
            if( id !== undefined && this.jump_pointers.has(id) ) {
                this.jump_pointers.delete(id);
                if( !this.jump_pointers.size && !this.key_jump ) this.release_flip();
            }
        },
        on_dive_pointerdown(event) {
            if( this.game_state !== 'playing' || !this.G || this.G.crashed ) return;
            if( event && event.pointerId !== undefined ) this.dive_pointers.add(event.pointerId);
            this.dive_down(event);
        },
        on_dive_pointer_release(event) {
            let id = event && event.pointerId;
            if( id !== undefined ) this.dive_pointers.delete(id);
            if( !this.dive_pointers.size && !this.key_dive ) this.dive_up();
        },
        dive_down(event) {
            if( this.game_state !== 'playing' || !this.G || this.G.crashed ) return;
            this.ensure_audio();
            if( event && event.currentTarget && event.currentTarget.setPointerCapture && event.pointerId !== undefined ) {
                try { event.currentTarget.setPointerCapture(event.pointerId); } catch (error) { /* 忽略捕获失败 */ }
            }
            let G = this.G;
            G.dive = true;
            this.hud.diving = true;
            if( !G.player.onGround ) {
                // 空中按下立即加速下落 落地更好控制
                G.player.vy = Math.max(G.player.vy + 300 * this.U, 260 * this.U);
            }
            this.sfx('dive');
        },
        dive_up() {
            if( !this.G ) return;
            this.G.dive = false;
            this.hud.diving = false;
        },
        on_action_press() {
            let G = this.G;
            if( !G || G.crashed ) return;
            let p = G.player;
            if( p.onGround && !this.ramp_riding_at(G.worldX) ) {
                // 踩在木质跳板滑行时不主动起跳 继续顺势滑到板头腾空 按住按键仅记录后空翻意图
                this.jump();
            }
            p.flipHolding = true;
            p.flipHoldTime = 0;
            p.recovering = false;
            if( !p.flipHeld ) {
                G.flipAngle = 0;
                G.flipCounted = 0;
                G.flipBaseRot = p.rot;
            }
        },
        jump() {
            let G = this.G;
            let p = G.player;
            // 主动起跳即离开木板 不再处于滑板状态 空中落回板面时由着地物理重新接板
            for( let i = 0; i < G.ramps.length; i ++ ) G.ramps[i].riding = false;
            p.onGround = false;
            p.airTime = 0;
            p.flipHeld = false;
            p.flipHolding = false;
            p.flipHoldTime = 0;
            p.recovering = false;
            // 起跳初速按 U 线性缩放 与重力 1400U 配合后滞空时间与相对跳跃高度跨设备一致
            p.vy = -620 * this.U;
            G.flipAngle = 0;
            G.flipCounted = 0;
            G.flipBaseRot = p.rot;
            this.sfx('jump');
            for( let i = 0; i < 6; i ++ ) {
                this.add_particle(this.playerScreenX + this.rand(-12, 16) * this.U, p.y + this.rand(-4, 4) * this.U, this.rand(-120, 40), this.rand(-90, -10), this.rand(0.28, 0.55), this.rand(1.4, 3.2), 'rgba(242,252,255,.88)', 260);
            }
        },
        release_flip() {
            let G = this.G;
            if( !G || !G.player ) return;
            let p = G.player;
            if( p.flipHeld && !p.onGround ) {
                p.recovering = true;
            }
            p.flipHolding = false;
            p.flipHeld = false;
        },

        /* ================= 粒子与飘字 ================= */
        particles_enabled() {
            return is_game_effect_enabled(this.game_id || 'snow_slope_adventure', 'particles');
        },
        floaters_enabled() {
            return is_game_effect_enabled(this.game_id || 'snow_slope_adventure', 'floaters');
        },
        add_particle(x, y, vx, vy, life, size, color, gravity) {
            if( !this.G || !this.particles_enabled() ) return;
            if( this.G.particles.length > 160 ) this.G.particles.shift();
            this.G.particles.push({ x: x, y: y, vx: vx, vy: vy, life: life, maxLife: life, size: size, color: color, g: gravity || 0 });
        },
        add_floater(text, color, x, y) {
            if( !this.G || !this.floaters_enabled() ) return;
            if( this.G.floaters.length >= MAX_FLOATERS ) this.G.floaters.shift();
            this.G.floaters.push({ text: text, color: color || '#eafaff', x: x, y: y, life: 1.05, maxLife: 1.05 });
        },

        /* ================= 生成与更新 ================= */
        /**
         * @Description 计算分阶段要素在指定距离的概率(起点为满概率一半 随距离线性升到满概率)
         */
        stage_chance(distance, start, end, max_chance) {
            if( distance <= start ) return 0;
            let ratio = this.clamp((distance - start) / (end - start), 0, 1);
            return max_chance * (0.5 + 0.5 * ratio);
        },
        spawn_wave(x) {
            let G = this.G;
            let early = G.distance < 120;
            let roll = Math.random();
            let type = 'obstacle';
            if( early ) {
                if( roll < 0.14 ) type = 'ramp';
            } else {
                if( roll < 0.12 ) {
                    type = 'ramp';
                } else {
                    let chance_cursor = 0.12;
                    for( let i = 0; i < MONSTER_STAGE_LIST.length; i ++ ) {
                        let stage = MONSTER_STAGE_LIST[i];
                        let chance = this.stage_chance(G.distance, stage.start, stage.end, stage.max_chance);
                        if( roll >= chance_cursor && roll < chance_cursor + chance ) {
                            type = stage.type;
                            break;
                        }
                        chance_cursor += chance;
                    }
                }
            }
            if( type === 'ramp' ) {
                return this.spawn_ramp(x);
            }
            if( type === 'bird' ) {
                G.monsters.push({ type: 'bird', x: x + 120 * this.U, speed: this.rand(52, 68) * this.U, flap: this.rand(0, 6), hit: false, passed: false });
                return 60 * this.U;
            }
            if( type === 'snowball' ) {
                G.monsters.push({ type: 'snowball', x: x + 220 * this.U, radius: 15 * this.U, speed: 85 * this.U, spin: 0, seed: this.rand(0, 6) });
                return 70 * this.U;
            }
            if( type === 'wolf' ) {
                G.monsters.push({ type: 'wolf', x: x + 180 * this.U, speed: this.rand(85, 105) * this.U, run: this.rand(0, 6), hit: false });
                return 85 * this.U;
            }
            let kind = Math.random() < 0.72 ? 'tree' : 'rock';
            let scale = kind === 'tree' ? this.rand(0.88, 1.16) : this.rand(0.82, 1.18);
            if( kind === 'tree' ) {
                // 生成前按预测速度加俯冲余量校验该位置能否跳过 陡上坡高速段不可越过的树改为岩石
                let expectedSpeed = this.predict_speed_at(x) * 1.35;
                if( !this.can_clear_obstacle_at(x, 'tree', scale, expectedSpeed) ) {
                    kind = 'rock';
                    scale = this.rand(0.82, 1.18);
                }
            }
            let obstacle = { type: kind, x: x, scale: scale, seed: this.rand(0, Math.PI * 2) };
            this.update_obstacle_hitbox(obstacle);
            G.obstacles.push(obstacle);
            let coin_roll = Math.random();
            if( coin_roll < 0.46 ) {
                let n = 3 + Math.floor(Math.random() * 3);
                for( let i = 0; i < n; i ++ ) {
                    let cx = x + (i - (n - 1) / 2) * 31 * this.U;
                    let yOff = 42 * this.U + Math.sin((i + 0.5) / n * Math.PI) * 80 * this.U;
                    G.coinList.push({ x: cx, ground_y: this.terrain_y(cx), yOffset: yOff, phase: i * 0.8 + x * 0.01, collected: false });
                }
            } else if( coin_roll < 0.86 ) {
                let m = 3 + Math.floor(Math.random() * 2);
                let startX = x + (Math.random() < 0.5 ? -1 : 1) * this.rand(110, 190) * this.U;
                if( Math.random() < 0.5 ) startX = x + this.rand(120, 220) * this.U;
                for( let j = 0; j < m; j ++ ) {
                    let cx = startX + j * 34 * this.U;
                    G.coinList.push({ x: cx, ground_y: this.terrain_y(cx), yOffset: 34 * this.U, phase: j * 0.55, collected: false });
                }
            }
            return 0;
        },
        /**
         * @Description 生成木质跳板并沿实际起跳抛物线排布 5 枚金币
         */
        spawn_ramp(x) {
            let G = this.G;
            let U = this.U;
            let width = 92 * U;
            let lip_x = x + width * 0.85;
            let lip_y = this.terrain_y(lip_x) - 39 * U;
            let ramp = { x: x, width: width, used: false, riding: false };
            this.update_ramp_cache(ramp);
            G.ramps.push(ramp);
            // 记录板头后的落地区安全距离 后续障碍与怪物生成起点跳过该区域 避免腾空后必撞
            let future_base_speed = (300 + Math.min(250, (G.time + 5) * 4.6)) * U;
            let safe_until = lip_x + Math.max(1300 * U, future_base_speed * 3.2);
            if( (G.clear_hazard_until_x || 0) < safe_until ) {
                G.clear_hazard_until_x = safe_until;
            }
            // 按板头起飞速度 -700U 与重力 1400U 拟合 t=0.14~0.50s 的抛物线轨迹 金币对准人物身体中心
            let normalBase = (300 + Math.min(250, G.time * 4.6)) * U;
            let terraFactor = this.clamp(1 + this.terrain_slope(lip_x) * 0.62, 0.78, 1.22);
            let flight_speed = normalBase * (0.58 * terraFactor + 0.42);
            let t_points = [0.14, 0.23, 0.32, 0.41, 0.50];
            for( let i = 0; i < t_points.length; i ++ ) {
                let ft = t_points[i];
                let cx = lip_x + flight_speed * ft;
                let cy = lip_y - 700 * U * (ft - ft * ft) - 24 * U;
                let ground_y = this.terrain_y(cx);
                let yOff = Math.max(24 * U, ground_y - cy);
                G.coinList.push({ x: cx, ground_y: ground_y, yOffset: yOff, phase: i * 0.8 + x * 0.01, collected: false, from_ramp: true });
            }
            return width * 0.5;
        },
        ensure_spawns() {
            let G = this.G;
            let ahead = G.scrollX + this.W + 340 * this.U;
            let guard = 0;
            while( G.nextObstacleX < ahead && guard < 8 ) {
                guard ++;
                // 跳板后落地区留空 后续波次起点直接跳到安全区之后
                if( G.clear_hazard_until_x && G.nextObstacleX < G.clear_hazard_until_x ) {
                    G.nextObstacleX = G.clear_hazard_until_x;
                    if( G.nextObstacleX >= ahead ) break;
                }
                let extra = this.spawn_wave(G.nextObstacleX) || 0;
                let gapBase = Math.max(340 * this.U, G.speed * 0.98);
                let gapJitter = this.rand(160, 340) * this.U;
                let difficultyPull = Math.min(60 * this.U, G.distance * 0.016);
                G.nextObstacleX += Math.max(320 * this.U, gapBase + gapJitter - difficultyPull) + extra;
            }
            let item_ahead = G.scrollX + this.W + 260 * this.U;
            let item_guard = 0;
            while( G.nextItemX < item_ahead && item_guard < 4 ) {
                item_guard ++;
                // 拾取物生成位置避让：障碍 ±55U、跳台 ±80U、怪物 ±160U；冲突则后移 80U 最多重试 10 次
                let candidate = G.nextItemX;
                let tries = 0;
                while( tries < 10 && this.item_position_blocked(candidate) ) {
                    candidate += 80 * this.U;
                    tries ++;
                }
                if( candidate >= item_ahead ) {
                    // 当前帧前方仍被占用 留到下一帧空档进入视野后再判断
                    G.nextItemX = candidate;
                    break;
                }
                let pick = this.pick_item_type();
                G.items.push({ type: pick, x: candidate, ground_y: this.terrain_y(candidate), yOffset: 42 * this.U, phase: this.rand(0, 6), taken: false });
                G.nextItemX = candidate + this.rand(8000, 12000) * this.U;
            }
        },
        /**
         * @Description 按距离选择道具类型(护盾到达解锁距离前只出磁铁 解锁后磁铁与护盾随机)
         */
        pick_item_type() {
            let G = this.G;
            if( !G || G.distance < SHIELD_UNLOCK_DISTANCE ) return 'magnet';
            return Math.random() < 0.5 ? 'magnet' : 'shield';
        },
        /**
         * @Description 判断道具候选位置是否被障碍/跳台/怪物占用
         */
        item_position_blocked(wx) {
            let G = this.G;
            if( !G ) return true;
            for( let i = 0; i < G.obstacles.length; i ++ ) {
                if( Math.abs(G.obstacles[i].x - wx) < 55 * this.U ) return true;
            }
            for( let i = 0; i < G.ramps.length; i ++ ) {
                let r = G.ramps[i];
                if( wx >= r.x - 80 * this.U && wx <= r.x + r.width + 80 * this.U ) return true;
            }
            for( let i = 0; i < G.monsters.length; i ++ ) {
                if( Math.abs(G.monsters[i].x - wx) < 160 * this.U ) return true;
            }
            return false;
        },
        /**
         * @Description 查询当前位置是否踩在未触发的跳台雪包上
         */
        ramp_at(wx) {
            let G = this.G;
            if( !G ) return null;
            for( let i = 0; i < G.ramps.length; i ++ ) {
                let r = G.ramps[i];
                if( !r.used && wx >= r.x && wx <= r.x + r.width ) return r;
            }
            return null;
        },
        /**
         * @Description 查询当前位置是否正处于某块木板的滑行状态
         */
        ramp_riding_at(wx) {
            let G = this.G;
            if( !G ) return null;
            for( let i = 0; i < G.ramps.length; i ++ ) {
                let r = G.ramps[i];
                if( r.riding && !r.used && wx >= r.x && wx <= r.x + r.width ) return r;
            }
            return null;
        },
        /**
         * @Description 缓存木质跳板板面起止点与坡度与支架地形高度 供滑行/落板/绘制复用
         * @Hint 跳台生成与resize时调用 运行中不再每帧创建临时几何对象或反复计算地形高度
         */
        update_ramp_cache(r) {
            if( !r ) return;
            let x0 = r.x;
            let x1 = r.x + r.width * 0.85;
            let y0 = this.terrain_y(x0);
            let y1 = this.terrain_y(x1) - 39 * this.U;
            let slope = (y1 - y0) / (x1 - x0);
            r.cache_x0 = x0;
            r.cache_x1 = x1;
            r.cache_y0 = y0;
            r.cache_y1 = y1;
            r.cache_slope = slope;
            r.cache_tilt = this.ground_tilt(slope);
            r.cache_mid_x = (x0 + x1) / 2;
            r.cache_mid_ground = this.terrain_y(r.cache_mid_x);
            let px0 = x0 + (x1 - x0) * 0.32;
            let px1 = x0 + (x1 - x0) * 0.68;
            r.cache_support0_x = px0;
            r.cache_support1_x = px1;
            r.cache_support0_y = this.terrain_y(px0);
            r.cache_support1_y = this.terrain_y(px1);
        },
        /**
         * @Description 画布尺寸或地形参数变化时刷新场景静态缓存(障碍碰撞盒与地面高度/跳台几何/金币与道具地面高度)
         */
        refresh_scene_caches() {
            if( !this.G ) return;
            let G = this.G;
            if( G.obstacles ) {
                for( let i = 0; i < G.obstacles.length; i ++ ) this.update_obstacle_hitbox(G.obstacles[i]);
            }
            if( G.ramps ) {
                for( let i = 0; i < G.ramps.length; i ++ ) this.update_ramp_cache(G.ramps[i]);
            }
            if( G.coinList ) {
                for( let i = 0; i < G.coinList.length; i ++ ) {
                    let coin = G.coinList[i];
                    if( !coin.collected && !coin.flying ) coin.ground_y = this.terrain_y(coin.x);
                }
            }
            if( G.items ) {
                for( let i = 0; i < G.items.length; i ++ ) {
                    let it = G.items[i];
                    if( !it.taken ) it.ground_y = this.terrain_y(it.x);
                }
            }
        },
        /**
         * @Description 消耗护盾抵挡一次致命效果并给予短暂无敌与破碎反馈
         */
        consume_shield() {
            let G = this.G;
            if( !G ) return;
            G.shield = false;
            G.shieldTimer = 0;
            G.invulnTimer = 1.4;
            this.sfx('shield_break');
            for( let i = 0; i < 12; i ++ ) {
                this.add_particle(this.playerScreenX + this.rand(-18, 18), G.player.y - 24 * this.U + this.rand(-18, 18), this.rand(-160, 160), this.rand(-180, 60), this.rand(0.3, 0.55), this.rand(1.5, 3), 'rgba(134,221,255,.95)', 220);
            }
            this.update_hud(true);
        },
        /**
         * @Description 处理撞障碍等受击 护盾可抵挡一次且带短无敌
         */
        hit_hazard(reason) {
            let G = this.G;
            if( !G || G.crashed ) return;
            if( G.invulnTimer > 0 ) return;
            if( G.shield ) {
                this.consume_shield();
                return;
            }
            this.crash(reason);
        },
        /**
         * @Description 收取一枚金币并播放得分反馈
         * @Hint 磁铁批量收取时只累加计数 由flush_magnet_coin_feedback按帧合并音效飘字粒子与HUD刷新
         */
        collect_coin(coin, sx, sy, batch) {
            let G = this.G;
            if( !G || !coin || coin.collected ) return;
            coin.collected = true;
            G.coins ++;
            G.score += 10;
            if( batch ) {
                G.magnet_coin_pending = (G.magnet_coin_pending || 0) + 1;
                G.magnet_coin_pending_score = (G.magnet_coin_pending_score || 0) + 10;
                return;
            }
            this.add_floater('+10', '#ffd166', sx + 18 * this.U, sy - 12 * this.U);
            this.play_coin_sfx();
            this.update_hud(true);
            for( let j = 0; j < 6; j ++ ) {
                this.add_particle(sx + this.rand(-8, 8), sy + this.rand(-6, 6), this.rand(-110, 110), this.rand(-120, 50), this.rand(0.3, 0.55), this.rand(1.4, 3), 'rgba(255,222,128,.92)', 80);
            }
        },
        /**
         * @Description 播放金币音效并按最小间隔节流 避免磁铁同帧收取大量金币时音频节点堆积
         */
        play_coin_sfx() {
            let G = this.G;
            if( !G || G.coin_sfx_timer > 0 ) return;
            G.coin_sfx_timer = COIN_SFX_MIN_INTERVAL;
            this.sfx('coin');
        },
        /**
         * @Description 合并结算磁铁批量收取的金币反馈 所有金币合并为一个飘字与少量粒子
         */
        flush_magnet_coin_feedback() {
            let G = this.G;
            if( !G ) return;
            let count = G.magnet_coin_pending || 0;
            if( count <= 0 ) return;
            let score = G.magnet_coin_pending_score || (count * 10);
            G.magnet_coin_pending = 0;
            G.magnet_coin_pending_score = 0;
            let U = this.U;
            let p = G.player;
            this.add_floater('+' + score, '#ffd166', this.playerScreenX + 18 * U, p.y - 48 * U);
            this.play_coin_sfx();
            let particle_count = Math.min(4, Math.max(2, Math.ceil(count / 4)));
            for( let j = 0; j < particle_count; j ++ ) {
                this.add_particle(this.playerScreenX + this.rand(-10, 10) * U, p.y - 24 * U + this.rand(-8, 8) * U, this.rand(-100, 100), this.rand(-120, 40), this.rand(0.25, 0.45), this.rand(1.3, 2.6), 'rgba(255,222,128,.92)', 80);
            }
        },
        /**
         * @Description 拾取道具并应用效果
         */
        collect_item(it) {
            let G = this.G;
            if( !G || !it || it.taken ) return;
            it.taken = true;
            let cy = this.terrain_y(it.x) - it.yOffset;
            let sx = it.x - G.scrollX;
            if( it.type === 'magnet' ) {
                G.magnetTimer = MAGNET_DURATION_SECONDS;
                this.sfx('pickup');
            } else if( it.type === 'shield' ) {
                G.shield = true;
                G.shieldTimer = SHIELD_DURATION_SECONDS;
                this.sfx('shield');
            }
            let color = it.type === 'magnet' ? 'rgba(134,221,255,.95)' : 'rgba(79,224,196,.95)';
            for( let i = 0; i < 10; i ++ ) {
                this.add_particle(sx + this.rand(-8, 8), cy + this.rand(-8, 8), this.rand(-120, 120), this.rand(-150, 30), this.rand(0.25, 0.5), this.rand(1.4, 3), color, 160);
            }
            this.update_hud(true);
        },
        crash(reason) {
            let G = this.G;
            if( !G || G.crashed ) return;
            // 护盾相当于免疫一次死亡 任意致命判定(碰撞/怪物/雪球/落地未站稳/雪崩)都优先消耗护盾
            if( G.shield ) {
                this.consume_shield();
                return;
            }
            G.crashed = true;
            G.crashReason = reason || '';
            G.crashTimer = 0.72;
            G.dive = false;
            G.player.flipHeld = false;
            G.player.flipHolding = false;
            G.player.recovering = false;
            G.player.vy = -240 * this.U;
            G.speed *= 0.55;
            this.hud.diving = false;
            this.sfx('crash');
            for( let i = 0; i < 14; i ++ ) {
                this.add_particle(this.playerScreenX + this.rand(-16, 16), G.player.y - this.rand(0, 32) * this.U, this.rand(-180, 180), this.rand(-220, 40), this.rand(0.45, 0.95), this.rand(2, 5), 'rgba(240,251,255,.9)', 420);
            }
        },
        update(dt) {
            if( !this.G ) return;
            let G = this.G;
            let p = G.player;
            this.global_time += dt;
            let particles_on = this.particles_enabled();
            let floaters_on = this.floaters_enabled();
            if( !particles_on ) {
                G.shake = 0;
            }
            // 背景雪花持续飘落 由游戏独立设置粒子子项控制
            if( particles_on ) {
                for( let i = 0; i < this.snowflakes.length; i ++ ) {
                    let fl = this.snowflakes[i];
                    fl.drift += dt * (0.7 + fl.depth);
                    fl.x += (fl.vx * fl.depth - G.speed * 0.055 * fl.depth) * dt;
                    fl.y += fl.vy * fl.depth * dt;
                    if( fl.x < -12 ) fl.x = this.W + 12;
                    if( fl.y > this.H + 12 ) { fl.y = -12; fl.x = Math.random() * this.W; }
                }
            }
            if( this.game_state !== 'playing' ) return;
            G.time += dt;
            if( G.invulnTimer > 0 ) G.invulnTimer = Math.max(0, G.invulnTimer - dt);
            if( G.magnetTimer > 0 ) G.magnetTimer = Math.max(0, G.magnetTimer - dt);
            if( G.coin_sfx_timer > 0 ) G.coin_sfx_timer = Math.max(0, G.coin_sfx_timer - dt);
            if( G.shield ) {
                G.shieldTimer = Math.max(0, G.shieldTimer - dt);
                if( G.shieldTimer <= 0 ) {
                    G.shield = false;
                    this.update_hud(true);
                }
            }
            if( particles_on ) {
                for( let i = G.particles.length - 1; i >= 0; i -- ) {
                    let pt = G.particles[i];
                    pt.life -= dt;
                    pt.x += pt.vx * dt;
                    pt.y += pt.vy * dt;
                    pt.vy += pt.g * dt;
                    if( pt.life <= 0 ) G.particles.splice(i, 1);
                }
                G.shake = Math.max(0, G.shake - dt * 32);
            }
            if( floaters_on ) {
                for( let i = G.floaters.length - 1; i >= 0; i -- ) {
                    let ft = G.floaters[i];
                    ft.life -= dt;
                    ft.y -= 24 * this.U * dt;
                    if( ft.life <= 0 ) G.floaters.splice(i, 1);
                }
            }
            if( G.crashed ) {
                G.crashTimer -= dt;
                p.rot += dt * 7.5;
                p.vy += 1500 * this.U * dt;
                p.y += p.vy * dt;
                G.gap -= 260 * this.U * dt;
                G.scrollX += G.speed * dt * 0.45;
                G.worldX = G.scrollX + this.playerScreenX;
                // 摔倒翻滚限制在雪面之上 碰到雪地衰减弹起 避免角色穿过雪地继续下坠
                let crashGround = this.terrain_y(G.worldX);
                if( p.y >= crashGround ) {
                    p.y = crashGround;
                    if( p.vy > 0 ) {
                        p.vy = p.vy > 70 * this.U ? -p.vy * 0.32 : 0;
                    }
                }
                if( G.crashTimer <= 0 ) {
                    this.finish_game();
                }
                this.update_hud();
                return;
            }
            // 速度与难度
            let normalBase = (300 + Math.min(250, G.time * 4.6)) * this.U;
            let slope = this.terrain_slope(G.worldX);
            let terrainFactor = this.clamp(1 + slope * 0.62, 0.78, 1.22);
            let targetSpeed;
            if( p.onGround ) {
                targetSpeed = normalBase * terrainFactor * (G.dive ? 1.5 : 1);
            } else {
                targetSpeed = normalBase * (G.dive ? 1.18 : 1);
            }
            G.speed += (targetSpeed - G.speed) * Math.min(1, dt * 4.2);
            let prev_world_x = G.worldX;
            let was_ground = p.onGround;
            G.scrollX += G.speed * dt;
            G.worldX = G.scrollX + this.playerScreenX;
            G.distance += G.speed * dt / (12 * this.U);
            G.score += G.speed * dt / (12 * this.U);
            this.ensure_spawns();
            // 雪崩距离
            let avalancheSpeed = normalBase * 0.94;
            G.gap += (G.speed - avalancheSpeed) * dt;
            G.maxGap = this.playerScreenX + 120 * this.U;
            if( G.gap > G.maxGap ) G.gap = G.maxGap;
            if( G.gap <= 26 * this.U ) {
                this.crash('雪崩');
                if( G.crashed ) return;
                // 护盾抵挡雪崩后拉开一段距离 避免连续触发致命判定
                G.gap = this.playerScreenX + 58 * this.U;
                return;
            }
            let warn = G.gap < 126 * this.U;
            if( warn ) {
                G.warnTimer -= dt;
                if( G.warnTimer <= 0 ) { this.sfx('warn'); G.warnTimer = 0.95; }
            } else {
                G.warnTimer = 0;
            }
            if( p.onGround ) {
                let ramp = this.ramp_at(G.worldX);
                let riding_ramp = null;
                if( ramp ) {
                    if( ramp.riding ) {
                        riding_ramp = ramp;
                    } else if( was_ground && prev_world_x < ramp.x && G.worldX >= ramp.x ) {
                        // 仅当从木板起点正常滑上时才进入板面滑行 避免空中落到木板附近被吸附弹起
                        ramp.riding = true;
                        riding_ramp = ramp;
                    }
                }
                if( riding_ramp ) {
                    // 顺势滑上木质跳板：沿板面自然升高并跟随板头仰角，到翘起端自动腾空飞出(无需额外起跳)
                    let ramp_lip_x = riding_ramp.cache_x1;
                    let ride_u = this.clamp((G.worldX - riding_ramp.cache_x0) / (riding_ramp.cache_x1 - riding_ramp.cache_x0), 0, 1);
                    let ride_y = riding_ramp.cache_y0 + (riding_ramp.cache_y1 - riding_ramp.cache_y0) * ride_u;
                    let ride_tilt = riding_ramp.cache_tilt;
                    p.x = G.worldX;
                    p.y = ride_y;
                    p.rot += this.norm_angle(ride_tilt - p.rot) * Math.min(1, dt * 14);
                    p.vy = 0;
                    G.dustTimer -= dt;
                    if( G.dustTimer <= 0 ) {
                        G.dustTimer = 0.045;
                        this.add_particle(this.playerScreenX - 8 * this.U + this.rand(-6, 6), p.y + 2 * this.U + this.rand(-2, 2), this.rand(-160, -30), this.rand(-60, -6), this.rand(0.22, 0.4), this.rand(1.2, 2.6), 'rgba(236,250,255,.8)', 150);
                    }
                    if( G.worldX >= ramp_lip_x ) {
                        let keep_flip_hold = p.flipHolding || this.key_jump || this.jump_pointers.size > 0;
                        riding_ramp.used = true;
                        riding_ramp.riding = false;
                        p.onGround = false;
                        p.airTime = 0;
                        p.vy = -700 * this.U;
                        p.rot = ride_tilt;
                        p.flipHeld = false;
                        p.flipHolding = keep_flip_hold;
                        p.flipHoldTime = 0;
                        p.recovering = false;
                        G.flipAngle = 0;
                        G.flipCounted = 0;
                        G.flipBaseRot = p.rot;
                        this.sfx('jump');
                        for( let i = 0; i < 10; i ++ ) {
                            this.add_particle(this.playerScreenX + this.rand(-12, 16) * this.U, p.y + this.rand(-4, 4) * this.U, this.rand(-150, 60), this.rand(-150, -30), this.rand(0.3, 0.6), this.rand(1.4, 3.2), 'rgba(242,252,255,.9)', 260);
                        }
                    }
                } else {
                    p.x = G.worldX;
                    p.y = this.terrain_y(G.worldX);
                    let targetRot = this.ground_tilt(slope);
                    p.rot += this.norm_angle(targetRot - p.rot) * Math.min(1, dt * 10);
                    p.vy = 0;
                    G.dustTimer -= dt;
                    if( G.dustTimer <= 0 ) {
                        G.dustTimer = 0.045;
                        let dust_color = 'rgba(236,250,255,.8)';
                        this.add_particle(this.playerScreenX - 8 * this.U + this.rand(-6, 6), p.y - 1 + this.rand(-3, 3), this.rand(-170, -35), this.rand(-75, -8), this.rand(0.22, 0.42), this.rand(1.2, 2.8), dust_color, 150);
                    }
                }
            } else {
                let prev_y = p.y;
                p.airTime += dt;
                p.vy += (G.dive ? 2350 : 1400) * this.U * dt;
                p.x = G.worldX;
                p.y += p.vy * dt;
                // 按住起跳后延时极短阈值再开始翻滚 轻点正常起跳不会误翻；松开立即停止翻滚不自动补满整周
                if( p.flipHolding && !p.flipHeld ) {
                    p.flipHoldTime += dt;
                    if( p.flipHoldTime >= FLIP_HOLD_THRESHOLD_SECONDS ) {
                        p.flipHeld = true;
                        p.recovering = false;
                        G.flipAngle = 0;
                        G.flipCounted = 0;
                        G.flipBaseRot = p.rot;
                        this.sfx('flip');
                    }
                }
                if( p.flipHeld ) {
                    let flipStep = FLIP_ROTATE_SPEED * dt;
                    p.rot -= flipStep;
                    G.flipAngle += flipStep;
                    // 提前10%计入一周 视觉接近回正即可获得后空翻加分
                    let reached = Math.floor((G.flipAngle + Math.PI * 2 * FLIP_COUNT_LEAD_RATIO) / (Math.PI * 2));
                    while( G.flipCounted < reached ) {
                        G.flipCounted ++;
                        G.flips ++;
                        G.score += 100;
                        this.add_floater('+100', '#ffd166', this.playerScreenX, p.y - 46 * this.U);
                        this.sfx('flip');
                        this.update_hud(true);
                    }
                } else if( p.recovering ) {
                    // 松开停止翻滚后按固定角速度平滑回正到起跳前角度 用norm_angle取最短角差避免转满整圈后反向再前空翻一圈
                    let rot_diff = this.norm_angle(G.flipBaseRot - p.rot);
                    let step = FLIP_RECOVER_SPEED * dt;
                    if( Math.abs(rot_diff) <= step ) {
                        p.rot = G.flipBaseRot;
                        p.recovering = false;
                    } else {
                        p.rot += Math.sign(rot_diff) * step;
                    }
                } else {
                    // 跳板顺势腾空后让仰角自然回正 同时保留正常起跳手感
                    let level_target = this.ground_tilt(this.terrain_slope(G.worldX));
                    let level_diff = this.norm_angle(level_target - p.rot);
                    if( Math.abs(level_diff) > 0.03 ) p.rot += level_diff * Math.min(1, dt * 2.4);
                }
                // 从上方落到木板表面时按板面着地并继续沿板滑行 不会瞬间弹起
                let landed_board = false;
                let board_ramp = this.ramp_at(G.worldX);
                if( board_ramp && p.vy >= 0 ) {
                    if( G.worldX >= board_ramp.cache_x0 && G.worldX <= board_ramp.cache_x1 ) {
                        let board_u = this.clamp((G.worldX - board_ramp.cache_x0) / (board_ramp.cache_x1 - board_ramp.cache_x0), 0, 1);
                        let surf_y = board_ramp.cache_y0 + (board_ramp.cache_y1 - board_ramp.cache_y0) * board_u;
                        let surf_tilt = board_ramp.cache_tilt;
                        if( prev_y <= surf_y + 2 * this.U && p.y >= surf_y ) {
                            p.y = surf_y;
                            // 回正状态不再免检 按当前真实姿态角与坡面差值判定 通过后保留当前角度由骑板分支平滑贴合板面
                            let diff = this.norm_angle(p.rot - surf_tilt);
                            if( Math.abs(diff) > LANDING_ANGLE_TOLERANCE + 1e-6 ) {
                                this.crash('落地未站稳');
                                if( G.crashed ) return;
                            }
                            board_ramp.riding = true;
                            p.onGround = true;
                            p.vy = 0;
                            p.flipHolding = false;
                            p.flipHeld = false;
                            p.flipHoldTime = 0;
                            p.recovering = false;
                            landed_board = true;
                            for( let i = 0; i < 9; i ++ ) {
                                this.add_particle(this.playerScreenX + this.rand(-16, 12), p.y + this.rand(-3, 2), this.rand(-190, 70), this.rand(-130, -25), this.rand(0.25, 0.5), this.rand(1.5, 3.6), 'rgba(245,252,255,.9)', 260);
                            }
                        }
                    }
                }
                if( !landed_board ) {
                    let ground = this.terrain_y(G.worldX);
                    if( p.y >= ground && p.vy > 0 ) {
                        let landTilt = this.ground_tilt(this.terrain_slope(G.worldX));
                        p.y = ground;
                        // 回正状态不再免检 按真实姿态角判定 超出容差时无护盾直接失败 有护盾消耗一次后继续滑行
                        let diff = this.norm_angle(p.rot - landTilt);
                        if( Math.abs(diff) > LANDING_ANGLE_TOLERANCE + 1e-6 ) {
                            this.crash('落地未站稳');
                            if( G.crashed ) return;
                        }
                        p.onGround = true;
                        p.vy = 0;
                        p.flipHolding = false;
                        p.flipHeld = false;
                        p.flipHoldTime = 0;
                        p.recovering = false;
                        for( let i = 0; i < 9; i ++ ) {
                            this.add_particle(this.playerScreenX + this.rand(-16, 12), p.y + this.rand(-3, 2), this.rand(-190, 70), this.rand(-130, -25), this.rand(0.25, 0.5), this.rand(1.5, 3.6), 'rgba(245,252,255,.9)', 260);
                        }
                    }
                }
            }
            // 障碍物碰撞
            let playerTop = p.y - (G.dive && p.onGround ? 26 : 44) * this.U;
            let playerHalfW = 10 * this.U;
            for( let i = 0; i < G.obstacles.length; i ++ ) {
                let ob = G.obstacles[i];
                if( G.invulnTimer <= 0 && this.obstacle_hits_player(ob, G.worldX, playerHalfW, p.y, playerTop) ) {
                    this.hit_hazard('撞到障碍');
                    if( G.crashed ) return;
                }
            }
            // 怪物更新
            for( let i = G.monsters.length - 1; i >= 0; i -- ) {
                let m = G.monsters[i];
                if( m.type === 'snowball' ) {
                    m.x -= m.speed * dt;
                    m.spin += dt * 7;
                    if( m.x < G.scrollX - 80 * this.U ) { G.monsters.splice(i, 1); continue; }
                    let oy = this.terrain_y(m.x);
                    m.ground_y = oy;
                    let r = m.radius;
                    if( G.invulnTimer <= 0 && G.worldX + playerHalfW > m.x - r && G.worldX - playerHalfW < m.x + r && p.y > oy - r * 2 && playerTop < oy ) {
                        this.hit_hazard('撞到滚动雪球');
                        if( G.crashed ) return;
                    }
                } else if( m.type === 'bird' ) {
                    // 低空冰鸟沿低空路线迎面飞来 不是原地悬停
                    if( m.speed ) m.x -= m.speed * dt;
                    if( !m.passed && G.worldX >= m.x ) {
                        m.passed = true;
                        this.sfx('bird');
                    }
                    // 低空冰鸟按自身位置地形高度判定 与显示位置对齐 起跳越过(离地高度≥74U)或俯冲钻过(俯冲高度26U)均可安全通过
                    let bird_ground = this.terrain_y(m.x);
                    m.ground_y = bird_ground;
                    m.tilt = this.ground_tilt(this.terrain_slope(m.x));
                    let player_body = (p.onGround && G.dive ? 26 : 44) * this.U;
                    if( !m.hit && G.invulnTimer <= 0 && Math.abs(G.worldX - m.x) < 22 * this.U && p.y > bird_ground - 74 * this.U && p.y - player_body < bird_ground - 42 * this.U ) {
                        m.hit = true;
                        this.hit_hazard('撞到冰鸟');
                        if( G.crashed ) return;
                    }
                    if( m.x < G.scrollX - 80 * this.U ) { G.monsters.splice(i, 1); continue; }
                } else if( m.type === 'wolf' ) {
                    // 冰原雪狼沿雪坡迎面奔跑 边跑边起伏 跳过即可躲避
                    if( m.speed ) m.x -= m.speed * dt;
                    m.run = (m.run || 0) + dt * 10;
                    if( m.x < G.scrollX - 120 * this.U ) { G.monsters.splice(i, 1); continue; }
                    let oy = this.terrain_y(m.x);
                    m.ground_y = oy;
                    let wolf_h = 30 * this.U;
                    let wolf_hw = 24 * this.U;
                    let wolf_tilt = this.ground_tilt(this.terrain_slope(m.x));
                    m.tilt = wolf_tilt;
                    if( !m.hit && G.invulnTimer <= 0 && this.rotated_rect_hits_box(m.x, oy, wolf_hw, wolf_h, wolf_tilt, G.worldX, playerHalfW, p.y, playerTop) ) {
                        m.hit = true;
                        this.sfx('wolf');
                        this.hit_hazard('被雪狼扑倒');
                        if( G.crashed ) return;
                    }
                }
            }
            // 金币收集 磁铁吸金币动画：先飞向角色再收取
            let magnet_target_x = this.playerScreenX;
            let magnet_target_y = p.y - 24 * this.U;
            let flying_coin_count = 0;
            for( let i = 0; i < G.coinList.length; i ++ ) {
                let coin = G.coinList[i];
                if( coin.collected || !coin.flying ) continue;
                flying_coin_count ++;
                coin.flyT = (coin.flyT || 0) + dt;
                if( coin.trail ) {
                    for( let k = 0; k < coin.trail.length; k ++ ) {
                        if( coin.trail[k].life > 0 ) coin.trail[k].life = Math.max(0, coin.trail[k].life - dt);
                    }
                }
                if( coin.flyT < coin.flyDelay ) continue;
                let bp = Math.min(1, Math.max(0, (coin.flyT - coin.flyDelay) / coin.flyDur));
                // 先缓后急 贝塞尔弧线汇聚吸入 控制点在起点与目标中点上方
                let ep = bp * bp * (3 - 2 * bp);
                ep = ep * 0.45 + bp * bp * bp * 0.55;
                let omt = 1 - ep;
                let p0x = coin.fx0;
                let p0y = coin.fy0;
                let p1x = (p0x + magnet_target_x) / 2 + (p0x - magnet_target_x) * 0.08;
                let p1y = Math.min(p0y, magnet_target_y) - coin.flyRaise;
                coin.fx = omt * omt * p0x + 2 * omt * ep * p1x + ep * ep * magnet_target_x;
                coin.fy = omt * omt * p0y + 2 * omt * ep * p1y + ep * ep * magnet_target_y;
                coin.spin = (coin.spin || 0) + dt * (12 + bp * 12);
                if( particles_on ) {
                    coin.trail_t = (coin.trail_t || 0) + dt;
                    if( coin.trail_t >= MAGNET_TRAIL_INTERVAL ) {
                        coin.trail_t = 0;
                        if( !coin.trail || coin.trail.length === 0 ) {
                            coin.trail = [];
                            for( let k = 0; k < MAGNET_TRAIL_POINTS; k ++ ) coin.trail.push({ x: 0, y: 0, life: 0, maxLife: 0.22 });
                        }
                        let slot = coin.trail[0];
                        for( let k = 1; k < coin.trail.length; k ++ ) {
                            if( coin.trail[k].life < slot.life ) slot = coin.trail[k];
                        }
                        slot.x = coin.fx;
                        slot.y = coin.fy;
                        slot.life = 0.22;
                        slot.maxLife = 0.22;
                    }
                }
                if( bp >= 1 ) {
                    this.collect_coin(coin, magnet_target_x, magnet_target_y, true);
                }
            }
            for( let i = 0; i < G.coinList.length; i ++ ) {
                let coin = G.coinList[i];
                if( coin.collected || coin.flying ) continue;
                let gy = coin.ground_y !== undefined ? coin.ground_y : this.terrain_y(coin.x);
                let cy = gy - coin.yOffset;
                let dx = coin.x - G.worldX;
                let dy = cy - magnet_target_y;
                if( G.magnetTimer > 0 ) {
                    if( flying_coin_count < MAX_MAGNET_FLYING_COINS && dx > -60 * this.U && dx < 190 * this.U && Math.abs(dy) < 170 * this.U ) {
                        coin.flying = true;
                        coin.fx = coin.x - G.scrollX;
                        coin.fy = cy;
                        coin.fx0 = coin.fx;
                        coin.fy0 = coin.fy;
                        coin.flyT = 0;
                        coin.trail = null;
                        coin.trail_t = 0;
                        coin.spin = 0;
                        let seq = G.magnetPullSeq || 0;
                        G.magnetPullSeq = seq + 1;
                        coin.flyDelay = (seq % 5) * 0.045;
                        coin.flyDur = 0.62 + (seq % 3) * 0.07;
                        coin.flyRaise = (82 + (seq % 3) * 11) * this.U;
                        flying_coin_count ++;
                        continue;
                    }
                }
                // 跳板抛物线金币放宽拾取判定 避免空中速度微调导致沿木板轨迹飞行时漏吃
                let coin_hit_x = coin.from_ramp ? 28 * this.U : 20 * this.U;
                let coin_hit_y = coin.from_ramp ? 44 * this.U : 34 * this.U;
                if( Math.abs(dx) < coin_hit_x && Math.abs(dy) < coin_hit_y ) {
                    this.collect_coin(coin, this.playerScreenX, cy);
                }
            }
            // 道具拾取
            for( let i = G.items.length - 1; i >= 0; i -- ) {
                let it = G.items[i];
                let sx = it.x - G.scrollX;
                if( sx < -80 * this.U || it.taken ) { G.items.splice(i, 1); continue; }
                let item_gy = it.ground_y !== undefined ? it.ground_y : this.terrain_y(it.x);
                let iy = item_gy - it.yOffset;
                let dx = it.x - G.worldX;
                let dy = iy - (p.y - 24 * this.U);
                let reach_x = G.magnetTimer > 0 ? 96 * this.U : 26 * this.U;
                let reach_y = G.magnetTimer > 0 ? 110 * this.U : 44 * this.U;
                if( Math.abs(dx) < reach_x && Math.abs(dy) < reach_y ) {
                    this.collect_item(it);
                    G.items.splice(i, 1);
                }
            }
            if( G.magnet_coin_pending > 0 ) this.flush_magnet_coin_feedback();
            // 清理已滚出屏幕的场景对象(原地压缩数组 避免filter频繁分配新数组)
            if( G.obstacles.length > 0 && G.obstacles[0].x < G.scrollX - 160 * this.U ) {
                let cut = G.scrollX - 160 * this.U;
                let write = 0;
                for( let i = 0; i < G.obstacles.length; i ++ ) {
                    if( G.obstacles[i].x >= cut ) G.obstacles[write ++] = G.obstacles[i];
                }
                G.obstacles.length = write;
            }
            if( G.coinList.length > 0 && G.coinList[0].x < G.scrollX - 120 * this.U ) {
                let cut = G.scrollX - 120 * this.U;
                let write = 0;
                for( let i = 0; i < G.coinList.length; i ++ ) {
                    let coin = G.coinList[i];
                    if( !coin.collected && (coin.flying || coin.x >= cut) ) G.coinList[write ++] = coin;
                }
                G.coinList.length = write;
            }
            if( G.ramps.length > 0 ) {
                let cut = G.scrollX - 100 * this.U;
                let write = 0;
                for( let i = 0; i < G.ramps.length; i ++ ) {
                    if( G.ramps[i].x + G.ramps[i].width >= cut ) G.ramps[write ++] = G.ramps[i];
                }
                G.ramps.length = write;
            }
            let danger_changed = (!!this.hud.danger) !== (!!warn);
            this.hud.danger = warn;
            this.update_hud(danger_changed);
            if( danger_changed ) this.sync_danger_top();
        },
        update_hud(force) {
            if( !this.G ) return;
            // 得分与距离每帧连续变化 普通刷新限制到约10次/秒 减少移动端Vue重渲染与布局次数 金币与后空翻与危险变化走强制刷新
            if( !force && this.global_time - this.last_hud_sync_time < 0.1 ) return;
            let G = this.G;
            let next = {
                score: Math.floor(G.score),
                distance: Math.floor(G.distance),
                coins: G.coins,
                flips: G.flips,
                best: this.hud.best,
                danger: !!this.hud.danger,
                muted: this.hud.muted,
                diving: this.hud.diving,
                shield: !!G.shield,
                magnet: G.magnetTimer > 0 ? 1 : 0,
            };
            this.last_hud_sync_time = this.global_time;
            let last = this.last_hud || {};
            let stats_changed = force || next.score !== last.score || next.distance !== last.distance || next.coins !== last.coins || next.flips !== last.flips || next.best !== last.best;
            this.last_hud = next;
            if( stats_changed ) {
                this.sync_hud_text(next);
            }
            this.sync_buff_bar();
            // 仅对低频状态写响应式 hud 避免每 100ms 分数刷新触发 Vue 整树重渲染与 DOM 子节点替换
            let state_keys = ['best', 'danger', 'muted', 'diving', 'shield', 'magnet'];
            let state_changed = false;
            for( let k = 0; k < state_keys.length; k ++ ) {
                let key = state_keys[k];
                if( this.hud[key] !== next[key] ) {
                    this.hud[key] = next[key];
                    state_changed = true;
                }
            }
            if( state_changed ) {
                this.$nextTick(() => this.sync_buff_bar());
            }
        },
        /**
         * @Description 直接更新 HUD 数字文本节点的 nodeValue 避免替换子节点触发全局 DOM 观察与重排
         */
        sync_hud_text(stats) {
            this.sync_hud_ref('hud_score', String(stats.score));
            this.sync_hud_ref('hud_distance', String(stats.distance) + 'm');
            this.sync_hud_ref('hud_coins', String(stats.coins));
            this.sync_hud_ref('hud_flips', String(stats.flips));
            this.sync_hud_ref('hud_best', String(stats.best));
        },
        /**
         * @Description 直接更新单个HUD文本引用 避免每次刷新构造临时数组与对象
         */
        sync_hud_ref(key, value) {
            let el = this.$refs[key];
            if( !el ) return;
            let node = el.firstChild;
            if( !node || node.nodeType !== 3 ) {
                node = document.createTextNode('');
                el.appendChild(node);
            }
            if( node.nodeValue !== value ) node.nodeValue = value;
        },
        /**
         * @Description 更新护盾与磁铁道具剩余时间进度条(scaleX 避免触发布局重排)
         */
        /**
         * @Description 按顶部 HUD 实际高度下移危险提示条 避免多语言换行时重叠
         */
        sync_danger_top() {
            let hud = this.$refs.hud_bar;
            let danger = this.$refs.danger_bar;
            if( !hud || !danger ) return;
            let top = Math.round(hud.offsetTop + hud.offsetHeight + 12) + 'px';
            if( danger.style.top !== top ) danger.style.top = top;
        },
        sync_buff_bar() {
            let G = this.G;
            let magnet_bar = this.$refs.magnet_bar;
            if( magnet_bar ) {
                let ratio = G ? this.clamp(G.magnetTimer / MAGNET_DURATION_SECONDS, 0, 1) : 0;
                let scale = 'scaleX(' + ratio.toFixed(3) + ')';
                if( magnet_bar.style.transform !== scale ) magnet_bar.style.transform = scale;
            }
            let shield_bar = this.$refs.shield_bar;
            if( shield_bar ) {
                let ratio2 = G ? this.clamp(G.shieldTimer / SHIELD_DURATION_SECONDS, 0, 1) : 0;
                let scale2 = 'scaleX(' + ratio2.toFixed(3) + ')';
                if( shield_bar.style.transform !== scale2 ) shield_bar.style.transform = scale2;
            }
        },

        /* ================= 结算与提交 ================= */
        /**
         * @Description 将内部死亡原因文案转换为当前语言的展示文案
         */
        crash_reason_label(reason) {
            let map = {
                '雪崩': 'crash_avalanche',
                '撞到障碍': 'crash_obstacle',
                '撞到滚动雪球': 'crash_snowball',
                '撞到冰鸟': 'crash_bird',
                '被雪狼扑倒': 'crash_wolf',
                '落地未站稳': 'crash_landing',
            };
            let key = map[reason];
            if( key ) return this.$t('Workbench.entertainment.game.' + key);
            return reason || '';
        },
        async finish_game() {
            if( !this.G ) return;
            this.stop_heartbeat();
            this.dive_up();
            this.clear_input_state();
            let G = this.G;
            let distance = Math.floor(G.distance);
            let coins = G.coins;
            let flips = G.flips;
            let local_score = distance + coins * 10 + flips * 100;
            let old_best = this.hud.best;
            // 本地立即记录最佳成绩 即使服务端提交失败下次开局也能看到新纪录
            let local_best = set_local_best(this.game_id, Math.max(old_best, local_score));
            this.hud.best = Math.max(old_best, Number(local_best) || 0, local_score);
            this.result = {
                score: local_score,
                distance: distance,
                coins: coins,
                flips: flips,
                best_score: this.hud.best,
                is_new_best: local_score > old_best,
                rank: 0,
                total_players: 0,
                guest: this.player_type === 0,
                guest_login_tip: this.player_type === 0 ? this.$t('Workbench.entertainment.game.guest_merge_tip') : '',
                crash_reason: G.crashReason || '',
            };
            this.submit_state = 'submitting';
            this.submit_error = '';
            this.game_state = 'result';
            this.update_hud(true);
            if( !this.session_id || !this.session_token || this.session_invalid ) {
                this.submit_state = 'error';
                this.submit_error = this.session_invalid ? (this.start_error || this.$t('Workbench.entertainment.game.submit_fail')) : this.$t('Workbench.entertainment.game.submit_fail');
                return;
            }
            await this.do_submit(distance, coins, flips, local_score);
        },
        async do_submit(distance, coins, flips, local_score) {
            let api_result = await gameBridge.submit({
                session_id: this.session_id,
                session_token: this.session_token,
                distance: distance,
                coins: coins,
                flips: flips,
                score: local_score,
                mode: 'default',
            });
            if( !api_result.resultSuccess || !api_result.resultData ) {
                this.submit_state = 'error';
                this.submit_error = api_result.msg || this.$t('Workbench.entertainment.game.submit_fail');
                this.$upmore_message(this.submit_error, 3500, false, '20px', 10001, null, { type: 'warning' });
                return;
            }
            let data = api_result.resultData;
            let server_best = Number(data.best_score) || Number(data.score) || local_score;
            let best = set_local_best(this.game_id, Math.max(this.hud.best, server_best));
            this.hud.best = easiest_max(this.hud.best, best, server_best);
            this.update_hud(true);
            if( this.player_type === 0 ) {
                mark_guest_has_score();
            }
            this.result = {
                score: Number(data.score) || local_score,
                distance: distance,
                coins: coins,
                flips: flips,
                best_score: this.hud.best,
                is_new_best: !!data.is_new_best,
                rank: Number(data.rank) || 0,
                total_players: Number(data.total_players) || 0,
                guest: this.player_type === 0,
                guest_login_tip: this.player_type === 0 ? this.$t('Workbench.entertainment.game.guest_merge_tip') : '',
                crash_reason: this.result.crash_reason || '',
            };
            this.submit_state = 'done';
            this.update_hud(true);
            this.$emit('submitted', data);
        },
        retry_submit() {
            if( !this.G || !this.session_id ) return;
            if( this.submit_state === 'submitting' ) return;
            this.submit_state = 'submitting';
            this.submit_error = '';
            let G = this.G;
            this.do_submit(Math.floor(G.distance), G.coins, G.flips, this.result.score);
        },

        /* ================= 主循环与绘制 ================= */
        should_render_loop() {
            return !!(this.active && this.game_state === 'playing' && this.G && this.ctx);
        },
        start_loop() {
            if( !this.should_render_loop() || this.raf_id ) return;
            this.last_time = 0;
            this.raf_id = requestAnimationFrame(this.bound_loop);
        },
        stop_loop() {
            if( this.raf_id ) {
                cancelAnimationFrame(this.raf_id);
                this.raf_id = 0;
            }
            this.last_time = 0;
        },
        loop(timestamp) {
            this.raf_id = 0;
            if( !this.ctx ) return;
            let now = timestamp || 0;
            let dt = this.last_time ? Math.min(0.033, (now - this.last_time) / 1000) : 0;
            this.last_time = now;
            if( this.G ) {
                this.update(dt);
                this.draw(this.global_time);
            }
            if( this.should_render_loop() ) {
                this.raf_id = requestAnimationFrame(this.bound_loop);
            }
        },
        draw(t) {
            if( !this.ctx ) return;
            let ctx = this.ctx;
            let W = this.W;
            let H = this.H;
            let U = this.U;
            let G = this.G;
            ctx.save();
            if( G && G.shake > 0 ) {
                ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
            }
            // 像素风平涂夜空与预渲染月亮底图
            ctx.fillStyle = '#0b1a2e';
            ctx.fillRect(-40, -40, W + 80, H + 80);
            if( this.bg_canvas ) {
                ctx.drawImage(this.bg_canvas, 0, 0, W, H);
            }
            // 像素星星(静态星已并入底图 仅绘制少量闪烁星)
            for( let i = 0; i < this.twinkle_stars.length; i ++ ) {
                let star = this.twinkle_stars[i];
                ctx.globalAlpha = 0.45 + Math.sin(t * 1.8 + star.phase) * 0.35;
                ctx.fillStyle = star.color || '#d9f3ff';
                ctx.fillRect(Math.round(star.x), Math.round(star.y), star.size, star.size);
            }
            ctx.globalAlpha = 1;
            // 像素远山两层
            let scroll = G ? G.scrollX : 0;
            this.draw_mountain(ctx, W, H, U, scroll * 0.08, 0.58, 0.2, '#1c4660');
            this.draw_mountain(ctx, W, H, U, scroll * 0.16, 0.64, 0.15, '#163852');
            // 像素雪花移至雪地之前绘制 落进雪面区域的雪花被地形覆盖 不再穿过雪地
            for( let gi = 0; gi < this.snowflake_groups.length; gi ++ ) {
                let group = this.snowflake_groups[gi];
                ctx.globalAlpha = group.alpha;
                ctx.fillStyle = group.color;
                let flakes = group.flakes;
                for( let i = 0; i < flakes.length; i ++ ) {
                    let fl = flakes[i];
                    ctx.fillRect(Math.round(fl.x), Math.round(fl.y), fl.size, fl.size);
                }
            }
            ctx.globalAlpha = 1;
            // 像素雪坡三层色带
            this.draw_terrain(ctx, W, H, U, scroll);
            // 跳台雪包
            if( G ) this.draw_scene_features(ctx, W, H, U, G, scroll);
            // 障碍物
            if( G ) {
                for( let i = 0; i < G.obstacles.length; i ++ ) {
                    let ob = G.obstacles[i];
                    let sx = ob.x - G.scrollX;
                    if( sx < -80 * U || sx > W + 80 * U ) continue;
                    let gy = ob.ground_y !== undefined ? ob.ground_y : this.terrain_y(ob.x);
                    let tilt = ob.hit_tilt !== undefined ? ob.hit_tilt : this.ground_tilt(this.terrain_slope(ob.x));
                    if( ob.type === 'tree' ) {
                        this.draw_tree(ctx, sx, gy, ob.scale * U, ob.seed, tilt);
                    } else {
                        this.draw_rock(ctx, sx, gy, ob.scale * U, ob.seed, tilt);
                    }
                }
                // 金币 被磁铁吸附时按飞行坐标绘制并快速旋转
                for( let i = 0; i < G.coinList.length; i ++ ) {
                    let coin = G.coinList[i];
                    if( coin.collected ) continue;
                    let sx, cy, wobble;
                    if( coin.flying ) {
                        // 淡金色残影拖尾 2槽位单轮绘制 透明度写入颜色避免逐点切换globalAlpha
                        if( coin.trail && coin.trail.length ) {
                            let tcs = Math.max(3, Math.round(5 * U));
                            let thi = Math.max(2, Math.round(tcs * 0.7));
                            for( let k = 0; k < coin.trail.length; k ++ ) {
                                let tr = coin.trail[k];
                                if( tr.life <= 0 ) continue;
                                let a = Math.max(0, Math.min(1, tr.life / tr.maxLife));
                                let color_idx = Math.min(ALPHA_PALETTE_STEPS - 1, Math.max(0, Math.ceil(a * ALPHA_PALETTE_STEPS) - 1));
                                ctx.fillStyle = MAGNET_TRAIL_OUTER_COLORS[color_idx];
                                ctx.fillRect(Math.round(tr.x - tcs), Math.round(tr.y - tcs), tcs * 2, tcs * 2);
                                ctx.fillStyle = MAGNET_TRAIL_INNER_COLORS[color_idx];
                                ctx.fillRect(Math.round(tr.x - tcs + 2), Math.round(tr.y - tcs + 2), thi, thi);
                            }
                        }
                        sx = coin.fx;
                        cy = coin.fy;
                        wobble = Math.abs(Math.cos(coin.spin || 0));
                        if( sx < -30 * U || sx > W + 30 * U ) continue;
                    } else {
                        sx = coin.x - G.scrollX;
                        if( sx < -30 * U || sx > W + 30 * U ) continue;
                        let coin_gy = coin.ground_y !== undefined ? coin.ground_y : this.terrain_y(coin.x);
                        cy = coin_gy - coin.yOffset;
                        wobble = Math.abs(Math.cos(t * 5 + coin.phase));
                    }
                    // 像素金币本体直接按计算宽高绘制 免去每枚金币的save/translate/scale/restore
                    let cs = Math.max(3, Math.round((coin.flying ? 9 : 8) * U));
                    let scale_x = 0.45 + wobble * 0.55;
                    let coin_w = Math.max(2, Math.round(cs * 2 * scale_x));
                    let coin_x = Math.round(sx - coin_w / 2);
                    let coin_y = Math.round(cy - cs);
                    ctx.fillStyle = '#ffd166';
                    ctx.fillRect(coin_x, coin_y, coin_w, cs * 2);
                    ctx.fillStyle = '#fff1b8';
                    let hi = Math.max(2, Math.round(cs * 0.7 * scale_x));
                    let inset = Math.max(1, Math.round(3 * U));
                    ctx.fillRect(coin_x + inset, coin_y + inset, Math.min(hi, Math.max(1, coin_w - inset * 2)), hi);
                }
                // 道具拾取物
                for( let i = 0; i < G.items.length; i ++ ) {
                    let it = G.items[i];
                    if( it.taken ) continue;
                    let sx = it.x - G.scrollX;
                    if( sx < -30 * U || sx > W + 30 * U ) continue;
                    let item_gy = it.ground_y !== undefined ? it.ground_y : this.terrain_y(it.x);
                    let iy = item_gy - it.yOffset + Math.sin(t * 3 + it.phase) * 4 * U;
                    this.draw_pickup(ctx, sx, iy, it.type, U);
                }
                // 怪物
                for( let i = 0; i < G.monsters.length; i ++ ) {
                    let m = G.monsters[i];
                    let sx = m.x - G.scrollX;
                    let gy = m.ground_y !== undefined ? m.ground_y : this.terrain_y(m.x);
                    if( m.type === 'snowball' ) {
                        if( sx < -60 * U || sx > W + 60 * U ) continue;
                        this.draw_snowball(ctx, sx, gy, U, m);
                    } else if( m.type === 'bird' ) {
                        if( sx < -60 * U || sx > W + 60 * U ) continue;
                        this.draw_bird(ctx, sx, gy, U, t, m);
                    } else if( m.type === 'wolf' ) {
                        if( sx < -80 * U || sx > W + 80 * U ) continue;
                        this.draw_wolf(ctx, sx, gy, U, t, m);
                    }
                }
                // 雪崩追击像素雪墙
                let avalancheX = this.playerScreenX - G.gap;
                if( avalancheX > -20 ) {
                    let row_h = Math.max(8, Math.round(13 * U));
                    let top_y = Math.round(H * 0.18);
                    let block = Math.max(6, Math.round(10 * U));
                    let edge_base = Math.round(avalancheX / block) * block;
                    for( let y = top_y; y < H; y += row_h ) {
                        let jag = Math.round((Math.sin(y * 0.05 + t * 9) * 12 * U + Math.sin(y * 0.11 + t * 5) * 6 * U) / block) * block;
                        let edge = Math.min(W, Math.max(0, edge_base + jag));
                        if( edge <= 0 ) continue;
                        ctx.fillStyle = (Math.floor((y - top_y) / row_h) % 2 === 0) ? '#cdf1ff' : '#def6ff';
                        ctx.fillRect(0, y, edge, row_h + 1);
                    }
                    for( let i = 0; i < 8; i ++ ) {
                        let py = top_y + ((i * 53 + Math.round(t * 80)) % Math.max(1, H - top_y));
                        let pyq = Math.round(py / block) * block;
                        let jag = Math.round((Math.sin(pyq * 0.05 + t * 9) * 12 * U + Math.sin(pyq * 0.11 + t * 5) * 6 * U) / block) * block;
                        let px = Math.min(W, Math.max(0, edge_base + jag - block * (1 + (i % 3))));
                        if( px <= 0 ) continue;
                        ctx.fillStyle = '#effbff';
                        ctx.fillRect(px, pyq, block, block);
                    }
                }
                // 玩家
                this.draw_player(ctx, G, t);
                // 护盾与磁铁和无敌状态特效
                let pcx = Math.round(this.playerScreenX);
                let pcy = Math.round(G.player.y - 24 * U);
                if( G.shield ) {
                    // 六边形冰盾护罩：主轮廓 + 内层细线 + 顶点菱形 + 沿边巡行高光
                    let sr = 34 * U;
                    let rot = Math.sin(t * 0.5) * 0.05;
                    ctx.save();
                    ctx.beginPath();
                    for( let k = 0; k < 6; k ++ ) {
                        let a = -Math.PI / 2 + k * Math.PI / 3 + rot;
                        let hx = pcx + Math.cos(a) * sr;
                        let hy = pcy + Math.sin(a) * sr;
                        if( k === 0 ) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
                    }
                    ctx.closePath();
                    ctx.fillStyle = 'rgba(79,224,196,.11)';
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(79,224,196,.9)';
                    ctx.lineWidth = Math.max(1.5, Math.round(2 * U));
                    ctx.stroke();
                    ctx.beginPath();
                    for( let k = 0; k < 6; k ++ ) {
                        let a = -Math.PI / 2 + k * Math.PI / 3 + rot;
                        let hx = pcx + Math.cos(a) * sr * 0.8;
                        let hy = pcy + Math.sin(a) * sr * 0.8;
                        if( k === 0 ) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
                    }
                    ctx.closePath();
                    ctx.strokeStyle = 'rgba(191,246,236,.45)';
                    ctx.lineWidth = Math.max(1, Math.round(1 * U));
                    ctx.stroke();
                    ctx.fillStyle = '#9ff5e5';
                    let ns = Math.max(2, Math.round(2.4 * U));
                    for( let k = 0; k < 6; k ++ ) {
                        let a = -Math.PI / 2 + k * Math.PI / 3 + rot;
                        let vx = pcx + Math.cos(a) * sr;
                        let vy = pcy + Math.sin(a) * sr;
                        ctx.fillRect(Math.round(vx - ns / 2), Math.round(vy - ns / 2), ns, ns);
                    }
                    let trace = ((t * 0.55) % 1) * 6;
                    let ti = Math.floor(trace);
                    let tf = trace - ti;
                    let aA = -Math.PI / 2 + ti * Math.PI / 3 + rot;
                    let aB = -Math.PI / 2 + ((ti + 1) % 6) * Math.PI / 3 + rot;
                    let pax = pcx + Math.cos(aA) * sr;
                    let pay = pcy + Math.sin(aA) * sr;
                    let pbx = pcx + Math.cos(aB) * sr;
                    let pby = pcy + Math.sin(aB) * sr;
                    let hsz = Math.max(2, Math.round(2.6 * U));
                    ctx.fillStyle = 'rgba(233,255,249,.95)';
                    ctx.fillRect(Math.round(pax + (pbx - pax) * tf - hsz / 2), Math.round(pay + (pby - pay) * tf - hsz / 2), hsz, hsz);
                    ctx.restore();
                }
                if( G.magnetTimer > 0 ) {
                    let pulse = 0.5 + 0.5 * Math.sin(t * 5);
                    ctx.strokeStyle = 'rgba(255,209,102,' + (0.18 + pulse * 0.18) + ')';
                    ctx.lineWidth = Math.max(1, Math.round(1.5 * U));
                    ctx.beginPath();
                    ctx.arc(pcx, pcy, (42 + pulse * 6) * U, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.strokeStyle = 'rgba(255,209,102,.85)';
                    ctx.lineWidth = Math.max(1, Math.round(2 * U));
                    ctx.beginPath();
                    for( let k = 0; k < 3; k ++ ) {
                        let a0 = t * 2.4 + k * 2.094;
                        let ar = 40 * U;
                        ctx.moveTo(pcx + Math.cos(a0) * ar, pcy + Math.sin(a0) * ar);
                        ctx.arc(pcx, pcy, ar, a0, a0 + 1.15);
                    }
                    ctx.stroke();
                    ctx.fillStyle = '#ffe9a8';
                    for( let k = 0; k < 4; k ++ ) {
                        let a = t * 1.9 + k * 1.571;
                        let nx = pcx + Math.cos(a) * 36 * U;
                        let ny = pcy + Math.sin(a) * 36 * U;
                        let ns = Math.max(2, Math.round(2 * U));
                        ctx.fillRect(Math.round(nx), Math.round(ny), ns, ns);
                    }
                }
                if( G.invulnTimer > 0 ) {
                    ctx.globalAlpha = 0.45 + 0.35 * Math.sin(t * 20);
                    ctx.strokeStyle = 'rgba(255,255,255,.8)';
                    ctx.lineWidth = Math.max(1, Math.round(2 * U));
                    ctx.beginPath();
                    ctx.arc(pcx, pcy, 30 * U, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.globalAlpha = 1;
                }
                // 像素粒子
                for( let i = 0; i < G.particles.length; i ++ ) {
                    let pt = G.particles[i];
                    let alpha = Math.max(0, pt.life / pt.maxLife);
                    ctx.globalAlpha = alpha;
                    ctx.fillStyle = pt.color;
                    let sz = Math.max(2, Math.round(pt.size * 1.6 * U));
                    ctx.fillRect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
                }
                ctx.globalAlpha = 1;
                // 飘字
                ctx.textAlign = 'center';
                ctx.font = '700 ' + Math.round(16 * U) + 'px Consolas, "PingFang SC", monospace';
                for( let i = 0; i < G.floaters.length; i ++ ) {
                    let ft = G.floaters[i];
                    ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
                    ctx.fillStyle = ft.color;
                    ctx.fillText(ft.text, ft.x, Math.max(28 * U, ft.y));
                }
                ctx.globalAlpha = 1;
            } else {
                this.draw_player(ctx, { player: { onGround: true, y: this.terrain_y(this.playerScreenX), rot: this.ground_tilt(this.terrain_slope(this.playerScreenX)), vy: 0, flipHeld: false } , dive: false, coins: 0 }, t, true);
            }
            ctx.restore();
        },
        draw_terrain(ctx, W, H, U, scroll) {
            let step = Math.max(12, Math.round(16 * U));
            // 预分配坐标缓存按帧复用 避免每帧创建数组触发垃圾回收
            let xs = this.terrain_x_cache || (this.terrain_x_cache = []);
            let ys = this.terrain_y_cache || (this.terrain_y_cache = []);
            let count = 0;
            // 采样点锚定世界坐标网格 曲线形状固定随滚动整体左移 平滑轮廓无像素台阶与原地抖动
            let start_world_x = Math.floor(scroll / step) * step - step;
            for( let world_x = start_world_x ; ; world_x += step ) {
                let screen_x = world_x - scroll;
                if( screen_x > W + step * 2 ) break;
                xs[count] = screen_x;
                ys[count] = this.terrain_y(world_x);
                count ++;
            }
            if( count < 3 ) return;
            // 底层只填充一次 其余两层改窄条带绘制 避免三层全高度重复填充造成大面积overdraw
            this.fill_smooth_band(ctx, H, xs, ys, count, 48 * U, '#2f7b98');
            this.fill_smooth_ribbon(ctx, xs, ys, count, 22 * U, 48 * U + 1, '#8fcde5');
            this.fill_smooth_ribbon(ctx, xs, ys, count, 0, 22 * U + 0.8, '#e7f6ff');
        },
        /**
         * @Description 绘制平滑地形色带 通过二次曲线中点穿过采样点并填充到底部
         * @param {CanvasRenderingContext2D} ctx 画布上下文
         * @param {Number} H 画布高度
         * @param {Array} xs 屏幕x采样数组
         * @param {Array} ys 曲线y采样数组
         * @param {Number} count 有效采样数
         * @param {Number} offset_y 该色带相对顶面的垂直偏移
         * @param {String} color 填充色
         */
        fill_smooth_band(ctx, H, xs, ys, count, offset_y, color) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(xs[0], H + 1);
            ctx.lineTo(xs[0], ys[0] + offset_y);
            for( let i = 1; i < count - 1; i ++ ) {
                let mid_x = (xs[i] + xs[i + 1]) / 2;
                let mid_y = ((ys[i] + offset_y) + (ys[i + 1] + offset_y)) / 2;
                ctx.quadraticCurveTo(xs[i], ys[i] + offset_y, mid_x, mid_y);
            }
            ctx.lineTo(xs[count - 1], ys[count - 1] + offset_y);
            ctx.lineTo(xs[count - 1], H + 1);
            ctx.closePath();
            ctx.fill();
        },
        /**
         * @Description 绘制两条平滑曲线之间的窄条带 减少地形多层全高度重复填充
         */
        fill_smooth_ribbon(ctx, xs, ys, count, offset_top, offset_bottom, color) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(xs[0], ys[0] + offset_top);
            for( let i = 1; i < count - 1; i ++ ) {
                let mid_x = (xs[i] + xs[i + 1]) / 2;
                let mid_y = ((ys[i] + offset_top) + (ys[i + 1] + offset_top)) / 2;
                ctx.quadraticCurveTo(xs[i], ys[i] + offset_top, mid_x, mid_y);
            }
            ctx.lineTo(xs[count - 1], ys[count - 1] + offset_top);
            ctx.lineTo(xs[count - 1], ys[count - 1] + offset_bottom);
            if( count > 2 ) {
                let last_mid_x = (xs[count - 2] + xs[count - 1]) / 2;
                let last_mid_y = ((ys[count - 2] + offset_bottom) + (ys[count - 1] + offset_bottom)) / 2;
                ctx.lineTo(last_mid_x, last_mid_y);
                for( let i = count - 2; i >= 1; i -- ) {
                    let end_x = i === 1 ? xs[0] : (xs[i - 1] + xs[i]) / 2;
                    let end_y = i === 1 ? ys[0] + offset_bottom : ((ys[i - 1] + offset_bottom) + (ys[i] + offset_bottom)) / 2;
                    ctx.quadraticCurveTo(xs[i], ys[i] + offset_bottom, end_x, end_y);
                }
            }
            ctx.lineTo(xs[0], ys[0] + offset_bottom);
            ctx.closePath();
            ctx.fill();
        },
        draw_mountain(ctx, W, H, U, offset, baseY, amp, color) {
            let step = Math.max(12, Math.round(20 * U));
            let xs = this.mountain_x_cache || (this.mountain_x_cache = []);
            let ys = this.mountain_y_cache || (this.mountain_y_cache = []);
            let count = 0;
            // 远山同样锚定世界坐标网格并改用平滑轮廓填充 保留视差滚动且无像素台阶抖动
            let start_world_x = Math.floor(offset / step) * step - step;
            for( let world_x = start_world_x ; ; world_x += step ) {
                let screen_x = world_x - offset;
                if( screen_x > W + step * 2 ) break;
                let p = world_x / (140 * U);
                let y = H * baseY - (Math.sin(p * 0.7) * 0.55 + Math.sin(p * 1.6 + 1.2) * 0.3 + Math.sin(p * 2.9) * 0.15 + 1) * H * amp * 0.5;
                xs[count] = screen_x;
                ys[count] = y;
                count ++;
            }
            if( count < 3 ) return;
            // 地形最高下界之外的区域必被雪坡覆盖 远山只填到该地平线 减少无效大面积填充
            let horizon = Math.min(H, H * 0.63 + 110 * U + 2);
            this.fill_smooth_band(ctx, horizon, xs, ys, count, 0, color);
        },
        draw_tree(ctx, sx, gy, scale, seed, tilt) {
            let b = Math.max(2, Math.round(3 * scale));
            let leaf_idx = (Math.floor((seed || 0) * 10) % 2 === 0) ? 0 : 1;
            let list = this.sprites && this.sprites.trees ? this.sprites.trees[b] : null;
            this.draw_sprite(ctx, list ? list[leaf_idx] : null, sx, gy, tilt);
        },
        draw_rock(ctx, sx, gy, scale, seed, tilt) {
            let b = Math.max(2, Math.round(3 * scale));
            let sprite = this.sprites && this.sprites.rocks ? this.sprites.rocks[b] : null;
            this.draw_sprite(ctx, sprite, sx, gy, tilt);
        },
        /**
         * @Description 绘制跳台雪包(木质冰跳板外观 贴合地形 人物顺势滑上后从板头飞出)
         */
        draw_scene_features(ctx, W, H, U, G, scroll) {
            for( let i = 0; i < G.ramps.length; i ++ ) {
                let r = G.ramps[i];
                let x0 = r.cache_x0;
                let x1 = r.cache_x1;
                let sx0 = x0 - scroll;
                let sx1 = x1 - scroll;
                if( sx1 < -50 * U || sx0 > W + 50 * U ) continue;
                let y0 = r.cache_y0;
                let y1 = r.cache_y1;
                let smid = r.cache_mid_x - scroll;
                let gy_mid = r.cache_mid_ground;
                // 阴影
                ctx.fillStyle = 'rgba(12,40,56,.22)';
                ctx.beginPath();
                ctx.ellipse(smid, gy_mid + 2 * U, r.width * 0.44, 4 * U, 0, 0, Math.PI * 2);
                ctx.fill();
                // 木板下方支架 落在实际地形上(地形高度使用生成时缓存)
                for( let p = 0; p < 2; p ++ ) {
                    let u = p === 0 ? 0.32 : 0.68;
                    let px = p === 0 ? r.cache_support0_x : r.cache_support1_x;
                    let psx = px - scroll;
                    let deck_y = y0 + (y1 - y0) * u;
                    let ground_y = p === 0 ? r.cache_support0_y : r.cache_support1_y;
                    let top_y = deck_y + 3 * U;
                    let h = Math.max(2 * U, ground_y - top_y + 3 * U);
                    ctx.fillStyle = '#6b4429';
                    ctx.fillRect(Math.round(psx - 3 * U), Math.round(top_y), Math.max(2, Math.round(6 * U)), Math.round(h));
                    ctx.fillStyle = '#8a5a3a';
                    ctx.fillRect(Math.round(psx - 3 * U), Math.round(top_y), Math.max(1, Math.round(2 * U)), Math.round(h));
                }
                // 木板主体 沿板头方向顺势抬升
                let thick = 9 * U;
                ctx.beginPath();
                ctx.moveTo(sx0, y0);
                ctx.lineTo(sx1, y1);
                ctx.lineTo(sx1, y1 + thick);
                ctx.lineTo(sx0, y0 + thick);
                ctx.closePath();
                ctx.fillStyle = '#9a623d';
                ctx.fill();
                // 顶面高光木条
                ctx.strokeStyle = '#c98a58';
                ctx.lineWidth = Math.max(2, Math.round(3 * U));
                ctx.beginPath();
                ctx.moveTo(sx0 + 2 * U, y0 - 1 * U);
                ctx.lineTo(sx1, y1 - 1 * U);
                ctx.stroke();
                // 木板分段纹路 合并为单次路径描边
                ctx.strokeStyle = 'rgba(64,36,20,.45)';
                ctx.lineWidth = Math.max(1, Math.round(1 * U));
                ctx.beginPath();
                for( let k = 1; k <= 5; k ++ ) {
                    let u2 = k / 6;
                    let lx = sx0 + (sx1 - sx0) * u2;
                    let ly = y0 + (y1 - y0) * u2;
                    ctx.moveTo(lx + 2 * U, ly + 1 * U);
                    ctx.lineTo(lx - 2 * U, ly + thick - 1 * U);
                }
                ctx.stroke();
                // 左侧雪堆底座
                ctx.beginPath();
                ctx.moveTo(sx0 - 8 * U, y0 + 3 * U);
                ctx.quadraticCurveTo(sx0 - 2 * U, y0 - 12 * U, sx0 + 16 * U, y0 + 2 * U);
                ctx.closePath();
                ctx.fillStyle = '#e9f8ff';
                ctx.fill();
                // 冰晶起跳唇(板头)
                ctx.beginPath();
                ctx.moveTo(sx1, y1);
                ctx.lineTo(sx1 + 10 * U, y1 - 2 * U);
                ctx.lineTo(sx1 + 17 * U, y1 + thick + 2 * U);
                ctx.lineTo(sx1 + 11 * U, y1 + thick + 4 * U);
                ctx.closePath();
                ctx.fillStyle = '#8fd9f2';
                ctx.fill();
                ctx.strokeStyle = '#e9f8ff';
                ctx.lineWidth = Math.max(1, Math.round(2 * U));
                ctx.beginPath();
                ctx.moveTo(sx1 + 1 * U, y1);
                ctx.lineTo(sx1 + 10 * U, y1 - 2 * U);
                ctx.stroke();
            }
        },
        /**
         * @Description 绘制磁铁与护盾道具像素图标(离屏精灵 + 轻量光晕)
         */
        draw_pickup(ctx, sx, sy, type, U) {
            let rx = Math.round(sx);
            let ry = Math.round(sy);
            if( type === 'magnet' ) {
                let sp = this.sprites && this.sprites.pickup_magnet;
                if( !sp ) return;
                ctx.save();
                ctx.translate(rx, ry);
                ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
                ctx.restore();
                return;
            }
            let s = Math.max(1.35, 1.9 * U);
            let glow = 0.5 + 0.5 * Math.sin(this.global_time * 4.2);
            ctx.fillStyle = 'rgba(79,224,196,' + (0.12 + glow * 0.1) + ')';
            ctx.fillRect(rx - 15 * s, ry - 15 * s, 30 * s, 30 * s);
            ctx.fillStyle = 'rgba(79,224,196,' + (0.16 + glow * 0.12) + ')';
            ctx.fillRect(rx - 11 * s, ry - 11 * s, 22 * s, 22 * s);
            let entry = this.sprites && this.sprites.pickup_shield;
            if( entry && entry.sprite ) {
                let sp = entry.sprite;
                ctx.save();
                ctx.translate(rx, ry);
                ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
                ctx.restore();
            }
            let tw = 0.4 + 0.6 * Math.abs(Math.sin(this.global_time * 3.4));
            ctx.globalAlpha = tw;
            ctx.fillStyle = 'rgba(233,255,249,.85)';
            ctx.fillRect(rx + 10.5 * s, ry - 10.5 * s, 2 * s, 2 * s);
            ctx.fillRect(rx + 13 * s, ry - 6.5 * s, 1.4 * s, 1.4 * s);
            ctx.globalAlpha = 1;
        },
        /**
         * @Description 绘制滚动雪球怪 附带滚动扬起的雪雾(本体使用离屏精灵旋转)
         */
        draw_snowball(ctx, sx, gy, U, m) {
            let r = m.radius;
            ctx.fillStyle = 'rgba(12,40,56,.25)';
            ctx.beginPath();
            ctx.ellipse(Math.round(sx), Math.round(gy), r * 1.08, r * 0.32, 0, 0, Math.PI * 2);
            ctx.fill();
            // 雪球向左侧滚动 雪雾在右侧后方扬起
            for( let k = 0; k < 4; k ++ ) {
                let phase = ((m.spin * 0.32 + k * 0.25) % 1);
                let dx = r * 0.85 + phase * r * 1.7;
                let dy = -phase * r * 0.9 + (k % 2) * r * 0.16;
                let strength = Math.max(0, Math.min(1, 1 - phase));
                let color_idx = Math.min(ALPHA_PALETTE_STEPS - 1, Math.max(0, Math.ceil(strength * ALPHA_PALETTE_STEPS) - 1));
                let sz = Math.max(1.5, Math.round((2.2 - phase) * U * 1.6));
                ctx.fillStyle = k % 2 === 0 ? SNOW_DUST_LIGHT_COLORS[color_idx] : SNOW_DUST_DARK_COLORS[color_idx];
                ctx.fillRect(Math.round(sx + dx), Math.round(gy + dy), sz, sz);
            }
            let entry = this.sprites && this.sprites.snowball;
            if( entry && entry.sprite ) {
                let sp = entry.sprite;
                let sc = entry.r > 0 ? r / entry.r : 1;
                ctx.save();
                ctx.translate(Math.round(sx), Math.round(gy - r));
                ctx.rotate(m.spin || 0);
                if( Math.abs(sc - 1) > 0.001 ) ctx.scale(sc, sc);
                ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
                ctx.restore();
            }
        },
        /**
         * @Description 绘制低空冰鸟 沿低空路线迎面飞行 可起跳越过或俯冲钻过
         */
        draw_bird(ctx, sx, gy, U, t, m) {
            let cy = gy - 58 * U + Math.sin(t * 6 + m.flap) * 0.8 * U;
            let flap = Math.sin(t * 14 + m.flap);
            let tilt = m.tilt !== undefined ? m.tilt : this.ground_tilt(this.terrain_slope(m.x));
            // 地面投影按坡面倾斜 让低空鸟高度与路径更容易判断
            ctx.save();
            ctx.fillStyle = 'rgba(12,40,56,.2)';
            ctx.translate(Math.round(sx), Math.round(gy - 1 * U));
            ctx.rotate(tilt);
            ctx.beginPath();
            ctx.ellipse(0, 0, 15 * U, 4 * U, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            let frames = this.sprites && this.sprites.bird ? this.sprites.bird : null;
            let sprite = frames ? frames[flap > 0 ? 0 : 1] : null;
            this.draw_sprite(ctx, sprite, sx, cy, tilt);
        },
        /**
         * @Description 绘制冰原雪狼 沿雪坡迎面奔跑 跳过即可躲避
         */
        draw_wolf(ctx, sx, gy, U, t, m) {
            let frames = this.sprites && this.sprites.wolf ? this.sprites.wolf : null;
            if( !frames || !frames.length ) return;
            let legPhase = m.run || (t * 12);
            let phase = ((legPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            let idx = Math.floor(phase / (Math.PI * 2) * frames.length) % frames.length;
            let tilt = m.tilt !== undefined ? m.tilt : this.ground_tilt(this.terrain_slope(m.x));
            this.draw_sprite(ctx, frames[idx], sx, gy, tilt);
        },
        draw_player(ctx, G, t, only_player) {
            let p = G.player;
            let U = this.U;
            let sx = this.playerScreenX;
            let sy = p.y;
            // 始终按角色当前角度绘制 落地后由地面/板面分支平滑过渡到坡面角度 避免落地首帧突然回正
            let slopeTilt = p.rot;
            let surfaceX = only_player ? this.playerScreenX : (G && typeof G.worldX === 'number' ? G.worldX : this.playerScreenX);
            let surfaceAngle = Math.atan(this.terrain_slope(surfaceX));
            let grounded = !!p.onGround && !(G && G.crashed);
            if( !only_player && grounded && G ) {
                let ridingRamp = this.ramp_riding_at(G.worldX);
                if( ridingRamp ) surfaceAngle = ridingRamp.cache_tilt;
            }
            let diveSquash = !!(G && G.dive && p.onGround && !only_player);
            let xScale = diveSquash ? 1.12 : 1;
            let yScale = diveSquash ? 0.68 : 1;
            let supportU = this.player_support_depth(p.rot, surfaceAngle, xScale, yScale);
            let lift = 0;
            if( grounded ) {
                // 在雪面或板面滑行时按当前旋转姿态抬升支点 让雪板最低点始终贴着坡面而不是插进雪里
                lift = supportU * U;
            } else {
                // 空中或摔倒翻滚接近雪面时仅当轮廓会低于雪面才抬升 保证不穿过雪地
                let groundY = this.terrain_y(surfaceX);
                let deepestY = p.y + supportU * U;
                if( deepestY > groundY ) lift = deepestY - groundY;
            }
            if( lift > 0 ) {
                sx += Math.sin(surfaceAngle) * lift;
                sy -= Math.cos(surfaceAngle) * lift;
            }
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(slopeTilt);
            // 俯冲姿态 压低身体并略微前倾
            if( diveSquash ) {
                ctx.scale(xScale, yScale);
            }
            // 像素阴影
            if( p.onGround ) {
                ctx.fillStyle = 'rgba(12,40,56,.28)';
                ctx.fillRect(-18 * U, 0, 36 * U, 3 * U);
            }
            // 像素滑雪板与翘起板头
            ctx.fillStyle = '#54d9f2';
            ctx.fillRect(-16 * U, -4 * U, 30 * U, 4 * U);
            ctx.fillRect(10 * U, -8 * U, 8 * U, 4 * U);
            // 靴子
            ctx.fillStyle = '#263746';
            ctx.fillRect(-14 * U, -4 * U, 8 * U, 4 * U);
            ctx.fillRect(2 * U, -4 * U, 8 * U, 4 * U);
            // 像素围巾飘带 随滑行摆动
            let sway = Math.round(Math.sin(t * 7) * 1.5) * U;
            ctx.fillStyle = '#6ef0c2';
            ctx.fillRect(-22 * U, -16 * U, 12 * U, 4 * U);
            ctx.fillRect(-30 * U + sway, -12 * U, 10 * U, 4 * U);
            // 身体
            ctx.fillStyle = '#f26b4b';
            ctx.fillRect(-10 * U, -22 * U, 16 * U, 18 * U);
            // 头
            ctx.fillStyle = '#ffd9bd';
            ctx.fillRect(-6 * U, -34 * U, 12 * U, 12 * U);
            // 帽子
            ctx.fillStyle = '#143d57';
            ctx.fillRect(-8 * U, -38 * U, 16 * U, 6 * U);
            // 护目镜
            ctx.fillStyle = '#0d2b41';
            ctx.fillRect(-2 * U, -30 * U, 8 * U, 4 * U);
            ctx.fillStyle = '#8fe3ff';
            ctx.fillRect(-1 * U, -29 * U, 3 * U, 2 * U);
            ctx.restore();
        },
        /**
         * @Description 计算角色当前旋转姿态相对坡面轮廓的最大下探深度
         * @Hint 用于绘制时沿坡面法线抬升角色 保证倾斜落地或摔倒翻滚时雪板人物不会穿入雪地
         * @Problem
         * @param {Number} rot 角色当前旋转角(rad)
         * @param {Number} surface_angle 当前坡面/板面倾角(rad)
         * @param {Number} x_scale 俯冲姿态横向缩放
         * @param {Number} y_scale 俯冲姿态纵向缩放
         * @returns {Number} 最大下探深度(单位U 0表示无下探)
         */
        player_support_depth(rot, surface_angle, x_scale, y_scale) {
            let delta = this.norm_angle(rot - surface_angle);
            let sin_d = Math.sin(delta);
            let cos_d = Math.cos(delta);
            let max_depth = 0;
            for( let i = 0; i < PLAYER_SUPPORT_POINTS.length; i ++ ) {
                let point = PLAYER_SUPPORT_POINTS[i];
                let depth = point[0] * x_scale * sin_d + point[1] * y_scale * cos_d;
                if( depth > max_depth ) max_depth = depth;
            }
            return max_depth;
        },
        /* ================= 全屏适配 ================= */
        toggle_fullscreen() {
            let root = this.$refs.gameRoot;
            if( !root ) return;
            if( document.fullscreenElement ) {
                document.exitFullscreen().catch(() => {});
                return;
            }
            if( this.fullscreen_fallback ) {
                this.exit_fallback_fullscreen();
                return;
            }
            if( root.requestFullscreen ) {
                try {
                    let request = root.requestFullscreen();
                    if( request && request.catch ) {
                        request.catch(() => {
                            // 原生全屏不可用(如 iOS Safari)时降级为页面内伪全屏
                            this.enter_fallback_fullscreen();
                        });
                    }
                } catch (error) {
                    this.enter_fallback_fullscreen();
                }
            } else {
                this.enter_fallback_fullscreen();
            }
        },
        enter_fallback_fullscreen() {
            this.fullscreen_fallback = true;
            this.is_fullscreen = true;
            this.$nextTick(() => this.resize());
        },
        exit_fallback_fullscreen() {
            this.fullscreen_fallback = false;
            this.is_fullscreen = false;
            this.$nextTick(() => this.resize());
        },
        on_fullscreen_change() {
            let native = document.fullscreenElement === this.$refs.gameRoot;
            if( native ) {
                this.fullscreen_fallback = false;
                this.is_fullscreen = true;
            } else if( !this.fullscreen_fallback ) {
                this.is_fullscreen = false;
            }
            this.$nextTick(() => this.resize());
        },
    },
};

function easiest_max(a, b, c) {
    return Math.max(Number(a) || 0, Number(b) || 0, Number(c) || 0);
}
