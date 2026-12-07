import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useReplayClock, useThrottled } from "./useReplayClock";

describe("useReplayClock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts paused at zero and never plays by itself", () => {
    const { result } = renderHook(() => useReplayClock(10, false));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.playing).toBe(false);
    expect(result.current.time).toBe(0);
  });

  it("advances in real time while playing, scaled by the speed", () => {
    const { result } = renderHook(() => useReplayClock(100, false));
    act(() => {
      result.current.play();
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.time).toBeGreaterThan(0.9);
    expect(result.current.time).toBeLessThan(1.1);
    act(() => {
      result.current.setSpeed(4);
    });
    const before = result.current.time;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.time - before).toBeGreaterThan(3.6);
    expect(result.current.time - before).toBeLessThan(4.4);
  });

  it("pauses where it is and resumes from there", () => {
    const { result } = renderHook(() => useReplayClock(100, false));
    act(() => {
      result.current.play();
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => {
      result.current.pause();
    });
    const held = result.current.time;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.time).toBe(held);
    expect(result.current.playing).toBe(false);
    act(() => {
      result.current.play();
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.time).toBeGreaterThan(held);
  });

  it("stops at the end of the lap, and Play from the end starts again", () => {
    const { result } = renderHook(() => useReplayClock(2, false));
    act(() => {
      result.current.play();
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.time).toBe(2);
    expect(result.current.playing).toBe(false);
    act(() => {
      result.current.play();
    });
    expect(result.current.time).toBe(0);
    expect(result.current.playing).toBe(true);
  });

  it("seeks within the lap and clamps outside it", () => {
    const { result } = renderHook(() => useReplayClock(10, false));
    act(() => {
      result.current.seek(4);
    });
    expect(result.current.time).toBe(4);
    act(() => {
      result.current.seek(99);
    });
    expect(result.current.time).toBe(10);
    act(() => {
      result.current.seek(-3);
    });
    expect(result.current.time).toBe(0);
  });

  it("keeps playing from the scrubbed point", () => {
    const { result } = renderHook(() => useReplayClock(100, false));
    act(() => {
      result.current.play();
    });
    act(() => {
      result.current.seek(50);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.time).toBeGreaterThan(50.9);
  });

  it("does not play under reduced motion; the scrubber still moves the time", () => {
    const { result } = renderHook(() => useReplayClock(10, true));
    act(() => {
      result.current.play();
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.playing).toBe(false);
    expect(result.current.time).toBe(0);
    act(() => {
      result.current.seek(6);
    });
    expect(result.current.time).toBe(6);
  });

  it("cancels its animation frame on unmount", () => {
    const cancel = vi.spyOn(window, "cancelAnimationFrame");
    const { result, unmount } = renderHook(() => useReplayClock(100, false));
    act(() => {
      result.current.play();
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    unmount();
    expect(cancel).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("useThrottled", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes the first value, then holds later ones until the interval has passed", () => {
    const { result, rerender } = renderHook(({ value }) => useThrottled(value, 500), { initialProps: { value: 1 } });
    expect(result.current).toBe(1);
    rerender({ value: 2 });
    rerender({ value: 3 });
    expect(result.current).toBe(1);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe(3);
  });

  it("passes a value straight through when the interval has already passed", () => {
    const { result, rerender } = renderHook(({ value }) => useThrottled(value, 500), { initialProps: { value: 1 } });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    rerender({ value: 2 });
    expect(result.current).toBe(2);
  });
});
