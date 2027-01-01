<!-- 扫雷游戏组件 经典灰白面板与多档难度与对局会话与分难度榜单接入 -->
<style src="./Minesweeper.scss" lang="scss" scoped></style>
<script src="./Minesweeper.js"></script>

<template>
    <div ref="root" class="mine-game" :class="{ 'is-disabled': disabled, 'font-style-modern': font_style === 'modern', 'font-style-classic': font_style === 'classic' }">
        <div class="mine-toolbar">
            <div class="mine-pills" role="group" :aria-label="$t('Workbench.entertainment.mine.difficulty')">
                <button v-for="item in mode_list" :key="item.key" type="button" :class="{ 'is-active': is_mode_active(item.key) }" :disabled="start_loading" @click="open_setup(item.key)">{{ mode_label(item.key) }} <template v-if="mode_config(item.key).cols">{{ mode_config(item.key).cols }}×{{ mode_config(item.key).rows }}</template></button>
                <button type="button" :class="{ 'is-active': board_mode.indexOf('custom:') === 0 }" :disabled="start_loading" @click="open_setup('custom')">{{ mode_label('custom') }} <template v-if="board_mode.indexOf('custom:') === 0">{{ preset_info.cols }}×{{ preset_info.rows }}</template></button>
            </div>
            <div class="mine-mode-switch" role="group" :aria-label="$t('Workbench.entertainment.mine.mode_group')">
                <button type="button" :class="{ 'is-active': !flag_mode }" @click="set_flag_mode(false)">{{ $t('Workbench.entertainment.mine.mode_open') }}</button>
                <button type="button" :class="{ 'is-active': flag_mode }" @click="set_flag_mode(true)">{{ $t('Workbench.entertainment.mine.mode_flag') }}</button>
            </div>
            <button type="button" class="mine-sound-btn" :class="{ 'is-muted': muted }" :aria-label="muted ? $t('Workbench.entertainment.game.sound_on') : $t('Workbench.entertainment.game.sound_off')" :title="muted ? $t('Workbench.entertainment.game.sound_on') : $t('Workbench.entertainment.game.sound_off')" @pointerdown.stop @click.stop="toggle_sound">
                <svg v-if="!muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" /></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></svg>
            </button>
            <button type="button" class="mine-settings-btn" :aria-label="$t('Workbench.entertainment.game.settings')" :title="$t('Workbench.entertainment.game.settings')" @pointerdown.stop @click.stop="open_game_settings">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z" /><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.7-1.3-1.7-3-2.1.8a7.5 7.5 0 0 0-2.6-1.5L14.3 3h-4.6l-.4 2.5a7.5 7.5 0 0 0-2.6 1.5l-2.1-.8-1.7 3 1.7 1.3a7.6 7.6 0 0 0 0 3l-1.7 1.3 1.7 3 2.1-.8a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4.6l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.1.8 1.7-3-1.7-1.3Z" /></svg>
            </button>
            <span class="mine-mode-tip" :class="{ 'is-flag': flag_mode }">{{ flag_mode ? $t(touch_device ? 'Workbench.entertainment.mine.flag_tip_touch' : 'Workbench.entertainment.mine.flag_tip') : $t(touch_device ? 'Workbench.entertainment.mine.open_tip_touch' : 'Workbench.entertainment.mine.open_tip') }}</span>
        </div>

        <div ref="arena" class="mine-arena">
            <!-- 棋盘超出可视区域时展示的小屏操作提示 可关闭 -->
            <div v-if="small_tip_visible" class="mine-small-tip" role="status">
                <svg class="mine-small-tip-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.2 21.2 19.8H2.8L12 4.2Z" /><path d="M12 10v4.4M12 17.1v.2" /></svg>
                <span class="mine-small-tip-text">{{ $t('Workbench.entertainment.mine.small_tip') }}</span>
                <button type="button" class="mine-small-tip-close" :aria-label="$t('Workbench.entertainment.mine.small_tip_close')" @click="close_small_tip">×</button>
            </div>
            <!-- 经典 Windows 扫雷面板 -->
            <div class="win-panel">
                <div class="win-status">
                    <div ref="ledMines" class="led-box"></div>
                    <button type="button" class="smiley" :class="{ 'is-pressed': face === 'surprised' }" :aria-label="$t('Workbench.entertainment.mine.restart')" @click="on_smiley_click" v-html="face_html"></button>
                    <div ref="ledTime" class="led-box is-right"></div>
                </div>
                <div class="win-board-frame">
                    <div class="mine-scroll-shell" :class="{ 'has-v': overflow_y, 'has-h': overflow_x }">
                        <div ref="scroll" class="mine-scroll" @scroll="sync_scroll_thumbs">
                            <div ref="board" class="mine-board" :class="{ 'is-flag-mode': flag_mode }" @contextmenu.prevent @selectstart.prevent @dragstart.prevent @touchstart="on_board_touchstart" @pointerdown="on_board_pointerdown" @pointermove="on_board_pointermove"></div>
                        </div>
                        <!-- 经典风格垂直滚动条 棋盘高度超出时出现 -->
                        <div class="mine-vbar">
                            <button type="button" class="mine-sbtn" :aria-label="$t('Workbench.entertainment.mine.scroll_up')" @click="scroll_by('y', -1)">▲</button>
                            <div ref="vtrack" class="mine-track" @pointerdown.prevent="on_track_down('y', $event)">
                                <button type="button" ref="vthumb" class="mine-thumb" :aria-label="$t('Workbench.entertainment.mine.scroll_vertical')" @pointerdown.stop.prevent="on_thumb_down('y', $event)"></button>
                            </div>
                            <button type="button" class="mine-sbtn" :aria-label="$t('Workbench.entertainment.mine.scroll_down')" @click="scroll_by('y', 1)">▼</button>
                        </div>
                        <!-- 经典风格水平滚动条 棋盘宽度超出时出现 -->
                        <div class="mine-hbar">
                            <button type="button" class="mine-sbtn" :aria-label="$t('Workbench.entertainment.mine.scroll_left')" @click="scroll_by('x', -1)">◀</button>
                            <div ref="htrack" class="mine-track is-h" @pointerdown.prevent="on_track_down('x', $event)">
                                <button type="button" ref="hthumb" class="mine-thumb" :aria-label="$t('Workbench.entertainment.mine.scroll_horizontal')" @pointerdown.stop.prevent="on_thumb_down('x', $event)"></button>
                            </div>
                            <button type="button" class="mine-sbtn" :aria-label="$t('Workbench.entertainment.mine.scroll_right')" @click="scroll_by('x', 1)">▶</button>
                        </div>
                        <div class="mine-corner"></div>
                    </div>
                </div>
            </div>

            <!-- 难度选择与结算弹窗 覆盖在游戏区域内 -->
            <div v-if="dialog_visible" class="mine-overlay">
                <div class="win-dialog">
                    <div class="win-dialog-title">
                        <span>{{ $t('Workbench.entertainment.mine.dialog_title') }}</span>
                        <button v-if="dialog_closable" type="button" class="win-dialog-x" :aria-label="$t('Workbench.entertainment.mine.close_dialog')" @click="close_dialog">×</button>
                    </div>
                    <!-- 开局前选择难度 -->
                    <div v-if="dialog_type === 'setup'" class="win-dialog-body">
                        <p class="win-dialog-text">{{ disabled ? disabled_text : $t('Workbench.entertainment.mine.setup_desc') }}</p>
                        <div class="win-options">
                            <button v-for="item in setup_options" :key="item.key" type="button" class="win-option" :class="{ 'is-active': setup_choice === item.key }" @click="select_setup_mode(item.key)">
                                <span><b>{{ mode_label(item.key) }}</b> · {{ item.cols }}×{{ item.rows }} · {{ item.mines }} {{ $t('Workbench.entertainment.mine.mine_unit') }}</span>
                            </button>
                        </div>
                        <div v-if="setup_choice === 'custom'" class="win-custom">
                            <label>
                                <span>{{ $t('Workbench.entertainment.mine.custom_cols') }}</span>
                                <input type="number" min="5" max="60" step="1" :aria-label="$t('Workbench.entertainment.mine.custom_cols')" :value="custom_cols" @input="on_custom_input('custom_cols', $event)">
                            </label>
                            <label>
                                <span>{{ $t('Workbench.entertainment.mine.custom_rows') }}</span>
                                <input type="number" min="5" max="60" step="1" :aria-label="$t('Workbench.entertainment.mine.custom_rows')" :value="custom_rows" @input="on_custom_input('custom_rows', $event)">
                            </label>
                            <label>
                                <span>{{ $t('Workbench.entertainment.mine.custom_mines') }}</span>
                                <input type="number" min="1" max="999" step="1" :aria-label="$t('Workbench.entertainment.mine.custom_mines')" :value="custom_mines" @input="on_custom_input('custom_mines', $event)">
                            </label>
                            <p class="win-custom-tip">{{ $t('Workbench.entertainment.mine.custom_tip') }}</p>
                            <p v-if="custom_error" class="win-error">{{ custom_error }}</p>
                        </div>
                        <p v-if="start_error" class="win-error">{{ start_error }}</p>
                        <div class="win-dialog-actions">
                            <button type="button" class="win-btn is-primary" :disabled="disabled || start_loading" @click="confirm_start">{{ start_loading ? $t('Workbench.entertainment.mine.starting') : $t('Workbench.entertainment.mine.start') }}</button>
                            <button v-if="can_cancel_setup" type="button" class="win-btn" @click="close_dialog">{{ $t('Workbench.entertainment.mine.continue_game') }}</button>
                        </div>
                    </div>
                    <!-- 结算 -->
                    <div v-else class="win-dialog-body">
                        <h3 class="win-result-title">{{ result_won ? $t('Workbench.entertainment.mine.win_title') : $t('Workbench.entertainment.mine.lose_title') }}</h3>
                        <div class="win-result-grid">
                            <div><span>{{ $t('Workbench.entertainment.mine.difficulty') }}</span><b>{{ mode_label(current_mode) }} {{ current_preset_info.cols }}×{{ current_preset_info.rows }}</b></div>
                            <div><span>{{ $t('Workbench.entertainment.mine.time') }}</span><b>{{ fmt_time(elapsed) }}</b></div>
                            <div><span>{{ $t('Workbench.entertainment.mine.best') }}</span><b>{{ best_display }}</b></div>
                        </div>
                        <p v-if="result_won && new_best" class="win-new-best">{{ $t('Workbench.entertainment.mine.new_best') }}</p>
                        <p v-if="result_won && submit_state === 'submitting'" class="win-submit-note">{{ $t('Workbench.entertainment.mine.submitting') }}</p>
                        <p v-else-if="result_won && submit_state === 'done' && rank" class="win-submit-note">{{ $t('Workbench.entertainment.mine.rank_fmt', { rank: rank, total: total_players }) }}</p>
                        <p v-if="submit_error" class="win-error">{{ submit_error }}</p>
                        <div class="win-dialog-actions">
                            <button type="button" class="win-btn is-primary" :disabled="start_loading" @click="restart_same_mode">{{ result_won ? $t('Workbench.entertainment.mine.play_again') : $t('Workbench.entertainment.mine.retry') }}</button>
                            <button v-if="submit_error" type="button" class="win-btn" @click="retry_submit">{{ $t('Workbench.entertainment.mine.retry_submit') }}</button>
                            <button type="button" class="win-btn" @click="open_setup(current_mode)">{{ $t('Workbench.entertainment.mine.change_mode') }}</button>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div class="mine-hint-row">
            <span class="is-desktop-hint"><kbd>{{ $t('Workbench.entertainment.mine.key_left') }}</kbd>{{ $t('Workbench.entertainment.mine.hint_open') }}</span>
            <span class="is-desktop-hint"><kbd>{{ $t('Workbench.entertainment.mine.key_right') }}</kbd>{{ $t('Workbench.entertainment.mine.hint_flag') }}</span>
            <span class="is-desktop-hint"><kbd>{{ $t('Workbench.entertainment.mine.key_number') }}</kbd>{{ $t('Workbench.entertainment.mine.hint_chord') }}</span>
            <span><kbd>{{ $t('Workbench.entertainment.mine.key_touch') }}</kbd>{{ $t('Workbench.entertainment.mine.hint_touch') }}</span>
            <span><kbd>{{ $t('Workbench.entertainment.mine.key_smiley') }}</kbd>{{ $t('Workbench.entertainment.mine.hint_smiley') }}</span>
        </div>
    </div>
</template>
