import { useLayoutEffect, useRef } from "react";

/** Os mesmos três tempos e a mesma curva das variáveis --dur-* e --ease do CSS. */
export const MOTION = {
  fast: 120, base: 200, slow: 300, ease: "cubic-bezier(0.23, 1, 0.32, 1)",
} as const;
/** Entrada em sequência: só os primeiros, para a lista nunca atrasar. */
export const STAGGER = { step: 20, max: 8 } as const;

export function reducedMotion() {
  return typeof window === "undefined"
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* ---------------------------------------------------- origem do toque */
let lastTouch: { x: number; y: number; at: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (event) => {
    lastTouch = { x: event.clientX, y: event.clientY, at: performance.now() };
  }, { capture: true, passive: true });
  // Aberto pelo teclado não tem ponto de toque: a janela só aparece.
  window.addEventListener("keydown", () => { lastTouch = null; },
    { capture: true, passive: true });
}

/** A janela cresce do ponto tocado; a gaveta entra pela lateral dela. */
export function growFromTouch(box: HTMLElement) {
  if (reducedMotion()) return;
  const timing = { duration: MOTION.base, easing: MOTION.ease };
  box.parentElement?.animate([{ opacity: 0 }, { opacity: 1 }], timing);
  if (box.classList.contains("drawer")) {
    box.animate([{ transform: "translateX(32px)" }, { transform: "none" }], timing);
    return;
  }
  const touch = lastTouch && performance.now() - lastTouch.at < 1500 ? lastTouch : null;
  if (!touch) return;
  const rect = box.getBoundingClientRect();
  const transformOrigin = `${touch.x - rect.left}px ${touch.y - rect.top}px`;
  box.animate([
    { transform: "scale(.92)", transformOrigin },
    { transform: "none", transformOrigin },
  ], timing);
}

/**
 * Saída curta: a tela já fechou a janela, então uma cópia sem ação some por
 * cima. Ela não recebe toque nem foco e nunca segura a próxima ação.
 */
export function fadeOutCopy(overlay: HTMLElement, scrollTop: number) {
  if (reducedMotion()) return;
  const copy = overlay.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.style.pointerEvents = "none";
  for (const node of [copy, ...copy.querySelectorAll<HTMLElement>("[id],[role]")]) {
    node.removeAttribute("id");
    node.removeAttribute("role");
  }
  const typed = overlay.querySelectorAll<HTMLInputElement>("input,select,textarea");
  copy.querySelectorAll<HTMLInputElement>("input,select,textarea").forEach((field, i) => {
    field.removeAttribute("name");
    if (field.type !== "file") field.value = typed[i].value;
  });
  document.body.append(copy);
  const body = copy.querySelector(".modal-body");
  if (body) body.scrollTop = scrollTop;
  const leaving = copy.animate([{ opacity: 1 }, { opacity: 0 }],
    { duration: MOTION.fast, easing: MOTION.ease, fill: "forwards" });
  leaving.onfinish = () => copy.remove();
  // Aba em segundo plano pode não terminar a animação.
  setTimeout(() => copy.remove(), MOTION.slow);
}

/* ------------------------------------------------------------- listas */
/** Para usar em `ref`: entra uma vez, quando a lista aparece. */
export function enterList(list: HTMLElement | null) {
  if (!list || reducedMotion()) return;
  [...list.children].slice(0, STAGGER.max).forEach((item, index) => {
    item.animate([
      { opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" },
    ], {
      duration: MOTION.fast, delay: index * STAGGER.step,
      easing: MOTION.ease, fill: "backwards",
    });
  });
}

function scrollerOf(node: Element) {
  let parent = node.parentElement;
  while (parent) {
    if (parent.scrollHeight > parent.clientHeight
      && /auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent;
    parent = parent.parentElement;
  }
  return document.scrollingElement;
}

const onScreen = (rect: DOMRect) => rect.bottom > 0 && rect.top < window.innerHeight;

/**
 * Cartão que abre no lugar. Chame a função devolvida com o elemento tocado
 * antes de trocar o cartão aberto: o item fica no mesmo ponto da tela, os
 * vizinhos deslizam para a nova posição e o detalhe (`data-detail`) aparece.
 */
export function useExpand(openId: string | null) {
  const before = useRef<{ list: Element; item: Element; rects: Map<Element, DOMRect> } | null>(null);
  useLayoutEffect(() => {
    const start = before.current;
    before.current = null;
    if (!start?.item.isConnected) return;
    const from = start.rects.get(start.item);
    if (from) {
      const shift = start.item.getBoundingClientRect().top - from.top;
      const scroller = Math.abs(shift) > 1 ? scrollerOf(start.item) : null;
      if (scroller) scroller.scrollTop += shift;
    }
    if (reducedMotion()) return;
    const timing = { duration: MOTION.base, easing: MOTION.ease };
    for (const item of start.list.children) {
      const old = start.rects.get(item);
      const now = item.getBoundingClientRect();
      if (!old || (!onScreen(old) && !onScreen(now))) continue;
      const x = old.left - now.left;
      const y = old.top - now.top;
      if (Math.abs(x) + Math.abs(y) < 1) continue;
      item.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: "none" }], timing);
    }
    start.item.querySelector("[data-detail]")?.animate([
      { opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "none" },
    ], timing);
  }, [openId]);
  return (touched: Element) => {
    const item = touched.closest("li");
    const list = item?.parentElement;
    if (!item || !list) return;
    before.current = {
      list, item,
      rects: new Map([...list.children].map((node) => [node, node.getBoundingClientRect()])),
    };
  };
}

/* ----------------------------------------------------------- abertura */
/** A tela já tem os dados: entra sem cortar a montagem das peças e do nome. */
export function endOpening() {
  const root = document.documentElement;
  if (!root.dataset.abertura || root.dataset.abertura === "fim") return;
  const startedAt = Number(root.dataset.aberturaInicio || 0);
  const remaining = startedAt ? 1900 - (performance.now() - startedAt) : 0;
  if (remaining > 0) {
    if (!root.dataset.aberturaFimAgendado) {
      root.dataset.aberturaFimAgendado = "1";
      setTimeout(endOpening, remaining);
    }
    return;
  }
  root.dataset.abertura = "fim";
  setTimeout(() => {
    delete root.dataset.abertura;
    delete root.dataset.aberturaInicio;
    delete root.dataset.aberturaFimAgendado;
  }, MOTION.fast);
}
