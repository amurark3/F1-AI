"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { CHAPTERS, jumpTo, LAST } from "./content";
import styles from "./home.module.css";
import { mountCircuit } from "./mountCircuit";

function Progress({ active }: { active: number }) {
  const next = (active + 1) % CHAPTERS.length;
  let label = CHAPTERS[next];
  if (active === 0) label = "Scroll to explore";
  if (active === LAST) label = "Back to top";
  return (
    <div className={styles.hud}>
      <button className={styles.next} aria-label={label} onClick={() => jumpTo(next)}>
        {next === 0 ? <ArrowUp /> : <ArrowDown />}
        <span>{label}</span>
      </button>
      <nav className={styles.laps} aria-label="Chapters">
        {CHAPTERS.map((name, i) => (
          <button
            key={name}
            aria-current={i === active ? "location" : undefined}
            title={name}
            aria-label={name}
            data-progress=""
            onClick={() => jumpTo(i)}
          />
        ))}
      </nav>
      <span className={styles.count} aria-hidden="true">
        <b>0{active}</b> / 0{LAST}
      </span>
    </div>
  );
}

export function HomeCircuit({ children }: { children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => mountCircuit(track.current!, setActive), []);
  return (
    <div className={styles.track} id="home-circuit" ref={track}>
      <div className={styles.stage}>
        <Image
          aria-hidden="true"
          className={styles.tarmac}
          src="/circuit-track.webp"
          width={1370}
          height={8100}
          alt=""
          unoptimized
          loading="eager"
        />
        <canvas aria-hidden="true" />
        <div data-shade="" className={styles.shade} />
        <Image
          aria-hidden="true"
          className={styles.car}
          src="/circuit-car.webp"
          width={1024}
          height={1536}
          alt=""
          unoptimized
          preload
        />
        {children}
        <Progress active={active} />
      </div>
    </div>
  );
}
