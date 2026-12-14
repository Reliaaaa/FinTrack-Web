import { ConfirmationDialog } from './ConfirmationDialog';

export function LogoutDialog({ onClose, onConfirm }: {
  onClose: () => void;
  onConfirm: () => Promise<string | undefined>;
}) {
  return <ConfirmationDialog title="Keluar dari FinTrack?" description="Kamu perlu masuk lagi untuk membuka akunmu."
    actionLabel="Ya, keluar" pendingLabel="Sedang keluar…" onClose={onClose} onConfirm={onConfirm} />;
}
