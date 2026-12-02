<!-- insrc:artifact SPEC-ce5d954691441e27 -->

# Spec: Deliver complete end-to-end review coverage through a foundation epic establishing a shared coverage contract, delegate framework, and shared acceptance suite, followed by one epic per implicated language.

**Category:** requirements

## Intent

Deliver complete end-to-end review coverage through a foundation epic establishing a shared coverage contract, delegate framework, and shared acceptance suite, followed by one epic per implicated language. Each language epic must provide parsing/indexing for analyzer and review workflows, direct and transitive dependency auditing across its pinned ecosystem roster, and passing evidence from the shared acceptance suite.

## Scope boundary

Inventory and pin each language’s required package managers and build systems. Use isolated ecosystem tooling when repository files cannot establish the complete dependency graph, requiring explicit approval before executing project code. Unsupported ecosystems or unresolved coverage gaps stop the review.

## Non-goals

- Executing project code during dependency resolution without explicit approval.
- Allowing a review to complete with unsupported ecosystems or unresolved coverage gaps.
- Dependency security coverage
- Coverage transparency first
- Missing ecosystems first
- All repository languages
- Coverage reporting first
- Framework plus migration of existing support
- Return findings with an incomplete verdict
- Allow an explicit scoped verdict
- Direct dependencies only
- Require complete repository evidence
- Isolated full ecosystem execution
- Local metadata only
- Every ecosystem for that language
- Only ecosystems in current repositories
- Representative repository validation
- Epic-specific evidence

## Decisions

- **End-to-end review coverage** — The reported problem includes both silent dependency-audit omissions and semantic review limits. Defining completion determines the foundation contract and acceptance criteria for every language epic.
  - Ruled out: _Dependency security coverage_, _Coverage transparency first_
- **All implicated languages** — End-to-end coverage is settled. Pinning the language roster establishes a finite scope for the foundation and the subsequent language epics.
  - Ruled out: _Missing ecosystems first_, _All repository languages_
- **Coverage contract and shared delegate framework** — End-to-end completeness and inclusion of all implicated languages are settled. This decision fixes the boundary between shared foundation work and each language epic.
  - Ruled out: _Coverage reporting first_, _Framework plus migration of existing support_
- **Stop the review** — The foundation now owns the coverage contract; its most consequential remaining rule is how missing coverage affects the review outcome.
  - Ruled out: _Return findings with an incomplete verdict_, _Allow an explicit scoped verdict_
- **Direct and transitive dependencies** — End-to-end coverage and stopping on gaps are settled; the dependency depth defining a gap is still open.
  - Ruled out: _Direct dependencies only_
- **Resolve through ecosystem tooling** — Direct and transitive coverage is required, and incomplete coverage must stop the review; this decides what evidence delegates may obtain before declaring coverage incomplete.
  - Ruled out: _Require complete repository evidence_
- **Isolated resolution; gate project code execution** — Ecosystem tooling is already chosen. The remaining boundary is what that tooling may download, change, or execute to establish the complete graph.
  - Ruled out: _Isolated full ecosystem execution_, _Local metadata only_
- **Inventory and pin the ecosystem roster** — The language scope is settled, but one language can have multiple dependency ecosystems—for example, Java can use Maven or Gradle. A language roster alone does not define an epic's completion boundary.
  - Ruled out: _Every ecosystem for that language_, _Only ecosystems in current repositories_
- **Shared acceptance suite** — The scope and failure policy are settled; the remaining question is how to prove that each language satisfies the shared completeness contract.
  - Ruled out: _Representative repository validation_, _Epic-specific evidence_

## Citations

- **[[c1]]** `step-output` `s1`
- **[[c2]]** `stakeholder` `user confirmation in chat of the converged spec` — "Additions presented and confirmed in chat: (1) Advisory source: online lookups; only public-registry coordinates are sent; internal or private packages are reported 'not checked: private source'; a fa"
