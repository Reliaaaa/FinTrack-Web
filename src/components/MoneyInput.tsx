'use client';

import { useLayoutEffect, useRef } from 'react';
import { formatAmountInput } from '@/lib/format';

type MoneyInputProps = {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  describedBy?: string;
  placeholder?: string;
  required?: boolean;
};

export function MoneyInput({ value, onValueChange, label, describedBy, placeholder = '0', required }: MoneyInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const caretDigitCount = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (caretDigitCount.current === null) return;
    const input = inputRef.current;
    if (!input) return;
    const formatted = formatAmountInput(value);
    let position = 0;
    let digits = 0;
    while (position < formatted.length && digits < caretDigitCount.current) {
      if (/\d/.test(formatted[position])) digits += 1;
      position += 1;
    }
    input.setSelectionRange(position, position);
    caretDigitCount.current = null;
  }, [value]);

  return <input
    ref={inputRef}
    type="text"
    inputMode="numeric"
    pattern="[0-9.]*"
    aria-label={label}
    aria-describedby={describedBy}
    value={formatAmountInput(value)}
    onChange={event => {
      const input = event.currentTarget;
      caretDigitCount.current = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/\D/g, '').length;
      onValueChange(input.value.replace(/\D/g, ''));
    }}
    placeholder={placeholder}
    required={required}
  />;
}
