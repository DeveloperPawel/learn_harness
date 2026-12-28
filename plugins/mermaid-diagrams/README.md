# Mermaid diagrams

LearnHarness community plugin for animated diagrams in teaching, in-line questions, practice, and drills.

The official Mermaid source lives in `mermaid/`, cloned from https://github.com/mermaid-js/mermaid.git. This plugin pins `mermaid@13.0.0`, matching that tree.

## Fence

Write a `diagram` fence. A linear flowchart reveals the first graphic, draws the arrow, then reveals the next graphic. A branching flowchart reveals siblings together after their shared parent. A mind map reveals the root, then each child with its edge. A class diagram reveals each class, then each relationship. A state diagram reveals the start state, then transitions by layer. A use case diagram reveals actors and use cases, then relationships. An event model reveals swimlanes, then each frame with its incoming relation.

````markdown
```diagram
flowchart LR
  stimulus[Stimulus] --> receptor[Receptor]
  receptor --> cns[CNS]
```
````

````markdown
```diagram
flowchart TD
  signal[Signal] --> receptor[Receptor]
  receptor --> excite[Excite]
  receptor --> inhibit[Inhibit]
  excite --> response[Response]
  inhibit --> response
```
````

````markdown
```diagram
mindmap
  root((Nervous system))
    CNS
      Brain
      Spinal cord
    PNS
      Somatic
      Autonomic
```
````

````markdown
```diagram
classDiagram
  class Signal
  class Receptor {
    +bind()
  }
  Signal --> Receptor
```
````

````markdown
```diagram
stateDiagram-v2
  [*] --> Resting
  Resting --> Firing: stimulus
  Firing --> Resting
```
````

````markdown
```diagram
usecase-beta
  actor Student
  Student --> Review
```
````

````markdown
```diagram
eventmodeling
  tf 01 ui CartScreen
  tf 02 cmd AddItem ->> 01
  tf 03 evt ItemAdded
  tf 04 rmo CartItems ->> 03
```
````

````markdown
```diagram
sequenceDiagram
  Stimulus->>Receptor: bind
  Receptor->>CNS: signal
```
````

Use **Play**, **Pause**, **Next**, and **Replay** to pace the reveal. Static ` ```mermaid ` fences stay available for unanimated charts.

## Where it appears

- Teaching and practice lesson text
- In-line `quiz`, `explain`, and `ask_user_question` cards
- Plugin teaching checks
- Practice problem statements and pause explanations
- Teaching quiz drills, when the prompt or explanation includes a `diagram` fence
