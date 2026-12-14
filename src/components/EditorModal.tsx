import { useLayoutEffect, useId, useRef, type FormEventHandler, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { MotionButton } from './MotionButton';

type PopupProps = {
  title: string;
  eyebrow?: string;
  descriptionId?: string;
  opener?: HTMLElement | null;
  onClose: () => void;
  busy?: boolean;
  initialFocus?: 'field' | 'close' | 'cancel';
  children: ReactNode;
};

export function Popup({ title, eyebrow, descriptionId, opener, onClose, busy, initialFocus = 'field', children }: PopupProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const initial = useRef({ opener, initialFocus });
  const pressedBackdrop = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const panel = panelRef.current;
    if (!dialog || !panel) return;

    const trigger = initial.current.opener ?? (
      document.activeElement instanceof HTMLElement && !dialog.contains(document.activeElement)
        ? document.activeElement : null
    );
    const triggerBounds = trigger?.getBoundingClientRect();
    dialog.showModal();
    if (trigger && triggerBounds) {
      const parent = panel.offsetParent instanceof HTMLElement ? panel.offsetParent : dialog;
      const parentBounds = parent.getBoundingClientRect();
      const pointerX = Number.parseFloat(trigger.dataset.motionClientX ?? '');
      const pointerY = Number.parseFloat(trigger.dataset.motionClientY ?? '');
      const originX = Number.isFinite(pointerX) ? pointerX : triggerBounds.left + triggerBounds.width / 2;
      const originY = Number.isFinite(pointerY) ? pointerY : triggerBounds.top + triggerBounds.height / 2;
      panel.style.setProperty('--motion-origin-x', `${originX - parentBounds.left - panel.offsetLeft}px`);
      panel.style.setProperty('--motion-origin-y', `${originY - parentBounds.top - panel.offsetTop}px`);
    }
    panel.dataset.motionOriginReady = 'true';

    const choice = initial.current.initialFocus;
    const field = choice === 'field' && !window.matchMedia('(max-width: 800px)').matches
      ? panel.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled])')
      : null;
    const focusTarget = (choice === 'cancel' ? panel.querySelector<HTMLElement>('[data-popup-cancel]') : field)
      ?? panel.querySelector<HTMLElement>('[data-popup-close]') ?? panel;
    focusTarget.focus({ preventScroll: true });

    return () => {
      dialog.close();
      queueMicrotask(() => {
        if (!dialog.open && trigger?.isConnected && document.activeElement !== trigger
          && (document.activeElement === document.body || dialog.contains(document.activeElement))) {
          trigger.focus({ preventScroll: true });
        }
      });
    };
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <dialog ref={dialogRef} className="modal-backdrop fintrack-popup"
      aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }}
      onPointerDown={event => { pressedBackdrop.current = event.target === event.currentTarget; }}
      onClick={event => {
        if (!busy && pressedBackdrop.current && event.target === event.currentTarget) onClose();
        pressedBackdrop.current = false;
      }}>
      <div ref={panelRef} className="modal" tabIndex={-1}>
        <div className="modal-head">
          <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2 id={titleId}>{title}</h2></div>
          <MotionButton type="button" className="icon-button" onClick={onClose} aria-label="Tutup" disabled={busy} data-popup-close><X size={20} /></MotionButton>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}

type EditorModalProps = Omit<PopupProps, 'busy'> & {
  submitLabel: string;
  submitClassName?: string;
  saving: boolean;
  error: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

export function EditorModal({ submitLabel, submitClassName = 'button-dark', saving, error, onSubmit, children, ...popup }: EditorModalProps) {
  return <Popup {...popup} busy={saving}>
    <form onSubmit={event => { event.stopPropagation(); onSubmit(event); }} className="modal-form" data-motion-stagger>
      {children}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-footer">
        <MotionButton type="button" className="button button-outline" onClick={popup.onClose} disabled={saving} data-popup-cancel>Batal</MotionButton>
        <MotionButton type="submit" className={`button ${submitClassName}`} disabled={saving}>{saving ? 'Menyimpan…' : submitLabel}</MotionButton>
      </div>
    </form>
  </Popup>;
}
