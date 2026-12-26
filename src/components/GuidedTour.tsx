"use client";
import {
  useCallback, useEffect, useRef, useState, useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { buildTourSteps, type TourStep } from "@/lib/domain/guided-tour";

const SEEN_KEY = "invertex-tour-v2-visto";

type Ring = { top: number; left: number; width: number; height: number };

/** Elemento principal da tela atual, para destacar durante o guia. */
function findHighlightTarget(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>(".content .page-head") ??
    document.querySelector<HTMLElement>(".content h1") ??
    document.querySelector<HTMLElement>(".content")
  );
}

/**
 * Guia completo do sistema: abre pelo botão ? no topo, navega de verdade
 * para cada aba do menu ao avançar e destaca o elemento principal da
 * tela. Só mostra as abas que a pessoa pode ver (visibleHrefs).
 */
export function GuidedTour({ visibleHrefs }: { visibleHrefs?: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [step, setStep] = useState(0);
  const [ring, setRing] = useState<Ring | null>(null);
  // Portal só depois da hidratação (document não existe no servidor).
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const autoOpened = useRef(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const scrolledForStep = useRef(-1);
  const visibleRef = useRef(visibleHrefs);
  useEffect(() => {
    visibleRef.current = visibleHrefs;
  }, [visibleHrefs]);

  const openTour = useCallback(() => {
    setSteps(buildTourSteps(visibleRef.current));
    setStep(0);
    scrolledForStep.current = -1;
    setRing(null);
    setOpen(true);
  }, []);

  // Primeira vez no Dashboard, o guia abre sozinho (uma vez por
  // aparelho). Vale também se a pessoa chegar ao Dashboard navegando,
  // não só no primeiro carregamento; depois de fechar, só o botão ?.
  useEffect(() => {
    if (
      !autoOpened.current &&
      pathname?.startsWith("/dashboard") &&
      window.localStorage.getItem(SEEN_KEY) !== "1"
    ) {
      autoOpened.current = true;
      openTour();
    }
  }, [pathname, openTour]);

  // Foco no cartão ao abrir, para teclado/leitor de tela acharem o guia.
  useEffect(() => {
    if (open) cardRef.current?.focus();
  }, [open]);

  const close = useCallback(() => {
    window.localStorage.setItem(SEEN_KEY, "1");
    setOpen(false);
    setRing(null);
  }, []);

  const goTo = useCallback(
    (next: number) => {
      const target = steps[next];
      if (!target) return;
      setStep(next);
      setRing(null);
      scrolledForStep.current = -1;
      if (target.href) {
        const base = target.href.split("?")[0];
        if (window.location.pathname !== base || target.href.includes("?")) {
          router.push(target.href);
        }
      }
    },
    [router, steps],
  );

  const current = steps[step];

  // Destaque do elemento principal: espera a tela carregar, rola até ele
  // uma vez e acompanha rolagem/redimensionamento enquanto o passo dura.
  useEffect(() => {
    if (!open || !current?.href) return;
    const base = current.href.split("?")[0];
    const update = () => {
      if (window.location.pathname !== base) return;
      const el = findHighlightTarget();
      if (!el) return;
      if (scrolledForStep.current !== step) {
        scrolledForStep.current = step;
        // O conteúdo rola em .shell-main (rolagem própria, separada
        // do menu lateral); fora do shell, cai para a janela.
        const scroller = document.querySelector<HTMLElement>(".shell-main");
        if (scroller) {
          const y = el.getBoundingClientRect().top
            - scroller.getBoundingClientRect().top + scroller.scrollTop - 96;
          scroller.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
        } else {
          const y = el.getBoundingClientRect().top + window.scrollY - 96;
          window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
        }
      }
      const rect = el.getBoundingClientRect();
      const width = Math.min(rect.width + 12, window.innerWidth - 12);
      setRing({
        top: Math.max(6, rect.top - 6),
        left: Math.min(
          Math.max(6, rect.left - 6),
          Math.max(6, window.innerWidth - width - 6),
        ),
        width,
        height: Math.min(rect.height + 12, window.innerHeight * 0.6),
      });
    };
    update();
    const timer = window.setInterval(update, 300);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, current, step, pathname]);

  // Teclado: Esc sai, setas navegam.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key === "ArrowRight" && step < steps.length - 1) goTo(step + 1);
      if (event.key === "ArrowLeft" && step > 0) goTo(step - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, step, steps.length, close, goTo]);

  // O cartão vai por portal para o <body>: dentro da topbar ele não
  // aparecia, porque o backdrop-filter da topbar prende elementos
  // fixed à faixa dela e a rolagem do .shell-main recorta o resto.
  const overlay = open && current && mounted ? createPortal(
        <div
          className={current.href ? "tour-overlay" : "tour-overlay dim"}
          role="dialog" aria-modal="true" aria-label="Guia completo do sistema"
        >
          {ring && current.href && (
            <div
              className="tour-ring" aria-hidden="true"
              style={{
                top: ring.top, left: ring.left,
                width: ring.width, height: ring.height,
              }}
            />
          )}
          <section className="tour-card" ref={cardRef} tabIndex={-1}>
            <span className="badge">
              Passo {step + 1} de {steps.length} · {current.group}
            </span>
            <div aria-live="polite">
              <h2>{current.title}</h2>
              <p>{current.text}</p>
            </div>
            <div className="tour-progress" aria-hidden="true">
              <span style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
            </div>
            <span className="actions tour-actions">
              <button type="button" className="btn btn-ghost" onClick={close}>
                Pular tour
              </button>
              {step > 0 && (
                <button type="button" className="btn btn-secondary"
                  onClick={() => goTo(step - 1)}>Voltar</button>
              )}
              {step < steps.length - 1 ? (
                <button type="button" className="btn btn-primary"
                  onClick={() => goTo(step + 1)}>Próximo</button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={close}>
                  Concluir
                </button>
              )}
            </span>
          </section>
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <button type="button" className="theme-toggle tour-open-btn"
        aria-label="Guia completo do sistema"
        title="Guia completo do sistema" onClick={openTour}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none"
          stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.3A2.6 2.6 0 1 1 12 12v1.2" />
          <circle cx="12" cy="17" r="0.6" fill="currentColor" />
        </svg>
      </button>
      {overlay}
    </>
  );
}
