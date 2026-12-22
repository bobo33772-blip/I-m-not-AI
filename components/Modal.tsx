"use client";

import { useEffect, useId, useRef } from "react";

type Props = {
  title: string;
  children: React.ReactNode;
  /** 없으면 Esc로 닫을 수 없다. */
  onClose?: () => void;
};

export function Modal({ title, children, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onKeyDown={(e) => {
        // 크롬은 Esc를 두 번 누르면 cancel을 막아도 닫는다.
        if (e.key === "Escape") {
          e.preventDefault();
          onClose?.();
        }
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  );
}
