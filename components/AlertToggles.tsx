"use client";

import { useAlerts } from "@/lib/alerts";

/** 소리와 진동을 켜고 끈다. 답변 대기 화면과 설정에서 같이 쓴다. */
export function AlertToggles() {
  const alerts = useAlerts();
  return (
    <div className="toggles">
      <label className="check">
        <input
          type="checkbox"
          checked={alerts.sound}
          onChange={(e) => alerts.setAlert("sound", e.target.checked)}
        />
        소리
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={alerts.vibrate}
          disabled={!alerts.canVibrate}
          onChange={(e) => alerts.setAlert("vibrate", e.target.checked)}
        />
        {alerts.canVibrate ? "진동" : "진동 (이 기기는 안 됨)"}
      </label>
    </div>
  );
}
