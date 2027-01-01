import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

function copy_package_files() {
    return {
        name: 'copy-upmore-package-files',
        closeBundle() {
            const root = process.cwd();
            const dist = resolve(root, 'dist');
            if( !existsSync(dist) ) return;
            const manifest_source = resolve(root, 'manifest.json');
            if( existsSync(manifest_source) ) {
                copyFileSync(manifest_source, resolve(dist, 'manifest.json'));
            }
            // update_log 源文件放在 update_log_list/update_log.json 方便后续按版本切割 构建时仍输出到 dist 根目录供平台解析
            const update_log_source = resolve(root, 'update_log_list/update_log.json');
            if( existsSync(update_log_source) ) {
                copyFileSync(update_log_source, resolve(dist, 'update_log.json'));
            }
            // 基础信息与使用说明与开发说明放在项目根目录 构建时复制到 dist 根目录与 manifest.docs 路径保持一致
            ['基础信息.md', '使用说明.md', '开发说明.md'].forEach(function(file_name) {
                const doc_source = resolve(root, file_name);
                if( existsSync(doc_source) ) {
                    copyFileSync(doc_source, resolve(dist, file_name));
                }
            });
        },
    };
}

export default defineConfig({
    base: './',
    plugins: [
        vue(),
        copy_package_files(),
    ],
    server: {
        host: '127.0.0.1',
        port: 5302,
    },
    preview: {
        host: '127.0.0.1',
        port: 5302,
    },
});
