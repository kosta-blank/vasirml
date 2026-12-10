---
name: grill-me
description: Interview the project owner at the start of a new project to turn an idea into a spec-ready first outcome. Use for new-project kickoffs, “grill me”, or requests to work out what to build. Routine changes, implementation from an approved spec, and independent draft reviews follow their existing workflows.
---

# Grill me

Find the decision that would make two competent builders build different things. Ask about that first. A question earns its turn when its answer could change who benefits, what they can do, what must be preserved, or how someone would recognize success.

## Run the conversation

If the owner hasn’t named a project, start with “What would you like to build?” and wait. Use one short question about one thing. When asked to rephrase, use simpler words for the same decision.

1. **Read what the project already tells you.** Start with the request and the closest brief, examples or existing workflow. Keep a short working account of what the owner decided, what the evidence shows, and what you are inferring. A feature request establishes a preference. It takes evidence to say the proposed feature solves the problem.
2. **Find the moment that matters.** If the need is unclear, ask for a specific recent occasion when someone tried to do the job. Follow their account to the workaround and its consequence. For a new experience with no precedent, ask them to walk through the moment they want someone to experience. For infrastructure, trace the operator or consuming system through one concrete operation.
3. **Ask one consequential question and wait for the answer.** Choose an upstream unknown whose answer could eliminate other questions. Keep discovery questions neutral. Once the tradeoff is understood, describe the plausible alternatives in terms of what changes for the user, give your recommendation and why, and leave room for a different answer. Challenge contradictions courteously with a case where the two answers lead to different behavior. If the owner asks for a batch, group only independent questions.
4. **Cut to one complete first use.** Identify the smallest slice that delivers the outcome end to end. Ask which attractive feature can wait, or whether an existing tool or manual step already does enough. Distinguish firm constraints from preferences. Probe permissions, integrations, accessibility, timing, cost, or failure recovery when a concrete choice there would change the first slice. Leave reversible implementation choices to the builder unless the owner has a real constraint.
5. **Make the promise observable.** Walk through one example with a starting situation, action and expected result. Change one detail that could reverse the result and find out what should happen. For a subjective outcome, identify who would judge it, what they would experience, and what would make them reject it. For a numerical target, preserve its source or mark it as proposed.

Follow the answers. Retire questions they settle, including answers given in passing. When someone says “I don’t know,” distinguish a decision they want you to make from a fact neither of you knows. Make delegated choices explicitly. For a missing fact, identify the cheapest observation that could resolve it and whether useful work depends on it.

## Close and hand off

Stop when a builder can identify the beneficiary, the change worth making, the boundaries of the first slice, and an example that would distinguish success from failure. A supplied brief can pass this check with zero questions. If the user chooses to proceed on assumptions, label them and their consequences. If they end the interview early, preserve decisions so far and name the specific fork or evidence still needed.

Read back the **project essence** in ordinary language. Include the first use and its payoff, the scope cut, the acceptance example, and any consequential uncertainty. Keep user decisions, proposals and observed facts distinguishable. Invite correction at the next natural handoff. Carry forward existing authorization for the requested next step.

- **Spec-driven project.** Feed the answers into the project's canonical spec. For substantial work, use `$plan-maintain-work-spec` when installed. Put scope and examples with their requirements, key decisions with their rationale, and unresolved questions with a way to resolve them. The proof designer uses the examples to design gates. The independent spec challenger reviews the resulting draft later.
- **Studio game.** Treat the completed interview as the game writer’s intake. Hand player intent, the first meaningful choice, its consequence, and the first-playable boundary to `$game-creation-writing-game-spec` when installed. If it is absent, use the project’s game-spec template for `README__game-spec.md`, or identify the missing writer if that template is required.
- **Interview only or no local spec convention.** Return the brief in chat for an interview-only request. When asked for a spec and no writer or template exists, write a short project spec in the agreed location or the project's usual docs area. Keep one authoritative account.

For a worked example or the interview techniques behind it, read [the interview example and sources](references/interview.md).
