time: 15
for: logic circuits, as many courses teach them

## First steps
- [ ] Download the `.rpm` from the project's releases page and install it with `sudo dnf install ./the-file.rpm`.
- [ ] Put down two input pins, a gate and an output pin from the toolbar.
- [ ] Drag from one end to the next with the arrow tool to draw wires.
- [ ] Choose the **poke tool**, the little hand, and click an input to change it.
- [ ] Look at the colours. Bright green is 1, dark green 0, blue is not connected, and red is a conflict.
- [ ] Add a **clock** and press **Ctrl+T** to tick it by hand. **Simulate** also has a switch to let it run.
- [ ] Add your own circuit with the plus above the list of parts, and use it inside another one.

## Everything it can do
- **Project, Analyze Circuit**: truth table, expression and the simplest form.
- A chronogram that draws the signals in time.
- Registers, memory, counters, displays and 74xx chips.
- VHDL parts, and real FPGA boards.

## Try these
- [ ] Build a 1-bit full adder and check all 8 rows with the poke tool.
  > Sum is 1 when an odd number of inputs is 1. Carry is 1 when at least two are 1.
- [ ] Make a 4-bit adder from four of them, and show the answer on a hex display.
  > 7 + 5 shows C, which is 12.
- [ ] Build a D latch and a D flip-flop. Change D while the clock is high.
  > The latch lets the change through at once. The flip-flop waits for the edge of the clock.

## Tips
- A blue wire means that something is not joined. Zoom in: the ends must touch at the dot.
- Digital, in the list too, does much the same and adds test cases. Use the one that your course uses.
