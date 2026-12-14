# Acceptance report

This report traces each acceptance test case in the design document (Section 14, TC-01 to TC-20) to the evidence that covers it, with the result of a full run.

## Test run

| | |
|---|---|
| Date | 14 December 2026 |
| Commit | The commit that adds this report (branch `issue-80-acceptance`, on top of `a07ad10`) |
| Machine | WSL2 (Linux 6.18) on Windows |
| PHP / Laravel | PHP 8.4.24, Laravel 12.74.0, Pest |
| Database | MariaDB 11.8.6, test database `itt626_test` |
| Node / frontend | Node 26.13.1, React 19.3, TypeScript 7.0, Vite 7.0 |

| Check | Command | Result |
|---|---|---|
| Back-end feature tests | `php artisan test` | 778 passed (7212 assertions), 0 failed, in each of three runs in a row (about 37–42 minutes per run) |
| Frontend type check | `npm run typecheck` | Passed, no errors |
| Production build | `npm run build` | Passed (Vite warns that the main chunk is over 500 kB; this does not affect correctness) |

The suite was run three times in a row to show it is stable. Before this ticket, one notification test failed now and then: two notifications made in the same second came back in random order, because their ids are random UUIDs. Notifications now carry an auto-increment `seq` column and are listed by it. A test that makes six notifications in the same frozen second shows the fix: it fails with the old order and passes with the new one.

All tests use the HTTP API, the way the React app does. Times are frozen or moved forward with Laravel's time helpers, so SLA, closure and 90-day rules are tested without waiting.

## Results by test case

"Pass" means every listed test passed in the run above. "Manual" means a person or a browser has to check it. The ticket named in that row holds the evidence.

