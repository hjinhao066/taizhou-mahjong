// 压测客户端的出牌计时：同一个待办动作（同一局、同一步、同一阶段、轮到同一人、回没回应、准没准备）收到新状态不重排，
// 不然观众进场、人数变化这类无关状态会一直把思考时间往后推（dir4 P1-04：500 次无关更新把 300ms 推到 75 秒）
export function actionKey(m) {
  const g = m.game;
  return [m.stage, m.handNo, m.me, m.host ? 1 : 0, m.seats?.every((x) => x) ? 1 : 0, m.ready?.[m.me] ? 1 : 0,
    g?.seq ?? -1, g?.phase ?? '', g?.turn ?? -1, g?.legal?.responded ? 1 : 0].join(':');
}
export function timerGate() {
  let key = null;
  return {
    /** true：还是同一个待办动作，原来的计时器留着 */
    same(m) { const k = actionKey(m); if (k === key) return true; key = k; return false; },
    /** 计时器到点发出去了：下一条状态重新判断 */
    fired() { key = null; },
  };
}

/** 交错抽样，已掉线的客户端不再入选。缺人时最多取当前在线人数。 */
export function reconnectBatch(clients, requested) {
  const n = Math.min(requested, clients.length);
  return Array.from({ length: n }, (_, i) => clients[Math.floor(i * clients.length / n)]);
}
