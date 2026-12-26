time: 8
for: matrices, determinants and systems of equations

## First steps
- [ ] Press **New Matrix**. Use **+** and **−** to set the rows and columns, then type the numbers.
- [ ] Your first matrix is called A. Type `A` on a new line to use it.
- [ ] Type `det(A)`, `A^-1` and `A^T` for the determinant, the inverse and the transpose.
- [ ] Make a second matrix, B, and type `AB` and `BA`. They are usually different.
- [ ] Type `rref(A)` to bring it to reduced row echelon form.
- [ ] Turn decimals into fractions with the button at the answer.

## Everything it can do
- Add, subtract, multiply, powers, and multiply by a number.
- Inverse and determinant of square matrices. It warns you when a matrix has no inverse.
- Solve systems with `rref`, or with the inverse.

## Try these
- [ ] Solve 2x + y = 5 and 5x + 3y = 13: make a 2 by 3 matrix with rows 2 1 5 and 5 3 13, and use `rref`.
  > 1 0 2 and 0 1 1: so x = 2 and y = 1.
- [ ] The same with an inverse: A has rows 2 1 and 5 3, and b is the column 5, 13. Type `A^-1 b`.
  > The same answer, (2, 1). Its determinant is 1.
- [ ] Ask for the inverse of the matrix with rows 1 2 and 2 4. Why does it refuse?
  > The determinant is 0. The second row is twice the first, so the matrix flattens the plane onto a line.
- [ ] Which 2 by 2 matrix turns everything by 90° to the left? Check it on the column (1, 0).
  > Rows 0 −1 and 1 0. It gives (0, 1).

## Tips
- Do the row operations on paper, one line at a time, and use this to check each stage.
- It shows results, not steps. For the steps, ask your agent to do it on the board.
