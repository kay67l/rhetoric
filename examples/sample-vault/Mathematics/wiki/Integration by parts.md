---
type: concept
sources: [raw/calculus-ch7.md]
updated: 2026-12-19
---
# Integration by parts

Integrate both sides of the [[Product rule]] and rearrange:

$$
\int u \, dv = uv - \int v \, du
$$

## Choosing u
Pick $u$ using **LIATE**: logarithmic, inverse trig, algebraic, trig, exponential.

## Worked example
$\int x e^x \, dx$: let $u = x$, $dv = e^x dx$. Then $du = dx$, $v = e^x$, so the answer is $x e^x - e^x + C$.

See also [[Augmented matrix]] (unrelated, but linked for the graph) and [[Taylor series]] (no page yet).
