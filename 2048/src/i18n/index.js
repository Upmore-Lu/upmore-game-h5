// 2048 独立三语模块 中英日文案由游戏自己维护
import { ref } from 'vue';

const LOCALE_STORAGE_KEY = 'upmore-game-2048-locale';
const SUPPORTED_LOCALES = ['zh_cn', 'en', 'ja'];

const messages = {
    zh_cn: {
        g2048: {
            coming_soon: '游戏暂未开放',
            disabled: '游戏暂不可用',
            size: '棋盘尺寸',
            score: '得分',
            best: '最高分',
            max_tile: '最大方块',
            restart: '重新开始',
            setup_title: '选择棋盘尺寸开始游戏',
            setup_desc: '开局前选择经典 4×4、5×5、8×8 或自定义 3×3 至 12×12 棋盘；每个尺寸独立记录最佳成绩。',
            custom: '自定义',
            custom_size_label: '棋盘边长',
            custom_tip: '支持 3 到 12 的整数尺寸',
            custom_error_range: '棋盘尺寸需为 3-12 的整数',
            size_desc_custom: '3×3 至 12×12 · 自由尺寸',
            close_dialog: '关闭对话框',
            start: '开始 2048',
            starting: '准备对局...',
            continue_game: '继续当前对局',
            start_fail: '开始对局失败，请稍后再试',
            submit_fail: '成绩提交失败，可稍后重新提交',
            win_title: '合成 2048 了！',
            win_desc: '不会限制上限，可继续合成 4096、8192 及更高分，或重新开始当前尺寸。',
            continue_play: '继续挑战',
            lose_title: '没有可移动的方块了',
            play_again: '再来一局',
            retry_submit: '重新提交',
            change_size: '切换尺寸',
            submitting: '提交成绩中...',
            rank_fmt: '总榜第 {rank} 名 · 共 {total} 位玩家',
            size_desc_3: '入门棋盘 · 轻松上手',
            size_desc_4: '经典棋盘 · 节奏紧凑',
            size_desc_5: '更宽空间 · 连击更爽',
            size_desc_6: '进阶棋盘 · 挑战高分',
            size_desc_7: '大棋盘 · 高分挑战',
            size_desc_8: '最大棋盘 · 极限挑战',
            key_keys: '方向键 / WASD',
            hint_keys: '移动方块',
            key_touch: '手机',
            hint_touch: '在棋盘上滑动',
            hint_goal: '相同数字相遇会合并，2048 只是里程碑，可继续合成 4096、8192 及更高',
            sound_on: '开启音效',
            sound_off: '关闭音效',
            settings: '游戏设置',
            settings_title: '游戏设置',
            settings_desc: '这些设置只属于 2048 本身，保存在当前浏览器中。',
            settings_animation: '动画效果',
            settings_animation_hint: '控制方块滑动、生成合并与弹窗动效',
            settings_slide: '方块滑动',
            settings_slide_hint: '方块移动时的滑动过渡动画',
            settings_spawn: '生成与合并高亮',
            settings_spawn_hint: '新方块生成与合并时的柔光高亮动画',
            settings_overlay: '弹窗过渡与背景模糊',
            settings_overlay_hint: '尺寸选择、胜利与结束弹窗的淡入过渡和背景模糊',
            settings_sound: '游戏音效',
            settings_sound_hint: '移动、合并、胜利与结束时的合成提示音',
            settings_language: '界面语言',
            settings_language_hint: '仅影响 2048 游戏内的文字',
            lang_zh_cn: '中文',
            lang_en: 'English',
            lang_ja: '日本語',
            settings_done: '完成',
            settings_on: '已开启',
            settings_off: '已关闭',
        },
    },
    en: {
        g2048: {
            coming_soon: 'Game coming soon',
            disabled: 'Game unavailable',
            size: 'Board size',
            score: 'Score',
            best: 'Best',
            max_tile: 'Max tile',
            restart: 'Restart',
            setup_title: 'Choose board size to start',
            setup_desc: 'Choose classic 4×4, 5×5, 8×8 or a custom board from 3×3 to 12×12; each size keeps its own best score.',
            custom: 'Custom',
            custom_size_label: 'Board size',
            custom_tip: 'Integer size from 3 to 12',
            custom_error_range: 'Board size must be an integer from 3 to 12',
            size_desc_custom: '3×3 to 12×12 · any size',
            close_dialog: 'Close dialog',
            start: 'Start 2048',
            starting: 'Preparing...',
            continue_game: 'Resume current game',
            start_fail: 'Failed to start game, please try again',
            submit_fail: 'Failed to submit score, you can retry later',
            win_title: '2048 reached!',
            win_desc: 'No cap — keep merging to 4096, 8192 and beyond, or restart this size.',
            continue_play: 'Keep playing',
            lose_title: 'No more moves',
            play_again: 'Play again',
            retry_submit: 'Retry submit',
            change_size: 'Change size',
            submitting: 'Submitting score...',
            rank_fmt: 'Rank #{rank} · {total} players',
            size_desc_3: 'Starter board · Easy going',
            size_desc_4: 'Classic board · Tight pace',
            size_desc_5: 'More space · Longer combos',
            size_desc_6: 'Advanced board · Chase high scores',
            size_desc_7: 'Large board · High score run',
            size_desc_8: 'Max board · Ultimate challenge',
            key_keys: 'Arrows / WASD',
            hint_keys: 'Move tiles',
            key_touch: 'Touch',
            hint_touch: 'Swipe on the board',
            hint_goal: 'Equal tiles merge; 2048 is a milestone — keep going for 4096, 8192 and beyond',
            sound_on: 'Turn sound on',
            sound_off: 'Turn sound off',
            settings: 'Game settings',
            settings_title: 'Game Settings',
            settings_desc: 'These settings belong to 2048 itself and are stored in this browser.',
            settings_animation: 'Animation effects',
            settings_animation_hint: 'Controls tile slide, spawn/merge and modal effects',
            settings_slide: 'Tile slide',
            settings_slide_hint: 'Slide transition when tiles move',
            settings_spawn: 'Spawn & merge highlight',
            settings_spawn_hint: 'Soft highlight animation for new and merged tiles',
            settings_overlay: 'Modal transition & blur',
            settings_overlay_hint: 'Fade transition and background blur for setup, win and game over dialogs',
            settings_sound: 'Game sound',
            settings_sound_hint: 'Synthesized tones for move, merge, win and game over',
            settings_language: 'Language',
            settings_language_hint: 'Only changes text inside the 2048 game',
            lang_zh_cn: '中文',
            lang_en: 'English',
            lang_ja: '日本語',
            settings_done: 'Done',
            settings_on: 'On',
            settings_off: 'Off',
        },
    },
    ja: {
        g2048: {
            coming_soon: 'ゲームは近日公開',
            disabled: 'ゲームは利用できません',
            size: '盤面サイズ',
            score: '得点',
            best: '最高得点',
            max_tile: '最大タイル',
            restart: 'やり直す',
            setup_title: '盤面サイズを選んで開始',
            setup_desc: '定番の 4×4、5×5、8×8、または 3×3 から 12×12 のカスタム盤面を選択できます。サイズごとに自己ベストを記録します。',
            custom: 'カスタム',
            custom_size_label: '盤面サイズ',
            custom_tip: '3 から 12 の整数サイズ',
            custom_error_range: '盤面サイズは 3-12 の整数で入力してください',
            size_desc_custom: '3×3 から 12×12 · 自由サイズ',
            close_dialog: 'ダイアログを閉じる',
            start: '2048 を開始',
            starting: '準備中...',
            continue_game: '現在の対局を続ける',
            start_fail: '対局の開始に失敗しました。後でもう一度お試しください',
            submit_fail: 'スコア送信に失敗しました。後で再送信できます',
            win_title: '2048 達成！',
            win_desc: '上限なし。4096・8192 以上も続けて合成できます。同じサイズでやり直すことも可能です。',
            continue_play: '続けて挑戦',
            lose_title: '移動できるタイルがなくなりました',
            play_again: 'もう一度',
            retry_submit: '再送信',
            change_size: 'サイズを変更',
            submitting: 'スコアを送信中...',
            rank_fmt: 'ランキング {rank} 位 · 全 {total} 名',
            size_desc_3: '入門盤面 · 気軽にプレイ',
            size_desc_4: '定番盤面 · テンポ良好',
            size_desc_5: '広い盤面 · 連続合体',
            size_desc_6: '上級盤面 · 高得点に挑戦',
            size_desc_7: '大型盤面 · ハイスコア挑戦',
            size_desc_8: '最大盤面 · 極限挑戦',
            key_keys: '方向キー / WASD',
            hint_keys: 'タイルを移動',
            key_touch: 'タッチ',
            hint_touch: '盤面をスワイプ',
            hint_goal: '同じ数字が合体。2048 は通過点で、4096・8192 以上も合成可能',
            sound_on: 'サウンドをオン',
            sound_off: 'サウンドをオフ',
            settings: 'ゲーム設定',
            settings_title: 'ゲーム設定',
            settings_desc: 'この設定は 2048 専用で、このブラウザに保存されます。',
            settings_animation: 'アニメーション効果',
            settings_animation_hint: 'タイルの移動・生成合体・ダイアログのエフェクト',
            settings_slide: 'タイルのスライド',
            settings_slide_hint: 'タイル移動時のスライドトランジション',
            settings_spawn: '生成と合体のハイライト',
            settings_spawn_hint: '新しいタイルと合体時の柔らかなハイライト',
            settings_overlay: 'ダイアログの遷移と背景ぼかし',
            settings_overlay_hint: 'サイズ選択・勝利・終了ダイアログのフェードと背景ぼかし',
            settings_sound: 'ゲームサウンド',
            settings_sound_hint: '移動・合体・勝利・終了時の合成効果音',
            settings_language: '表示言語',
            settings_language_hint: '2048 ゲーム内の文字だけに反映されます',
            lang_zh_cn: '中文',
            lang_en: 'English',
            lang_ja: '日本語',
            settings_done: '完了',
            settings_on: 'オン',
            settings_off: 'オフ',
        },
    },
};

