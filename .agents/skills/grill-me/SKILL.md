---
name: grill-me
description: Start a new project or subproject by interviewing the owner and carrying the first useful outcome into a spec. Use at kickoff or when asked to “grill me” on what to build. A complete brief can proceed directly. Routine edits and requested critiques of drafted specs follow their usual workflows.
---

# Grill me

If the owner hasn’t named a project or pointed to a brief, ask only “What would you like to build?” and wait. During the interview, ask one short question about one thing, in everyday words. If the owner asks you to rephrase, ask the same thing more simply without adding choices or a second question.

Read the request, the closest project brief, and any supplied examples. Can you already identify who benefits, what they will do first, what can wait, and an example that distinguishes success from failure? A settled brief needs zero questions. Carry those answers into the authorized next step.

## Run one interview

When `$plan-question-spec` is installed, use its **Idea interview** mode for the conversation. It already owns adaptive questioning, tradeoffs, unknowns and stopping. For ML or agentic projects, keep its questions about data suitability, a simple baseline, model value and go/revise/stop evidence when those answers could change the first release. A requested critique of an existing draft belongs in its **Drafted-spec review** mode as a separate task.

If this skill is installed alone, ask one question whose answer could change what gets built and wait. Follow the answer to the next unresolved decision. Batch independent questions only on request. When a choice is delegated, make it explicitly. When a fact is missing, identify the cheapest observation that could settle it.

Use these prompts only where the answer is missing:

- **Ground the need.** Ask about the last time someone tried to do the job, their workaround and its consequence. For a new experience, walk through the intended moment. For infrastructure, trace one operation from the consumer’s perspective.
- **Bound the first use.** Find the smallest complete interaction that delivers value. Test whether an existing tool or manual step already covers part of it. Name one feature that can wait.
- **Make success observable.** Give a starting situation, an action and the expected result. Change one detail that could reverse that result and check the boundary with the owner. For a subjective outcome, ask who judges it and what would make them reject it.

## Carry answers into the spec

When the first use is clear, read back the project essence in ordinary language. Include the payoff, scope cut, acceptance example and consequential unknowns. Distinguish user decisions, evidence, proposals and assumptions. Honor a request to skip or stop at any point. Preserve partial answers and name any open decision and its consequence.

- **Substantial project.** Carry settled answers into the canonical spec with `$plan-maintain-work-spec` when installed. Otherwise use the project’s existing spec convention. Put examples with the relevant requirements. Pass unresolved decisions and their evidence needs forward.
- **Studio game.** With `$game-creation-writing-game-spec` installed, treat the interview as completed intake. Use player intent, the first meaningful choice, its consequence and the first-playable boundary to write `README__game-spec.md`. If the writer is missing, follow the project’s game-spec convention or identify the required writer if its absence prevents the handoff.
- **Interview only.** Deliver the brief in chat. If the user requests a spec and no local convention exists, write one short spec in the agreed location or usual docs area. Resume authorized work from these answers.

[Worked interview and sources](references/interview.md)
