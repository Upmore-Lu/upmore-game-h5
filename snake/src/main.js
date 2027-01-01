import { createApp } from 'vue';
import App from './App.vue';
import { install_i18n } from './i18n/index.js';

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
app.mount('#app');
