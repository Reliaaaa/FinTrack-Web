'use client';

import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { MotionButton } from './MotionButton';

const shake = [0, -10, 10, -6, 6, -3, 0].map(x => ({ transform: `translateX(${x}px)` }));

export function PasswordField({ label, invalid, ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id'> & { label: string; invalid?: boolean }) {
  const id = useId();
  const control = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (invalid && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) control.current?.animate(shake, { duration: 260, easing: 'ease-out' });
  }, [invalid]);
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-control" ref={control}>
        <input {...input} aria-invalid={invalid || undefined} id={id} type={visible ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" />
        <MotionButton type="button" className="password-toggle" aria-controls={id}
          aria-label={visible ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
          aria-pressed={visible}
          onClick={() => setVisible(value => !value)}>
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </MotionButton>
      </div>
    </div>
  );
}
