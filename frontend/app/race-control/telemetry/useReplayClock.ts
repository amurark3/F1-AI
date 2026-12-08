import { useCallback, useEffect, useRef, useState } from "react";

export type ReplaySpeed = 1 | 4 | 8;

export interface ReplayClock {
  /** Seconds into the replay. */
  time: number;
  playing: boolean;
  speed: ReplaySpeed;
  play: () => void;
  pause: () => void;
  setSpeed: (speed: ReplaySpeed) => void;
  seek: (time: number) => void;
}

/**
 * A replay clock over `duration` seconds. It starts paused and only the reader
 * starts it; it stops at the end of the lap and cancels its animation frame on
 * unmount. Under reduced motion it does not play at all: the scrubber's `seek`
 * moves the time and the dots jump with it.
 */
export function useReplayClock(duration: number, reducedMotion: boolean): ReplayClock {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);
  const now = useRef(0);

  const seek = useCallback(
    (target: number) => {
      now.current = Math.min(Math.max(target, 0), duration);
      setTime(now.current);
    },
    [duration],
  );

  const play = useCallback(() => {
    if (reducedMotion) return;
    if (now.current >= duration) seek(0);
    setPlaying(true);
  }, [reducedMotion, duration, seek]);

  const pause = useCallback(() => {
    setPlaying(false);
  }, []);

  useEffect(() => {
    if (!playing) return undefined;
    let frame = 0;
    let last: number | null = null;
    const tick = (stamp: number) => {
      seek(now.current + (last === null ? 0 : ((stamp - last) / 1000) * speed));
      last = stamp;
      if (now.current >= duration) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [playing, speed, duration, seek]);

  return { time, playing, speed, play, pause, setSpeed, seek };
}

/** `value`, but changing at most once per `ms`: the newest value lands when the interval is up. */
export function useThrottled<T>(value: T, ms: number): T {
  const [shown, setShown] = useState(value);
  const shownAt = useRef(0);
  useEffect(() => {
    const wait = shownAt.current + ms - Date.now();
    const show = () => {
      shownAt.current = Date.now();
      setShown(value);
    };
    if (wait <= 0) {
      show();
      return undefined;
    }
    const timer = setTimeout(show, wait);
    return () => {
      clearTimeout(timer);
    };
  }, [value, ms]);
  return shown;
}
