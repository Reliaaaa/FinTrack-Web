import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MotionButton } from './MotionButton';
import { Popup } from './EditorModal';

export function ConfirmationDialog({ title, description, actionLabel, pendingLabel, destructive = true, confirmDisabled = false, children, onClose, onConfirm }: {
  title: string;
  description: string;
  actionLabel: string;
  pendingLabel: string;
  destructive?: boolean;
  confirmDisabled?: boolean;
  children?: ReactNode;
  onClose: () => void;
  onConfirm: (fields: FormData) => Promise<string | undefined>;
}) {
  const descriptionId = useId();
  const processing = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmDisabled || processing.current) return;
    const fields = new FormData(event.currentTarget);
    processing.current = true;
    setPending(true);
    setError('');
    try {
      const message = await onConfirm(fields);
      if (!message) {
        onClose();
        return;
      }
      setError(message);
    } catch {
      setError('Tindakan belum berhasil. Coba lagi.');
    } finally {
      processing.current = false;
      setPending(false);
    }
  }

  return (
    <Popup title={title} descriptionId={descriptionId} initialFocus="cancel" busy={pending} onClose={onClose}>
      <form className="modal-form confirmation-form" onSubmit={submit}>
        <p id={descriptionId}>{description}</p>
        {children && <fieldset disabled={pending} className="confirmation-fields">{children}</fieldset>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-footer">
          <MotionButton type="button" className="button button-outline" data-popup-cancel disabled={pending} onClick={onClose}>Batal</MotionButton>
          <MotionButton type="submit" className={destructive ? 'button confirmation-destructive' : 'button button-dark'} disabled={pending || confirmDisabled}>
            {pending ? pendingLabel : actionLabel}
          </MotionButton>
        </div>
      </form>
    </Popup>
  );
}
