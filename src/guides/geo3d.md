time: 15
for: solids, planes, cross-sections and views for technical drawing

## First steps
- [ ] Drag an empty part of the page to turn the view, and scroll to zoom.
- [ ] Choose the **Point** tool and put three points on the grey plane.
- [ ] Choose **Move** and click a point until its arrows point up and down. Now lift it off the plane.
- [ ] Choose **Plane through 3 Points** and click the three points. Move one: the plane follows.
- [ ] Choose **Intersect Two Surfaces** and click your plane and the grey plane. They meet in a line.
- [ ] Type in the input box: `Cube((0,0,0),(3,0,0))`
- [ ] Choose **Net** and click the cube. Use the slider to fold it open.
- [ ] Choose **View in front of** and click a face. You look straight at it, as in an orthographic drawing.

## Everything it can do
- Points, lines, planes, prisms, pyramids, cones, cylinders and spheres, as tools or as typed commands.
- Equations: `x^2 + y^2 + z^2 = 9` is a ball, and `z = x^2 - y^2` a saddle.
- Vectors: `u = (1,2,0)`, `v = (0,1,2)`, then `u + v` or `Cross(u, v)`.
- Volumes, angles and distances with the measuring tools.
- In the settings of the view: parallel, perspective or oblique projection.
- Sliders: use a letter such as `a` in a formula.

## Try these
- [ ] Type `x + y + z = 6`, `2x - y + z = 3` and `x + 2y - z = 2`. Where do the three planes meet?
  > In one point: (1, 2, 3). That is what solving three equations means.
- [ ] Type `Cone((0,0,0),(0,0,4),2)` and a plane `z = 0.3x + a`. Tilt the plane more and more.
  > Circle, ellipse, then parabola: the conic sections are cuts of one cone.
- [ ] Draw an L-shaped block with two prisms. Look at it from the front, the top and the side.
  > Sketch the three views on paper first, then check with **View in front of**.
- [ ] Find a vector at right angles to both `(1,2,0)` and `(0,1,2)`.
  > `Cross(u, v)` gives (4, −2, 1).

## Tips
- For drawings to scale, set the view to parallel projection: lines that are parallel stay parallel.
- To see why the three views line up, open the simulation "Why the three views line up".
