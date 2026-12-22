# Seri & Co.

A fictional wedding and events studio in Kuala Lumpur. This English-language site is a standalone interview demo. All names, stories and business policies are examples. Use sample details only. The six-person core team is fictional. The demo has no live shift roster or event staffing calendar.

[Open the live demo](https://seri.nuaim.my/) · [Engineering walkthrough](WALKTHROUGH.md) · [CI results](https://github.com/nua1m/seri-co/actions)

## Verify the workflow

1. Open the [engineering walkthrough](WALKTHROUGH.md). Try “Are you open on Saturdays?” followed by “Great, can you book me for this Saturday?” In the studio, select **Needs reply** and open **Guest brief**. A follow-up stays with the human planner.
2. In a new thread, share a tentative date such as “Maybe in two weeks, anggaran kawen 12 Februari”. Ask “Boleh semak slot 12 Februari?” to request a real availability check.
3. See [PR checks](https://github.com/nua1m/seri-co/pull/1), [workflow smoke output](evidence/pipeline.txt) and [the synthetic GPT evaluation](evidence/gpt-evaluation.txt). On a new clone run `npm ci` and `npm run pipeline` with Node 24.11+ and Chrome installed.

### Optional model evaluation

Run `powershell.exe -NoProfile -File tools/seri-key.ps1 -Evaluate` with your saved Windows project key or `npm run evaluate:gpt` with OPENAI_API_KEY set in your environment. The Windows wrapper defaults to gpt-5.4-mini. For an equivalent comparison, specify the same SERI_OPENAI_MODEL on either platform. This spends API credits. SERI_EVAL_LIMIT limits requests per run (default 24, maximum 31). The evaluation keeps synthetic threads in memory and never posts to the hosted site. Review wording manually as well as the metrics. `npm run evaluate` measures a different offline classifier.

## Try a conversation

Ask “What does planning cost?” and follow up with “Full planning in KL next month for 800 guests”. The first answer explains the fee policy. The second supplies a brief to price, so a planner takes over. The studio has no published rate card. A custom number would require a quote.

Start a separate chat with “Nak nikah bulan Jun, 300 pax. Mak risau ruang gelap.” Correct the headcount and ask Seri to recap. Try a change of language. A new chat has a different conversation ID.

## Open the website

Use Node.js 24.11 or newer. The ZIP includes the built site, fonts and photographs, so you can present offline.

1. Extract the ZIP. For conversational chat on Windows, double-click **Start Seri OpenAI.cmd** and follow the setup below. The verified preview opens at http://127.0.0.1:4179/. Keep that terminal open.
2. **Start Seri.cmd** opens the connected GPT preview when available. Otherwise it starts or reopens the offline FAQ assistant. You can also run `npm start` and open http://127.0.0.1:4178/.
3. Refresh old tabs after connecting GPT. The default home page on 4178 switches to 4179 when the OpenAI preview is running. A switch starts a separate browser session. It never forwards a chat message or copies your old thread. For the backup only, open http://127.0.0.1:4178/offline while the local server is running.

The SQLite experimental warning on Node 24 is expected. If starting with source alone, run `npm ci` and `npm run build` first. Opening the HTML directly from disk skips the web server and will fail.

## Ask Seri

Click **Ask Seri** at the bottom right. Use the pencil to start another conversation. Enter sends and Shift+Enter adds a line. Pick Bahasa Melayu to switch the starter questions. Replies follow the message language. Closing the panel keeps your place in this tab.

## Sales studio

Sign in at [/sales](https://seri.nuaim.my/sales) on the same host as the guest. Use **Needs reply** to find an automatic handoff, or select **With Seri** and press **Take over**. The planner can reply directly. Messages appear in the guest's open chat. Start a new thread to talk to the assistant again. Use fictional details only.

The studio has a single owner password. A fresh clone starts locked. To set your own local password, run these commands in PowerShell from the project folder, then open http://127.0.0.1:4178/sales after starting the server.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$secret = Read-Host "New local password (12 to 128 characters)" -AsSecureString
try { [Net.NetworkCredential]::new('', $secret).Password | node tools/set-sales-password.mjs }
finally { $secret.Dispose() }
```

Keep the generated scrypt verifier in the server's private `.data/sales-auth.json` outside the release. Replacing the file invalidates existing sessions. The server stores hashed session IDs. Sessions expire after eight hours or on sign-out. The password for the in-memory browser tests has no effect on hosted or local production data.

The optional `npm run desk` command prints the five most recent local conversations. See [the walkthrough](WALKTHROUGH.md) and [pipeline log](evidence/pipeline.txt) for sample results and replay checks.

### Model setup

The OpenAI chat on port 4179 generates natural replies. The studio controls sales ownership. Exploration and tentative budgets stay in chat. An explicit booking, custom price, request for a person, unresolved factual question or model failure gets one short acknowledgement and a planner handoff. The backup on port 4178 uses a local classifier and fixed replies.

- The local backup uses your installed Ollama service on 127.0.0.1:11434 with the existing third-party Qwen 3.5 1.9B variant `dolphinlabs/qwen3.5-uncensored:latest`. The model files are not included. CPU inference avoids a GPU warm-up issue on this machine. Use `SERI_OLLAMA_MODEL` to specify a different installed model.
- To run the classifier alone, set `$env:SERI_PROVIDER='offline'` before starting the server.
- For OpenAI, use the setup below. Messages on 4179 use OpenAI. Local-only mode stays on 4178. For each ordinary reply the model receives the approved bilingual FAQ, current message, latest preference summary and up to ten recent exchanges. Common email addresses, phone numbers and key patterns are masked before transmission. That masking is incomplete. Do not enter personal information. Review data handling before using any external model for real leads.

### Optional OpenAI setup on Windows

OpenAI API access and usage are billed separately from the ChatGPT app. Create a project key in [the developer dashboard](https://platform.openai.com/api-keys) only if you want API usage. Do not put keys into the frontend, source code, Git, screenshots or a chat message.

1. In the [API billing dashboard](https://platform.openai.com/settings/organization/billing/credit-grants), confirm the organization received the grant. Choose a project in that same organization on the [API keys page](https://platform.openai.com/api-keys). It needs permission to write to Responses.
2. Double-click **Start Seri OpenAI.cmd**. Paste the key into the masked Windows prompt and press Enter. After verification, Windows encrypts the key for your user account in `%LOCALAPPDATA%\SeriCo\openai.dpapi`. The launcher reuses it and watches for server changes. The launcher makes a small real request to verify the model can generate a grounded studio-hours answer. It uses your API balance.
3. Once the terminal confirms the connection, open http://127.0.0.1:4179/. Keep the window open until you finish. Ctrl+C stops this instance. The offline chat has an “Offline FAQ assistant” label.
4. Start a fresh conversation. The two previews share the SQLite database, so an existing conversation already with a planner stays with the planner. Try “I’m planning to get married next year, can you help me?” and then “Not yet”. Then try a budget or guest count and ask Seri to recall your plans. GPT writes ordinary replies. Clear handoffs and paused messages bypass generation.

The server uses the Responses API with structured output and store disabled. The launcher checks the project model list and verifies a compatible choice with a synthetic question. A restricted key may skip listing. A missing model can trigger a retry with another supported model. Other failures, including quota errors, stop the check. See the [live GPT conversation](evidence/gpt-chat.txt) for an example with guest recall and a booking handoff. The test suite uses a mock for the OpenAI response. It never spends credits. The [OpenAI quickstart](https://developers.openai.com/api/docs/quickstart) covers initial configuration.

### Live verification

With the OpenAI launcher still running, use `node tools/check-chat.mjs` from the project folder. It creates a synthetic chat on port 4179. It sends an opening enquiry and asks for ideas, picks a garden wedding, asks about a timeline, checks a paraphrased hours question, requests a booking, replays it and verifies that sales ownership pauses replies. It checks the provider recorded for that event in SQLite so a response from the local classifier cannot be mistaken for an OpenAI result. This test makes around five real generation calls against the API balance. Run `node tools/check-chat.mjs --local` for the Ollama preview on port 4178.

The launcher writes the setup stage, selected model, screened error code, HTTP status and timestamp to .data/openai-status.json. This is the last startup result. Closing the terminal stops the preview. To replace the saved key, run `powershell.exe -NoProfile -File tools/seri-key.ps1 -Replace -SaveOnly`. To delete it, use `-Forget` instead. Stop any running preview too. Other processes running as your Windows user can also use this key. Each PC needs its own setup. The hosted demo uses a separate server-side secret file.

The optional `node tools/test-planner.mjs` script exercises multi-turn conversations, language switching, corrections, fee boundaries, handoff ownership and retries. It uses real OpenAI credits on the running local preview. Choose a subset with `node tools/test-planner.mjs estimate bukanQuote`. It checks observable behaviour and prints the responses for human review. The normal CI job uses synthetic data and mocked responses.

## Code map

| File | Purpose |
| --- | --- |
| index.html | Page layout, services, frequently asked questions and accessible dialogs |
| src/studio.json | Shared event types, stories, design inspiration and image descriptions |
| src/main.ts | Starts navigation, enquiries and portfolio interactions |
| src/dom.ts | Dialogs, navigation and 3D tilt with reduced-motion support |
| src/portfolio.ts | Carousel, swipe gestures, filters, project details and floating petals |
| src/enquiry.ts | Two-step form, live invitation and retry handling |
| src/pickers.ts | Dropdown menus, touch and keyboard controls, native fallback for older browsers |
| src/calendar.ts | Date selection, month and year navigation, day labels and date limits |
| src/styles/ | Tailwind CSS 4 and custom responsive styles |
| server/index.mjs | Node HTTP server, built files and POST /api/enquiries |
| server/enquiries.mjs | Input validation and parameterised SQLite statements |
| src/chat.ts | Customer chat, transcript and retries |
| src/faq.json | Eight bilingual answers shared by the website and bot |
| server/chat/channel.mjs | Ownership, duplicate handling and transaction log |
| server/chat/route.mjs | Sales rules, confidence checks and fallback |
| server/chat/language.mjs | Provider selection and Ollama backup |
| server/chat/conversation.mjs | Conversation history, approved sources, decisions and safety checks |
| server/chat/planner.txt | Planner tone and conversational guidance |
| server/chat/planner.mjs | Customer budget recall and punctuation |
| server/chat/pricing.mjs | Links an event brief to an earlier pricing question |
| server/public-demo.mjs | Per-address request limits and daily generation cap |
| server/chat/responses.mjs | Server-side OpenAI request with structured JSON output |
| server/chat/model.mjs | Local nearest-neighbour classifier |

## Local development

Run `npm ci` once. Run `npm run build` to type-check TypeScript and create dist. Restart the Node server after rebuilding because it caches the site in memory.

For live editing, stop the built preview first. In PowerShell, set `$env:SERI_DEV='1'` then run `npm start`. In another terminal run `npm run dev` and visit http://127.0.0.1:5173/. Restart both processes when changing the shared event data. The development server is for local editing only.

- `npm test` runs the validation and storage tests.
- `npm run test:ui` runs the browser and HTTP tests against dist. Locally this uses installed Chrome. In CI install Chromium with `npx playwright install --with-deps chromium` first.
- `node tools/review.mjs` captures desktop, tablet and phone previews in ../tmp/review. Both browser tools use a temporary in-memory database.

## Production deployment

Use a feature branch and open a pull request. The repository requires an up-to-date branch with passing checks before merge, including for the owner. A merge into `main` runs the [GitHub Actions workflow](.github/workflows/lead-workflow.yml). The production job requires both verification and a successful test deployment. It publishes the same tested build over a pinned SSH connection. Pull requests have no production job. Compare the SHA in [Actions](https://github.com/nua1m/seri-co/actions) with [the live version](https://seri.nuaim.my/__release).

The fixed [receiver](deploy/receive.py) accepts only a bounded release archive. It checks the latest main commit and requests activation. The [supervisor](deploy/serve.mjs) verifies the candidate, switches traffic and lets outstanding requests finish. The receiver restores the previous revision if its public checks fail. A later regression can be reverted through main. The application database lives outside the release directories. Use backward-compatible schema changes because reverting the application leaves data intact.

The receiver and supervisor are installed separately by an operator. Updating these infrastructure files requires a separate review and installation. The production workflow can only replace the application. See [the walkthrough](WALKTHROUGH.md) for the demo and rollback exercise.

## Data and limits

The default server listens on this computer only. The normal demo retains sample submissions in .data/studio.sqlite3 until you remove the file after stopping the server. It is outside the public directory and excluded from the ZIP. The database is not encrypted. Anyone with access to the file can read it. There is no public endpoint for listing enquiries.

The API checks host, origin, media type, body size, field values and dates in Malaysia. It accepts up to 30 JSON attempts per minute across the local instance. An unchanged retry reuses the same request ID. The short enquiry reference is for display only. No external messaging, email or booking service is connected.

Chat events persist separately in .data/chat.sqlite3 with up to 100 incoming messages per conversation. The current thread ID and a pending retry live in session storage in this tab. Use synthetic data only. The local sales report is separate from the chat. The thread ID is a lookup key, not staff authentication. Starting a new lead retains the old records in SQLite.

The public demo runs in a separate container on a private Docker network. It requires production mode, the OpenAI provider, an exact HTTPS origin in `SERI_PUBLIC_ORIGIN`, a key mounted at `/run/secrets/openai_key`, and writable `.data` storage. Its proxy overwrites `X-Seri-IP` with the visitor address. Never expose the Node port directly. It limits each address to 18 submissions a minute and allows 150 model requests across the demo per UTC day. A cleanup job removes inactive conversations and old enquiries after roughly a day. Hashed event and thread IDs block late retries for another seven days. The planner sees handoffs inside the open sales studio. There are no external notifications or real bookings.

For a real launch, replace the sample business information, confirm content rights and privacy requirements, deploy behind HTTPS, configure trusted origins, protect staff access, and add appropriate per-client rate limits, data retention, monitoring and backups.

## Photography and fonts

The six WebP images in public/images were created with the built-in OpenAI image generation tool. See [hero prompts](design/photography.md) and [detail prompts](design/photography-details.md). DM Sans and Cormorant Garamond are served locally. Their licences are in design/.
