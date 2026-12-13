// WebSocket：断了按 0.5s、1s、2s… 最多 8s 重连；25s 发一次 ping（服务器自动回 pong，不唤醒 DO）。
export type Status = 'connecting' | 'open' | 'closed';

export class Conn {
  private ws: WebSocket | null = null;
  private retry = 0;
  /** 断过、正在重试（第一次连还没连上不算） */
  get retrying() { return this.retry > 0; }
  private stopped = false;
  private ping: number | undefined;
  private reconnectTimer: number | undefined;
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
    const ws = new WebSocket(`${proto}//${location.host}/ws?${q}`);
    this.ws = ws;
    this.onStatus('connecting');
    ws.onopen = () => {
      this.retry = 0;
      this.onStatus('open');
      clearInterval(this.ping);
      this.ping = window.setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, 25000);
    };
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let m: any;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'state' && m.code) this.room = m.code; // 新开的房间拿到房间号以后，重连就回这个房间
      this.onMsg(m);
    };
    ws.onclose = (e) => {
      clearInterval(this.ping);
      if (this.ws !== ws) return;
      this.ws = null;
      // 4004 房间不存在、4009 满了：不重连
      if (this.stopped || e.code === 4004 || e.code === 4009) { this.stopped = true; this.onStatus('closed'); return; }
      this.onStatus('connecting');
      const wait = Math.min(8000, 500 * 2 ** this.retry++);
      this.reconnectTimer = window.setTimeout(() => this.open(), wait);
    };
  }

  /** 手机切回前台时立刻重连，不等退避 */
  kick() {
    if (this.stopped || (this.ws && this.ws.readyState <= 1)) return;
    clearTimeout(this.reconnectTimer);
    this.retry = 0;
    this.open();
  }

  send(m: object): boolean {
    if (this.ws?.readyState !== 1) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }

  close() {
    this.stopped = true;
    clearInterval(this.ping);
    clearTimeout(this.reconnectTimer);
    this.ws?.close(1000);
    this.ws = null;
  }
}
