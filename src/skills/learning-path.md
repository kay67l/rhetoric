---
name: learning-path
description: "Make, improve or split a learning path (path.md) in small steps, one idea or method in each, so that every step gets its own full tutorial. Use whenever I ask for a path for a course, or say that a step is too broad, too big or holds several topics."
---

# A learning path in small steps

The path is the list of tutorials I will get: **one step is one tutorial**. If you put four topics in one step, each of them gets a few lines, and I never really learn them. So never pack topics together to keep the path short. A long path is fine.

## 1. Read first

1. The outline or syllabus, the roadmap, the notes, the contents pages of my books, and the past questions in this course folder.
2. Then compare with the contents of two good textbooks or university courses on the same subject, on the internet if you can, else from what you know. Add what my files forgot and an exam could ask.

Make a list of everything that has to be learned before you think about the order.

## 2. How big is a step?

**One step is one idea or one method that can be asked in an exam question by itself.** Test every step:

- **The title test.** If the title needs "and", a comma, or a colon with a list behind it, it is more than one step. Split it. (Only keep "and" when the two can't be understood apart, such as "sine and cosine".)
- **The first-line test.** If two questions on it start with a different first line or use a different rule, they are different steps.
- **The question test.** Can you name at least three different kinds of question about it, from easy to hard? If you can name ten that have little to do with each other, split it.
- **Not too small either.** A single definition, or a fact of two lines, belongs in the step that uses it.

As a guide: one chapter of a textbook gives 5 to 12 steps, and a course of one semester 30 to 70. If you have fewer, you packed topics together. Go back and split.

**Example.** This is wrong, because two steps hold a whole chapter:

- Complex numbers: operations, conjugates, modulus and argument
- Complex numbers: polar form, De Moivre's theorem, logarithms and powers

This is right:

1. Complex numbers: what $i$ is, and the plane
2. Complex numbers: adding and multiplying
3. Complex numbers: conjugate and division
4. Complex numbers: modulus
5. Complex numbers: argument
6. Complex numbers: polar form
7. Complex numbers: Euler's formula
8. Complex numbers: powers with De Moivre's theorem
9. Complex numbers: roots
10. Complex numbers: solving polynomial equations
11. Complex numbers: regions and loci in the plane
12. Complex numbers: logarithms
13. Complex numbers: complex powers
14. Complex numbers: all together

Do the same in every subject. "Kirchhoff's laws" is two steps, then one on circuits that need both. "Equilibrium" is a free-body diagram, forces at a point, moments, supports, then whole structures. "Loops" is while, for, nested loops, then finding the mistake in one. In a theory course, each model, each case and each kind of essay question is a step.

## 3. The order

- What a step needs comes before it. `after` lists the ids of those steps. Steps that don't need each other may stand side by side.
- `group` is the broad topic, the same words for all its steps, such as "Complex numbers". If the roadmap has blocks or weeks, put them in front: "Block 1: Complex numbers".
- End each broad topic with a step called "<topic>: all together". It has `"together": true` and comes after the others. There I learn to choose between the methods, with mixed questions.

## 4. The file

Save it as `path.md` in the folder of the course, in exactly this format:

    # Name of the course: learning path

    One or two sentences on how the path is ordered.

    ```path
    { "steps": [
      { "id": "complex-modulus", "title": "Complex numbers: modulus", "group": "Complex numbers", "after": ["complex-conjugate"], "why": "The length of a complex number, and the questions that use it", "notes": ["notes/complex-numbers.md"], "questions": "questions/01-complex-numbers.md", "status": "todo" }
    ] }
    ```

- `id`: short, small letters and dashes, never used twice
- `why`: one line on what I will be able to do
- `notes` and `questions`: only files that are really there
- `status`: "todo" for every new step
- It must be correct JSON: every `after` names an id that is there, and no comma after the last item

## 5. When there is a path already

My tutorials, quiz results and review days hang on the `id` of a step. So:

- **Never change or remove an `id` or a `status`,** and never remove a step.
- To split a step that is too big: write the small steps, and put them **in front of** the old one. The first gets the old step's `after`, each next one comes after the one before. The old step stays as the last one, with its own id, title and status, now with `"after"` set to the last small step and `"together": true`. Nothing else has to change.
- Go through the whole path this way, not only the step I named. Add what is missing.

## 6. Before you save

1. Read every title again with the title test.
2. Go through the outline line by line: does each item have its own step?
3. Show me the steps in short, by broad topic, with how many there were and how many there are now. When I agree, save the file.
