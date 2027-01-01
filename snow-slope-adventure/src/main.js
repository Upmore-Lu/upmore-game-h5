import { createApp } from 'vue';
import App from './App.vue';
import { install_i18n } from './i18n/index.js';

// 独立运行时的轻量提示条 兼容平台 $upmore_message 调用签名
function show_game_message(message, duration, ...args) {
    if( !message ) return null;
    let type = 'info';
    args.forEach(function(item) {
        if( item && typeof item === 'object' && item.type ) {
            type = String(item.type);
        }
    });
    let container = document.querySelector('.game-toast-container');
    if( !container ) {
        container = document.createElement('div');
        container.className = 'game-toast-container';
        document.body.appendChild(container);
    }
    let node = document.createElement('div');
    node.className = 'game-toast is-' + type;
    node.textContent = String(message);
    container.appendChild(node);
    let delay = Number(duration) > 0 ? Number(duration) : 3000;
    return window.setTimeout(function() {
        if( node.parentNode ) node.parentNode.removeChild(node);
    }, delay);
}

// 被平台详情页 iframe 嵌入时标记 便于外壳避让平台悬浮按钮与铺满视口
try {
    if( typeof window !== 'undefined' && window.self !== window.top ) {
        document.documentElement.classList.add('is-embedded');
    }
} catch (error) {
    // 跨域访问受限时按独立运行处理
}

const app = createApp(App);
install_i18n(app);
app.config.globalProperties.$upmore_message = show_game_message;
app.mount('#app');
