import { useRef } from "react";
import { createPortal } from "react-dom";
import { Check, PanelsTopLeft, X } from "lucide-react";
import { THEME } from "../src/data";
import "./theme.css";

const names = [
  ["original", "深空", "#777d98"],
  ["press", "纸上年鉴", "#e9dbbd"],
  ["jade", "雨夜放映", "#326151"],
  ["blueprint", "蓝图档案", "#2c54a9"],
] as const;

export default function ThemeSwitch() {
  const panel = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="icon theme"
        title="切换风格"
        aria-label="切换风格"
        aria-haspopup="dialog"
        onClick={() => panel.current?.showModal()}
      >
        <PanelsTopLeft size={19} strokeWidth={1.6} />
      </button>
      {createPortal(
        <dialog
          ref={panel}
          aria-label="切换风格"
          className="theme-sheet"
          onClick={(e) => {
            if (e.target === panel.current) panel.current.close();
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <section>
            <div>
              <span>风格</span>
              <button
                aria-label="关闭风格选择"
                onClick={() => panel.current?.close()}
              >
                <X size={17} />
              </button>
            </div>
            {names.map(([id, name, color]) => (
              <button
                key={id}
                aria-pressed={THEME === id}
                onClick={() => {
                  panel.current?.close();
                  if (id !== THEME) location.hash = "edition=" + id;
                }}
              >
                <i style={{ background: color }} />
                {name}
                {id === THEME && <Check size={17} />}
              </button>
            ))}
          </section>
        </dialog>,
        document.body,
      )}
    </>
  );
}
