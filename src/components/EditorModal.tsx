import { useLayoutEffect, useId, useRef, type FormEventHandler, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { MotionButton } from './MotionButton';

type EditorModalProps = {
  title: string;
  eyebrow?: string;
  submitLabel: string;
  isTransaction?: boolean;
  saving: boolean;
  error: string;
  opener?: HTMLElement | null;
  onClose: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
};

export function EditorModal({ title, eyebrow, submitLabel, isTransaction, saving, error, opener, onClose, onSubmit, children }: EditorModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const trigger = opener ?? (
      document.activeElement instanceof HTMLElement && !dialog.contains(document.activeElement)
        ? document.activeElement
        : null
    );
    const triggerBounds = trigger?.getBoundingClientRect();
    const offsetParent = dialog.offsetParent instanceof HTMLElement ? dialog.offsetParent : dialog.parentElement;
    const parentBounds = offsetParent?.getBoundingClientRect();
    const layoutLeft = parentBounds ? parentBounds.left + dialog.offsetLeft : dialog.getBoundingClientRect().left;
    const layoutTop = parentBounds ? parentBounds.top + dialog.offsetTop : dialog.getBoundingClientRect().top;
    if (trigger && triggerBounds) {
      const pointerX = Number.parseFloat(trigger.dataset.motionClientX ?? '');
      const pointerY = Number.parseFloat(trigger.dataset.motionClientY ?? '');
      const originX = Number.isFinite(pointerX) ? pointerX : triggerBounds.left + triggerBounds.width / 2;
      const originY = Number.isFinite(pointerY) ? pointerY : triggerBounds.top + triggerBounds.height / 2;
      dialog.style.setProperty('--motion-origin-x', `${originX - layoutLeft}px`);
      dialog.style.setProperty('--motion-origin-y', `${originY - layoutTop}px`);
    }
    dialog.dataset.motionOriginReady = 'true';
    dialog.querySelector<HTMLElement>('input,select,textarea')?.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key !== 'Tab') return;
      const controls = [...dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])',
      )].filter(item => item.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, []);

  return <div className="modal-backdrop" data-transaction-editor={isTransaction || undefined} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={dialogRef} className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="modal-head">
        <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2 id={titleId}>{title}</h2></div>
        <MotionButton type="button" className="icon-button" onClick={onClose} aria-label="Tutup"><X size={20} /></MotionButton>
      </div>
      <form onSubmit={onSubmit} className="modal-form" data-motion-stagger>
        {children}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-footer">
          <MotionButton type="button" className="button button-outline" onClick={onClose}>Batal</MotionButton>
          <MotionButton type="submit" className="button button-dark" disabled={saving}>{saving ? 'Menyimpan…' : submitLabel}</MotionButton>
        </div>
      </form>
    </div>
  </div>;
}
