"use client";

import { useEffect, useRef, useState } from "react";
import { FlagMap, type FlagMapPoint } from "@/lib/client/flagMap";

/**
 * Mapa-múndi com a bandeira em cada país. Passar o mouse ou tocar mostra o
 * nome abaixo; aproximar mostra os estados. `fit` já abre nas cidades.
 */
export function WorldFlagMap({ points, label, fit = false, regionNote }: {
  points: FlagMapPoint[];
  label: string;
  fit?: boolean;
  regionNote?: (code: string) => string | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<FlagMap | null>(null);
  const fittedRef = useRef(false);
  const [place, setPlace] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!canvasRef.current) return;
    const map = new FlagMap(canvasRef.current, {
      onLabel: setPlace,
      onReady: () => setState("ready"),
      onError: () => setState("error"),
    });
    mapRef.current = map;
    fittedRef.current = false;
    return () => { map.destroy(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const shouldFit = fit && !fittedRef.current && points.length > 0;
    if (shouldFit) fittedRef.current = true;
    mapRef.current?.setPoints(points, shouldFit);
  }, [points, fit]);

  useEffect(() => {
    mapRef.current?.setRegionNote(regionNote);
  }, [regionNote]);

  return (
    <div className="flag-map">
      <div className="flag-map-frame">
        <canvas ref={canvasRef} className="flag-map-canvas" tabIndex={0}
          role="application" aria-label={label} />
        {state === "error" && (
          <div className="flag-map-error" role="alert">
            <p>O mapa não carregou. Confira a internet.</p>
            <button type="button" className="btn btn-secondary"
              onClick={() => { setState("loading"); mapRef.current?.load(); }}>
              Tentar de novo
            </button>
          </div>
        )}
        <div className="flag-map-controls">
          <button type="button" aria-label="Aproximar"
            onClick={() => mapRef.current?.zoomBy(1.8)}>+</button>
          <button type="button" aria-label="Afastar"
            onClick={() => mapRef.current?.zoomBy(1 / 1.8)}>−</button>
          <button type="button" className="flag-map-reset"
            onClick={() => mapRef.current?.reset()}>Mundo</button>
        </div>
      </div>
      <p className={place ? "flag-map-place" : "flag-map-place is-empty"}
        role="status">
        {place ?? "Escolha um país"}
      </p>
    </div>
  );
}
