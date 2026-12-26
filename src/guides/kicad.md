time: 40
for: circuit diagrams and circuit boards

## First steps
- [ ] Install it: `sudo dnf install kicad`. Choose **File, New Project** and open the schematic editor.
- [ ] Press **A** and look for a part, such as LED. Click to put it down. Add a resistor and a battery or a connector.
- [ ] Press **P** for power and ground symbols.
- [ ] Press **W** and click from pin to pin for wires. **Esc** stops.
- [ ] With the mouse on a part: **M** moves it, **R** turns it, **E** edits it and its value.
- [ ] Run the **ERC** from the top bar. It finds loose pins and forgotten connections.
- [ ] Give each part its **footprint**: the shape it has on the board.
- [ ] Open the board editor and press **F8** to bring everything over.
- [ ] Place the parts, then press **X** and draw the tracks from pad to pad. **V** goes to the other side.
- [ ] Run **Inspect, Design Rules Checker**, and look at the result with **View, 3D Viewer**.

## Everything it can do
- Diagrams over several pages, with labels (**L**) in place of long wires.
- A SPICE simulator, for voltages and currents in time and frequency.
- Boards with many layers, filled copper areas and rules for distances.
- The files that a board factory needs.

## Try these
- [ ] An LED on 5 V. The LED takes 2 V and should get 10 mA. Which resistor?
  > 300 Ω, because (5 − 2) / 0.010 = 300. In practice take 330 Ω.
- [ ] Draw an RC low-pass filter and simulate it.
  > With 1 kΩ and 1 µF the output is 3 dB down at 159 Hz.
- [ ] Make a board for the LED circuit that is smaller than 20 by 20 mm.
  > No errors in the rules check, and no thin lines left that show missing tracks.

## Tips
- Finish the schematic and its check before you start on the board.
- If you only want to understand a circuit, Falstad is quicker. KiCad is for building it.
