"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function ControlCentreAutoRefresh() {
  const router = useRouter();
  const [lastUpdated, setLastUpdated] = useState("");

  useEffect(() => {
    const update = () => {
      if (document.visibilityState === "visible") {
        router.refresh();
        setLastUpdated(
          new Date().toLocaleTimeString("en-NG", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })
        );
      }
    };

    const interval = window.setInterval(update, 15000);

    document.addEventListener("visibilitychange", update);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [router]);

  function refreshNow() {
    router.refresh();
    setLastUpdated(
      new Date().toLocaleTimeString("en-NG", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
  }

  return (
    <div className="dashboard-section">
      <button
        type="button"
        className="signin-button"
        onClick={refreshNow}
      >
        Refresh Attendance
      </button>

      <p>
        Automatic refresh: every 15 seconds.
        {lastUpdated && ` Last refreshed: ${lastUpdated}`}
      </p>
    </div>
  );
}