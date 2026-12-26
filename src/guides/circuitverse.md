time: 15
for: logic gates and digital circuits, in your browser

## First steps
- [ ] Open the simulator. The parts are on the left, in groups: **Input**, **Output**, **Gates** and more.
- [ ] Click an **Input**, then click on the page to put it down. Do that twice, and add an **AND gate** and an **Output**.
- [ ] Drag from the dot of one part to the dot of the next to make a wire.
- [ ] Click an input to change it from 0 to 1. The wires light up.
- [ ] Select a gate and look at its **Properties**: the number of inputs, the direction and the delay.
- [ ] Write a truth table on paper and go through every row.
- [ ] Choose **Project, Save Offline** to keep it on your computer, or **Save Online** with an account.

## Everything it can do
- **Tools, Combinational Analysis** builds a circuit from a truth table.
- **Circuit, Insert Subcircuit**: use one of your circuits as a part of a bigger one.
- **Clock**, flip-flops, counters, registers and memory.
- **Timing Diagram** shows each signal as time goes on.
- **Tools, Hex-Bin-Dec Converter** and **Export Verilog**.

## Try these
- [ ] Build a half adder from an XOR gate and an AND gate.
  > The XOR gives the sum and the AND gives the carry: 1 + 1 = 10 in binary.
- [ ] Make a full adder from two half adders and an OR gate, as a subcircuit. Then chain four of them.
  > A 4-bit adder. Try 0101 + 0011: it gives 1000, which is 5 + 3 = 8.
- [ ] Build NOT, AND and OR from NAND gates only.
  > NOT: join both inputs. AND: a NAND and then a NOT. OR: a NOT on each input and then a NAND.
- [ ] Join a clock to a D flip-flop whose inverted output goes back to D.
  > The output changes only when the clock rises, so it runs at half the speed of the clock. That is how counters start.

## Tips
- This site opens in your browser, because it can't run inside another app.
- Simplify the expression by hand first, with a Karnaugh map, and use Combinational Analysis to check.
