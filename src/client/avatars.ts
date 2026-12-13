// 头像（老大 12-13）：内置 28 个随便选（1–8 是原来的，9–28 新画的），登录用户可以上传一张自己的照片。
// 值的格式和服务器一样（accounts.ts AV_RE）：p1–p28 内置；u<uid>v<版本> 上传；空 = 按名字自动配。
// 单号男、双号女（电脑配音按这个分），新画的也守这条。
export const AV_N = 28;
export const AV_SIZE = 128;

export function avPreset(av: unknown): number {
  const m = typeof av === 'string' ? /^p([1-9]|1\d|2[0-8])$/.exec(av) : null;
  return m ? Number(m[1]) : 0;
}
export function avUpload(av: unknown): { uid: number; v: number } | null {
  const m = typeof av === 'string' ? /^u([1-9]\d{0,8})v([1-9]\d{0,5})$/.exec(av) : null;
  return m ? { uid: Number(m[1]), v: Number(m[2]) } : null;
}
export const avUploadSrc = (u: { uid: number; v: number }) => `/api/av/${u.uid}?v=${u.v}`;

/** 照片缩成 128px 正方形（居中裁）JPEG：iPad Safari 的画布存不了 WebP，JPEG 哪都行；太大就降质量再试 */
export async function shrinkPhoto(file: Blob, max = 40_000): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = AV_SIZE;
  const x = c.getContext('2d')!;
  x.fillStyle = '#1E3A33';
  x.fillRect(0, 0, AV_SIZE, AV_SIZE);
  x.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, AV_SIZE, AV_SIZE);
  bmp.close?.();
  for (const q of [0.86, 0.75, 0.6, 0.45]) {
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q));
    if (b && b.size <= max) return b;
  }
  throw new Error('tooBig');
}
