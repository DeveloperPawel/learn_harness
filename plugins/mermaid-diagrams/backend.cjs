'use strict';

const TEACHER_INSTRUCTIONS = [
  'Animated diagrams are available as ```diagram fences rendered with official Mermaid.',
  'Use a diagram fence in lesson prose when a process, pathway, tree, or relationship should unfold step by step.',
  'Use flowchart TD or flowchart LR with branches, joins, and decisions when one step leads to several outcomes.',
  'Use mindmap for a topic tree, with the root idea first and child ideas nested under it.',
  'Use a sequence diagram for ordered exchanges between participants.',
  'Use classDiagram for types, members, and relationships.',
  'Use stateDiagram-v2 for states and transitions.',
  'Use usecase-beta for actors and use cases.',
  'Use eventmodeling for UI, command, event, and read-model frames.',
  'A linear flowchart reveals the first graphic, then the arrow, then the next graphic. A branching flowchart reveals siblings together after their shared parent. A mind map reveals the root, then each child with its edge. A class diagram reveals each class, then each relationship. A state diagram reveals the start state, then transitions by layer. A use case diagram reveals actors and use cases, then relationships. An event model reveals swimlanes, then each frame with its incoming relation.',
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
  'Use flowchart TD or flowchart LR with branches, joins, and decisions; mindmap for a topic tree; a sequence diagram for ordered exchanges; classDiagram, stateDiagram-v2, or usecase-beta for UML; or eventmodeling for UI, command, event, and read-model frames.',
  'Quote node labels that contain spaces or symbols, for example B["u = x^3"].',
].join(' ');

exports.activate = ctx => {
  ctx.registerInstructions({ agents: ['teacher'], text: TEACHER_INSTRUCTIONS });
  ctx.registerInstructions({ agents: ['practice'], text: PRACTICE_INSTRUCTIONS });
};
