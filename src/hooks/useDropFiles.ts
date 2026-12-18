// Copyright (c) 2026 TheHolyOneZ

import { useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

export function useDropFiles(onDrop: (paths: string[]) => void) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let active = true;
    const listener = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (!active) return;
      setOver(payload.type === "enter" || payload.type === "over");
      if (payload.type === "drop") onDrop(payload.paths);
    });
    return () => {
      active = false;
      void listener.then((off) => off());
    };
  }, [onDrop]);
  return { over };
}