function detect_initial_locale() {
    if( typeof window === 'undefined' ) {
        return 'zh_cn';
    }
    try {
        let saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        if( SUPPORTED_LOCALES.includes(saved) ) {
            return saved;
        }
    } catch (error) {
        // 忽略读取异常
    }
    let nav = String(navigator.language || navigator.userLanguage || 'zh-CN').toLowerCase();
    if( nav.startsWith('ja') ) return 'ja';
    if( nav.startsWith('zh') ) return 'zh_cn';
    if( nav.startsWith('en') ) return 'en';
    return 'zh_cn';
}

export const current_locale = ref(detect_initial_locale());

export function set_locale(locale) {
    if( !SUPPORTED_LOCALES.includes(locale) ) return;
    current_locale.value = locale;
    try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch (error) {
        // 忽略存储异常
    }
    if( typeof document !== 'undefined' ) {
        let html_lang = locale === 'zh_cn' ? 'zh-CN' : (locale === 'ja' ? 'ja' : 'en');
        document.documentElement.lang = html_lang;
    }
}

if( typeof document !== 'undefined' ) {
    document.documentElement.lang = current_locale.value === 'zh_cn' ? 'zh-CN' : (current_locale.value === 'ja' ? 'ja' : 'en');
}

function get_by_path(object, key_path) {
    let cur = object;
    let parts = String(key_path || '').split('.');
    for( let i = 0; i < parts.length; i ++ ) {
        if( cur && Object.prototype.hasOwnProperty.call(cur, parts[i]) ) {
            cur = cur[parts[i]];
        } else {
            return undefined;
        }
    }
    return cur;
}

export function t(key, params) {
    let locale = current_locale.value;
    let text = get_by_path(messages[locale] || messages.zh_cn, key);
    if( typeof text !== 'string' ) {
        text = get_by_path(messages.zh_cn, key);
    }
    if( typeof text !== 'string' ) {
        return key;
    }
    if( params && typeof params === 'object' ) {
        Object.keys(params).forEach(name => {
            text = text.replace(new RegExp('\\{' + name + '\\}', 'g'), String(params[name]));
        });
    }
    return text;
}

export function install_i18n(app) {
    app.config.globalProperties.$t = t;
}
