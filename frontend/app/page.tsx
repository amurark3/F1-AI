import { HomeCircuit } from "./home/HomeCircuit";
import { HomeHero } from "./home/HomeHero";
import { HomeSections } from "./home/HomeSections";

/** Prerender every chapter. Only the shell's readiness probe contacts the backend. */
export default function HomePage() {
  return (
    <HomeCircuit>
      <HomeHero />
      <HomeSections />
    </HomeCircuit>
  );
}
