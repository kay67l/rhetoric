time: 15
for: any analog or digital circuit, with the current in motion

## First steps
- [ ] Open the **Circuits** menu and choose **Basics**, then **Ohm's Law**. Yellow dots are the current. Green is positive voltage, red negative and grey is ground.
- [ ] Hold the mouse over a part. Its voltage, current and power show in the corner at the bottom.
- [ ] Double-click a resistor and change its value.
- [ ] Start with a blank circuit. Right-click an empty place, choose a part, then drag from where it starts to where it ends.
- [ ] Draw wires the same way. Press the **space bar** to go back to selecting.
- [ ] Give the circuit a source and a **ground**.
- [ ] Right-click a part and choose **View in Scope**. A graph of its voltage and current runs at the bottom.
- [ ] Use **Simulation Speed** when things go too fast, and **Current Speed** when the dots stand still or race.

## Everything it can do
- Hundreds of ready examples: filters, rectifiers, op-amps, transistors, logic, counters.
- Sources that swing: sine, square, triangle, pulses.
- Switches that you click, and sliders that you attach to a value (right-click the part, then **Sliders**).
- **File, Export As Link** gives an address with your circuit in it. Keep it in your notes.

## Try these
- [ ] Two resistors of 1 kΩ and 2 kΩ in series on 9 V. What is the voltage between them, measured from ground?
  > 6 V when the 2 kΩ is at the ground side: 9 × 2 / 3. That is a voltage divider.
- [ ] Open **Circuits, Basics, Thevenin's Theorem**. Which two circuits are the same, seen from outside?
  > The whole network, and one source with one resistor. The load can't tell them apart.
- [ ] A 1 kΩ resistor and a 1 µF capacitor on a sine source. At what frequency does the output fall to 71%?
  > At about 159 Hz: f = 1 / (2πRC).
- [ ] Build a full-wave rectifier with four diodes and a lamp. Then put a capacitor beside the lamp.
  > First you see bumps that never go below 0. The capacitor fills the valleys.

## Tips
- "Voltage source loop with no resistance" means a short circuit. Put a resistor in the loop.
- "Singular matrix" means that a part hangs loose, or that two sources disagree.
- A dot where wires cross means that they are joined. No dot, no joint.
