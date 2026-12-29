import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { X } from "lucide-react";
import { api } from "../api";
import { isWindows } from "../platform";

/** The code to scan. The phone opens a small page that this laptop serves. */
export default function PhoneLink({ title, text, page = "/", onClose }: { title: string; text: string; page?: "/" | "/snap"; onClose: () => void }) {
  const [link, setLink] = useState<{ url: string; qr: string } | null>(null);
  const [err, setErr] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setErr("");
    void (async () => {
      try {
        const url = (await api.inkServerStart()).replace("/?", `${page}?`);
        const qr = await QRCode.toDataURL(url, { margin: 1, width: 240 });
        if (alive) setLink({ url, qr });
      } catch (e) {
        if (alive) setErr(String((e as Error).message ?? e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [page, n]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);
  return createPortal(
    <div className="overlay on-top" onMouseDown={onClose}>
      <div className="dialog phone-dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="row-between" style={{ margin: 0 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="icon-btn" autoFocus onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>
        {err ? (
          <div className="error">{err}</div>
        ) : (
          <>
            <p className="saved">{text}</p>
            {link ? <img src={link.qr} alt="QR code" className="qr" /> : <div className="qr" />}
            <code className="install" style={{ alignSelf: "center" }}>
              {link?.url ?? "…"}
            </code>
            <details className="phone-help">
              <summary>The page doesn't open on my phone</summary>
              <p>
                Some school and hotel Wi-Fi keeps devices apart. Turn on your phone's hotspot, connect this laptop to it, and{" "}
                <button className="linkish" onClick={() => setN((x) => x + 1)}>
                  make a new code
                </button>
                . Very little mobile data is used.
              </p>
              <p>
                {isWindows ? (
                  "If Windows asks whether Rhetoric may use the network, choose Allow."
                ) : (
                  <>
                    A firewall can be in the way too. On Fedora: <code>sudo firewall-cmd --add-port=8765-8784/tcp</code>
                  </>
                )}
              </p>
            </details>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
