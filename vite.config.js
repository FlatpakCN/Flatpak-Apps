import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  css: {
    postcss: {
      plugins: [
        {
          // 统一 @font-face 的 font-display 为 swap：
          // bootstrap-icons 默认声明 block，慢网下图标会隐形约 2s（Lighthouse 扣分项）
          postcssPlugin: 'force-font-display-swap',
          AtRule(rule) {
            if (rule.name !== 'font-face') return
            let decl = null
            for (const node of rule.nodes) {
              if (node.prop === 'font-display') {
                decl = node
                break
              }
            }
            if (decl) decl.value = 'swap'
            else rule.append({ prop: 'font-display', value: 'swap' })
          },
        },
      ],
    },
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'production'),
  },
  clearScreen: false,
  build: {
    chunkSizeWarningLimit: 600,
  },
  server: {
    port: 5273,
    strictPort: true,
    // 本地联调后端：localStorage 里把 api_base 置空（''）时 apiFetch 走相对路径
    // /api/v2/*，由这里的代理转发到本地后端（默认 localhost:3001，可用
    // DEV_API_TARGET 覆盖）；api_base 保持默认时请求直达远程 API，不经过代理
    proxy: {
      '/api': {
        target: process.env.DEV_API_TARGET || 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
