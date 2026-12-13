// WebSocket：断了先立刻重连一次，再按 0.5s、1s、2s… 最多 8s；25s 发一次 ping（服务器自动回 pong，不唤醒 DO），
// 8 秒没回 pong 就当连接可能死了（手机切网、后台回来常见的「看着连着其实断了」），另开一条；新的连上了才关旧的，
// 慢网误判也不会让服务器以为人走了（复审 23-1）。连上不满 5 秒又断的不算稳定，继续退避（复审 23-3）。
export type Status = 'connecting' | 'open' | 'closed';

const HANDSHAKE_MS = 8000;

export class Conn {
  private ws: WebSocket | null = null;
  private retry = 0;
  /** 断过、正在重试（第一次连还没连上不算） */
  get retrying() { return this.retry > 0; }
  private stopped = false;
  private ping: number | undefined;
  private reconnectTimer: number | undefined;
  private pongTimer: number | undefined;
  /** 心跳误判时先留着的旧连接：新的连上再关 */
  private stale: WebSocket | null = null;
  private openedAt = 0;
  private openingAt = 0;
  private openingTimer: number | undefined;
  room: string;

  constructor(
    room: string,
    private params: () => Record<string, string>,
    private onMsg: (m: any) => void,
    private onStatus: (s: Status) => void,
  ) {
    this.room = room;
    this.open();
  }

  private open() {
    if (this.stopped) return;
    const q = new URLSearchParams({ room: this.room, ...this.params() });
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws?${q}`;
    // index.html 里提前开好的连接：地址一样、还活着、60 秒内开的就接手（含它已经收到的消息）
    const pre = (window as any).__ews as { url: string; ws: WebSocket; q: MessageEvent[]; t: number } | undefined;
    (window as any).__ews = undefined;
    let ws: WebSocket;
    let backlog: MessageEvent[] = [];
    if (pre && pre.url === url && pre.ws.readyState <= 1 && Date.now() - pre.t < 60000) { ws = pre.ws; backlog = pre.q; }
    else { try { pre?.ws.close(1000); } catch { /* 忽略 */ } ws = new WebSocket(url); }
    this.ws = ws;
    const now = Date.now();
    this.openingAt = pre?.ws === ws ? Math.min(now, pre.t) : now;
    // 弱网下握手可能既不成功也不报错。即使一直留在前台也要能恢复。
    this.openingTimer = window.setTimeout(() => {
      if (this.ws === ws && ws.readyState === 0 && !this.stopped) {
        this.retry++; // 后续若连上又断，照常退避
        this.restart();
      }
    }, Math.max(0, HANDSHAKE_MS - (now - this.openingAt)));
    this.onStatus('connecting');
    const opened = () => {
      if (this.ws !== ws) return;
      clearTimeout(this.openingTimer);
      this.openedAt = Date.now();
      if (this.stale) { const o = this.stale; this.stale = null; try { o.close(1000); } catch { /* 忽略 */ } }
      this.onStatus('open');
      clearInterval(this.ping);
      this.ping = window.setInterval(() => this.probe(8000), 25000);
    };
    ws.onopen = opened;
    ws.onmessage = (e) => {
      if (this.ws !== ws) return; // 重连前的旧消息不能触发新连接出牌
      if (e.data === 'pong') { clearTimeout(this.pongTimer); this.pongTimer = undefined; return; }
      let m: any;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'state' && m.code) this.room = m.code; // 新开的房间拿到房间号以后，重连就回这个房间
      this.onMsg(m);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return; // 旧连接晚到的关闭，别动新连接的心跳（复审 23-2）
      clearTimeout(this.openingTimer);
      clearInterval(this.ping);
      clearTimeout(this.pongTimer); this.pongTimer = undefined;
      this.ws = null;
      if (this.openedAt && Date.now() - this.openedAt > 5000) this.retry = 0; // 稳稳连过 5 秒才从头退避
      this.openedAt = 0;
      // 4004 房间不存在、4009 满了：不重连
      if (this.stopped || e.code === 4004 || e.code === 4009) { this.stopped = true; this.onStatus('closed'); return; }
      this.onStatus('connecting');
      const wait = this.retry === 0 ? 0 : Math.min(8000, 500 * 2 ** (this.retry - 1));
      this.retry++;
      this.reconnectTimer = window.setTimeout(() => this.open(), wait);
    };
    // 接手的连接：等 main.ts 把 S.conn 赋好再报状态、补发消息（复审 23 可疑 1）
    if (ws.readyState === 1 || backlog.length) queueMicrotask(() => {
      if (this.ws !== ws) return;
      if (ws.readyState === 1) opened();
      for (const e of backlog) ws.onmessage?.(e as MessageEvent);
    });
  }

  /** 发 ping，ms 毫秒内没回 pong 就丢掉这条连接马上重连 */
  private probe(ms: number) {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1 || this.pongTimer !== undefined) return;
    ws.send('ping');
    this.pongTimer = window.setTimeout(() => {
      this.pongTimer = undefined;
      if (this.ws !== ws || this.stopped) return;
      // 不马上关：先另开一条，新的连上了再关这条（慢网误判时服务器不会把人当成走了）
      ws.onclose = null; ws.onmessage = null; ws.onopen = null;
      if (this.stale) try { this.stale.close(1000); } catch { /* 忽略 */ }
      this.stale = ws;
      this.ws = null;
      clearInterval(this.ping);
      this.open();
    }, ms);
  }

  /** 手机切回前台时立刻重连，不等退避 */
  kick() {
    if (this.stopped) return;
    if (this.ws?.readyState === 1) { this.probe(4000); return; } // 看着连着：问一声，4 秒不回就另开一条
    if (this.ws?.readyState === 0 && Date.now() - this.openingAt < HANDSHAKE_MS) return;
    this.retry = 0;
    this.restart();
  }

  private restart() {
    clearTimeout(this.openingTimer);
    if (this.ws) { const w = this.ws; w.onclose = null; w.onmessage = null; w.onopen = null; this.ws = null; try { w.close(1000); } catch { /* 忽略 */ } }
    clearTimeout(this.reconnectTimer);
    this.open();
  }

  send(m: object): boolean {
    if (this.ws?.readyState !== 1) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }

  close() {
    this.stopped = true;
    clearTimeout(this.openingTimer);
    clearInterval(this.ping);
    clearTimeout(this.pongTimer);
    try { this.stale?.close(1000); } catch { /* 忽略 */ }
    this.stale = null;
    clearTimeout(this.reconnectTimer);
    this.ws?.close(1000);
    this.ws = null;
  }
}