| ID | Scenario | Evidence (test file › test) | Result |
|---|---|---|---|
| TC-01 | Valid resident signs in; inactive account attempts login | `Auth/SignInTest` › signs in an active account with the right password and returns the account; › refuses to sign in an inactive account, with the same generic error. `MeTest` › tells a Resident who they are… (the role the SPA uses to open the right dashboard). `Accounts/AccountLifecycleTest` › deactivation blocks sign-in and ends existing sessions | Pass |
| TC-02 | Resident submits a complaint with five valid photos | `Complaints/EvidenceTest` › stores up to five photos as evidence on the new Complaint. `Complaints/ReferenceNumberTest` › numbers Complaints in sequence within a year. `Complaints/ViewComplaintsTest` › shows the reporter their Complaint with its answers, Priority breakdown and first timeline entry. `Complaints/NotificationsTest` › tells every active Manager about a new Complaint. `Complaints/AiSuggestionTest` › suggests a Category and Priority after submission | Pass |
| TC-03 | Six photos, invalid location or malformed image | `Complaints/EvidenceTest` › rejects a sixth photo and saves nothing; › rejects anything that is not a real JPEG, PNG or WebP image and saves nothing; › saves no photos when another answer is invalid; › deletes photos already written when saving the Complaint fails part-way. `Complaints/SubmitComplaintTest` › rejects Locations a Resident may not report against | Pass |
| TC-04 | Common-area complaint already exists | `Complaints/OpenComplaintsTest` › shows a Resident the open Complaints at a Common Area in their own Block, as privacy-safe summaries. `Complaints/FollowingTest` › lets a Resident follow an open Common Area Complaint…; › has no extra effect when a Resident follows the same Complaint twice; › never lets a similar open Complaint stop a Resident submitting a new one | Pass |
| TC-05 | Resident requests another resident's private complaint | `Complaints/ViewComplaintsTest` › conceals another Resident's Complaint as not found; › conceals a Unit Complaint from another Resident of the same Unit. `Complaints/EvidenceTest` › answers not found to anyone else asking for a photo | Pass |
| TC-06 | Manager reviews and overrides priority | `Complaints/ReviewTest` › lets a Manager begin review…; › records the review in the audit log. `Complaints/ClassificationTest` › requires a reason when the Priority differs from the suggested one; › records the classification in the audit log with the reason | Pass |
| TC-07 | Technician at capacity; concurrent assignment | `Complaints/AssignmentTest` › needs an explicit override with a reason to assign a Technician at maximum tasks; › refuses an Assignment sent from a stale copy. `Complaints/ReassignmentTest` › moves the Active Task from the old Technician to the new one. `Complaints/RecommendationsTest` › flags a Technician at maximum tasks | Pass |
| TC-08 | Unauthorized technician starts work | `Complaints/StartWorkTest` › conceals the Complaint from a Technician it is not assigned to; › lets the assigned Technician start work on an Assigned Complaint; › refuses a Technician who was reassigned away | Pass |
| TC-09 | Technician completes repair; manager rejects | `Complaints/CompleteWorkTest` › completes In Progress work as a Maintenance Record, moving it to Pending Verification. `Complaints/VerifyWorkTest` › returns the work with a reason to the same Technician, in the same Repair Cycle. `Complaints/CompleteWorkTest` › numbers each completion as a new attempt and keeps the earlier records | Pass |
| TC-10 | Manager approves; resident confirms and rates | `Complaints/VerifyWorkTest` › approves the work: Pending Verification becomes Resolved…. `Complaints/ResolutionConfirmationTest` › closes the Complaint when the reporter confirms, keeping the Rating…; › needs a whole-number Rating from 1 to 5…. `Complaints/PreviousAssigneeTest` › keeps the history after the Complaint is Closed | Pass |
| TC-11 | Resident rejects resolved repair | `Complaints/ResolutionConfirmationTest` › returns the repair with a reason: a Resident Return starts a new Repair Cycle with the same Technician. `Complaints/SlaDeadlinesTest` › starts a new cycle with a fresh Resolution deadline…; › keeps the cycle and its deadline after a Manager Rejection | Pass |
| TC-12 | No resident response for 7 days after Resolved | `Complaints/AutomaticClosureTest` › closes a Complaint Resolved for 7 days, with the system as actor…; › leaves a Complaint Resolved for just under 7 days; › records Automatic Closure once, however often the job runs (TC-12) **(new)** | Pass |
| TC-13 | Critical complaint response exceeds 60 minutes | `Complaints/SlaBreachesTest` › records a Critical Response breach after 60 minutes and checks Resolution separately at 480, each once (TC-13) **(new)**; › records a Resolution breach when the repair is not approved in time, once however often the check runs | Pass |
| TC-14 | Two versus three same-category/location reports in 90 days | `Complaints/RecurringProblemsTest` › flags three Complaints of one Category at one exact Location within 90 days…; › does not flag two, another Location, another Category…; › uses a rolling 90 days… | Pass |
| TC-15 | Nightly health score run | `Complaints/HealthScoresTest` › takes one point per Complaint for volume, capped at 20, and the four other capped components (five components of at most 20 points each keep the score within 0–100); › overwrites the same day on a re-run and keeps one snapshot per day; › runs nightly right after recurring detection | Pass |
| TC-16 | AI service unavailable or returns invalid category | `Complaints/AiSuggestionTest` › keeps the submission working when the AI service fails; › marks the suggestion unavailable when AI is off; › stores a Category that is not active as a failed suggestion; › never changes the Complaint itself | Pass |
| TC-17 | Manager generates filtered PDF/XLSX | `Reports/ReportExportTest` › writes the same numbers as the preview into the PDF…; › writes one Excel sheet per section, matching the preview; › conceals another Manager's export as not found; › is for Managers only | Pass |
| TC-18 | Mobile reporting and keyboard-only verification | Needs a browser and a person: accessibility scan and keyboard walkthrough in #82 (`docs/release/accessibility-and-usability.md`) | Manual (#82) |
| TC-19 | Administrator changes SLA/user settings | `Reference/SlaTargetsTest` › changes the minutes and increments the rule version…; › keeps the SLA endpoints to the Administrator; › audits every SLA Target change…. `Accounts/EditAccountTest`, `Accounts/AccountLifecycleTest` › audits every create, update, deactivate…, with no secrets. `Audit/ChangeAuditTest` › always redacts fields named like passwords or tokens | Pass |
| TC-20 | Restore test and queue restart | No duplicate breach alerts: `Complaints/NotificationEventsTest` › tells every Manager about each SLA Breach once, however often the check runs. The restore and the worker restart need a real database and processes: #83 (`docs/release/operations-runbook.md`) | Partly automated; rest manual (#83) |

**Summary:** 18 of the 20 cases are covered by automated tests, and all of those pass. TC-18 and part of TC-20 need a person or a running system; tickets #82 and #83 cover them.

## What the tests do not show

- They run against one MariaDB database on one machine, with the queue run synchronously (`QUEUE_CONNECTION=sync` in `phpunit.xml`). The database queue and the scheduler are checked by hand in #83.
- They do not drive the React screens. The frontend is checked by the TypeScript compiler, the production build, and the browser checks in #82.
- They do not call a real AI service. The real Gemini provider was checked by hand with `php artisan ai:check` on 14 December 2026 (see #66).

## How to repeat

```bash
php artisan test          # back end (needs MariaDB running and the itt626_test database)
npm run typecheck         # frontend types
npm run build             # production build
```
