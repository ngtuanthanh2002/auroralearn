"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { LIVE_ROUTE } from "@/lib/nav";

type Props = Omit<ComponentProps<"a">, "href"> & { href: string };

/**
 * Link điều hướng. Chỉ /co-ban là trang thật; các route khác hiển thị như link bình thường
 * nhưng bấm vào sẽ không đi đâu (chưa làm trong bản này).
 */
export function NavLink({ href, children, onClick, ...rest }: Props) {
  if (href === LIVE_ROUTE) {
    return (
      <Link href={href} onClick={onClick} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
