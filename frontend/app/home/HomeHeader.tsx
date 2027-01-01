"use client";

import { AudioLines, Menu, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useRef, useState, type ReactNode } from "react";

import BrandLockup from "@/app/ui/BrandLockup";
import { useDismiss, type DismissReason } from "@/app/ui/shell/useDismiss";

import { CHAPTERS, jumpTo, LAST } from "./content";
import styles from "./home.module.css";

export function HomeHeader({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dismiss = useCallback((reason: DismissReason) => {
    setOpen(false);
    if (reason === "escape") trigger.current!.focus();
  }, []);
  useDismiss(open, header, dismiss);
  function visit(index: number) {
    setOpen(false);
    jumpTo(index);
  }
  return (
    <header className={styles.header} ref={header} data-open={open} id="home-header">
      <Link href="/" aria-label="F1 AI home" onClick={() => visit(0)}>
        <BrandLockup />
      </Link>
      <nav aria-label="Main" id="home-navigation">
        {CHAPTERS.slice(1, LAST).map((name, i) => (
          <button key={name} data-jump={i + 1} onClick={() => visit(i + 1)}>
            {name}
          </button>
        ))}
      </nav>
      <div className={styles.status}>{children}</div>
      <button className={styles.ask} data-jump={LAST} aria-label={CHAPTERS[LAST]} onClick={() => visit(LAST)}>
        <AudioLines aria-hidden="true" />
        <span>{CHAPTERS[LAST]}</span>
      </button>
      <button
        ref={trigger}
        className={styles.menu}
        aria-label={open ? "Close" : "Menu"}
        aria-expanded={open}
        aria-controls="home-navigation"
        onClick={() => setOpen(!open)}
      >
        {open ? <X /> : <Menu />}
      </button>
    </header>
  );
}
