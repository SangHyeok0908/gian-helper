import type { AdminPage } from "../useHashRoute";
import styles from "./AdminNav.module.css";

const LINKS: { label: string; href: string; pages: AdminPage["page"][] }[] = [
  { label: "목록", href: "#/admin", pages: ["list", "doc"] },
  { label: "기본 서식", href: "#/admin/types", pages: ["types", "type"] },
  { label: "내보내기", href: "#/admin/export", pages: ["export"] },
  { label: "작업 설정", href: "#/admin/settings", pages: ["settings"] },
];

export function AdminNav({ page }: { page: AdminPage["page"] }) {
  return (
    <nav className={styles.nav}>
      {LINKS.map((l) => (
        <a
          key={l.href}
          href={l.href}
          className={styles.link}
          aria-current={l.pages.includes(page) ? "page" : undefined}
        >
          {l.label}
        </a>
      ))}
      <a href="#/" className={styles.teacher}>
        선생님용 화면
      </a>
    </nav>
  );
}
