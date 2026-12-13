// 把 loadtest/results/*.json 汇成 Markdown 表
import { readFileSync, existsSync } from 'node:fs';
const rows = [['p20', '20 人（5 桌）'], ['p50', '50 人（13 桌）'], ['p200', '200 人（50 桌）'], ['p1000', '1000 人（250 桌）'], ['w200', '4 人 + 200 观战'], ['w500', '4 人 + 500 观战']];
console.log('| 档位 | 连接 | 失败/掉线 | 错误率 | 出牌延迟 p50 / p95 / p99 / 最大 (ms) | 观战延迟 p50 / p95 / 最大 (ms) | 进房 p50 / p95 (ms) | 局数（开/完） | 发出消息 | 计费请求 |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
for (const [f, name] of rows) {
  const p = `loadtest/results/${f}.json`;
  if (!existsSync(p)) { console.log(`| ${name} | 没跑出结果 | | | | | | | | |`); continue; }
  const r = JSON.parse(readFileSync(p, 'utf8'));
  const a = r.actionMs, w = r.watchMs, c = r.connectMs;
  console.log(`| ${name} | ${r.connects} | ${r.connectFail}/${r.closedEarly} | ${(r.errorRate * 100).toFixed(2)}% | ${a.p50} / ${a.p95} / ${a.p99} / ${a.max} | ${w ? `${w.p50} / ${w.p95} / ${w.max}（${w.samples} 条）` : '—'} | ${c.p50} / ${c.p95} | ${r.handsStarted}/${r.handsFinished} | ${r.msgsSent} | ${r.billedRequests} |`);
}
