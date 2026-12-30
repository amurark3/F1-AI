import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import PrivacyPage, { metadata } from "./page";

const section = (name: string) => within(screen.getByRole("region", { name }));

describe("PrivacyPage", () => {
  it("is titled and dated", () => {
    render(<PrivacyPage />);

    expect(metadata.title).toBe("Privacy | F1 AI");
    expect(screen.getByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    expect(screen.getByText(/^Last updated /)).toBeInTheDocument();
  });

  it("says Google Analytics waits for Allow, and how to change the answer", () => {
    render(<PrivacyPage />);

    const analytics = section("Analytics");
    expect(analytics.getByText(/only if you click Allow/)).toBeInTheDocument();
    expect(analytics.getByText(/Cookie settings/)).toBeInTheDocument();
  });

  it("states the chat retention the backend applies (CHAT_RETENTION_DAYS)", () => {
    render(<PrivacyPage />);

    expect(section("AI Engineer").getByText(/after 90 days/)).toBeInTheDocument();
  });

  it("names every key the site keeps in the browser", () => {
    render(<PrivacyPage />);

    const storage = section("In your browser");
    for (const key of ["f1ai_chats", "f1ai_user_token", "f1ai:analytics-consent", "_ga"]) {
      expect(storage.getByText(key)).toBeInTheDocument();
    }
  });

  it("gives a way to get in touch", () => {
    render(<PrivacyPage />);

    expect(section("Your choices").getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/amurark3/F1-AI/issues",
    );
  });
});
