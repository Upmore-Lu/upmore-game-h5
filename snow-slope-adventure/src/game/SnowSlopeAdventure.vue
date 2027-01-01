<!-- 雪坡大冒险 网页滑雪跑酷游戏组件 携带对局会话与心跳与成绩提交与全屏适配 -->
<style src="./SnowSlopeAdventure.scss" lang="scss" scoped></style>
<script src="./SnowSlopeAdventure.js"></script>

<template>
    <div ref="gameRoot" class="snow-game" :class="{ 'is-fullscreen': is_fullscreen, 'is-playing': game_state === 'playing' }">
        <div ref="stage" class="snow-stage" :class="{ 'has-overlay': game_state !== 'playing' }" @pointerdown="on_stage_pointerdown" @touchstart="on_stage_touchstart" @contextmenu.prevent @selectstart.prevent @dragstart.prevent @gesturestart.prevent>
            <!-- 游戏画布 -->
            <canvas ref="canvas" class="snow-canvas"></canvas>

            <!-- 顶部 HUD 数据条 -->
            <div ref="hud_bar" class="snow-hud" aria-live="off">
                <div class="hud-item is-score">
                    <span>{{ $t('Workbench.entertainment.game.score') }}</span>
                    <strong ref="hud_score"></strong>
                </div>
                <div class="hud-item">
                    <span>{{ $t('Workbench.entertainment.game.distance') }}</span>
                    <strong ref="hud_distance"></strong>
                </div>
                <div class="hud-item is-coin">
                    <span>{{ $t('Workbench.entertainment.game.coins') }}</span>
                    <strong ref="hud_coins"></strong>
                </div>
                <div class="hud-item">
                    <span>{{ $t('Workbench.entertainment.game.flips') }}</span>
                    <strong ref="hud_flips"></strong>
                </div>
                <div class="hud-item is-best">
                    <span>{{ $t('Workbench.entertainment.game.best') }}</span>
                    <strong ref="hud_best"></strong>
                </div>
            </div>

            <!-- 生效道具状态 -->
            <div v-if="hud.shield || hud.magnet > 0" class="snow-buffs" aria-live="polite">
                <span v-if="hud.shield" class="snow-buff is-shield">
                    <span class="snow-buff-name">{{ $t('Workbench.entertainment.game.buff_shield') }}</span>
                    <span class="snow-buff-bar"><i ref="shield_bar"></i></span>
                </span>
                <span v-if="hud.magnet > 0" class="snow-buff is-magnet">
                    <span class="snow-buff-name">{{ $t('Workbench.entertainment.game.buff_magnet') }}</span>
                    <span class="snow-buff-bar"><i ref="magnet_bar"></i></span>
                </span>
            </div>

            <!-- 右上角控制按钮 -->
            <div class="snow-top-actions">
                <button type="button" class="snow-icon-btn" :aria-label="$t('Workbench.entertainment.game.settings')" :title="$t('Workbench.entertainment.game.settings')" @pointerdown.stop @click.stop="open_game_settings">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z" /><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.7-1.3-1.7-3-2.1.8a7.5 7.5 0 0 0-2.6-1.5L14.3 3h-4.6l-.4 2.5a7.5 7.5 0 0 0-2.6 1.5l-2.1-.8-1.7 3 1.7 1.3a7.6 7.6 0 0 0 0 3l-1.7 1.3 1.7 3 2.1-.8a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4.6l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.1.8 1.7-3-1.7-1.3Z" /></svg>
                </button>
                <button type="button" class="snow-icon-btn" :aria-label="hud.muted ? $t('Workbench.entertainment.game.sound_on') : $t('Workbench.entertainment.game.sound_off')" :title="hud.muted ? $t('Workbench.entertainment.game.sound_on') : $t('Workbench.entertainment.game.sound_off')" @pointerdown.stop @click.stop="toggle_mute">
                    <svg v-if="!hud.muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" /></svg>
                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></svg>
                </button>
                <button v-if="game_state === 'playing' || game_state === 'paused'" type="button" class="snow-icon-btn" :aria-label="game_state === 'paused' ? $t('Workbench.entertainment.game.resume') : $t('Workbench.entertainment.game.pause')" :title="game_state === 'paused' ? $t('Workbench.entertainment.game.resume') : $t('Workbench.entertainment.game.pause')" @pointerdown.stop @click.stop="toggle_pause">
                    <svg v-if="game_state !== 'paused'" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z" /></svg>
                    <svg v-else viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6L19 12z" /></svg>
                </button>
            </div>

            <!-- 危险提示条 独立于按钮列与 HUD 居中展示 -->
            <div ref="danger_bar" class="snow-danger" :class="{ 'is-on': hud.danger && game_state === 'playing' }" role="status" aria-live="polite">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.2 21.2 19.8H2.8L12 4.2Z" /><path d="M12 10v4.4M12 17.1v.2" /></svg>
                <span>{{ $t('Workbench.entertainment.game.danger') }}</span>
            </div>

            <!-- 开始遮罩 -->
            <div v-if="game_state === 'ready' || game_state === 'starting'" class="snow-overlay is-start">
                <div class="overlay-card">
                    <span class="overlay-kicker">SNOW SLOPE ADVENTURE</span>
                    <h3>{{ $t('Workbench.entertainment.game.title') }}</h3>
                    <p>{{ disabled ? disabled_text : $t('Workbench.entertainment.game.start_desc') }}</p>
                    <div class="overlay-hints is-desktop">
                        <span><kbd>{{ $t('Workbench.entertainment.game.key_space') }}</kbd>{{ $t('Workbench.entertainment.game.hint_jump') }}</span>
                        <span><kbd>{{ $t('Workbench.entertainment.game.key_flip') }}</kbd>{{ $t('Workbench.entertainment.game.hint_flip') }}</span>
                        <span><kbd>{{ $t('Workbench.entertainment.game.key_dive') }}</kbd>{{ $t('Workbench.entertainment.game.hint_dive') }}</span>
                        <span><kbd>{{ $t('Workbench.entertainment.game.key_pause') }}</kbd>{{ $t('Workbench.entertainment.game.hint_pause') }}</span>
                    </div>
                    <div class="overlay-hints is-touch">
                        <span><kbd>{{ $t('Workbench.entertainment.game.key_touch_tap') }}</kbd>{{ $t('Workbench.entertainment.game.hint_jump') }}</span>
                        <span><kbd>{{ $t('Workbench.entertainment.game.key_touch_hold') }}</kbd>{{ $t('Workbench.entertainment.game.hint_flip') }}</span>
                        <span><kbd>{{ $t('Workbench.entertainment.game.key_touch_dive_btn') }}</kbd>{{ $t('Workbench.entertainment.game.hint_dive') }}</span>
                    </div>
                    <button type="button" class="overlay-primary" :disabled="disabled || game_state === 'starting'" @click.stop="begin_play" @pointerdown.stop>
                        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10-6.5-10-6.5Z" /></svg>
                        <span>{{ disabled ? disabled_text : (game_state === 'starting' ? $t('Workbench.entertainment.game.starting') : $t('Workbench.entertainment.game.start')) }}</span>
                    </button>
                    <p v-if="start_error" class="overlay-error">{{ start_error }}</p>
                </div>
            </div>

            <!-- 暂停遮罩 -->
            <div v-if="game_state === 'paused'" class="snow-overlay is-pause">
                <div class="overlay-card is-compact">
                    <span class="overlay-kicker">PAUSED</span>
                    <h3>{{ $t('Workbench.entertainment.game.paused_title') }}</h3>
                    <p>{{ $t('Workbench.entertainment.game.paused_desc') }}</p>
                    <div class="overlay-actions">
                        <button type="button" class="overlay-primary" @click.stop="toggle_pause" @pointerdown.stop>
                            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10-6.5-10-6.5Z" /></svg>
                            <span>{{ $t('Workbench.entertainment.game.resume') }}</span>
                        </button>
                        <button type="button" class="overlay-ghost" @click.stop="restart_game" @pointerdown.stop>{{ $t('Workbench.entertainment.game.restart') }}</button>
                    </div>
                </div>
            </div>

            <!-- 结算遮罩 内容区独立滚动 底部操作按钮固定可见 -->
            <div v-if="game_state === 'result'" class="snow-overlay is-result">
                <div class="overlay-card is-result-card">
                    <div class="overlay-result-scroll">
                        <span class="overlay-kicker">{{ result.is_new_best ? 'NEW BEST' : 'RESULT' }}</span>
                        <h3>{{ $t('Workbench.entertainment.game.result_title') }}</h3>
                        <div class="result-score-row">
                            <strong>{{ result.score }}</strong>
                            <span>{{ $t('Workbench.entertainment.game.score') }}</span>
                        </div>
                        <div class="result-grid">
                            <div><span>{{ $t('Workbench.entertainment.game.distance') }}</span><b>{{ result.distance }}m</b></div>
                            <div><span>{{ $t('Workbench.entertainment.game.coins') }}</span><b>{{ result.coins }}</b></div>
                            <div><span>{{ $t('Workbench.entertainment.game.flips') }}</span><b>{{ result.flips }}</b></div>
                            <div><span>{{ $t('Workbench.entertainment.game.best') }}</span><b>{{ result.best_score }}</b></div>
                        </div>
                        <p v-if="result.rank" class="result-rank">{{ $t('Workbench.entertainment.game.result_rank_fmt', { rank: result.rank, total: result.total_players }) }}</p>
                        <p v-if="result.crash_reason" class="result-reason">{{ $t('Workbench.entertainment.game.crash_reason_fmt', { reason: crash_reason_label(result.crash_reason) }) }}</p>
                        <p v-if="result.guest" class="result-guest-tip">{{ result.guest_login_tip }}</p>
                        <p v-if="submit_error" class="overlay-error">{{ submit_error }}</p>
                    </div>
                    <div class="overlay-actions">
                        <button type="button" class="overlay-primary" :disabled="submit_state === 'submitting'" @click.stop="restart_game" @pointerdown.stop>
                            <span>{{ submit_state === 'submitting' ? $t('Workbench.entertainment.game.submitting') : $t('Workbench.entertainment.game.play_again') }}</span>
                        </button>
                        <button v-if="submit_error" type="button" class="overlay-ghost" @click.stop="retry_submit" @pointerdown.stop>{{ $t('Workbench.entertainment.game.retry_submit') }}</button>
                        <p v-if="submit_state !== 'submitting'" class="result-hotkey-hint">{{ $t('Workbench.entertainment.game.result_hotkey_hint') }}</p>
                    </div>
                </div>
            </div>

            <!-- 移动端触屏操作提示与像素风俯冲按键 -->
            <button v-if="game_state === 'playing'" type="button" class="dive-btn" :class="{ 'is-down': hud.diving }" :aria-label="$t('Workbench.entertainment.game.dive')" :aria-pressed="hud.diving ? 'true' : 'false'" @pointerdown.stop.prevent="on_dive_pointerdown($event)" @pointerup.stop.prevent="on_dive_pointer_release($event)" @pointercancel.stop.prevent="on_dive_pointer_release($event)" @lostpointercapture="on_dive_pointer_release($event)" @contextmenu.prevent>
                <span class="dive-arrow"><svg viewBox="0 0 12 8" shape-rendering="crispEdges" aria-hidden="true"><path d="M0 0h4v2h4V0h4v2h-2v2h-2v2H6V4H2V2H0Z" fill="currentColor" /></svg></span>
                <span>{{ $t('Workbench.entertainment.game.dive') }}</span>
            </button>
        </div>
    </div>
</template>
