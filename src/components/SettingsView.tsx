import { openCheckIn } from "./CheckIn";
import type { Settings, Theme } from "../settings";
import { openLink } from "./Skills";
import { AGENT_HELP, DEFAULT_AGENTS } from "../settings";
import { useEffect, useRef, useState } from "react";
import { followThemeFace } from "../boardFace";
import { appVersion, lookForUpdate } from "../updates";
import { ACCENTS, DEFAULT_LOOK, loadBackground, saveBackground, type Look } from "../appearance";

function LookSettings({ look, onLook }: { look: Look; onLook: (l: Look) => void }) {
  const [pic, setPic] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let url: string | null = null;
    const load = () =>
      void loadBackground().then((b) => {
        if (url) URL.revokeObjectURL(url);
        url = b ? URL.createObjectURL(b) : null;
        setPic(url);
      });
    load();
    window.addEventListener("rhetoric-bg", load);
    return () => {
      window.removeEventListener("rhetoric-bg", load);
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  const set = (p: Partial<Look>) => onLook({ ...look, ...p });
  return (
    <>
      <div className="section-title">Theme colour</div>
      <div className="swatches" style={{ marginBottom: 16 }}>
        <button className={`swatch auto ${!look.accent ? "on" : ""}`} title="Theme default" onClick={() => set({ accent: null })} />
        {ACCENTS.map((a) => (
          <button key={a.c} className={`swatch ${look.accent === a.c ? "on" : ""}`} style={{ background: a.c }} title={a.name} onClick={() => set({ accent: a.c })} />
        ))}
        <input type="color" className="swatch-custom" title="Pick any colour" value={look.accent ?? "#3ddc97"} onChange={(e) => set({ accent: e.target.value })} />
      </div>

      <div className="section-title">Background picture</div>
      <div className="look-row">
        <div className="bg-preview" style={pic ? { backgroundImage: `url("${pic}")` } : undefined}>{!pic && "No picture"}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 220 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button className="btn small primary" onClick={() => input.current?.click()}>
              Choose a picture…
            </button>
            {pic && (
              <button className="btn small" onClick={() => set({ bgOn: !look.bgOn })}>
                {look.bgOn ? "Hide it" : "Show it"}
              </button>
            )}
            {pic && (
              <button className="btn small ghost" onClick={() => void saveBackground(null).then(() => set({ bgOn: false }))}>
                Remove
              </button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void saveBackground(f).then(() => set({ bgOn: true }));
            }}
          />
          <label>
            Dim: {Math.round(look.bgDim * 100)}%
            <input type="range" min={0.3} max={0.95} step={0.01} value={look.bgDim} onChange={(e) => set({ bgDim: +e.target.value })} />
          </label>
          <label>
            Blur: {look.bgBlur}px
            <input type="range" min={0} max={20} step={1} value={look.bgBlur} onChange={(e) => set({ bgBlur: +e.target.value })} />
          </label>
        </div>
      </div>
    </>
  );
}

function UpdateSettings({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const [version, setVersion] = useState("");
  const [said, setSaid] = useState("");
  useEffect(() => void appVersion().then(setVersion), []);
  return (
    <>
      <div className="section-title">Updates</div>
      <div className="set-version">
        <span>{version ? `This is Rhetoric ${version}.` : "Rhetoric"}</span>
        <button
          className="btn small"
          disabled={said === "Looking…"}
          onClick={async () => {
            setSaid("Looking…");
            const r = await lookForUpdate(true);
            setSaid(r === "newest" ? "You have the newest version." : r === "offline" ? "Rhetoric could not reach the internet. Try again when you are online." : "");
          }}
        >
          Check for updates
        </button>
        <span className="saved" role="status">
          {said}
        </span>
      </div>
      <label className="set-check">
        <input type="checkbox" checked={settings.updates !== false} onChange={(e) => onChange({ ...settings, updates: e.target.checked })} />
        <span>Tell me about new versions when I am online. Nothing is downloaded or installed until I say yes.</span>
      </label>
    </>
  );
}

export default function SettingsView({ settings, vaultPath, onMeditate, onChange }: { settings: Settings; vaultPath: string; onMeditate: () => void; onChange: (s: Settings) => void }) {
  const setTheme = (theme: Theme) => {
    if (theme === "board" || theme === "blackboard") followThemeFace();
    onChange({ ...settings, theme });
  };
  return (
    <div className="page-wrap" style={{ maxWidth: 720 }}>
      <div className="hero">
        <div>
          <h1>Settings</h1>
          <p>Stored on this laptop only.</p>
        </div>
      </div>

      <div className="section-title">Your name</div>
      <div className="field" style={{ maxWidth: 320 }}>
        <input value={settings.name ?? ""} onChange={(e) => onChange({ ...settings, name: e.target.value })} placeholder="What Rhetoric calls you" />
      </div>
      <label className="set-check">
        <input type="checkbox" checked={settings.checkin !== false} onChange={(e) => onChange({ ...settings, checkin: e.target.checked })} />
        <span>
          Ask about my energy when I open Rhetoric, once a day, and offer to plan the day
          <button className="linkish" onClick={openCheckIn}>
            Ask now
          </button>
        </span>
      </label>

      <div className="section-title">Meditate before Rhetoric opens</div>
      <p className="saved">
        Every time, once a day or never: you choose that on the{" "}
        <button className="linkish" onClick={onMeditate}>
          Meditate page
        </button>
        .
      </p>

      <div className="section-title">Theory and practice</div>
      <label className="set-check">
        <input type="checkbox" checked={settings.balance !== false} onChange={(e) => onChange({ ...settings, balance: e.target.checked })} />
        <span>Count how long I read and how long I practise. Today and each Track then show the last seven days. The numbers stay in your vault.</span>
      </label>

      <div className="section-title">Appearance</div>
      <div className="segmented">
        {(["terminal", "board", "blackboard", "system", "light", "dark"] as Theme[]).map((t) => (
          <button key={t} className={settings.theme === t ? "on" : ""} onClick={() => setTheme(t)}>
            {t === "board" ? "Whiteboard" : t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      <label className="set-check">
        <input type="checkbox" checked={settings.motion !== false} onChange={(e) => onChange({ ...settings, motion: e.target.checked })} />
        <span>Animations, including the logo when Rhetoric starts. Turn them off if your computer feels slow.</span>
      </label>

      <LookSettings look={settings.look ?? DEFAULT_LOOK} onLook={(look) => onChange({ ...settings, look })} />

      <div className="section-title">Agents</div>
      <p className="saved" style={{ marginTop: -4 }}>
        Each agent runs as a command in the Track's folder and signs in with your own account. No API keys are stored by Rhetoric.{" "}
        <button className="linkish" onClick={() => openLink(AGENT_HELP)}>
          How to set one up, step by step
        </button>
      </p>
      <div className="list">
        {settings.agents.map((a, i) => (
          <div key={a.id} className="list-row" style={{ cursor: "default", alignItems: "flex-start", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", width: "100%", alignItems: "center", gap: 8 }}>
              <b style={{ minWidth: 130 }}>{a.label}</b>
              <input
                className="kbd"
                style={{ flex: 1, padding: "5px 8px", fontSize: 13 }}
                value={a.command}
                placeholder="(plain terminal)"
                onChange={(e) => {
                  const agents = settings.agents.map((x, j) => (j === i ? { ...x, command: e.target.value } : x));
                  onChange({ ...settings, agents });
                }}
              />
              <label className="saved" style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <input type="radio" checked={settings.defaultAgent === a.id} onChange={() => onChange({ ...settings, defaultAgent: a.id })} /> default
              </label>
            </div>
            <div className="saved">{a.note}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 10 }}>
        <button className="btn small" onClick={() => onChange({ ...settings, agents: DEFAULT_AGENTS })}>
          Reset agent commands
        </button>
      </div>

      <UpdateSettings settings={settings} onChange={onChange} />

      <div className="section-title">Vault</div>
      <div className="card static">
        <p style={{ wordBreak: "break-all" }}>{vaultPath}</p>
        <p>Rhetoric keeps your schedule, flashcard progress, reviews, chat names and Track colours in a hidden .rhetoric folder inside the vault, next to its search index. Obsidian ignores it. Keep it when you move or back up your notes.</p>
      </div>
    </div>
  );
}
