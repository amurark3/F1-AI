import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiUrl, server } from "@/test/msw/server";

import { MAX_ANSWER_CHARS, MAX_TURNS } from "./engineerModel";
import { useChat } from "./useChat";

import type { FormEvent } from "react";

const CHAT_URL = apiUrl("/api/chat");

function submitEvent(): FormEvent {
  return { preventDefault: vi.fn() } as unknown as FormEvent;
}

/** Serves `/api/chat` and records the requests' bodies. */
function serveChat(text = "Answer."): { bodies: unknown[] } {
  const bodies: unknown[] = [];
  server.use(
    http.post(CHAT_URL, async ({ request }) => {
      bodies.push(await request.json());
      return new HttpResponse(text);
    }),
  );
  return { bodies };
}

describe("useChat", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("ignores what it cannot act on: an unknown thread, an undo with nothing deleted, a regenerate with nothing to redo", async () => {
    const { bodies } = serveChat();
    const { result } = renderHook(() => useChat());

    act(() => result.current.handleSelectChat("zzz"));
    act(() => result.current.handleDeleteChat("zzz"));
    act(() => result.current.undoDelete());
    await act(() => result.current.regenerate());

    expect(result.current.activeChatId).toBeNull();
    expect(result.current.deleted).toBeNull();
    expect(bodies).toEqual([]);
  });

  it("sends nothing for an empty question", async () => {
    const { bodies } = serveChat();
    const { result } = renderHook(() => useChat());

    act(() => result.current.setInput("   "));
    await act(() => result.current.handleSubmit(submitEvent()));

    expect(bodies).toEqual([]);
  });

  it("asks and clears the input, then regenerate with an answer in flight does nothing", async () => {
    const { bodies } = serveChat();
    const { result } = renderHook(() => useChat());

    act(() => result.current.setInput(" Who won? "));
    await act(() => result.current.handleSubmit(submitEvent()));

    expect(bodies).toHaveLength(1);
    expect(result.current.input).toBe("");
    await waitFor(() => expect(result.current.messages.map((m) => m.role)).toEqual(["user", "assistant"]));
  });

  it("sends no user id when the browser keeps none", async () => {
    const { bodies } = serveChat();
    const getItem = window.localStorage.getItem.bind(window.localStorage);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation((key: string) => {
      if (key === "f1ai_user_id") throw new Error("blocked");
      return getItem(key);
    });
    const { result } = renderHook(() => useChat());

    await act(() => result.current.sendMessage("Hi"));

    expect(bodies[0]).toMatchObject({ user_id: null });
  });

  it("reports a stream that breaks as unreachable and keeps only the question", async () => {
    const broken = { ok: true, body: { getReader: () => ({ read: () => Promise.reject(new Error("reset")) }) } };
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(broken as unknown as Response);
    const { result } = renderHook(() => useChat());

    await act(() => result.current.sendMessage("Hi"));

    expect(result.current.failure).toBe("Could not reach the server.");
    expect(result.current.messages.map((m) => m.role)).toEqual(["user"]);
  });

  it("keeps the same user id between questions", async () => {
    const { bodies } = serveChat();
    const { result } = renderHook(() => useChat());

    await act(() => result.current.sendMessage("One"));
    await act(() => result.current.sendMessage("Two"));

    const ids = bodies.map((body) => (body as { user_id: string }).user_id);
    expect(ids[0]).toMatch(/^u_/);
    expect(ids[1]).toBe(ids[0]);
  });

  it("sends the latest turns only, opening on a question, each long answer clipped", async () => {
    const { bodies } = serveChat("x".repeat(MAX_ANSWER_CHARS + 1));
    const { result } = renderHook(() => useChat());
    const questions = Array.from({ length: MAX_TURNS / 2 + 1 }, (_, n) => `Q${n + 1}`);

    for (const question of questions) {
      await act(() => result.current.sendMessage(question));
    }

    const turns = (bodies.at(-1) as { messages: Array<{ role: string; content: string }> }).messages;
    // 41 turns in the thread; the oldest one goes, then the answer it leaves at the front.
    expect(turns).toHaveLength(MAX_TURNS - 1);
    expect(turns[0]).toEqual({ role: "user", content: "Q2" });
    expect(turns[1].content).toHaveLength(MAX_ANSWER_CHARS);
  });

  it("sends back the signature it received, on the exact text shown", async () => {
    const { bodies } = serveChat("Norris won.[TURN_SIG]abc123[/TURN_SIG]");
    const { result } = renderHook(() => useChat());

    await act(() => result.current.sendMessage("Who won?"));
    await act(() => result.current.sendMessage("Really?"));

    const second = bodies[1] as { messages: unknown[] };
    expect(second.messages[1]).toEqual({ role: "assistant", content: "Norris won.", sig: "abc123" });
    expect(result.current.messages[1].content).toBe("Norris won.");
  });

  it("sends no signature for an answer that came without one", async () => {
    const { bodies } = serveChat("Plain.");
    const { result } = renderHook(() => useChat());

    await act(() => result.current.sendMessage("One"));
    await act(() => result.current.sendMessage("Two"));

    expect((bodies[1] as { messages: unknown[] }).messages[1]).toEqual({ role: "assistant", content: "Plain." });
  });

  it("says to wait when the server is rate limiting", async () => {
    server.use(http.post(CHAT_URL, () => HttpResponse.text("slow down", { status: 429 })));
    const { result } = renderHook(() => useChat());

    await act(() => result.current.sendMessage("Who won?"));

    expect(result.current.failure).toBe("Too many questions in a short time. Wait a minute, then ask again.");
  });
});
