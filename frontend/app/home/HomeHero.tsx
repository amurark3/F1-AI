"use client";

import { ArrowRight } from "lucide-react";

import { jumpTo, LAST } from "./content";
import styles from "./home.module.css";

export function HomeHero() {
  return (
    <section aria-labelledby="home-title" className={styles.center}>
      <div className={styles.title}>
        <p className={styles.kicker}>
          <i />
          Formula 1 race intelligence
        </p>
        <h1 id="home-title">
          Your AI Race <em>Engineer</em>
        </h1>
      </div>
      <div className={styles.intro}>
        <p>Follow live timing, compare laps and ask what decided the race.</p>
        <div className={styles.actions}>
          <button className={styles.cta} onClick={() => jumpTo(1)}>
            Explore Race Control <ArrowRight aria-hidden="true" />
          </button>
          <button className={styles.secondary} onClick={() => jumpTo(LAST)}>
            Ask the AI Engineer
          </button>
        </div>
      </div>
    </section>
  );
}
