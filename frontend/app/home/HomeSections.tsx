"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { COMMAND_CENTER_LINK, ENGINEER_LINK, RACES, REFERENCE, SEASON, type NavGroup } from "@/app/ui/shell/navConfig";

import { CHAPTERS, jumpTo, LAST } from "./content";
import styles from "./home.module.css";

function Label({ index }: { index: number }) {
  return (
    <p className={styles.kicker}>
      <i />
      <span aria-hidden="true">0{index} / </span>
      {CHAPTERS[index]}
    </p>
  );
}

function Tools({ group }: { group: NavGroup }) {
  return (
    <div className={styles.tools}>
      {group.links.map(({ label, href }) => (
        <Link key={href} href={href}>
          <h3>{label}</h3>
        </Link>
      ))}
    </div>
  );
}
export function HomeSections() {
  return (
    <>
      <section className={styles.right} aria-label={CHAPTERS[1]}>
        <div className={styles.copy}>
          <Label index={1} />
          <h2>
            Race weekend. <br />
            <em>One screen.</em>
          </h2>
          <p>
            Check the session forecast, see where a pit stop could pay off and compare the predicted podium with the
            championship stakes.
          </p>
          <Link className={styles.cta} href={COMMAND_CENTER_LINK.href}>
            Enter Race Control <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </section>
      <section className={styles.left} aria-label={RACES.label}>
        <div className={styles.copy}>
          <Label index={2} />
          <h2>
            Find the <br />
            <em>difference.</em>
          </h2>
          <p>
            Compare two laps corner by corner. See who braked later, where the tyres faded and when the lead changed
            hands.
          </p>
          <Tools group={RACES} />
        </div>
      </section>
      <section className={styles.right} aria-label={SEASON.label}>
        <div className={styles.copy}>
          <Label index={3} />
          <h2>
            Chase the <br />
            <em>title.</em>
          </h2>
          <p>
            Follow the points gap across the season. See who’s still in contention and which teams face a grid penalty.
          </p>
          <Tools group={SEASON} />
        </div>
      </section>
      <section className={styles.left} aria-label={REFERENCE.label}>
        <div className={styles.copy}>
          <Label index={4} />
          <h2>
            Know the <br />
            <em>sport.</em>
          </h2>
          <p>Explore every world championship since 1950 or look up the FIA rule behind a stewards’ decision.</p>
          <Tools group={REFERENCE} />
        </div>
      </section>
      <section className={`${styles.center} ${styles.end}`} aria-label={CHAPTERS[LAST]}>
        <div className={styles.title}>
          <Label index={LAST} />
          <h2>
            Ask the <em>pit wall.</em>
          </h2>
        </div>
        <div className={styles.intro}>
          <p>“Why do teams pit under a safety car?”</p>
          <div className={styles.actions}>
            <Link className={styles.cta} href={ENGINEER_LINK.href}>
              Ask the AI Engineer <ArrowRight aria-hidden="true" />
            </Link>
            <button className={styles.secondary} onClick={() => jumpTo(0)}>
              Back to the grid ↑
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
