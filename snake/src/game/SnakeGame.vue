<!-- 贪吃蛇游戏组件 28×28固定棋盘与四种视觉风格与对局会话心跳与成绩提交 -->
<style src="./SnakeGame.scss" lang="scss" scoped></style>
<script src="./SnakeGame.js"></script>

<template>
    <div ref="root" class="snake-game" :class="{ 'is-disabled': disabled, 'is-playing': is_playing }">
        <div class="snake-toolbar">
            <div class="snake-toolbar-left">
                <span class="snake-mode-chip"><i></i>{{ mode_label_text }} · 28 × 28</span>
                <button type="button" class="snake-restart-btn" :disabled="start_loading || disabled" @click="restart_same_mode">{{ $t('Workbench.entertainment.snake.restart') }}</button>
                <button type="button" class="snake-icon-btn" :class="{ 'is-muted': muted }" :aria-label="muted ? $t('Workbench.entertainment.game.sound_on') : $t('Workbench.entertainment.game.sound_off')" :title="muted ? $t('Workbench.entertainment.game.sound_on') : $t('Workbench.entertainment.game.sound_off')" @pointerdown.stop @click.stop="toggle_sound">
                    <svg v-if="!muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11"/></svg>
                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>
                </button>
                <button type="button" class="snake-icon-btn" :disabled="!can_pause" :aria-label="is_paused ? $t('Workbench.entertainment.snake.resume') : $t('Workbench.entertainment.snake.pause')" :title="is_paused ? $t('Workbench.entertainment.snake.resume') : $t('Workbench.entertainment.snake.pause')" @pointerdown.stop @click.stop="toggle_pause">
                    <svg v-if="is_paused" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5.5v13l10-6.5-10-6.5Z"/></svg>
                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 6v12M16 6v12"/></svg>
                </button>
                <button type="button" class="snake-icon-btn" :aria-label="$t('Workbench.entertainment.game.settings')" :title="$t('Workbench.entertainment.game.settings')" @pointerdown.stop @click.stop="open_game_settings">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.7-1.3-1.7-3-2.1.8a7.5 7.5 0 0 0-2.6-1.5L14.3 3h-4.6l-.4 2.5a7.5 7.5 0 0 0-2.6 1.5l-2.1-.8-1.7 3 1.7 1.3a7.6 7.6 0 0 0 0 3l-1.7 1.3 1.7 3 2.1-.8a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4.6l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.1.8 1.7-3-1.7-1.3Z"/></svg>
                </button>
            </div>
            <div class="snake-hud">
                <span class="snake-chip is-green">{{ $t('Workbench.entertainment.snake.score') }} <b ref="scoreVal">0</b></span>
                <span class="snake-chip">{{ $t('Workbench.entertainment.snake.best') }} <b ref="bestVal">0</b></span>
                <span class="snake-chip is-blue">{{ $t('Workbench.entertainment.snake.length') }} <b ref="lengthVal">3</b></span>
            </div>
        </div>

        <div class="snake-board-shell">
            <div ref="boardWrap" class="snake-board-wrap" :class="{ 'is-over': dialog_type === 'over' && dialog_visible }">
                <canvas ref="board" :aria-label="$t('Workbench.entertainment.snake.board_label')" @touchstart="on_touchstart" @touchmove="on_touchmove" @touchend="on_touchend" @touchcancel="on_touchcancel"></canvas>

                <!-- 开始/暂停/结算面板 -->
                <div v-if="dialog_visible" class="snake-overlay">
                    <div class="snake-panel">
                        <template v-if="dialog_type === 'setup'">
                            <span class="snake-kicker">SNAKE / CLASSIC</span>
                            <h2>{{ $t('Workbench.entertainment.snake.title') }}</h2>
                            <p>{{ disabled ? disabled_text : $t('Workbench.entertainment.snake.setup_desc') }}</p>
                            <div class="snake-modes" role="group" :aria-label="$t('Workbench.entertainment.snake.mode_label')">
                                <button v-for="mode_item in mode_options" :key="mode_item.key" type="button" class="snake-mode" :class="{ 'is-active': setup_choice === mode_item.key }" :disabled="start_loading || disabled" @click="select_setup_mode(mode_item.key)">
                                    <strong>{{ mode_item.label }}</strong>
                                    <span>{{ mode_item.speed_text }}</span>
                                </button>
                            </div>
                            <button type="button" class="snake-primary" :disabled="disabled || start_loading" @click="confirm_start">{{ start_loading ? $t('Workbench.entertainment.snake.starting') : (disabled ? disabled_text : $t('Workbench.entertainment.snake.start')) }}</button>
                            <p v-if="start_error" class="snake-error">{{ start_error }}</p>
                            <div class="snake-overlay-hints">
                                <span><kbd>{{ $t('Workbench.entertainment.snake.key_arrows') }}</kbd> / <kbd>WASD</kbd></span>
                                <span><kbd>{{ $t('Workbench.entertainment.snake.key_space') }}</kbd> {{ $t('Workbench.entertainment.snake.hint_pause_short') }}</span>
                                <span>{{ $t('Workbench.entertainment.snake.hint_mobile_short') }}</span>
                            </div>
                        </template>

                        <template v-else-if="dialog_type === 'pause'">
                            <span class="snake-kicker">PAUSED</span>
                            <h2>{{ $t('Workbench.entertainment.snake.pause_title') }}</h2>
                            <p>{{ $t('Workbench.entertainment.snake.pause_desc') }}</p>
                            <div class="snake-actions">
                                <button type="button" class="snake-primary" @click="resume_game">{{ $t('Workbench.entertainment.snake.resume') }}</button>
                                <button type="button" class="snake-ghost" :disabled="start_loading" @click="restart_same_mode">{{ $t('Workbench.entertainment.snake.restart') }}</button>
                            </div>
                            <div class="snake-overlay-hints"><span><kbd>{{ $t('Workbench.entertainment.snake.key_space') }}</kbd> {{ $t('Workbench.entertainment.snake.hint_resume_short') }}</span></div>
                        </template>

                        <template v-else>
                            <span class="snake-kicker">GAME OVER</span>
                            <h2>{{ $t('Workbench.entertainment.snake.over_title') }}</h2>
                            <div class="snake-over-score"><span>{{ result_score_display }}</span><small>{{ $t('Workbench.entertainment.snake.score') }}</small></div>
                            <div v-if="new_record" class="snake-record">{{ $t('Workbench.entertainment.snake.new_record') }}</div>
                            <div class="snake-result-grid">
                                <div><span>{{ $t('Workbench.entertainment.snake.score') }}</span><b>{{ result_score_display }}</b></div>
                                <div><span>{{ $t('Workbench.entertainment.snake.length') }}</span><b>{{ final_length }}</b></div>
                                <div><span>{{ $t('Workbench.entertainment.snake.best') }}</span><b>{{ result_best_display }}</b></div>
                            </div>
                            <p v-if="submit_state === 'submitting'" class="snake-note">{{ $t('Workbench.entertainment.snake.submitting') }}</p>
                            <p v-else-if="submit_state === 'done' && rank" class="snake-note">{{ $t('Workbench.entertainment.snake.rank_fmt', { rank: rank, total: total_players }) }}</p>
                            <p v-if="submit_error" class="snake-error">{{ submit_error }}</p>
                            <div class="snake-actions">
                                <button type="button" class="snake-primary" :disabled="start_loading" @click="restart_same_mode">{{ $t('Workbench.entertainment.snake.play_again') }}</button>
                                <button v-if="submit_error" type="button" class="snake-ghost" @click="retry_submit">{{ $t('Workbench.entertainment.snake.retry_submit') }}</button>
                                <button type="button" class="snake-ghost" :disabled="start_loading" @click="enter_setup_mode">{{ $t('Workbench.entertainment.snake.change_mode') }}</button>
                            </div>
                        </template>
                    </div>
                </div>
            </div>
        </div>

        <div class="snake-mobile-hint">{{ $t('Workbench.entertainment.snake.mobile_hint') }}</div>
        <div class="snake-hint-row">
            <span><kbd>{{ $t('Workbench.entertainment.snake.key_arrows') }}</kbd> / <kbd>WASD</kbd> {{ $t('Workbench.entertainment.snake.hint_move') }}</span>
            <span><kbd>{{ $t('Workbench.entertainment.snake.key_space') }}</kbd> {{ $t('Workbench.entertainment.snake.hint_pause') }}</span>
            <span>{{ $t('Workbench.entertainment.snake.hint_rules') }}</span>
        </div>
    </div>
</template>
