# IDP output contracts

JSON Schema (draft 2020-12) contracts for downstream consumers.

| File | Used for |
|---|---|
| `idp-result.v1.schema.json` | Body of `GET /api/v1/idp/extractions/{id}/result` |
| `idp-event.v1.schema.json` | CloudEvents 1.0 envelope published from the outbox (SNS/EventBridge/SQS/webhook) |
| `examples/*.example.json` | Valid sample payloads |

## Rules

- **Grounding:** every primary field or additional fact with a non-null `value` must have at least one citation (`document_id`, `document_version`, `page`, `excerpt`). The schema enforces this.
- **Stable keys:** `fields[].path` is the integration key within a `run.schema_version`. `additional_facts` are not stable across schema versions.
- **Events carry references only.** Events never include extracted values, page text or PII. Consumers fetch the result from `data.result_url` using their authenticated service context.
- **Delivery:** at-least-once. Dedupe on `id`; order per extraction with `sequence`.
- **Versioning:** additive optional properties are a minor change and keep `contract_version` `1.x`. Removing, renaming or retyping a property creates a new `v2` schema file and new event `type` values (`...completed.v2`).
- **Errors:** `error.code` uses the codes in `.kiro/specs/configurable-idp-engine/design.md` §5. Errors never contain source text, model output, filenames, object paths, SQL or secrets.
