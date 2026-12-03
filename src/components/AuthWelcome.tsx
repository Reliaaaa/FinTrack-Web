import type { CSSProperties } from 'react';
import { TrendingUp } from 'lucide-react';
import styles from './AuthWelcome.module.css';

const sampleBalances = [28, 46, 41, 62, 57, 72, 81, 96];

export function AuthWelcome() {
  return (
    <aside className={styles.welcome} aria-labelledby="auth-welcome-title">
      <h2 id="auth-welcome-title" className={styles.title}>Lihat ke mana uang Anda pergi.</h2>
      <figure className={styles.chart}>
        <figcaption className={styles.caption}>
          <span>Contoh saldo gabungan</span>
          <strong>Rp 48.750.000</strong>
        </figcaption>
        <div className={styles.plot} aria-hidden="true">
          {sampleBalances.map((height, index) => (
            <span
              key={height}
              className={styles.bar}
              data-welcome-bar
              style={{ height: `${height}%`, '--bar-index': index } as CSSProperties}
            />
          ))}
        </div>
        <p className={styles.change}><TrendingUp size={16} aria-hidden="true" /> Naik 8,4% dari periode sebelumnya</p>
      </figure>
    </aside>
  );
}
