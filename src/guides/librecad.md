time: 20
for: 2D drawings, orthographic and isometric

## First steps
- [ ] Install it: `sudo dnf install librecad`.
- [ ] Type `li` in the command line and press Enter: the line tool.
- [ ] Type `0,0` for the start and `@50,0` for a line of 50 to the right. The @ means "from the last point".
- [ ] Type `@30<90` for a line of 30 straight up: length, then angle.
- [ ] Type `ci` for a circle: click the middle, then a point on it.
- [ ] Switch on the snaps for end points and middles, so that lines really meet.
- [ ] Press the button to add a **layer**. Make one each for outlines, hidden lines, centre lines and dimensions, with their own line type.
- [ ] Type `dl` for a dimension.

## Everything it can do
- `mo` offset, `tm` trim, `mi` mirror.
- `lo` a line at right angles, `lt` a tangent from a point to a circle.
- `dr` radius, `dd` diameter, `da` angle, `ha` hatching.
- Construction layers: endless help lines that are not printed.
- An isometric grid, for isometric drawings.
- DXF files, which almost every other CAD program can open.

## Try these
- [ ] Draw the front, top and side view of an L-block, with the views lined up by construction lines.
  > Each corner in the front view has its partner straight above or below in the top view.
- [ ] Divide a line of 77 mm into 7 equal parts with a line at an angle and parallels, as with a pencil.
  > Each part is 11 mm. Check it with a dimension.
- [ ] Draw a hexagon inside a circle of 40 mm radius, using only `@40<angle`.
  > Go round with 0, 60, 120, 180, 240 and 300. A hexagon's side equals the radius.

## Tips
- Type the coordinates. It is quicker and more exact than the mouse.
- Use construction lines first and the thick lines last, just as on paper.
