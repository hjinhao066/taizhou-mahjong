// 增量更新 DOM（老大 12-12 iPad：点一下牌，别家牌背一起闪白）。
// 原来每次 render 都 app.innerHTML = html，整桌节点重建；Safari 对新插进来的 <img> 异步解码，
// 重建那一帧图是空的，看着就是闪白。这里按新 HTML 逐个比对：标签一样就留着原节点只改属性和子节点，
// 有 data-id（牌）、id 或 data-key 的按键对上，牌在手里挪位也不重建。<img> 的 src 没变就不碰。

const keyOf = (n: Node): string | null => {
  if (n.nodeType !== 1) return null;
  const e = n as Element;
  const k = e.getAttribute('data-id') ?? e.getAttribute('data-key') ?? e.id;
  return k ? e.tagName + '#' + k : null;
};

function syncAttrs(a: Element, b: Element) {
  for (let i = a.attributes.length - 1; i >= 0; i--) {
    const n = a.attributes[i].name;
    if (!b.hasAttribute(n)) a.removeAttribute(n);
  }
  for (const at of Array.from(b.attributes)) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
}

function patch(a: Node, b: Node) {
  if (a.nodeType !== 1) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  const ae = a as Element, be = b as Element;
  syncAttrs(ae, be);
  // 表单控件的「当前值」是属性外的状态：data-keep 的输入框由 keepInputs 还原，其余跟新 HTML 走（和重建时一样）
  if (ae instanceof HTMLInputElement && !ae.hasAttribute('data-keep')) {
    const bi = be as HTMLInputElement;
    if (ae.checked !== bi.checked) ae.checked = bi.checked;
    if (ae.type !== 'checkbox' && ae.type !== 'radio' && ae.value !== bi.value) ae.value = bi.value;
  }
  morphChildren(ae, be);
  if (ae instanceof HTMLSelectElement) {
    const sel = (be as HTMLSelectElement).querySelector('option[selected]') as HTMLOptionElement | null;
    const v = sel ? sel.value : (ae.options[0]?.value ?? '');
    if (ae.value !== v) ae.value = v;
  }
}

/** 没有键的元素按「标签 + 第一个 class」认：前面多插了一条提示，后面的手牌区也还能对上原节点 */
const sig = (n: Node) => n.nodeType === 1 ? (n as Element).tagName + '.' + ((n as Element).getAttribute('class') ?? '').trim().split(/\s+/)[0] : '#' + n.nodeType;
const same = (a: Node, b: Node) => sig(a) === sig(b);

/** 把 a 的子节点改成和 b 的一样（b 的节点会被挪走用掉，b 用完就废） */
export function morphChildren(a: Element | DocumentFragment, b: Element | DocumentFragment) {
  const keyed = new Map<string, Node>();
  for (let c = a.firstChild; c; c = c.nextSibling) {
    const k = keyOf(c);
    if (k && !keyed.has(k)) keyed.set(k, c);
  }
  let cur = a.firstChild;
  let bc = b.firstChild;
  while (bc) {
    const next = bc.nextSibling;
    const k = keyOf(bc);
    if (k) {
      const m = keyed.get(k);
      if (m) {
        keyed.delete(k);
        if (m === cur) cur = cur.nextSibling;
        else a.insertBefore(m, cur);
        patch(m, bc);
      } else a.insertBefore(bc, cur);
    } else if (cur && !keyOf(cur) && same(cur, bc)) {
      patch(cur, bc);
      cur = cur.nextSibling;
    } else {
      // 往后找一个同样的旧节点挪过来（中间那些先跳过，后面对得上再用，用不上最后删掉）
      let m: Node | null = cur ? cur.nextSibling : null;
      for (let i = 0; m && i < 8 && (keyOf(m) || !same(m, bc)); i++) m = m.nextSibling;
      if (m && !keyOf(m) && same(m, bc)) { a.insertBefore(m, cur); patch(m, bc); }
      else a.insertBefore(bc, cur);
    }
    bc = next;
  }
  // 剩下的旧节点（包括没被用上的带键节点）删掉
  while (cur) { const n = cur.nextSibling; a.removeChild(cur); cur = n; }
  for (const m of keyed.values()) if (m.parentNode === a) a.removeChild(m);
}

/** 用一段 HTML 增量更新 el 的内容。<template> 里解析是惰性的，不会先去加载图片 */
export function morphHTML(el: Element, html: string) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  morphChildren(el, tpl.content);
}
