time: 15
for: logic circuits, state machines and small processors

## First steps
- [ ] Install Java if you don't have it: `sudo dnf install java-latest-openjdk`. Download Digital.zip from the project's page and unpack it. Start `Digital.sh`.
- [ ] Take parts from the **Components** menu: two inputs, an AND gate and an output.
- [ ] Click a dot and then the next one to draw a wire.
- [ ] Right-click a part to name it. Names matter for the tests and the truth table.
- [ ] Press the play button. Now click the inputs. Bright green is 1.
- [ ] Press stop before you change the circuit.
- [ ] Open the **Analysis** menu and choose the analysis. You get the truth table and the simplest expression.

## Everything it can do
- Truth table to circuit, and circuit to truth table, with a Karnaugh map.
- Measurement graphs that show the signals in time.
- Test cases that check your circuit row by row.
- An editor for state machines, which can turn one into a circuit.
- 74xx chips, as on a breadboard.
- Export to VHDL or Verilog.
- Many examples, up to a simple processor.

## Try these
- [ ] Fill in the truth table of a 2-bit comparator (A > B) and let Digital build it.
  > Compare it with the expression that you got from your own Karnaugh map.
- [ ] Make a counter from 0 to 9 with flip-flops, and add a test case.
  > After 9 (1001) it must go back to 0000. If not, look at your reset logic.
- [ ] Draw a state machine that finds the pattern 101, and turn it into a circuit.
  > Three states are enough, when the last 1 may start the next pattern.

## Tips
- Build small, test it, then use it as one part in a bigger circuit.
- The manual that comes with it has a chapter "First Steps".
