<style src="./App.scss" lang="scss"></style>

<template>
    <div class="game-app is-snake">
        <main class="game-shell">
            <SnakeGame game_id="snake" :active="host_active" @started="on_game_started" @playing-change="on_game_playing_change" />
        </main>

        <!-- 游戏内独立设置面板 由游戏自己维护 不依赖平台设置 -->
        <div v-if="settings_open" class="game-settings-backdrop" @click.self="close_settings">
            <div class="game-settings-card" role="dialog" aria-modal="true" :aria-label="$t('Panel.title')">
                <div class="game-settings-head">
                    <div>
                        <h3>{{ $t('Panel.title') }}</h3>
                        <p>{{ $t('Panel.desc') }}</p>
                    </div>
                    <button type="button" class="game-settings-close" :aria-label="$t('Panel.close')" @click="close_settings">×</button>
                </div>
                <div class="game-settings-label">{{ $t('Home.settings.game_style_label') }}</div>
                <div class="game-settings-group">
                    <div class="game-settings-row is-static">
                        <span class="game-settings-copy">
                            <strong>{{ $t('Home.settings.snake_style') }}</strong>
                            <small>{{ $t('Home.settings.snake_style_hint') }}</small>
                        </span>
                        <div class="game-settings-seg is-grid" role="group" :aria-label="$t('Home.settings.snake_style')">
                            <button type="button" :class="{ 'is-active': snake_style === 'neon' }" @click="set_snake_style('neon')">{{ $t('Home.settings.snake_style_neon') }}</button>
                            <button type="button" :class="{ 'is-active': snake_style === 'mint' }" @click="set_snake_style('mint')">{{ $t('Home.settings.snake_style_mint') }}</button>
                            <button type="button" :class="{ 'is-active': snake_style === 'pixel' }" @click="set_snake_style('pixel')">{{ $t('Home.settings.snake_style_pixel') }}</button>
                            <button type="button" :class="{ 'is-active': snake_style === 'paper' }" @click="set_snake_style('paper')">{{ $t('Home.settings.snake_style_paper') }}</button>
                        </div>
                    </div>
                </div>
                <div class="game-settings-label">{{ $t('Home.settings.game_motion_label') }}</div>
                <div class="game-settings-group">
                    <div class="game-settings-row is-static">
                        <span class="game-settings-copy">
                            <strong>{{ $t('Home.settings.game_motion') }}</strong>
                            <small>{{ $t('Home.settings.game_motion_hint') }}</small>
                        </span>
                        <button type="button" class="game-settings-switch" :class="{ 'is-on': animation_on }" role="switch" :aria-checked="String(animation_on)" :aria-label="$t('Home.settings.game_motion')" @click="toggle_animation"><i></i></button>
                    </div>
                </div>
                <div class="game-settings-actions">
                    <button type="button" class="game-settings-done" @click="close_settings">{{ $t('Panel.done') }}</button>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import SnakeGame from './game/SnakeGame.vue';
import { gameBridge } from './platform/bridge.js';
import { GAME_ID, GAME_SETTINGS_OPEN_EVENT, GAME_SETTINGS_DRAWER_EVENT, SNAKE_STYLES, read_game_settings, write_game_settings, apply_game_settings_classes, dispatch_game_settings_change, is_game_animation_enabled, get_snake_style } from './platform/settings.js';

export default {
    name: 'App',
    components: { SnakeGame },
    data() {
        return {
            settings_open: false, // 设置面板是否展开
            settings: read_game_settings(), // 当前游戏独立设置
            host_active: true, // 宿主嵌入时当前页签与页面是否处于激活状态
        };
    },
    computed: {
        animation_on() {
            return is_game_animation_enabled(this.settings);
        },
        snake_style() {
            return get_snake_style(this.settings);
        },
    },
    mounted() {
        apply_game_settings_classes(this.settings);
        this.bound_open_settings = this.on_open_settings.bind(this);
        this.bound_keydown = this.on_keydown.bind(this);
        this.bound_host_message = this.on_host_message.bind(this);
        window.addEventListener(GAME_SETTINGS_OPEN_EVENT, this.bound_open_settings);
        window.addEventListener('keydown', this.bound_keydown);
        window.addEventListener('message', this.bound_host_message);
    },
    beforeUnmount() {
        window.removeEventListener(GAME_SETTINGS_OPEN_EVENT, this.bound_open_settings);
        window.removeEventListener('keydown', this.bound_keydown);
        window.removeEventListener('message', this.bound_host_message);
    },
    methods: {
        on_host_message(event) {
            let data = event && event.data;
            if( !data || data.source !== 'upmore-host' || data.type !== 'active' ) return;
            this.host_active = data.active !== false;
        },
        on_game_started() {
            gameBridge.report_state('started');
        },
        on_game_playing_change(playing) {
            gameBridge.report_state(playing ? 'playing' : 'ended');
        },
        on_open_settings() {
            this.settings = read_game_settings();
            this.settings_open = true;
            this.broadcast_drawer(true);
        },
        close_settings() {
            if( !this.settings_open ) return;
            this.settings_open = false;
            this.broadcast_drawer(false);
        },
        on_keydown(event) {
            if( event.key === 'Escape' && this.settings_open ) {
                this.close_settings();
            }
        },
        broadcast_drawer(open) {
            // 通知游戏设置面板展开关闭 游戏据此暂停与恢复
            window.dispatchEvent(new CustomEvent(GAME_SETTINGS_DRAWER_EVENT, { detail: { open: !!open } }));
        },
        persist_settings() {
            this.settings = write_game_settings(this.settings);
            apply_game_settings_classes(this.settings);
            dispatch_game_settings_change(this.settings);
        },
        toggle_animation() {
            this.settings.animation = !(this.settings.animation !== false);
            this.persist_settings();
        },
        set_snake_style(style) {
            if( !SNAKE_STYLES.includes(style) ) return;
            if( this.settings.style === style ) return;
            this.settings.style = style;
            this.persist_settings();
        },
    },
};
</script>
