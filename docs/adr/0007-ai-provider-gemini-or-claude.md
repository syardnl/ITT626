# AI provider: Gemini (default) or Claude, advisory only

Phase 5 needs a background Category and Priority suggestion, a management summary and an agreement report (design §10). Every provider sits behind an `AiProvider` interface; `AI_PROVIDER` picks `gemini`, `claude`, `fake` (deterministic keyword rules for tests and offline demos) or `none` (the default, which marks every suggestion unavailable).

- **Gemini** is the provider we run: Google's Interactions REST API through Laravel's HTTP client, default model `gemini-3.5-flash-lite` (a stable, fast, low-cost model with a free tier), minimal thinking, and `store: false` so Google keeps no copy of the interaction.
- **Claude** stays available through Anthropic's official PHP SDK (`claude-opus-5-5`, effort `low`, server-side refusal fallbacks), for anyone with Anthropic credits.

Both send the same prompt (`ClassificationPrompt`), constrain the answer with a JSON schema, and the server validates it again (active Category, one of the four Priorities).

AI stays advisory: it never classifies, sets a Priority, assigns, changes status or affects an SLA. Only Managers see suggestions. A suggestion runs as a queued job after the submission commits, so an outage or bad answer is stored as failed and never blocks a Resident.

Data handling: the provider receives the title and description (email addresses and phone numbers masked), the general location ("inside a residential unit in Block A", or a Common Area's name), the impact answers and the active Categories. Never the reporter's name, email, Unit number or photos. A management summary receives only the report's aggregated numbers: Technicians appear as "Technician 1, 2…", a Unit filter as "one residential unit", and Recurring Problems are counted by Category without their locations; what was sent is stored with the summary. Complaint text is escaped and placed inside tags the model is told to treat as data, not instructions. Keys come from `.env` (`GEMINI_API_KEY`, or `ANTHROPIC_API_KEY` / an `ant auth login` profile) and are never committed.

Consequence: on Gemini's free tier, Google's terms (March 2026) allow it to use prompts and answers to improve its products, and human reviewers may read them; the terms ask that no personal information is sent. Masking removes contact details, but a resident can still type a name into a description. The free tier is acceptable for this course project with demo data; a real deployment must use a paid Gemini project (where prompts are not used for training) or Claude.
