import { PageHero } from "../ui/PageHero";
import { SectionHead } from "../ui/SectionHead";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Privacy | F1 AI",
  description:
    "What F1 AI collects when you use it, which companies process it, how long it is kept, and your choices.",
};

/** Change this whenever the wording below changes. */
const LAST_UPDATED = "31 December 2026";

const ISSUES_URL = "https://github.com/amurark3/F1-AI/issues";
const INLINE_LINK =
  "text-rc-ink underline decoration-rc-line underline-offset-[3px] transition-colors hover:decoration-rc-ink";

/** Every key the site, or Google Analytics on it, keeps in the browser. */
const BROWSER_KEYS = [
  { key: "f1ai_chats", use: "Your AI Engineer chats, so they are there when you come back." },
  { key: "f1ai_user_token", use: "A random ID that links your chats to the copies on our server." },
  { key: "f1ai:analytics-consent", use: "Your answer to the analytics cookie question." },
  {
    key: "_ga",
    use: "Google Analytics cookies (this one and others starting with _ga_). Set only if you click Allow.",
  },
];

function Section({ index, title, children }: { index: number; title: string; children: ReactNode }) {
  const id = `privacy-${index}`;
  return (
    <section aria-labelledby={id}>
      <SectionHead index={index} title={title} id={id} />
      <div className="max-w-[70ch] space-y-4 text-[15px] leading-relaxed text-rc-ink-2">{children}</div>
    </section>
  );
}

/** Each claim describes what the code does: change them together. */
export default function PrivacyPage() {
  return (
    <>
      <PageHero
        eyebrow={`Last updated ${LAST_UPDATED}`}
        title="Privacy"
        meta="F1 AI has no accounts, shows no ads and does not sell your data. This page covers what it does collect."
      />
      <div className="mt-14 space-y-14">
        <Section index={1} title="Analytics">
          <p>
            Vercel Analytics and Speed Insights run for every visitor, without cookies. They record the page, the site
            that linked to it, your approximate location, your browser and device type, and how fast the page loaded.
          </p>
          <p>
            Google Analytics runs only if you click Allow. It then sets cookies and sends Google the pages you view,
            your approximate location, and your browser and device details. We use it to see which pages people read,
            not for ads.
          </p>
          <p>To change your answer, use Cookie settings in the footer. Declining also deletes the Google cookies.</p>
        </Section>

        <Section index={2} title="AI Engineer">
          <p>
            Your messages and the answers are stored in this browser and in our database, under a random ID rather than
            your name. We use them to answer you and to recall your earlier chats. Please don’t type personal or
            confidential details into the chat.
          </p>
          <p>
            To write an answer, your messages go to an AI provider: AMD Token Lab or Google Gemini. Google may use what
            is sent to its free service to improve its products, and people there may read it. If a question needs the
            web, a search query based on it goes to Tavily.
          </p>
          <p>
            Our database copies are deleted after 90 days. Deleting a chat also asks our server to delete its copy right
            away; if that request fails, the 90-day limit still applies.
          </p>
        </Section>

        <Section index={3} title="Logs and errors">
          <p>
            Our hosting companies receive your IP address, as any website’s host does. Our own request logs keep only a
            scrambled form of it that changes daily. The text of web and rulebook searches may also appear in server
            logs.
          </p>
          <p>
            When something breaks, an error report goes to Sentry. We have turned off its collection of cookies, user
            details and form contents in the browser, but a server error report can include part of the request that
            failed.
          </p>
        </Section>

        <Section index={4} title="In your browser">
          <dl className="space-y-4">
            {BROWSER_KEYS.map(({ key, use }) => (
              <div key={key}>
                <dt className="font-mono text-[13px] text-rc-ink">{key}</dt>
                <dd className="mt-1">{use}</dd>
              </div>
            ))}
          </dl>
          <p>
            Clearing this site’s data in your browser removes all of these. Delete your chats first if you want the
            server copies gone too: without the ID, we can’t tell which are yours.
          </p>
        </Section>

        <Section index={5} title="Who processes it">
          <p>
            Vercel hosts the site, Render runs the server and Supabase holds the database. Sentry, Google, AMD and
            Tavily do the jobs described above. Rulebook searches also go to Google, to match their meaning. Playing a
            team radio clip loads it from Formula 1’s servers, which then see your IP address.
          </p>
          <p>These companies may process data outside your country, including in the United States.</p>
        </Section>

        <Section index={6} title="Your choices">
          <p>
            You can decline analytics cookies, delete any chat, or use the site without the AI Engineer. Depending on
            where you live, you may also have the right to see, correct or delete your data, to object to its use, and
            to complain to your data protection authority.
          </p>
          <p>
            F1 AI is an independent project. For questions or requests, open an issue on{" "}
            <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer" className={INLINE_LINK}>
              GitHub
            </a>
            . Issues are public, so leave out anything private.
          </p>
        </Section>
      </div>
    </>
  );
}
