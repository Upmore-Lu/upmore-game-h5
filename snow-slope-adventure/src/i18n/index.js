// 游戏独立三语模块 中英日文案由游戏自己维护
import { ref } from 'vue';
import zh_cn from './messages/zh_cn.json';
import en from './messages/en.json';
import ja from './messages/ja.json';

const LOCALE_STORAGE_KEY = 'upmore-game-snow-slope-adventure-locale';
const SUPPORTED_LOCALES = ['zh_cn', 'en', 'ja'];

const messages = {
    zh_cn: zh_cn,
    en: en,
    ja: ja,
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
