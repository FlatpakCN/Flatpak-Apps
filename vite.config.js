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
  },
})
