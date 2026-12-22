# Ask Seri | Engineering walkthrough

**The business problem**
A wedding studio receives enquiries from paid ads. People ask routine questions and some are ready to book. The studio wants fast answers without losing promising leads or making commitments a planner has to verify.

## 1. Demo scenarios

For the OpenAI version, launch **Start Seri OpenAI.cmd** and wait for the connection check, then open http://127.0.0.1:4179/. If an old tab shows “Offline FAQ assistant”, refresh the homepage or go directly to 4179. The local fallback is available at http://127.0.0.1:4178/offline while the local server runs. Click **Ask Seri**. Sign in at `/sales` in a second window on the same site. See [local setup](README.md#sales-studio) if needed. Use only fictional messages.

| Action | What to point at |
| --- | --- |
| Click **Are you open on Saturdays?** | The studio answers from the shared FAQ. |
| Type “Great, can you book me for this Saturday?” | The chat header changes to “With our planning team”. No date was booked. |
| Select **Needs reply**, choose the guest and open **Guest brief** | The new handoff includes the reason, summary, suggested next action and conversation. This report is separate from the customer browser. |
| Type “What does planning cost?” | The planner sees the new question. The assistant stays quiet. |
| Reply as the planner | The guest receives a message labelled **Planning team**. The conversation moves to **Replied**. The next guest message moves it back to **Needs reply**. |
| In a fresh chat ask about hours and click **Take over** under **With Seri** | The guest sees a join notice. Even a model reply already in progress is suppressed once the planner owns the chat. |
| Start a new thread with the pencil | Try “We’re getting married next week”, then “I want a dark, moody theme”. Add “No green, and we only have the weekend to DIY it. What comes first?” Check whether the suggestions adapt to the time limit and colour preference. |
| Click the pencil to start a new thread | Try “When do you guys shut for the day?” to exercise the configured language model. GPT selects the hours topic. The server sends the studio-approved wording. |
| Start a new conversation and ask “Sabtu buka tak?” | Follow with “Kalau Ahad?” then “Saya nak tempah hari Sabtu”. |
| Run `npm run pipeline` | Show the duplicate-event and AI outage smoke checks. The fault switch is only available to the isolated test server. |

Replay means redelivery of the exact same event. Typing the same words a second time creates a new event. A user might genuinely need to repeat a question.

## 2. Trace one message through the code

```text
Customer → src/chat.ts → POST /api/chat → server/index.mjs
                                             ↓
                                  server/chat/channel.mjs
                                   ├─ Same ID? Return existing state
                                   ├─ Sales owns it? Record input only
                                   └─ Assistant owns it? Run conversation.mjs
                                       ├─ Direct sales intent → handoff
                                       └─ GPT + FAQ + recent conversation
                                           ├─ Valid answer or clarification → deliver
                                           └─ Unresolved, unsafe or failed → handoff
                                             ↓
                               SQLite commit → guest chat and private sales inbox
```

