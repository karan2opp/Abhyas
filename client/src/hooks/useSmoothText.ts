import { useCallback, useEffect, useRef, useState } from "react";

// Text of a reply being written. It arrives in uneven clumps; this shows it evenly, a little on every screen refresh. The more is
// waiting, the more is shown at once, so the page is never more than a moment behind.
export function useSmoothText() {
  const [text, setText] = useState("");
  const waiting = useRef("");
  const frame = useRef(0);

  const add = useCallback((piece: string) => {
    waiting.current += piece;
    const show = () => {
      const next = waiting.current.slice(0, Math.max(2, Math.ceil(waiting.current.length / 8)));
      waiting.current = waiting.current.slice(next.length);
      setText((shown) => shown + next);
      frame.current = waiting.current ? requestAnimationFrame(show) : 0;
    };
    if (!frame.current) frame.current = requestAnimationFrame(show);
  }, []);

  const clear = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    waiting.current = "";
    setText("");
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return { text, add, clear };
}
