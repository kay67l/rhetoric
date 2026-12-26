time: 30
for: 3D parts and proper technical drawings

## First steps
- [ ] Install it: `sudo dnf install freecad`. Start it and make a new document.
- [ ] Choose **Part Design** in the list of workbenches.
- [ ] Press **Create Body**, then **Create Sketch**, and pick the XY plane.
- [ ] Draw a rectangle. Set its width and height with the **constraints** for horizontal and vertical distance.
- [ ] Tie a corner or the middle to the origin. When the sketch says **Fully constrained**, nothing can slip any more. Close it.
- [ ] Press **Pad** to give it thickness.
- [ ] Click the top face, make a sketch with a circle on it, close it, and press **Pocket** to cut a hole.
- [ ] Change to the **TechDraw** workbench and press **Insert Default Page**.
- [ ] Select your part and press **Insert View**. In the **Projection Group** window, choose first or third angle and tick the views you want.
- [ ] Click a line of a view and press **Insert Dimension**.
- [ ] Press **Export Page as SVG** or **as DXF**.

## Everything it can do
- Change a number in an old sketch, and the whole part and its drawing follow.
- Fillets, chamfers, patterns, mirrored parts, threads.
- Put parts together, and test how strong they are.
- Save for 3D printing.

## Try these
- [ ] Model an L-shaped bracket of 60 by 40 by 10 mm with one hole of 8 mm.
  > Sketch the L from the side, pad it, and put the hole in with a pocket.
- [ ] Make its front, top and side view on an A3 page, in the projection that your course uses.
  > In first angle the top view is below the front view. In third angle it is above.
- [ ] Sketch the missing side view of an exam question on paper. Then model the solid and check.
  > The lines that surprise you are usually hidden edges.

## Tips
- Always finish a sketch until it is fully constrained. Most trouble later comes from loose sketches.
- The symbol for the projection on the page does not change by itself. Check it before you hand in a drawing.
