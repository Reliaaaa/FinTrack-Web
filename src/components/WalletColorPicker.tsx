import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Check, ChevronRight, Wallet } from 'lucide-react';
import { EditorModal } from './EditorModal';
import { MotionButton } from './MotionButton';

const palette = [
  ['Hijau lumut', '#375534'], ['Mint', '#10b981'], ['Teal', '#0f766e'],
  ['Biru', '#3b82f6'], ['Ungu', '#7c3aed'], ['Merah', '#be123c'],
  ['Jingga', '#c2410c'], ['Arang', '#334155'],
] as const;

type Hsv = { hue: number; saturation: number; value: number };

function fromHex(hex: string): Hsv {
  const rgb = /^#[0-9a-f]{6}$/i.test(hex) ? Number.parseInt(hex.slice(1), 16) : 0x10b981;
  const [r, g, b] = [16, 8, 0].map(shift => ((rgb >> shift) & 255) / 255);
  const value = Math.max(r, g, b);
  const delta = value - Math.min(r, g, b);
  const hue = delta === 0 ? 0 : value === r ? (g - b) / delta : value === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { hue: (hue * 60 + 360) % 360, saturation: value ? delta / value : 0, value };
}

function toHex({ hue, saturation, value }: Hsv): string {
  return '#' + [5, 3, 1].map(channel => {
    const phase = (channel + hue / 60) % 6;
    const light = value * (1 - saturation * Math.max(0, Math.min(phase, 4 - phase, 1)));
    return Math.round(light * 255).toString(16).padStart(2, '0');
  }).join('');
}

export function WalletColorPicker({ color, name, onChange }: { color: string; name: string; onChange: (color: string) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<Hsv | null>(null);
  const selected = draft ? toHex(draft) : color;
  const pickWheel = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width * 2 - 1;
    const y = (event.clientY - bounds.top) / bounds.height * 2 - 1;
    setDraft(current => current && ({
      ...current, hue: (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360,
      saturation: Math.min(1, Math.hypot(x, y)),
    }));
  };

  return <div className="wallet-color-field">
    <span>Warna identitas</span>
    <MotionButton ref={trigger} type="button" className="button button-outline wallet-color-trigger"
      aria-label="Pilih warna dompet" aria-haspopup="dialog" onClick={() => setDraft(fromHex(color))}>
      <span className="wallet-color-chip" style={{ backgroundColor: color }} aria-hidden="true" />
      <span>{color.toUpperCase()}</span>
      <ChevronRight size={16} aria-hidden="true" />
    </MotionButton>
    {draft && <EditorModal title="Warna dompet" eyebrow="PERSONALISASI" submitLabel="Simpan warna" saving={false} error=""
      opener={trigger.current} initialFocus="close" onClose={() => setDraft(null)}
      onSubmit={event => { event.preventDefault(); onChange(selected); setDraft(null); }}>
      <div className="wallet-color-preview" aria-label="Pratinjau warna" style={{ '--wallet-preview-color': selected } as CSSProperties}>
        <Wallet size={23} aria-hidden="true" />
        <span><small>Pratinjau dompet</small><strong>{name.trim() || 'Dompet baru'}</strong></span>
        <output aria-label="Kode warna">{selected.toUpperCase()}</output>
      </div>
      <fieldset className="wallet-color-options">
        <legend>Palet cepat</legend>
        <div className="wallet-color-palette">
          {palette.map(([label, value]) => <MotionButton key={value} type="button" aria-label={label} aria-pressed={selected === value}
            className="wallet-color-swatch" onClick={() => setDraft(fromHex(value))}>
            <span style={{ backgroundColor: value }}>{selected === value && <Check size={16} aria-hidden="true" />}</span>
          </MotionButton>)}
        </div>
      </fieldset>
      <div className="wallet-color-custom">
        <div className="wallet-color-wheel" aria-hidden="true"
          style={{ '--wheel-shade': 1 - draft.value } as CSSProperties}
          onPointerDown={event => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); pickWheel(event); }}
          onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) pickWheel(event); }}>
          <span style={{
            left: `${50 + 50 * draft.saturation * Math.sin(draft.hue * Math.PI / 180)}%`,
            top: `${50 - 50 * draft.saturation * Math.cos(draft.hue * Math.PI / 180)}%`,
            backgroundColor: selected,
          }} />
        </div>
        <div className="wallet-color-controls">
          <label>Kecerahan
            <input type="range" min="0" max="100" value={Math.round(draft.value * 100)}
              onChange={event => setDraft({ ...draft, value: Number(event.target.value) / 100 })} />
          </label>
          <label>Warna kustom
            <input type="color" value={selected} className="color-input"
              onChange={event => setDraft(fromHex(event.target.value))} />
          </label>
        </div>
      </div>
    </EditorModal>}
  </div>;
}
