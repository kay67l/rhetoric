time: 20
for: a short film you can watch again, or show to others

## First steps
- [ ] Install what it needs, once. On Fedora, in a terminal: `sudo dnf install uv gcc python3-devel pkg-config cairo-devel pango-devel`
- [ ] Check it: `uvx --from "manim[typst]" manim --version`. The first time it downloads Manim, so it takes a few minutes.
- [ ] Open a simulation that you like and press the film button, or press **Make a video** here and name a topic.
- [ ] Your agent asks before it runs commands. Say yes to the ones that start with `uvx`.
- [ ] When Bit says that the video is ready, press **Watch it**. The film and its script are in the **videos** folder of your Track.

## Everything it can do
- Films in 2D and in 3D, with a camera that moves.
- Formulas that change into each other, step by step.
- Graphs, number planes, arrows, solids and moving points.
- You can change the script, a Python file, and render it again.

## Try these
- [ ] Ask for "why the determinant is an area", 60 seconds long.
  > A unit square that stretches into a parallelogram, with its area counted. Pause it before the answer and guess.
- [ ] Ask the agent to make the film slower, or to add a step that you missed.
  > It changes the same script and renders it again.

## Tips
- A film takes the computer a few minutes to draw. A live simulation is there in seconds, and you can change it. Start with the simulation.
- Formulas work without LaTeX, because the agent uses Typst for them.
- Manim is the free tool that grew out of the one behind the 3Blue1Brown videos.
