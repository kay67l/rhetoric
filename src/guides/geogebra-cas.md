time: 10
for: exact algebra: factorise, solve, partial fractions, derivatives

## First steps
- [ ] Type `Factor(x^2 - 5x + 6)`.
- [ ] Type `Expand((x + 2)^3)`.
- [ ] Type `Solve(x^2 - 5x + 6 = 0)`.
- [ ] Type two equations: `Solve({x + y = 5, x - y = 1}, {x, y})`.
- [ ] See that answers stay exact, such as √2 or 1/3. Use the ≈ button for a decimal.

## Everything it can do
- `PartialFractions((5x - 3)/(x^2 - 1))`
- `Derivative(x^2 sin(x))`, `Integral(x e^x)` and `Limit(sin(x)/x, 0)`
- `Substitute(expression, x = 2)` and `Simplify(…)`
- Matrices as lists of rows: `Invert({{2,1},{5,3}})`, `Determinant(…)`, `ReducedRowEchelonForm(…)`
- Letters in place of numbers: `Solve(a x^2 + b x + c = 0, x)` gives the formula.

## Try these
- [ ] Split (5x − 3)/(x² − 1) into partial fractions by hand, then check.
  > 1/(x − 1) + 4/(x + 1).
- [ ] What is the remainder of x³ − 2x + 5 divided by x − 2? Try `Mod(x^3 - 2x + 5, x - 2)`.
  > 9. You get the same by filling in x = 2: the remainder theorem.
- [ ] Differentiate x² sin(x) by hand and check.
  > 2x sin(x) + x² cos(x).

## Tips
- Use it to check your work, not to do it. When your answer looks different, ask for `Simplify(mine - theirs)`: 0 means that they are the same.
