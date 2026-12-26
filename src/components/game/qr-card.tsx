import { useEffect, useState } from "react";
import { previewPathPrefix } from "@/lib/preview-path-prefix";

export function joinUrl(code: string) {
  if (typeof window === "undefined") return `/play/${code}`;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
  return `${window.location.origin}${prefix}/play/${code}`;
}

export function QrCard({ code, tv = false }: { code: string; tv?: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const next = joinUrl(code);
    setUrl(next);
    let alive = true;
    void import("qrcode")
      .then((mod) =>
        mod.toDataURL(next, { margin: 1, width: tv ? 840 : 360, errorCorrectionLevel: "M" }),
      )
      .then((data) => {
        if (alive) setSrc(data);
      })
      .catch(() => {
        if (alive) setSrc(null);
      });
    return () => {
      alive = false;
    };
  }, [code, tv]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  }

  if (tv) {
    return (
      <div className="flex h-full min-h-0 flex-col rounded-3xl bg-paper p-5 text-ink press">
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl bg-paper">
          {src ? (
            <img
              src={src}
              alt={`QR code to join room ${code}`}
              className="h-full max-h-full w-full object-contain"
            />
          ) : (
            <p className="px-4 text-center text-xl font-bold">QR is loading. The code still works.</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void copy()}
          className="mt-4 h-14 w-full rounded-2xl bg-ink text-xl font-bold text-paper press-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow"
        >
          {copied ? "Copied" : "Copy code"}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-3xl bg-paper p-4 text-ink press">
      <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-paper">
        {src ? (
          <img src={src} alt={`QR code to join room ${code}`} className="h-full w-full" />
        ) : (
          <p className="px-4 text-center text-sm font-bold">QR is loading. The code still works.</p>
        )}
      </div>
      {url ? <p className="mt-3 break-all text-xs font-bold text-ink/60">{url}</p> : null}
      <button
        type="button"
        onClick={() => void copy()}
        className="mt-3 h-11 w-full rounded-2xl bg-ink text-sm font-bold text-paper press-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow"
      >
        {copied ? "Copied" : "Copy code"}
      </button>
    </div>
  );
}
