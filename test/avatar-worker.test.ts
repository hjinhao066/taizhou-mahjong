// 头像：worker 收房间消息时有白名单（sanitize），换头像这条要放过去、长度截断（12-13 漏过一次：房间单测过了、真连接被丢）
import { describe, expect, it, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({
  DurableObject: class { ctx: any; env: any; constructor(ctx: any, env: any) { this.ctx = ctx; this.env = env; } },
}));
import { sanitize } from '../src/server/worker';

describe('头像消息过 worker 白名单', () => {
  it('avatar 原样带过去；不是字符串变空；超长截断', () => {
    expect(sanitize({ t: 'avatar', v: 'p12' })).toEqual({ t: 'avatar', v: 'p12' });
    expect(sanitize({ t: 'avatar', v: 'u7v3' })).toEqual({ t: 'avatar', v: 'u7v3' });
    expect((sanitize({ t: 'avatar', v: 12 }) as any).v).toBe('');
    expect((sanitize({ t: 'avatar', v: 'x'.repeat(500) }) as any).v.length).toBeLessThanOrEqual(24);
  });
});
