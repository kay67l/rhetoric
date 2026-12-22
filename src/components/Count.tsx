import { useEffect, useRef, useState } from "react";
import { still } from "../motion";

/** A number that counts up to its value. */
export default function Count({ n }: { n: number }) {
  const [shown, setShown] = useState(still() ? n : 0);
  const at = useRef(shown);
  useEffect(() => {
    const from = at.current;
    if (from === n || still()) {
      at.current = n;
      return setShown(n);
    }
    const t0 = performance.now();
    const ms = Math.min(700, 260 + Math.abs(n - from) * 24);
    let raf = requestAnimationFrame(function step(t) {
      const p = Math.min(1, Math.max(0, (t - t0) / ms));
      at.current = Math.round(from + (n - from) * (1 - (1 - p) ** 3));
      setShown(at.current);
      if (p < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return <>{shown}</>;
}