1. **Browser** · [src/chat.ts](src/chat.ts) creates two random IDs. The thread ID stays the same throughout a conversation. The event ID identifies one message. A pending ID is kept in this tab until delivery is confirmed. The customer browser sends IDs and text. It never receives internal sales notes.
2. **API** · [server/index.mjs](server/index.mjs) checks the host, browser origin, HTTP method, size and JSON format. An API is the route that lets the browser ask the server to do work.
3. **Storage** · [server/chat/channel.mjs](server/chat/channel.mjs) validates the message and checks for an existing event. Model requests run in order per thread outside the database lock. It then checks the ID and ownership again inside a SQLite transaction, a group of changes that succeed or fail together. A reused ID with changed content gets HTTP 409. The database also blocks a second handoff for one thread.
4. **Ownership** · If a handoff already exists, the new input is recorded as paused. The server skips the model and creates no outgoing reply. A fresh lead starts a different thread. There is no automatic timer returning ownership to AI.
5. **Rules** · [conversation.mjs](server/chat/conversation.mjs) checks clear requests for people, negotiated pricing, bookings and unsupported postcode coverage. “I have a budget” shares context. “Can you quote me?” asks sales to take action.
6. **Generation** · [responses.mjs](server/chat/responses.mjs) sends the FAQ, up to ten prior exchanges, a preference summary and the new message. GPT returns a proposed action, language, FAQ source IDs, message and an updated internal note. The server checks the format, allowed actions, source IDs, length and obvious unsupported claims before deciding what to send.
7. **Handoff** · The server rebuilds the current [guest details](server/chat/brief.mjs) from inbound messages including the one prompting the handoff. A separate snapshot stores topics, an excerpt, reason and next action at transfer. The drawer updates as the guest adds details. The ordered transcript stays available to the planner. The customer sees a short acknowledgement. If the model fails, the same handoff works without needing a second model call.
8. **Delivery** · The database saves the incoming text and outcome in one row. In this simulated channel, a saved reply is the sent message. The browser redraws the saved history. The opening welcome is a local prompt and does not count as a sent message.

## When to keep talking

- **Team size.** “Berapa ramai staf di studio?” asks about a business fact. The fictional studio has six core staff, recorded in [the FAQ](src/faq.json). A short team-size question uses that answer directly. “Yang bertugas hari ni?” needs a live roster, so a planner checks. “Nak cakap dengan staf” explicitly asks for a person. A count of staff should never overwrite the guest count in the sales notes.
- **Tentative timing.** A short deadline alone is not consent to book. For updates such as “Maybe in two weeks, anggaran kawen 12 Februari”, the [policy checks](server/chat/policy.mjs) narrow the actions the model can choose. The reply should help prioritise work. “Boleh semak slot 12 Februari?” requests a real availability check. It transfers to a person. When a lead explicitly asks for a planner or a quote, that request still matters.
- **Business facts.** GPT handles phrasing and conversational guidance. The server renders hours, reservation terms and fees from the approved entries when selected. A Sunday follow-up can use just the approved sentence on closure. The enquiry form does not reserve a date. A deposit amount or refund term has no approved answer. Sales must verify it.
- **Corrections.** The latest recognised guest count, location, timing and budget come from guest messages. Model suggestions are excluded. Supported city names, date phrases and amounts are limited. Verify details against history, especially ranges, tentative dates and unfamiliar place names.
- **Retries.** The original event ID returns the existing state. A changed payload on the same active ID is a conflict. After about a day of inactivity, hosted cleanup removes the text. It keeps fingerprints of event and thread IDs for seven more days. Late retries return HTTP 410 during that period. A new thread uses fresh IDs. This is bounded deduplication.

## 3. Design decisions

**Why use GPT?** A customer can say “that sounds nice, but what about rain?” The previous conversation gives “that” meaning. The bot can discuss a covered backup space and ask one relevant question. It should never promise that a venue is available.

**Is this RAG?** The approved knowledge base has eight entries. We include all eight directly in the prompt. There is no vector search step. If the catalogue grew, we could evaluate retrieval against this simpler approach.

**How do we limit handoffs?** Let GPT clarify a vague question once if the customer can resolve the ambiguity. Give creative suggestions as ideas. A specific unknown fact such as a refund policy needs a planner. Mentioning a date or budget alone should not transfer the chat.

**What could still go wrong?** Structured output controls the shape of a response. Checking source IDs cannot prove that every phrase follows from those sources. The server blocks some common mistakes, including invented monetary amounts and reservation confirmations. Test accuracy and handoff decisions separately. The server keeps a recognised customer budget separate from model-written copy. The preference note is generated, so staff should verify it against the transcript.

**What runs locally?** The backup uses TF-IDF word weighting and cosine similarity to find a labelled question. It uses fixed wording and may ask Ollama to classify a difficult phrase. The offline tests use that deterministic baseline. The OpenAI version uses a separate generation path.

## 4. Verification

