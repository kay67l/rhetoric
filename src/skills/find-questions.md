---
name: find-questions
description: Find practice questions beyond my own notes, on the internet and in free textbooks and past papers, from easy to hard and in every form a topic's questions take. Use when I ask for a quiz, more questions, harder questions, or kinds of question I haven't seen.
---

# Find questions from anywhere

My own sources often have only the easy kind of question. Go and find the rest: every form that questions on the topic take, up to the hardest I could meet in an exam.

## 1. Ask only what you need

If I didn't say it, ask these in one message, then start:

- Which topic?
- A quiz to answer now, or questions to add to my question bank?

If I don't say how many: 8 for a quiz, 15 for the bank.

## 2. List the forms before you look for questions

Write a short list of every form that questions on this topic take. Think about:

- **what I have to do:** calculate, prove, find the mistake, explain, draw, choose the method, work backwards from the answer
- **how it is written:** notation, letters instead of numbers, a table or graph, a word problem
- **how big it is:** the highest power, the most terms, unknowns and steps. A bigger one often needs another way in, so don't stop at the small ones that a calculator solves. Equations, for example: powers 4, 5, 6 and 8 too, not only 2 and 3
- **what it is mixed with:** another topic, or an unusual special case

Look at the contents pages and exercise headings of two or three textbooks and at past papers, so that you don't leave a form out. Then read my question banks (`questions/`), old quizzes (`questions/quizzes/`) and past papers, and mark the forms that I have never been asked. Those come first.

**Example, mathematical induction.** The forms are:

1. sums written out: $1 + 2 + \dots + n = \frac{n(n+1)}{2}$
2. sums with sigma: $\sum_{r=1}^{n} r^2$, $\sum_{r=1}^{n} \frac{1}{r(r+1)}$, $\sum_{r=1}^{n} r \cdot r!$, sums that run to $2n$ or start at $r = n+1$
3. products with pi: $\prod_{r=2}^{n} \left(1 - \frac{1}{r^2}\right) = \frac{n+1}{2n}$
4. series: arithmetic and geometric series, sums with alternating signs, sums with $x$ in them
5. divisibility: $7^n - 1$ is divisible by 6
6. inequalities: $2^n > n^2$ for $n \ge 5$, where the first case isn't $n = 1$
7. sequences given by a rule: $a_{n+1} = 2a_n + 1$, Fibonacci numbers, strong induction
8. matrices to the power $n$, the $n$th derivative, De Moivre's theorem
9. geometry and counting: diagonals of a polygon, number of subsets
10. find the mistake in a wrong proof, and guess the formula first, then prove it

Do the same for any other topic: electric circuits, mechanics, matrices, programming.

## 3. Find them

Search the web. Use at least three different places, and open the pages: don't trust the search results alone.

- **Free textbooks:** OpenStax, LibreTexts, MIT OpenCourseWare, books that the author gives away
- **Past papers and problem sheets** that universities and exam boards publish
- **For the hard ones:** olympiad and contest archives, problem sets of advanced courses
- **Textbooks I own** that are in this folder but not used yet, such as the exercises at the end of a chapter

Only use pages that are free and legal to read. Don't download copied books. Don't take a whole exercise set from one book: pick the best one or two, and change the numbers or the wording.

If you can't search the web, say so in one line, and write the questions yourself in the forms and levels below.

## 4. Choose the levels

Put them in order, from easy to hard:

- **easy**, about a quarter: one idea, straight from the definition
- **medium**, about a third: a normal exam question
- **hard**, about a third: several steps, or two ideas together, or a form that my notes don't show
- **stretch**, the last one or two: harder than my exam, the kind that makes me think

Each question has a different form from the one before. Don't ask the same thing twice with other numbers.

## 5. Check every question

Before you save a question, solve it completely for yourself. Leave it out if it can't be solved, if something is missing, or if the claim is false. Test formulas with small numbers. If the page has an answer, compare it with yours. Never put the solution in the file, and don't show it to me: I try first.

Write all maths as LaTeX between dollar signs, with real sigma and pi signs: `$\sum_{r=1}^{n}$`, `$\prod_{r=1}^{n}$`.

## 6. Save them

**A quiz:** save it as `questions/quizzes/YYYY-MM-DD-<topic>.md` in this Track. Rhetoric shows it on screen, so don't ask me the questions in the chat. Use exactly this format, and leave the answers empty:

    # Quiz: Mathematical induction

    ### Q1
    the question

    **My answer:**

    ### Q2
    the next question

    **My answer:**

For multiple choice, put each choice on its own line: "A) ...", "B) ...". At most a quarter of the questions are multiple choice, and never the hard ones.

**Questions for my bank:** save them in `questions/more-<topic>.md` in this Track. If that file is there, add to the end and go on with the numbers. Don't change questions that are there. If my other banks or SCHEMA.md use another format, use that one. Otherwise:

    ---
    title: More questions on mathematical induction
    ---

    # More questions on mathematical induction

    ### Q1
    - status:: unsolved
    - difficulty:: easy
    - source:: name of the book or page, exercise number, link

    **Question:** the question

    **Attempt:**

    **Solution:**

## 7. Tell me

In the chat, in a few lines and without any solutions:

- how many questions, and how many of each level
- which forms are new for me
- where they came from, with links. Say which ones you changed and which ones you wrote yourself.

## When I have answered

Mark every step, not only the end. Say which step is the first wrong one and why. If I get a form wrong, give me one more of the same form at the same level later. If I get everything right, start higher next time.
