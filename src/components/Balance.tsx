import { useEffect, useState } from "react";
import { Scale } from "lucide-react";
import { GUIDE, flush, inWords, lastWeek, loadTimes, verdict } from "../balance";

/** Theory against practice, over the last seven days. Shows itself once there is something to show. */
export default function Balance({ rel, refreshKey, onPractice }: { rel?: string; refreshKey: number; onPractice: () => void }) {
  const [t, setT] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    let alive = true;
    void flush().then(async () => {
      const all = await loadTimes();
      if (alive) setT(lastWeek(all, rel === "" ? "*" : rel));
    });
    return () => {
      alive = false;
    };
  }, [rel, refreshKey]);
  const say = verdict(t);
  if (!say) return null;
  const share = (100 * t[1]) / (t[0] + t[1]);
  return (
    <section className="balance" aria-label="Theory and practice, last seven days">
      <div className="balance-head">
        <Scale size={16} />
        <b>Your last seven days</b>
        <span className="spacer" />
        {say.more && (
          <button className="btn small primary" onClick={onPractice}>
            Practise now
          </button>
        )}
      </div>
      <div className="balance-bar" role="img" aria-label={`${Math.round(share)} percent practice`}>
        <i style={{ width: `${share}%` }} />
        <em style={{ left: `${(100 * GUIDE) / (GUIDE + 1)}%` }} title={`${GUIDE} hours of practice for each hour of theory`} />
      </div>
      <div className="balance-key">
        <span className="p">Practice {inWords(t[1])}</span>
        <span className="t">Theory {inWords(t[0])}</span>
      </div>
      <p>{say.text}</p>
    </section>
  );
}
