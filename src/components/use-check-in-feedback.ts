"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useCheckInFeedback() {
  const [muted, setMuted] = useState(true);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => () => {
    void audioContextRef.current?.close();
    audioContextRef.current = null;
  }, []);

  const toggleMuted = useCallback(() => {
    const next = !muted;
    if (!next && typeof window !== "undefined" && window.AudioContext) {
      audioContextRef.current ??= new window.AudioContext();
      void audioContextRef.current.resume().catch(() => undefined);
    }
    setMuted(next);
  }, [muted]);

  const notify = useCallback((success: boolean) => {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(success ? [70] : [25, 35, 25]);
    }
    if (muted || !audioContextRef.current || audioContextRef.current.state !== "running") return;

    const context = audioContextRef.current;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = success ? 880 : 260;
    gain.gain.setValueAtTime(0.045, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.12);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.12);
  }, [muted]);

  return { muted, toggleMuted, notify };
}
