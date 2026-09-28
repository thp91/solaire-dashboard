'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// Ressort critique pour les valeurs live.
//
// Le boîtier publie toutes les 5 s : sans interpolation, une température ou une
// aiguille saute d'un coup d'une valeur à l'autre. Le ressort part toujours de
// la valeur actuellement affichée, pas de la valeur cible — une nouvelle mesure
// qui arrive pendant le mouvement ne fait que déplacer l'objectif, la vitesse
// en cours est conservée. Le mouvement reste donc continu et interruptible.
//
// `damping` 1.0 = amorti critique, aucun dépassement (défaut UI).
// `response` = temps de réponse en secondes, pas une durée fixe : le temps de
// stabilisation émerge des paramètres.
// ─────────────────────────────────────────────────────────────────────────────

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,   // rendu serveur : on suppose le mouvement autorisé
  );
}

// Pas d'intégration maximal, et plafond de rattrapage par image.
const MAX_STEP  = 1 / 120;
const MAX_FRAME = 0.064;

type Options = {
  response?: number;   // s — 0.3 à 0.5 pour de l'UI
  damping?: number;    // 1.0 = pas de dépassement
  epsilon?: number;    // seuil d'arrêt
};

export function useAnimatedNumber(
  target: number | null | undefined,
  { response = 0.45, damping = 1, epsilon = 0.01 }: Options = {},
): number | null {
  const [display, setDisplay] = useState<number | null>(target ?? null);
  const value    = useRef<number | null>(target ?? null);
  const velocity = useRef(0);
  const frame    = useRef<number | null>(null);
  const reduced  = usePrefersReducedMotion();

  useEffect(() => {
    const cancel = () => {
      if (frame.current != null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };

    // Rien à animer : pas de valeur, ou mouvement réduit demandé. On se place
    // directement sur la cible — à l'image suivante, pour ne pas déclencher un
    // rendu en cascade depuis le corps de l'effet.
    if (target == null || value.current == null || reduced) {
      value.current = target ?? null;
      velocity.current = 0;
      frame.current = requestAnimationFrame(() => setDisplay(target ?? null));
      return cancel;
    }

    const omega = (2 * Math.PI) / response;
    let last = performance.now();

    const step = (now: number) => {
      // Borne le pas : un onglet revenu d'arrière-plan ne doit pas rattraper
      // plusieurs secondes d'un coup.
      let remaining = Math.min(MAX_FRAME, (now - last) / 1000);
      last = now;

      // Intégration en sous-pas fixes. Au-delà d'environ 2/omega, l'intégrateur
      // d'Euler semi-implicite devient instable et la valeur diverge au lieu de
      // converger — un seul pas de 64 ms suffit à la faire exploser. Découper
      // garde le ressort stable quel que soit le framerate, et rend le temps de
      // stabilisation indépendant de celui-ci.
      let next = value.current as number;
      while (remaining > 0) {
        const h = Math.min(MAX_STEP, remaining);
        remaining -= h;
        const accel = -2 * damping * omega * velocity.current - omega * omega * (next - target);
        velocity.current += accel * h;
        next += velocity.current * h;
      }
      value.current = next;

      if (Math.abs(next - target) < epsilon && Math.abs(velocity.current) < epsilon) {
        value.current = target;
        velocity.current = 0;
        setDisplay(target);
        frame.current = null;
        return;
      }

      setDisplay(next);
      frame.current = requestAnimationFrame(step);
    };

    frame.current = requestAnimationFrame(step);
    return cancel;
  }, [target, response, damping, epsilon, reduced]);

  return display;
}
