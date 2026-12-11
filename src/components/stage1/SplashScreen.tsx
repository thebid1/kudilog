"use client";

import { useEffect, useState } from "react";
import { KudilogMark } from "./KudilogMark";

interface SplashScreenProps {
  onFinish: () => void;
}

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, 950);

    const doneTimer = window.setTimeout(() => {
      onFinish();
    }, 1280);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <div
      role="status"
      aria-label="Kudilog"
      className={`fixed inset-0 z-50 mx-auto flex max-w-[430px] items-center justify-center bg-black text-white transition-opacity duration-300 ease-[var(--ease-spring)] sm:my-4 sm:rounded-[36px] ${
        exiting ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="animate-splash-mark">
        <KudilogMark size={72} />
      </div>
    </div>
  );
}
