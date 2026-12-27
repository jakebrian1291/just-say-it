import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ElementType } from "react";

/**
 * Renders text as large as possible (up to maxPx) while still fitting inside
 * its parent box. Short text stays huge; long text scales down only as much
 * as needed. The parent must have a bounded size (e.g. flex-1 min-h-0).
 */
export function FitText({
  text,
  as = "p",
  className = "",
  maxPx,
  minPx = 18,
  style,
}: {
  text: string;
  as?: ElementType;
  className?: string;
  maxPx: number;
  minPx?: number;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;

    const fits = () => {
      const cs = getComputedStyle(box);
      const availW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const availH = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      // scrollHeight/scrollWidth are rounded to integers, so allow a couple of px.
      return el.scrollWidth <= availW + 2 && el.scrollHeight <= availH + 3;
    };

    const fit = () => {
      let lo = minPx;
      let hi = Math.max(minPx, maxPx);
      el.style.fontSize = `${hi}px`;
      if (!fits()) {
        let best = minPx;
        while (hi - lo > 0.5) {
          const mid = (lo + hi) / 2;
          el.style.fontSize = `${mid}px`;
          if (fits()) {
            best = mid;
            lo = mid;
          } else {
            hi = mid;
          }
        }
        el.style.fontSize = `${best}px`;
      }
      el.dataset.fitPx = String(Math.round(parseFloat(el.style.fontSize) * 10) / 10);
    };

    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    let cancelled = false;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) fit();
      });
    }
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [text, maxPx, minPx]);

  const Tag = as as ElementType;
  return (
    <Tag ref={ref} className={className} style={{ ...style, fontSize: `${maxPx}px` }}>
      {text}
    </Tag>
  );
}

/** Viewport height that updates on resize (for scaling max font sizes). */
export function viewportHeight(): number {
  return typeof window === "undefined" ? 720 : window.innerHeight;
}
export function useViewportHeight(): number {
  const [h, setH] = useState(720);
  useEffect(() => {
    const update = () => setH(window.innerHeight);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return h;
}
