// 客户端和收件箱按同一长度（textarea 的 UTF-16 maxlength）校验。
export const WISH_MAX = 240;
export function cleanWish(value: unknown): string {
  if (typeof value !== 'string' || value.length > WISH_MAX) return '';
  const text = value.replace(/\r\n?/g, '\n').trim();
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(text) || !/[^\s\p{Cf}\p{Mark}]/u.test(text)) return '';
  return text;
}
