<style src="./App.scss" lang="scss"></style>

<template>
    <div class="game-2048-app">
        <main class="game-2048-shell">
            <Game2048 :active="host_active" @started="on_game_started" />
        </main>
    </div>
</template>

<script>
import Game2048 from './game/Game2048.vue';
import { gameBridge } from './platform/bridge.js';

export default {
    name: 'App',
    components: { Game2048 },
    data() {
        return {
            host_active: true, // 宿主嵌入时当前页签与页面是否处于激活状态
        };
    },
    mounted() {
        this.bound_host_message = this.on_host_message.bind(this);
        window.addEventListener('message', this.bound_host_message);
    },
    beforeUnmount() {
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
    },
};
</script>
