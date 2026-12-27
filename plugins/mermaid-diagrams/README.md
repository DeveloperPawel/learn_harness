# Mermaid diagrams

LearnHarness community plugin for animated diagrams in teaching, in-line questions, practice, and drills.

The official Mermaid source lives in `mermaid/`, cloned from https://github.com/mermaid-js/mermaid.git. This plugin pins `mermaid@13.0.0`, matching that tree.

## Fence

Write a `diagram` fence. The player reveals the first graphic, draws the arrow, then reveals the next graphic.

````markdown
```diagram
flowchart LR
  stimulus[Stimulus] --> receptor[Receptor]
  receptor --> cns[CNS]
```
````

Use **Play**, **Pause**, **Next**, and **Replay** to pace the reveal. Static ` ```mermaid ` fences stay available for unanimated charts.

## Where it appears

- Teaching and practice lesson text
- In-line `quiz`, `explain`, and `ask_user_question` cards
- Plugin teaching checks
- Practice problem statements and pause explanations
- Teaching quiz drills, when the prompt or explanation includes a `diagram` fence
