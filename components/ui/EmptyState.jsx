import Link from 'next/link';
import styles from './EmptyState.module.css';

export default function EmptyState({
  icon: Icon,
  eyebrow,
  title,
  description,
  actionLabel = null,
  actionHref = null,
}) {
  return (
    <div className={styles.card}>
      {Icon ? (
        <div className={styles.iconBox} aria-hidden="true">
          <Icon size={24} strokeWidth={1.5} />
        </div>
      ) : null}
      {eyebrow ? <span className={styles.eyebrow}>{eyebrow}</span> : null}
      <h3 className={styles.title}>{title}</h3>
      <p className={styles.description}>{description}</p>
      {actionLabel && actionHref ? (
        <Link href={actionHref} className={styles.actionBtn}>
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