**Current evidence.** [Model evaluation](evidence/gpt-evaluation.txt) ran locally with a real provider, synthetic messages, a fresh in-memory database and a 24-call limit. The workflow matched 8/8 FAQ labels, 20/20 mixed turns, 4/4 urgent planning turns and 7/7 staffing turns. The server made 19 model requests and used rules or thread state for the remaining turns. Fifteen replayed transfers reused the stored history. The earlier audit at 3b1572c matched 6/7 and 17/20 on the first two groups. Two mixed mismatches came from one pricing decision and its paused follow-up.

These are regression examples used during development. They are small and overlap. The evaluator checks selected facts and routing, not every claim or conversational nuance. Human review caught a repetitive Sunday reply. An early language check also missed the valid Malay expression “majlis kahwin”. The final checks include both. The tests in [reliability.test.mjs](tests/reliability.test.mjs) simulate wrong claims deliberately. They do not measure how often GPT invents one.

**Earlier evidence.** The [live GPT conversation](evidence/gpt-chat.txt) shows how the assistant recalled 80 guests, answered from the timing and hours FAQs, and kept a tentative budget in chat. A booking request triggered a single handoff. The test repeated the same event ID to check that retries do not send a second acknowledgement.

The [earlier classification-only test](evidence/openai-live.txt) used GPT-5.4 mini. The original GPT-5 mini request returned HTTP 404. The launcher now checks model access before serving the site. The Windows shutdown path releases the temporary port and lets Node close normally. The live test verified one API-routed paraphrase in a seven-message conversation. The studio rules handled the venue suggestions, booking and pause.

Run `npm run evaluate`. The numbers below measure the offline baseline only. They do not establish the performance of the Ollama or OpenAI integration. See [pipeline results](evidence/pipeline.txt) for the recorded run. The three sets are synthetic and were written for this project.

| Set | Expected topic or handoff reason | Answerable questions resolved | Wrong automated replies |
| --- | ---: | ---: | ---: |
| Development, used for tuning | 42/42 | 20/20 | 0 |
| Validation, also used for tuning | 28/28 | 13/13 | 0 |
| Regression sample, now reviewed | 26/30 | 12/16 | 0 |

On the regression sample, 12 of 12 automatic answers matched the expected approved wording and language. The bot transferred all 14 cases requiring sales. Four other questions also went to sales. That is 75% coverage of the 16 answerable questions. “Are you open till late?” contained unfamiliar words. This is a small synthetic sample and does not establish production accuracy.

The main risk is over-escalation. Too many unnecessary transfers recreate the original workload. A good next experiment is to collect anonymised, human-labelled paraphrases with permission and measure incorrect answers, missed transfers and staff workload on a fresh test set.

**AI assistance disclosure**
Codex assisted with the implementation, synthetic FAQ, examples, tests and documentation. The built-in image tool generated the fictional photography. Verification included TypeScript compilation, 51 unit tests, 11 browser and HTTP tests, three evaluation sets, a packaged-server smoke test and a rollback drill. The tests cover a lost network response after a successful handoff, concurrent retries, invalid events, server restart and safe display of customer text.

## 5. CI and delivery

**CI** means automatically checking changes before merging. **CD** here means deploying a passing build to an isolated test environment and then promoting it to the VPS. A **smoke test** is a short check that the deployed workflow actually works.

From the project folder use Node 24.11 or newer and installed Chrome. Run `npm ci` once after extracting the ZIP. Then run the pipeline.

```powershell
npm run pipeline
```

