'use strict';

const TEACHER_INSTRUCTIONS = [
  'Animated diagrams are available as ```diagram fences rendered with official Mermaid.',
  'Use a diagram fence in lesson prose when a process, pathway, or relationship should unfold step by step: first graphic, then the arrow, then the next graphic.',
  'Put the same fence in in-line question, context, or explanation fields for quiz, explain, ask_user_question, quiz_multiple_choice, quiz_short_answer, and quiz_coding when the check depends on that figure.',
  'The diagram is given information. The check must still be answerable from the figure plus the lesson.',
  'Keep option labels short unless the choice itself is a figure.',
  'Keep ```mermaid for a simple static chart, and keep Topview or visual for pictorial figures that Mermaid cannot draw.',
  'Quote node labels that contain spaces or symbols, for example B["u = x^3"].',
].join(' ');

const PRACTICE_INSTRUCTIONS = [
  'Animated diagrams are available as ```diagram fences rendered with official Mermaid.',
  'In a problem statement, include a diagram only when the figure is part of the given situation, not the solution.',
  'After a problem is concluded, the pause explanation may use an animated diagram to repair the chain.',
  'Quote node labels that contain spaces or symbols, for example B["u = x^3"].',
].join(' ');

exports.activate = ctx => {
  ctx.registerInstructions({ agents: ['teacher'], text: TEACHER_INSTRUCTIONS });
  ctx.registerInstructions({ agents: ['practice'], text: PRACTICE_INSTRUCTIONS });
};
