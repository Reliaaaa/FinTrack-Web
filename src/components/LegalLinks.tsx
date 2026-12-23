export function LegalLinks() {
  return <nav className="legal-links" aria-label="Dokumen hukum FinTrack">
    <a href="/terms">Ketentuan Layanan</a>
    <a href="/privacy">Kebijakan Privasi</a>
  </nav>;
}

export function PublicLegalNotice({ description = false, dockClearance = false }: { description?: boolean; dockClearance?: boolean }) {
  return <aside className={`public-legal-notice${dockClearance ? ' public-legal-notice--dock-clearance' : ''}`} aria-label="Informasi FinTrack">
    {description && <p>FinTrack membantu Anda mencatat pemasukan, pengeluaran, dompet, anggaran, tagihan berulang, dan catatan investasi yang Anda masukkan sendiri.</p>}
    <LegalLinks />
  </aside>;
}
