// 冻住服务器推送、往页面里塞造好的状态：ting.pw.ts 等共用
import type { Page } from '@playwright/test';

export async function installFreeze(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    localStorage.setItem('mj-hint-off', '1');
    const w = window as any;
    w.__hold = false; w.__fake = false;
    const send0 = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, d: any) {
      if (w.__hold && typeof d === 'string' && d.includes('"act"')) return;
      return send0.call(this, d);
    };
    const Orig = WebSocket;
    class W extends Orig {
      constructor(u: string | URL, p?: string | string[]) { super(u, p); w.__ws = this; this.addEventListener('message', (e) => { try { const m = JSON.parse(String(e.data)); if (m.t === 'state' && !w.__fake) w.__last = m; } catch { /* ping */ } }); }
      set onmessage(fn: any) { super.onmessage = (e: MessageEvent) => { if (w.__hold && !w.__fake) return; fn(e); }; }
      get onmessage() { return super.onmessage; }
    }
    (window as any).WebSocket = W;
  });
}
