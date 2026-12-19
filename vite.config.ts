import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** 把权限台账一起复制到 dist，页面与 e2e 读的是同一份文件 */
function emitLedger(): Plugin {
  return {
    name: 'emit-permissions-ledger',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'permissions-ledger.json',
        source: readFileSync(resolve(__dirname, 'permissions-ledger.json'), 'utf-8'),
      });
    },
  };
}

// 产物直接落在 dist/，newtab.html 与 manifest.json 同级，
// 这样 edge://extensions「加载解压缩的扩展」选 dist 即可运行。
export default defineConfig({
  base: './',
  plugins: [react(), emitLedger()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome120',
    // 扩展页只允许本地资源：不做线上 CDN、不拆远程 chunk
    assetsInlineLimit: 4096,
    rollupOptions: {
      input: resolve(__dirname, 'newtab.html'),
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        // 把不常变的运行时拆出去：改一次卡片代码，用户不用重新下载整个 React + 动效库
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/]node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/.test(id)) return 'motion';
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|zustand)[\\/]/.test(id)) return 'runtime';
          return 'vendor';
        },
      },
    },
  },
  server: { port: 5178 },
});
