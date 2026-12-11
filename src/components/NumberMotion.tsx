'use client';

import { useEffect, useRef } from 'react';

export function NumberMotion({ children, className, as: Tag = 'span' }: {
  children: string;
  className?: string;
  as?: 'span' | 'strong';
}) {
  const display = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = display.current;
    if (!element || !/[1-9]/.test(children) || element.closest('[data-minimal-number-motion]')
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const scramble = () => {
      element.dataset.scramble = children.replace(/\d/g, () => String(Math.floor(Math.random() * 10)));
    };
    scramble();

    const frames = window.setInterval(scramble, 44);
    const finish = () => {
      window.clearInterval(frames);
      delete element.dataset.scramble;
    };
    const end = window.setTimeout(finish, 220);
    return () => {
      window.clearTimeout(end);
      finish();
    };
  }, [children]);

  return <Tag ref={element => { display.current = element; }} className={className ? `number-motion ${className}` : 'number-motion'}><span>{children}</span></Tag>;
}