1. Build the TypeScript frontend, run server tests, evaluate messages and test the browser. A failed command stops deployment.
2. [tools/deploy.mjs](tools/deploy.mjs) copies only the runtime files into a versioned release. It starts an isolated Node server on port 4193 with temporary storage.
3. [tools/smoke.mjs](tools/smoke.mjs) requests the page, sends a real HTTP question, follows up with a booking request, replays both, checks silence and simulates AI failure. A second packaged check exercises the OpenAI adapter with a controlled response and a simulated exception. It does not need a provider key.
4. Only after success does the pipeline switch the active release file. The temporary server closes. Use `npm run preview:test` to reopen the active test release on port 4194. The two live previews share persistent storage separate from this test release.
5. Show [the local run](evidence/pipeline.txt). Point to the passing checks, release ID and smoke results. The saved ZIP excludes generated release directories. Run the pipeline twice to create two local releases if you want to rehearse rollback in a fresh copy.

**Production evidence**

[The first automatic deployment](https://github.com/nua1m/seri-co/actions/runs/50986134967) shows the checks, isolated test deployment and live VPS promotion. For the interview, open the latest successful run and compare its commit with the live revision. The [Malay conversation test](evidence/bahasa-live.txt) shows a guest-count correction, one budget recap, a booking-process question and a quote request. The test repeats the quote event to check that the customer sees a single handoff. It uses fictional data and a live model. Wording can vary.

**Pull request proof**
[PR #1](https://github.com/nua1m/seri-co/pull/1) starts with [failing regression tests](https://github.com/nua1m/seri-co/actions/runs/50994654360). Its [first green check](https://github.com/nua1m/seri-co/actions/runs/50995103233) still skipped deployment. See the final commit checks in the PR. Main requires a current PR and a passing GitHub Actions checks job, including for administrators. No second reviewer is required for this solo project.

**GitHub status**
[The workflow](.github/workflows/lead-workflow.yml) runs checks on pull requests and pushes to main. Pull requests stop after verification. A passing push to main deploys a packaged site into an isolated test environment, smoke-tests the lead workflow and retains the tested directory for 14 days. The production job downloads that exact directory. No build step or project scripts run with the production credentials.

The production environment allows only main. A restricted SSH command receives the bundle, checks the digest and verifies the commit is still the tip of main. The VPS starts the new version alongside the current one. It serves the new version only after the homepage and compiled script respond. The receiver checks the public revision, HTML and script. A failed activation restores the previous revision. GitHub independently checks the public revision again. See the [latest runs](https://github.com/nua1m/seri-co/actions) and compare the commit with the [live revision](https://seri.nuaim.my/__release). The OpenAI key stays on the server. No production credentials are available to pull request checks.

**Rollback**
Run `npm run rollback` in the local project after two successful releases. It starts the previous release, repeats smoke tests and then switches the active file. Restart the test preview to pick it up. [The drill](evidence/rollback.txt) returned to the earlier release and restored the newer one. A hosted runner has no previous local directory. For hosted rollback, revert the change through review and let main redeploy, or redeploy a retained known-good release through a reviewed process.

**What if the database changed?**
This test uses temporary storage. The drill verifies application rollback only. In a persistent environment, add new columns first, keep the old ones working, backfill data, then remove old columns only after the rollback window. If a destructive migration already ran, check compatibility and recover missing data from a verified backup into a separate database. Reconcile newer writes before switching traffic. Reverting code alone cannot restore lost rows.

## 6. Know the boundaries

Use synthetic messages only. The [sales studio](src/sales.ts) uses [authenticated requests](server/sales.mjs) and [transactional staff writes](server/chat/desk.mjs). Both visible windows poll every 1.5 seconds. They send the last known event ID, so unchanged views get a small response. Read requests use separate rate limits and no model calls. The single owner account is designed for a solo demo. The hosted version uses a persistent database, request limits and a daily model allowance. Only the isolated test deployment accepts simulated failures. Planner replies reach the website chat only. The demo reserves no date. The test-only failure switch throws a simulated classifier exception. A machine or database outage would require durable upstream retry.

For a live ad channel, verify the provider’s webhook signature, separate staff access from lead access, replace the demo switch with controlled fault testing, and store outgoing jobs in the same transaction as the decision. A worker can then retry delivery with provider-supported deduplication. Track delivery status, protect customer data and agree on retention and escalation times with the studio.
