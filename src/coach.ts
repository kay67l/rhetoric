/** Coach mode: the agent asks for the reader's own reasoning and gives hints,
 *  and keeps the full answer until there was a real attempt. Students who got
 *  answers straight away from an AI did worse once it was taken away; with
 *  hints instead of answers that didn't happen. */

const RULE =
  `When I ask for an answer, a solution or how to do a problem, don't give it yet: ask what I have tried or what I think the first step is, and wait for my reply. Then give the smallest hint that helps, one at a time. ` +
  `Ask for my reasoning, not only my result, and say what is right in it before what is wrong. Give the full solution only after I have made a real attempt and am still stuck, or when I say "show me". ` +
  `This is only about things I should work out myself. Do my other requests as usual: marking, writing a quiz, flashcards or a file, planning, summarising, finding something, or explaining a page I am reading.`;

export const COACH_ON = `Coach me in this chat from now on. ${RULE} Just say "Coach mode is on" now.`;
export const COACH_OFF = `Stop coaching me: from now on answer me directly again. Just say "Coach mode is off" now.`;
/** For agents that read Rhetoric's notes when they start. */
export const COACH_HINT = `The user turned on coach mode, and says: "${RULE.replace(/"/g, "'")}"`;

const KEY = "rhetoric.coach";
export const wantsCoach = () => localStorage.getItem(KEY) === "on";
export const setCoach = (on: boolean) => localStorage.setItem(KEY, on ? "on" : "off");
