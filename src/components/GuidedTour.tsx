"use client";
import { useCallback, useEffect, useRef, useState } from "react";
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

  // Primeira vez no Dashboard, o guia abre sozinho (uma vez por aparelho).
  useEffect(() => {
    if (
      window.location.pathname.startsWith("/dashboard") &&
      window.localStorage.getItem(SEEN_KEY) !== "1"
    ) {
      openTour();
    }
    // Só na montagem; reabrir é pelo botão ?.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        const y = el.getBoundingClientRect().top + window.scrollY - 96;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      }
      const rect = el.getBoundingClientRect();
      setRing({
        top: Math.max(6, rect.top - 6),
        left: Math.max(6, rect.left - 6),
        width: Math.min(rect.width + 12, window.innerWidth - 12),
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

  return (
    <>
      <button type="button" className="theme-toggle" aria-label="Guia completo do sistema"
        title="Guia completo do sistema" onClick={openTour}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none"
          stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.3A2.6 2.6 0 1 1 12 12v1.2" />
          <circle cx="12" cy="17" r="0.6" fill="currentColor" />
        </svg>
      </button>
      {open && current && (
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
          <section className="tour-card">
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
        </div>
      )}
    </>
  );
}
