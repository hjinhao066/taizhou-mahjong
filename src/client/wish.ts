import { cleanWish, WISH_MAX } from '../theme-wish';
import { t } from './i18n';

// 草稿只留在当前标签页。重试复用请求号，直到玩家修改内容或服务器确认收到。
const key = 'mj-theme-wish';
function draft(): { text: string; id: string } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (typeof saved?.text === 'string' && saved.text.length <= WISH_MAX && typeof saved.id === 'string' && /^[\w-]{16,40}$/.test(saved.id)) return saved;
  } catch { /* 隐私模式 */ }
  return { text: '', id: '' };
}
let { text, id } = draft();
let state: 'wishSending' | 'wishDone' | 'wishFailed' | 'wishBusy' | '' = '';
function save() {
  try {
    if (text) sessionStorage.setItem(key, JSON.stringify({text, id}));
    else sessionStorage.removeItem(key);
  } catch { /* 本页仍可编辑和发送 */ }
}
export function wishForm() {
  return `<section class="wish">
    <h3><label for="theme-wish">${t('wishTitle')}</label></h3>
    <textarea rows="3" id="theme-wish" maxlength="${WISH_MAX}" placeholder="${t('wishPrompt')}" aria-describedby="wish-status"></textarea>
    <div class="wish-foot"><span class="wish-status" id="wish-status" role="status"></span>
    <button type="button" class="btn primary sm" data-act="sendWish">${t('wishSend')}</button></div>
  </section>`;
}
export function syncWish() {
  const input = document.querySelector<HTMLTextAreaElement>('#theme-wish');
  if (!input) return;
  if (input.value !== text) input.value = text;
  input.readOnly = state === 'wishSending';
  const form = input.closest('.wish')!;
  form.querySelector<HTMLButtonElement>('[data-act=sendWish]')!.disabled = input.readOnly || !cleanWish(text);
  form.querySelector('.wish-status')!.textContent = state ? t(state) : text.length + ' / ' + WISH_MAX;
}
export function editWish(value: string, newId: () => string) {
  if (text === value || state === 'wishSending') return;
  text = value;
  id = text ? newId() : '';
  state = '';
  save();
  syncWish();
}
export async function sendWish() {
  const message = cleanWish(text);
  if (state === 'wishSending' || !message || !id) return;
  state = 'wishSending';
  syncWish();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const result = await fetch('/api/theme-wish', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({id, text: message}), signal: controller.signal,
    });
    if (result.status === 204) {
      text = id = '';
      save();
      state = 'wishDone';
    } else state = result.status === 429 ? 'wishBusy' : 'wishFailed';
  } catch { state = 'wishFailed'; }
  finally { window.clearTimeout(timer); syncWish(); }
}
