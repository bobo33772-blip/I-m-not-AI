"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  ["/", "질문하기"],
  ["/work", "AI로 일하기"],
  ["/ranking", "랭킹"],
  ["/settings", "설정"],
] as const;

/**
 * 모든 화면의 머리. children은 제목 오른쪽에 둔다.
 * 답을 쓰는 동안에는 메뉴를 숨긴다. 다른 화면으로 가면 질문이 넘어가고, 그림판이 한 화면에 들어와야 한다.
 */
export function TopBar({
  title,
  menu = true,
  children,
}: {
  title: string;
  menu?: boolean;
  children?: React.ReactNode;
}) {
  const here = usePathname();
  return (
    <header>
      <div className="top">
        <h1 className="brand">{title}</h1>
        {children}
      </div>
      {menu && (
        <nav className="tabs" aria-label="화면">
          {PAGES.map(([href, label]) => (
            <Link key={href} href={href} aria-current={here === href ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
