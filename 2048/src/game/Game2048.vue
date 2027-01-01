<!-- 2048游戏组件 多档棋盘尺寸与位移动画与新块原地生长与对局会话与分尺寸榜单接入 -->
<style src="./Game2048.scss" lang="scss" scoped></style>
<script src="./Game2048.js"></script>

<template>
    <div ref="root" class="merge-game" :class="{ 'is-disabled': disabled, 'is-slide-off': !effect_enabled('slide'), 'is-spawn-off': !effect_enabled('spawn_merge'), 'is-overlay-off': !effect_enabled('overlay') }">
        <div class="merge-toolbar">
            <div class="merge-pills" role="group" :aria-label="$t('g2048.size')">
                <button v-for="s in size_list" :key="s" type="button" :class="{ 'is-active': size === s }" :disabled="start_loading" @click="on_size_pill(s)">{{ s }} × {{ s }}</button>
                <button type="button" :class="{ 'is-active': is_custom_active }" :disabled="start_loading" @click="on_size_pill('custom')">{{ $t('g2048.custom') }}<template v-if="is_custom_active"> {{ size }} × {{ size }}</template></button>
            </div>
            <button type="button" class="merge-restart-btn" :disabled="start_loading || disabled" @click="restart_same_mode">{{ $t('g2048.restart') }}</button>
            <button type="button" class="merge-sound-btn" :class="{ 'is-muted': muted }" :aria-label="muted ? $t('g2048.sound_on') : $t('g2048.sound_off')" :title="muted ? $t('g2048.sound_on') : $t('g2048.sound_off')" @pointerdown.stop @click.stop="toggle_sound">
                <svg v-if="!muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" /></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></svg>
            </button>
            <button type="button" class="merge-settings-btn" :aria-label="$t('g2048.settings')" :title="$t('g2048.settings')" @pointerdown.stop @click.stop="open_game_settings">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z" /><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.7-1.3-1.7-3-2.1.8a7.5 7.5 0 0 0-2.6-1.5L14.3 3h-4.6l-.4 2.5a7.5 7.5 0 0 0-2.6 1.5l-2.1-.8-1.7 3 1.7 1.3a7.6 7.6 0 0 0 0 3l-1.7 1.3 1.7 3 2.1-.8a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4.6l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.1.8 1.7-3-1.7-1.3Z" /></svg>
            </button>
            <div class="merge-hud">
                <span class="merge-chip is-amber">{{ $t('g2048.score') }} <b>{{ fmt_num(score) }}</b></span>
                <span class="merge-chip">{{ $t('g2048.best') }} <b>{{ fmt_num(best) }}</b></span>
                <span class="merge-chip is-cyan">{{ $t('g2048.max_tile') }} <b>{{ max_tile > 0 ? max_tile : '—' }}</b></span>
            </div>
        </div>

        <div ref="boardWrap" class="merge-board-wrap">
            <div ref="board" class="board-2048" :class="'size-' + size" @pointerdown="unlock_audio">
                <div ref="slots" class="g-slots"></div>
                <div ref="tiles" class="g-tiles"></div>
            </div>

            <!-- 尺寸选择与结算弹窗 覆盖在棋盘区域内 -->
            <div v-if="dialog_visible" class="merge-overlay">
                <div class="merge-card">
                    <template v-if="dialog_type === 'setup'">
                        <span class="merge-kick">2048 MERGE</span>
                        <div class="merge-card-head">
                            <h3>{{ $t('g2048.setup_title') }}</h3>
                            <button v-if="dialog_closable" type="button" class="merge-close" :aria-label="$t('g2048.close_dialog')" @click="close_dialog">×</button>
                        </div>
                        <p>{{ disabled ? disabled_text : $t('g2048.setup_desc') }}</p>
                        <div class="merge-size-grid">
                            <button v-for="s in size_list" :key="s" type="button" class="merge-size-card" :class="{ 'is-active': setup_choice === s }" @click="select_setup_size(s)">
                                <strong>{{ s }} × {{ s }}</strong>
                                <span>{{ $t('g2048.size_desc_' + s) }}</span>
                            </button>
                            <button type="button" class="merge-size-card" :class="{ 'is-active': setup_choice === 'custom' }" @click="select_setup_size('custom')">
                                <strong>{{ $t('g2048.custom') }} {{ custom_size === '' ? '—' : custom_size }} × {{ custom_size === '' ? '—' : custom_size }}</strong>
                                <span>{{ $t('g2048.size_desc_custom') }}</span>
                            </button>
                        </div>
                        <div v-if="setup_choice === 'custom'" class="merge-custom">
                            <label>
                                <span>{{ $t('g2048.custom_size_label') }}</span>
                                <input type="number" min="3" max="12" step="1" :aria-label="$t('g2048.custom_size_label')" :value="custom_size" @input="on_custom_size_input($event)">
                            </label>
                            <p>{{ $t('g2048.custom_tip') }}</p>
                        </div>
                        <p v-if="custom_error" class="merge-error">{{ custom_error }}</p>
                        <p v-if="start_error" class="merge-error">{{ start_error }}</p>
                        <div class="merge-actions">
                            <button type="button" class="merge-primary" :disabled="disabled || start_loading" @click="confirm_start">{{ start_loading ? $t('g2048.starting') : $t('g2048.start') }}</button>
                            <button v-if="can_cancel_setup" type="button" class="merge-ghost" @click="close_dialog">{{ $t('g2048.continue_game') }}</button>
                        </div>
                    </template>
                    <template v-else-if="dialog_type === 'win'">
                        <span class="merge-kick">2048 REACHED</span>
                        <div class="merge-card-head">
                            <h3>{{ $t('g2048.win_title') }}</h3>
                            <button type="button" class="merge-close" :aria-label="$t('g2048.close_dialog')" @click="close_dialog">×</button>
                        </div>
                        <p>{{ $t('g2048.win_desc') }}</p>
                        <div class="merge-result-score"><strong>{{ fmt_num(score) }}</strong><span>{{ $t('g2048.score') }}</span></div>
                        <div class="merge-result-grid">
                            <div><span>{{ $t('g2048.size') }}</span><b>{{ size }}×{{ size }}</b></div>
                            <div><span>{{ $t('g2048.max_tile') }}</span><b>{{ max_tile }}</b></div>
                            <div><span>{{ $t('g2048.best') }}</span><b>{{ fmt_num(best) }}</b></div>
                        </div>
                        <div class="merge-actions">
                            <button type="button" class="merge-primary" @click="continue_after_win">{{ $t('g2048.continue_play') }}</button>
                            <button type="button" class="merge-ghost" :disabled="start_loading" @click="restart_same_mode">{{ $t('g2048.restart') }}</button>
                        </div>
                    </template>
                    <template v-else>
                        <span class="merge-kick">GAME OVER</span>
                        <div class="merge-card-head">
                            <h3>{{ $t('g2048.lose_title') }}</h3>
                            <button type="button" class="merge-close" :aria-label="$t('g2048.close_dialog')" @click="close_dialog">×</button>
                        </div>
                        <div class="merge-result-score"><strong>{{ fmt_num(score) }}</strong><span>{{ $t('g2048.score') }}</span></div>
                        <div class="merge-result-grid">
                            <div><span>{{ $t('g2048.size') }}</span><b>{{ size }}×{{ size }}</b></div>
                            <div><span>{{ $t('g2048.max_tile') }}</span><b>{{ max_tile }}</b></div>
                            <div><span>{{ $t('g2048.best') }}</span><b>{{ fmt_num(best) }}</b></div>
                        </div>
                        <p v-if="submit_state === 'submitting'" class="merge-note">{{ $t('g2048.submitting') }}</p>
                        <p v-else-if="submit_state === 'done' && rank" class="merge-note">{{ $t('g2048.rank_fmt', { rank: rank, total: total_players }) }}</p>
                        <p v-if="submit_error" class="merge-error">{{ submit_error }}</p>
                        <div class="merge-actions">
                            <button type="button" class="merge-primary" :disabled="start_loading" @click="restart_same_mode">{{ $t('g2048.play_again') }}</button>
                            <button v-if="submit_error" type="button" class="merge-ghost" @click="retry_submit">{{ $t('g2048.retry_submit') }}</button>
                            <button type="button" class="merge-ghost" @click="open_setup(size)">{{ $t('g2048.change_size') }}</button>
                        </div>
                    </template>
                </div>
            </div>

            <!-- 游戏内独立设置面板 由游戏自己维护 不依赖平台设置 -->
            <div v-if="settings_open" class="merge-overlay merge-settings-overlay" @click.self="close_settings">
                <div class="merge-card is-settings">
                    <span class="merge-kick">2048 SETTINGS</span>
                    <div class="merge-card-head">
                        <h3>{{ $t('g2048.settings_title') }}</h3>
                        <button type="button" class="merge-close" :aria-label="$t('g2048.close_dialog')" @click="close_settings">×</button>
                    </div>
                    <p>{{ $t('g2048.settings_desc') }}</p>
                    <div class="merge-settings-list">
                        <div class="merge-setting-row">
                            <div class="merge-setting-copy">
                                <strong>{{ $t('g2048.settings_animation') }}</strong>
                                <span>{{ $t('g2048.settings_animation_hint') }}</span>
                            </div>
                            <button type="button" class="merge-switch" :class="{ 'is-on': settings.animation }" :aria-pressed="settings.animation" :aria-label="$t('g2048.settings_animation')" @click="toggle_setting('animation')"><i></i></button>
                        </div>
                        <div class="merge-settings-sub" :class="{ 'is-disabled': !settings.animation }">
                            <div class="merge-setting-row is-sub">
                                <div class="merge-setting-copy">
                                    <strong>{{ $t('g2048.settings_slide') }}</strong>
                                    <span>{{ $t('g2048.settings_slide_hint') }}</span>
                                </div>
                                <button type="button" class="merge-switch" :class="{ 'is-on': settings.slide }" :disabled="!settings.animation" :aria-pressed="settings.slide" :aria-label="$t('g2048.settings_slide')" @click="toggle_setting('slide')"><i></i></button>
                            </div>
                            <div class="merge-setting-row is-sub">
                                <div class="merge-setting-copy">
                                    <strong>{{ $t('g2048.settings_spawn') }}</strong>
                                    <span>{{ $t('g2048.settings_spawn_hint') }}</span>
                                </div>
                                <button type="button" class="merge-switch" :class="{ 'is-on': settings.spawn_merge }" :disabled="!settings.animation" :aria-pressed="settings.spawn_merge" :aria-label="$t('g2048.settings_spawn')" @click="toggle_setting('spawn_merge')"><i></i></button>
                            </div>
                            <div class="merge-setting-row is-sub">
                                <div class="merge-setting-copy">
                                    <strong>{{ $t('g2048.settings_overlay') }}</strong>
                                    <span>{{ $t('g2048.settings_overlay_hint') }}</span>
                                </div>
                                <button type="button" class="merge-switch" :class="{ 'is-on': settings.overlay }" :disabled="!settings.animation" :aria-pressed="settings.overlay" :aria-label="$t('g2048.settings_overlay')" @click="toggle_setting('overlay')"><i></i></button>
                            </div>
                        </div>
                        <div class="merge-setting-row">
                            <div class="merge-setting-copy">
                                <strong>{{ $t('g2048.settings_sound') }}</strong>
                                <span>{{ $t('g2048.settings_sound_hint') }}</span>
                            </div>
                            <button type="button" class="merge-switch" :class="{ 'is-on': !muted }" :aria-pressed="!muted" :aria-label="$t('g2048.settings_sound')" @click="toggle_sound"><i></i></button>
                        </div>
                        <div class="merge-setting-row is-language">
                            <div class="merge-setting-copy">
                                <strong>{{ $t('g2048.settings_language') }}</strong>
                                <span>{{ $t('g2048.settings_language_hint') }}</span>
                            </div>
                            <div class="merge-lang-group">
                                <button type="button" :class="{ 'is-active': locale === 'zh_cn' }" @click="change_locale('zh_cn')">{{ $t('g2048.lang_zh_cn') }}</button>
                                <button type="button" :class="{ 'is-active': locale === 'en' }" @click="change_locale('en')">{{ $t('g2048.lang_en') }}</button>
                                <button type="button" :class="{ 'is-active': locale === 'ja' }" @click="change_locale('ja')">{{ $t('g2048.lang_ja') }}</button>
                            </div>
                        </div>
                    </div>
                    <div class="merge-actions">
                        <button type="button" class="merge-primary" @click="close_settings">{{ $t('g2048.settings_done') }}</button>
                    </div>
                </div>
            </div>
        </div>

        <div class="merge-hint-row">
            <span><kbd>{{ $t('g2048.key_keys') }}</kbd>{{ $t('g2048.hint_keys') }}</span>
            <span><kbd>{{ $t('g2048.key_touch') }}</kbd>{{ $t('g2048.hint_touch') }}</span>
            <span>{{ $t('g2048.hint_goal') }}</span>
        </div>
    </div>
</template>
