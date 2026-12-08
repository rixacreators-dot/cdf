import styles from './RixaWordmark.module.css';

export default function RixaWordmark({
  tone = 'dark',
  size = 'md',
  className = '',
  subtitle = null,
}) {
  const toneClass = tone === 'light' ? styles.light : styles.dark;
  const sizeClass = styles[size] || styles.md;

  return (
    <span className={`${styles.wrapper} ${toneClass} ${sizeClass} ${className}`.trim()}>
      <span className={styles.wordmark}>RIXA</span>
      {subtitle ? <span className={styles.subtitle}>{subtitle}</span> : null}
    </span>
  );
}
