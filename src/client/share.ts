// 房间页的二维码：和「复制邀请链接」并排一个按钮，点开是这个房间的码，扫了直接进房（二维码本地生成，src/client/qr.ts）
import { lang } from './i18n';
import { qrSvg } from './qr';

export const SHARE_TEXT = {
  zh: { qr: '二维码', qrTip: '扫码直接进这个房间', qrHide: '收起二维码', qrNote: '扫码进房间 {code}' },
  en: { qr: 'QR code', qrTip: 'Scan to join this room', qrHide: 'Hide QR code', qrNote: 'Scan to join room {code}' },
};
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const QR_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h3M21 18v3h-3M17.5 17.5h.01"/></svg>';

let open = false;
let cache = { url: '', svg: '' };
export const qrOpen = () => open;
export function toggleQr() { open = !open; }
/** 离开房间、换房间时收起 */
export function closeQr() { open = false; }

/** 「复制邀请链接」旁边的按钮 */
export function qrButton(): string {
  const T = SHARE_TEXT[lang];
  return `<button type="button" class="btn ghost sm qr-tog${open ? ' on' : ''}" data-act="qrToggle" aria-expanded="${open}" aria-controls="room-qr" title="${esc(open ? T.qrHide : T.qrTip)}">${QR_ICON}${esc(T.qr)}</button>`;
}
/** 展开的二维码（链接就是「复制邀请链接」复制的那条） */
export function qrPanel(url: string, code: string): string {
  if (!open) return '';
  const T = SHARE_TEXT[lang];
  if (cache.url !== url) cache = { url, svg: qrSvg(url, T.qrTip) };
  return `<div class="qrbox" id="room-qr" data-url="${esc(url)}"><div class="qr-img">${cache.svg}</div><span class="qr-note">${esc(T.qrNote.replace('{code}', code))}</span></div>`;
}
