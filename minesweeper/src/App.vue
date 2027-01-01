<style src="./App.scss" lang="scss"></style>

<template>
    <div class="game-app is-minesweeper">
        <main class="game-shell">
            <Minesweeper game_id="minesweeper" :active="host_active" @started="on_game_started" @playing-change="on_game_playing_change" />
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
                <div class="game-settings-label">{{ $t('Home.settings.game_font_label') }}</div>
                <div class="game-settings-group">
                    <div class="game-settings-row is-static">
                        <span class="game-settings-copy">
                            <strong>{{ $t('Home.settings.font_style') }}</strong>
                            <small>{{ $t('Home.settings.font_style_hint') }}</small>
                        </span>
                        <div class="game-settings-seg" role="group" :aria-label="$t('Home.settings.font_style')">
                            <button type="button" :class="{ 'is-active': font_style === 'modern' }" @click="set_font_style('modern')">{{ $t('Home.settings.style_modern') }}</button>
                            <button type="button" :class="{ 'is-active': font_style === 'classic' }" @click="set_font_style('classic')">{{ $t('Home.settings.style_classic') }}</button>
                        </div>
                    </div>
                </div>
                <div class="game-settings-label">{{ $t('Home.settings.game_motion_label') }}</div>
                <div class="game-settings-group">
                    <div class="game-settings-row is-static">
                        <span class="game-settings-copy">
                            <strong>{{ $t('Home.settings.game_motion') }}</strong>
                            <small>{{ $t('Home.settings.mine_game_motion_hint') }}</small>
                        </span>
                        <button type="button" class="game-settings-switch" :class="{ 'is-on': animation_on }" role="switch" :aria-checked="String(animation_on)" :aria-label="$t('Home.settings.game_motion')" @click="toggle_animation"><i></i></button>
                    </div>
                </div>
                <div class="game-settings-label">{{ $t('Home.settings.game_effect_items_label') }}</div>
                <div class="game-settings-group">
                    <div class="game-settings-row is-static">
                        <span class="game-settings-copy">
                            <strong>{{ $t('Home.settings.effect_overlay') }}</strong>
                            <small>{{ $t('Home.settings.effect_mine_overlay_hint') }}</small>
                        </span>
                        <button type="button" class="game-settings-switch" :class="{ 'is-on': effect_on('overlay') }" :disabled="!animation_on" role="switch" :aria-checked="String(effect_on('overlay'))" :aria-label="$t('Home.settings.effect_overlay')" @click="toggle_effect('overlay')"><i></i></button>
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
import Minesweeper from './game/Minesweeper.vue';
import { gameBridge } from './platform/bridge.js';
import { GAME_ID, GAME_SETTINGS_OPEN_EVENT, GAME_SETTINGS_DRAWER_EVENT, read_game_settings, write_game_settings, apply_game_settings_classes, dispatch_game_settings_change, is_game_animation_enabled, is_game_effect_setting_enabled, get_minesweeper_font_style } from './platform/settings.js';

export default {
    name: 'App',
    components: { Minesweeper },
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
        font_style() {
            return get_minesweeper_font_style(this.settings);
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
            // 通知游戏设置面板展开关闭 游戏据此暂停输入与计时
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
        effect_on(effect_key) {
            return is_game_effect_setting_enabled(this.settings, effect_key);
        },
        toggle_effect(effect_key) {
            if( !this.animation_on ) return;
            this.settings[effect_key] = this.settings[effect_key] === false;
            this.persist_settings();
        },
        set_font_style(style) {
            if( style !== 'modern' && style !== 'classic' ) return;
            if( this.settings.font_style === style ) return;
            this.settings.font_style = style;
            this.persist_settings();
        },
    },
};
</script>
