import Vditor from 'vditor';
import 'vditor/dist/index.css';
import 'vditor/dist/js/i18n/zh_CN.js';
import 'vditor/dist/js/icons/ant.js';
import luteUrl from 'vditor/dist/js/lute/lute.min.js?url';

// Vditor 的 Lute 解析器需要作为普通脚本运行。主评论和回复共用同一份本站资源。
let pending;
export async function loadEditor() {
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = luteUrl;
      script.onload = () => {
        script.id = 'vditorLuteScript';
        resolve();
      };
      script.onerror = () => {
        script.remove();
        pending = undefined;
        reject(new Error('无法加载 Markdown 解析器'));
      };
      document.head.append(script);
    });
  }
  await pending;
  return Vditor;
}
