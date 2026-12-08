'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import {
  Award,
  Bell,
  BookOpen,
  ChevronRight,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  User,
  X,
} from 'lucide-react';
import styles from './StudioShell.module.css';

const NAV_ITEMS = [
  { href: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/student/courses', label: 'My Courses', icon: BookOpen },
  { href: '/student/designs', label: 'My Designs', icon: Layers },
  { href: '/student/certificates', label: 'Certificates', icon: Award },
  { href: '/student/profile', label: 'My Profile', icon: User },
];

function getInitials(name) {
  if (!name) return 'RX';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function StudioShell({
  user,
  pageTitle,
  breadcrumbs = [],
  notifications = [],
  children,
}) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    await signOut({ callbackUrl: '/login' });
  }

  return (
    <div className={styles.shell}>
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen ? (
        <button
          type="button"
          className={styles.backdrop}
          aria-label="Close navigation menu"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      {/* Left Atelier Sidebar */}
      <aside
        className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ''}`}
        aria-label="Student studio navigation"
      >
        <div className={styles.sidebarHeader}>
          <Link
            href="/student/dashboard"
            className={styles.sidebarBrand}
            onClick={() => setSidebarOpen(false)}
          >
            <span className={styles.sidebarLogoTile}>
              <Image
                src="/images/rixa-logo.jpg"
                alt="RIXA Logo"
                width={116}
                height={56}
                priority
                unoptimized
                className={styles.sidebarLogoImg}
              />
            </span>
            <span className={styles.sidebarSubtitle}>Student Atelier</span>
          </Link>

          <button
            type="button"
            className={styles.closeSidebarBtn}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={20} strokeWidth={1.6} />
          </button>
        </div>

        <nav className={styles.navList}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.navItem} ${
                  isActive ? styles.navItemActive : ''
                }`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <div className={styles.departmentTag}>
            <span>Department of CDF</span>
            <small>2D &amp; 3D Garment Studio</small>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={signingOut}
            className={styles.logoutBtn}
          >
            <LogOut size={18} strokeWidth={1.6} aria-hidden="true" />
            <span>{signingOut ? 'Signing Out...' : 'Logout'}</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <div className={styles.mainColumn}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              type="button"
              className={styles.menuBtn}
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} strokeWidth={1.7} />
            </button>

            <div className={styles.titleBlock}>
              {breadcrumbs.length > 0 ? (
                <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
                  {breadcrumbs.map((crumb, index) => (
                    <span key={crumb.label} className={styles.crumbItem}>
                      {crumb.href ? (
                        <Link href={crumb.href} className={styles.crumbLink}>
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className={styles.crumbCurrent}>{crumb.label}</span>
                      )}
                      {index < breadcrumbs.length - 1 ? (
                        <ChevronRight
                          size={13}
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                      ) : null}
                    </span>
                  ))}
                </nav>
              ) : null}
              <h2 className={styles.pageTitle}>{pageTitle}</h2>
            </div>
          </div>

          <div className={styles.topbarRight}>
            <div className={styles.notificationWrap}>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => setNotificationsOpen((prev) => !prev)}
                aria-label="Studio notifications"
                aria-expanded={notificationsOpen}
              >
                <Bell size={18} strokeWidth={1.6} />
                {notifications.length > 0 ? (
                  <span className={styles.notifDot} aria-hidden="true" />
                ) : null}
              </button>

              {notificationsOpen ? (
                <div
                  className={styles.notifPopover}
                  role="dialog"
                  aria-label="Recent notifications"
                >
                  <div className={styles.notifHeader}>
                    <span>Studio Updates</span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className={styles.notifEmpty}>
                      No recent studio notifications yet.
                    </p>
                  ) : (
                    <ul className={styles.notifList}>
                      {notifications.slice(0, 4).map((note) => (
                        <li key={note.id} className={styles.notifItem}>
                          <p>{note.message}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            <Link href="/student/profile" className={styles.profilePill}>
              {user.profileImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.profileImage}
                  alt={user.name}
                  className={styles.avatarImg}
                />
              ) : (
                <span className={styles.avatarFallback} aria-hidden="true">
                  {getInitials(user.name)}
                </span>
              )}
              <span className={styles.profileMeta}>
                <span className={styles.profileName}>{user.name}</span>
                <span className={styles.profileRole}>CDF Student</span>
              </span>
            </Link>
          </div>
        </header>

        <main className={styles.contentArea}>{children}</main>
      </div>
    </div>
  );
}
