/** Simulations that come with Rhetoric. They are ordinary scripts, so the agent can change a copy. */
const scripts = import.meta.glob<string>("./ready/*.js", { query: "?raw", import: "default" });
const pictures = import.meta.glob<string>("./ready/pictures/*.webp", { query: "?url", import: "default", eager: true });

export interface Ready {
  id: string;
  title: string;
  about: string;
  subject: string;
}
export const READY: Ready[] = [
  { id: "matrix-times-vector", title: "A matrix times a vector", about: "What a matrix does to an arrow, and why row times column works.", subject: "Maths" },
  { id: "determinant-as-volume", title: "The determinant is a volume", about: "Drag three arrows and watch the box they make.", subject: "Maths" },
  { id: "eigenvectors", title: "Eigenvectors", about: "The directions that a matrix only stretches.", subject: "Maths" },
  { id: "circle-and-waves", title: "One turn, two waves", about: "Sine and cosine as shadows of a turning point.", subject: "Maths" },
  { id: "projectile", title: "A ball thrown through the air", about: "Speed, angle, air drag, and gravity on three worlds.", subject: "Mechanics" },
  { id: "slope-and-friction", title: "A block on a slope", about: "Every force drawn. Find the angle where it slides.", subject: "Mechanics" },
  { id: "collision", title: "Two carts collide", about: "Momentum is always kept, energy only sometimes.", subject: "Mechanics" },
  { id: "spring-and-energy", title: "A weight on a spring", about: "Energy going back and forth.", subject: "Mechanics" },
  { id: "knock-it-down", title: "Knock it down", about: "A heavy ball meets a wall of blocks.", subject: "Mechanics" },
  { id: "lamps-series-parallel", title: "Series or parallel?", about: "Two lamps and the current through them.", subject: "Electricity" },
  { id: "capacitor-charging", title: "Charging a capacitor", about: "Why the current starts big and dies away.", subject: "Electricity" },
  { id: "ac-phasors", title: "AC and phasors", about: "Turning arrows and the waves they make.", subject: "Electricity" },
  { id: "rectifier", title: "From AC to DC", about: "Four diodes that turn the current one way.", subject: "Electricity" },
  { id: "field-of-a-wire", title: "The field round a wire", about: "Magnetic field of one or two currents.", subject: "Electricity" },
  { id: "three-views", title: "Why the three views line up", about: "A solid in a glass box that unfolds into three views.", subject: "Drawing" },
  { id: "gradient-descent", title: "Gradient descent", about: "How a neural network learns: rolling downhill.", subject: "AI" },
];
export const readyScript = (id: string) => scripts[`./ready/${id}.js`]?.() ?? Promise.reject(new Error("There is no such simulation."));
export const readyPicture = (id: string) => pictures[`./ready/pictures/${id}.webp`];
