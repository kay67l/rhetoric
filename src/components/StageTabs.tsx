/** Switches between the two things the agent can show beside itself. */
export default function StageTabs({ on, onBoard, onSim }: { on: "board" | "sim"; onBoard?: () => void; onSim?: () => void }) {
  return (
    <div className="segmented stage-tabs">
      <button className={on === "board" ? "on" : ""} onClick={onBoard} title="Where the agent writes its working">
        Board
      </button>
      <button className={on === "sim" ? "on" : ""} onClick={onSim} title="Live 3D simulations that the agent builds">
        Simulation
      </button>
    </div>
  );
}
