import { useEffect, useRef, useState } from "react";
import { useApp } from "../app/store.ts";
import { pt } from "../app/parentTexts.ts";

type GateProps = {
  onPass: () => void;
  onFail: () => void;
  /** The × button: leave without answering. */
  onClose: () => void;
};

export function Gate({ onPass, onFail, onClose }: GateProps) {
  const lang = useApp((s) => s.lang);
  const [question] = useState(() => {
    const a = 6 + Math.floor(Math.random() * 4);
    const b = 6 + Math.floor(Math.random() * 4);
    return { a, b, answer: a * b };
  });
  const [input, setInput] = useState("");
  const [tries, setTries] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [message, setMessage] = useState<"none" | "wrong" | "twice">("none");
  const busy = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const press = (digit: string) => {
    if (busy.current) return;
    const next = (input + digit).slice(0, 2);
    setInput(next);
    if (next.length === 2) {
      busy.current = true;
      timer.current = window.setTimeout(() => {
        if (Number(next) === question.answer) {
          onPass();
          return;
        }
        const nextTries = tries + 1;
        setTries(nextTries);
        setInput("");
        if (nextTries >= 2) {
          setMessage("twice");
          timer.current = window.setTimeout(onFail, 900);
        } else {
          setMessage("wrong");
          setWrong(true);
          timer.current = window.setTimeout(() => setWrong(false), 350);
          busy.current = false;
        }
      }, 220);
    }
  };

  const backspace = () => {
    if (busy.current) return;
    setInput((v) => v.slice(0, -1));
  };

  return (
    <div className="gate-backdrop">
      <div className="gate-card" role="dialog" aria-modal="true" aria-label={pt("gatePrompt", lang)}>
        <button type="button" className="sheet-close gate-close" aria-label={pt("close", lang)} onClick={onClose}>
          ×
        </button>
        <p className="gate-prompt">{pt("gatePrompt", lang)}</p>
        <p className={`gate-question${wrong ? " wrong" : ""}`} aria-live="polite">
          {question.a} × {question.b} = <span className="gate-answer">{input || "?"}</span>
        </p>
        {message !== "none" && (
          <p className="gate-message" role="status">
            {message === "wrong" ? pt("gateWrong", lang) : pt("gateWrongTwice", lang)}
          </p>
        )}
        <div className="gate-pad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button key={d} type="button" className="gate-key" onClick={() => press(d)}>
              {d}
            </button>
          ))}
          <button type="button" className="gate-key gate-back" aria-label={pt("gateBackspace", lang)} onClick={backspace}>
            ⌫
          </button>
          <button type="button" className="gate-key" onClick={() => press("0")}>
            0
          </button>
          <button type="button" className="gate-key gate-clear" aria-label={pt("gateClear", lang)} onClick={() => setInput("")}>
            C
          </button>
        </div>
        <div className="gate-tries" aria-hidden="true">
          <i className={tries >= 1 ? "used" : ""} />
          <i className={tries >= 2 ? "used" : ""} />
        </div>
      </div>
    </div>
  );
}
