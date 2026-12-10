"use client";

import { useState, type FormEvent } from "react";
import type { LocalPhotoCrop } from "@/src/lib/down-sheet/local-scan-reader";

const FULL_PAGE = { left: 0, top: 0, right: 1, bottom: 1, turn: 0 };
const EDGES = ["left", "top", "right", "bottom"] as const;

export default function DownSheetScanCrop({
  url, page, busy, onRead,
}: { url: string; page: number; busy: boolean; onRead: (crop: LocalPhotoCrop) => void }) {
  const [crop, setCrop] = useState(FULL_PAGE);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onRead(crop);
  };

  return <details className="scan-draft-photo">
    <summary>View or adjust page {page}</summary>
    <form className="scan-crop-form" onSubmit={submit}>
      <div className="scan-crop-preview">
        {/* Coordinates stay attached to the retained original. Rotation is applied after cropping. */}
        <img src={url} alt={`Selected page ${page}`} />
        <span aria-hidden="true" style={{ inset: `${crop.top * 100}% ${(1 - crop.right) * 100}% ${(1 - crop.bottom) * 100}% ${crop.left * 100}%` }} />
      </div>
      <p>Keep the bus numbers and reasons inside the border. This reads the selected area on this device.</p>
      <div className="scan-crop-edges">
        {EDGES.map(edge => <label key={edge}>
          {edge[0].toUpperCase() + edge.slice(1)} crop edge
          <input type="range" min={edge === "right" ? Math.round(crop.left * 100) + 20 : edge === "bottom" ? Math.round(crop.top * 100) + 20 : 0}
            max={edge === "left" ? Math.round(crop.right * 100) - 20 : edge === "top" ? Math.round(crop.bottom * 100) - 20 : 100}
            step={1} value={Math.round(crop[edge] * 100)} disabled={busy}
            onChange={event => setCrop({ ...crop, [edge]: Number(event.target.value) / 100 })} />
        </label>)}
      </div>
      <div className="scan-crop-actions">
        <button type="button" disabled={busy} onClick={() => setCrop({ ...crop, turn: (crop.turn + 90) % 360 })}>
          Rotate 90° · {crop.turn}° set
        </button>
        <button type="button" disabled={busy} onClick={() => setCrop(FULL_PAGE)}>Reset crop</button>
        <button type="submit" disabled={busy}>Read crop on device</button>
      </div>
    </form>
  </details>;
}
