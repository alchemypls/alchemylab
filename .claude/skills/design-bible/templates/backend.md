# Backend template

Use the usual Genesis files, topic statuses, fit checks and log. Keep the headings as topic groups.
Trace one concrete input to an observable result. A query or a published dataset can be the whole interface.
Adapt the last group to the consumer's questions. For research, give each investigation its own topic.
Use the brief to propose answers and ask only about gaps or tradeoffs. Keep unanswered topics blank.

## Purpose
- `consumer` · Consumer — Who uses the result and what can they do with it?
- `flow` · First workflow — Which single input and output would prove the idea works?
- `budget` · Resource limits — What time, memory, disk and cost limits apply?
- `scope` · Success criteria — What must work at the first milestone and what can wait?

## Data
- `sources` · Sources — What can we access, retain and share, and how do we track versions?
- `grain` · Record meaning — What does one row represent and when are two rows duplicates?
- `identity` · Entity resolution — How do we handle ambiguous, missing or changing identifiers?
- `storage` · Storage — Which records must persist and which can we rebuild?

## Processing
- `ingestion` · Ingestion — How do we load the first snapshot and detect later changes?
- `rules` · Transformations — Which rules must stay true as data changes?
- `recovery` · Recovery — What happens if two runs overlap or a write fails halfway through?
- `interface` · Output contract — What schema, freshness and access guarantees can callers expect?

## Verification
- `quality` · Data quality — Which bad inputs stop a run and which get isolated and counted?
- `tests` · Tests — Which small example has a known answer even after a retry?
- `performance` · Benchmarks — Which workload, baseline and measurements make a comparison fair?
- `operations` · Reproduction — How can someone else run, observe and diagnose this system?

## Outcomes
- `baseline` · Baseline — What simple result will we compare against?
- `evaluation` · Evaluation — What observation could change our conclusion?
- `limitations` · Limits — Which uses or claims fall outside the evidence?

## Topic sessions

Ask the user to predict what happens to a concrete record. Introduce technical terms as needed.
Compare options under the same constraints. Capture the chosen tradeoff in knowledge[].why.
Keep proposed experiments as questions or hypotheses. Only record evidence with an actual
observation and its source. For benchmarks include workload, machine, versions and run command.
For research define the population, measurement, observation window, baseline and likely bias.
Draw the relevant flow, schema, failure timeline or measured chart. Include one worked example
and put a verifiable acceptance test in the agent brief when the user has agreed on the behavior.

## The hub

Pictures for the overview (SKILL.md, The hub); topics map onto the data's journey:
1. **A factory** (isometric): sources arrive at a dock, a conveyor loads, a reject bin, the warehouse's shelves of
   tables, a transformations machine, a window handing out views, gauges for tests and benchmarks. Teaches the real words.
2. **A factory into a shop** of the domain (a record shop for music data): the factory makes the data, the pipe across
   the street is the output contract, the shop's booths are the studies and its customer the consumer.
3. **A mixing desk / control room:** sources are input channels, transformations the faders, meters the checks, the
   output bus the reader. Flow left to right, fewer places to put the warehouse.
4. **A transit map:** a line for the data, one for checks, one for research; topics are stations. Clearest order, flat.
5. **A cut-away object of the domain** (a record cut into rings, one per group). Ties to the subject, hides the order.
