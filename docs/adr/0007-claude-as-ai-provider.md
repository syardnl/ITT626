# Claude as the AI provider, advisory only

Phase 5 needs a background Category and Priority suggestion, a management summary and an agreement report (design §10). We use Claude through Anthropic's official PHP SDK (`anthropic-ai/sdk`), default model `claude-opus-5-5`, behind an `AiProvider` interface with a deterministic `FakeProvider` for tests and offline demos. `AI_PROVIDER` picks `claude`, `fake` or `none` (the default, which marks every suggestion unavailable). The answer is constrained by a JSON schema and validated again on the server; server-side refusal fallbacks let another model answer if the first declines.

AI stays advisory: it never classifies, sets a Priority, assigns, changes status or affects an SLA. Only Managers see suggestions. A suggestion runs as a queued job after the submission commits, so an outage or bad answer is stored as failed and never blocks a Resident.

Data handling: the provider receives the title and description (email addresses and phone numbers masked), the general location ("inside a residential unit in Block A", or a Common Area's name), the impact answers and the active Categories. Never the reporter's name, email, Unit number or photos. Complaint text is escaped and placed inside tags the model is told to treat as data, not instructions. Credentials come from `ANTHROPIC_API_KEY` or an `ant auth login` profile and are never committed.
