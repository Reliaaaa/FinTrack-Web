import { Children, type ButtonHTMLAttributes, type CSSProperties, type Ref, type PointerEvent as ReactPointerEvent } from 'react';

// Letter roll adapted from AnimatedLabel in Reliaaaa/LandingPageReliaaaa (114b76f).
export function RollingLabel({ children: text }: { children: string }) {
  let index = 0;
  return (
    <span className="roll-label">
      <span className="roll-accessible">{text}</span>
      <span className="roll-visual" aria-hidden="true">
        {text.split(/(\s+)/).map((word, wordIndex) => /^\s+$/.test(word) ? word : (
          <span className="roll-word" key={wordIndex}>
            {Array.from(word, (letter, letterIndex) => (
              <span className="roll-letter" key={letterIndex} data-letter={letter}
                style={{ '--roll-index': Math.min(index++, 8) } as CSSProperties}>
                {letter}
              </span>
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}

export function MotionButton({ children, className, onPointerDown, onKeyDown, onClick, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) {
  const captureOrigin = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--motion-origin-x', `${event.clientX - bounds.left}px`);
    event.currentTarget.style.setProperty('--motion-origin-y', `${event.clientY - bounds.top}px`);
    event.currentTarget.dataset.motionClientX = String(event.clientX);
    event.currentTarget.dataset.motionClientY = String(event.clientY);
    onPointerDown?.(event);
  };
  const clearPointerOrigin = (button: HTMLButtonElement) => {
    delete button.dataset.motionClientX;
    delete button.dataset.motionClientY;
  };
  const handleKeyDown: NonNullable<ButtonHTMLAttributes<HTMLButtonElement>['onKeyDown']> = event => {
    if (event.key === 'Enter' || event.key === ' ') clearPointerOrigin(event.currentTarget);
    onKeyDown?.(event);
  };
  const handleClick: NonNullable<ButtonHTMLAttributes<HTMLButtonElement>['onClick']> = event => {
    if (event.detail === 0) clearPointerOrigin(event.currentTarget);
    onClick?.(event);
  };

  return (
    <button {...props} onPointerDown={captureOrigin} onKeyDown={handleKeyDown} onClick={handleClick}
      className={['motion-button', className].filter(Boolean).join(' ')}>
      {Children.map(children, child => typeof child === 'string' && child.trim()
        ? <RollingLabel>{child.trim()}</RollingLabel>
        : child)}
    </button>
  );
}
