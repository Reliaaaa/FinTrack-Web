'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CircleHelp, MoreHorizontal, Plus, Search, type LucideIcon } from 'lucide-react';
import { MotionButton } from './MotionButton';

export type DockItem<T extends string> = {
  id: T;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
  compact?: boolean;
};

type IndicatorPosition = { left: number; top: number; width: number; height: number; animate: boolean };

export function FloatingDock<T extends string>({ items, active, onSelect, onCreate, onSearch, shortcuts }: {
  items: readonly DockItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  onCreate: () => void;
  onSearch: () => void;
  shortcuts: readonly { label: string; icon: LucideIcon; onSelect: () => void }[];
}) {
  const nav = useRef<HTMLElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const previousActive = useRef<T | null>(null);
  const previousPosition = useRef<IndicatorPosition | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const shortcutPanel = useRef<HTMLDivElement>(null);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const held = useRef(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const cancelHold = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };

  useEffect(() => () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
  }, []);

  useEffect(() => {
    if (shortcutsOpen) shortcutPanel.current?.querySelector('button')?.focus();
  }, [shortcutsOpen]);

  const extraItems = items.filter(item => !item.compact);
  const [indicator, setIndicator] = useState<IndicatorPosition | null>(null);

  useLayoutEffect(() => {
    const dock = nav.current;
    if (!dock) return;

    const controls = [...dock.querySelectorAll<HTMLElement>(':scope > .dock-item, :scope > .dock-more > summary')];
    const measure = () => {
      const control = controls.find(item => item.offsetWidth > 0 &&
        (item.getAttribute('aria-current') === 'page' || item.dataset.current === 'true'));
      if (!control) return;

      const left = control.offsetLeft;
      const top = control.offsetTop;
      const width = control.offsetWidth;
      const height = control.offsetHeight;
      const animate = previousActive.current !== null && previousActive.current !== active;
      previousActive.current = active;
      const before = previousPosition.current;
      if (before?.left === left && before.top === top && before.width === width && before.height === height) return;
      const position = { left, top, width, height, animate };
      previousPosition.current = position;
      setIndicator(position);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    controls.forEach(control => observer.observe(control));
    return () => observer.disconnect();
  }, [active, items]);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!details.current?.contains(event.target)) details.current?.removeAttribute('open');
      if (!shortcutPanel.current?.contains(event.target) && !addButton.current?.contains(event.target)) setShortcutsOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  const closeMore = () => {
    details.current?.removeAttribute('open');
    summary.current?.focus();
  };

  return (
    <nav ref={nav} className="floating-dock" aria-label="Navigasi utama"
      data-indicator-ready={indicator !== null || undefined}>
      {indicator && <span className="dock-indicator" data-animate={indicator.animate || undefined} aria-hidden="true" style={{
        width: indicator.width,
        height: indicator.height,
        transform: `translate(${indicator.left}px, ${indicator.top}px)`,
      }} />}
      {items.map(item => (
        <MotionButton key={item.id} type="button" className="dock-item"
          data-compact={item.compact || undefined}
          aria-label={item.label} aria-current={active === item.id ? 'page' : undefined}
          onClick={() => onSelect(item.id)}>
          <item.icon size={20} strokeWidth={1.8} aria-hidden="true" />
          {item.shortLabel ?? item.label}
        </MotionButton>
      ))}
      <details className="dock-more" ref={details}
        onBlur={event => {
          if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
            event.currentTarget.open = false;
          }
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.preventDefault();
            closeMore();
          }
        }}>
        <summary ref={summary} className="dock-item" data-current={extraItems.some(item => item.id === active) || undefined}>
          <MoreHorizontal size={20} aria-hidden="true" />
          Lainnya
        </summary>
        <div className="dock-more-panel" data-motion-stagger>
          {extraItems.map(item => (
            <MotionButton key={item.id} type="button" className="dock-menu-entry"
              aria-current={active === item.id ? 'page' : undefined}
              onClick={() => { closeMore(); onSelect(item.id); }}>
              <item.icon size={18} aria-hidden="true" />
              {item.label}
            </MotionButton>
          ))}
          <a className="dock-menu-entry" href="https://github.com/Reliaaaa/FinTrack-Web#readme" target="_blank" rel="noreferrer">
            <CircleHelp size={18} aria-hidden="true" />
            Lihat panduan
          </a>
        </div>
      </details>
      <MotionButton type="button" className="dock-search" aria-label="Buka pencarian transaksi" onClick={() => { closeMore(); onSearch(); }}>
        <Search size={19} aria-hidden="true" />
      </MotionButton>
      <MotionButton ref={addButton} type="button" className="dock-create transaction-action" aria-label="Catat Transaksi"
        aria-expanded={shortcutsOpen} aria-controls="dock-shortcuts" aria-keyshortcuts="ArrowUp"
        title="Tahan untuk membuka pintasan"
        onPointerDown={event => {
          if (event.button !== 0) return;
          cancelHold();
          held.current = false;
          const { clientX: x, clientY: y } = event;
          hold.current = { x, y, timer: window.setTimeout(() => {
            held.current = true;
            setShortcutsOpen(true);
          }, 440) };
        }}
        onPointerMove={event => {
          const press = hold.current;
          if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) cancelHold();
        }}
        onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold}
        onContextMenu={event => event.preventDefault()}
        onKeyDown={event => {
          if (event.key === 'ArrowUp') { event.preventDefault(); setShortcutsOpen(true); }
        }}
        onClick={event => {
          if (held.current && event.detail > 0) return;
          setShortcutsOpen(false);
          onCreate();
        }}>
        <Plus size={23} aria-hidden="true" />
        Tambah
      </MotionButton>
      <div className="dock-more-panel dock-shortcuts" id="dock-shortcuts" hidden={!shortcutsOpen} ref={shortcutPanel}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); setShortcutsOpen(false); addButton.current?.focus(); }
        }}>
        {shortcuts.map(({ label, icon: Icon, onSelect }) => (
          <MotionButton type="button" key={label} className="dock-menu-entry" onClick={() => {
            setShortcutsOpen(false);
            addButton.current?.focus();
            onSelect();
          }}><Icon size={18} aria-hidden="true" />{label}</MotionButton>
        ))}
      </div>
    </nav>
  );
}
