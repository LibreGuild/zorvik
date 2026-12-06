// The in-app docs: what Zorvik can do, one topic per feature. Text in `[...]` is a
// keyboard shortcut ("mod" is ⌘ on macOS, Ctrl elsewhere); `code` spans are monospace.

export interface DocTopic {
  id: string;
  /** Short group label shown above the title. */
  group: string;
  title: string;
  /** One line: why it matters. */
  tagline: string;
  /** Illustration (assets/docs/<image>.webp). */
  image: string;
  intro: string;
  features: string[];
  tryIt: string[];
  tip?: string;
}

export const QUICK_START = [
  "Create a workspace, or open a folder you already have. It's a folder of YAML files you can commit to Git.",
  "Press [mod+N] for a new request, paste a URL, and press [mod+Enter] to send it.",
  "Press [mod+S] to save it into your collection, and [mod+E] to add environments such as Local or Staging.",
];

export const SHORTCUTS: [string, string][] = [
  ["mod+N", "New request"],
  ["mod+Enter", "Send / connect / start"],
  ["mod+S", "Save"],
  ["mod+W", "Close tab"],
  ["mod+K", "Find anything"],
  ["mod+E", "Environments"],
  ["mod+J", "Console"],
  ["mod+L", "Jump to the URL"],
  ["mod+,", "Settings"],
  ["Ctrl+Tab", "Next tab"],
  ["mod++", "Zoom in"],
  ["mod+-", "Zoom out"],
  ["mod+0", "Reset zoom"],
];

export const TOPICS: DocTopic[] = [
  {
    id: "academy",
    group: "Learn",
    title: "Training Bootcamp",
    tagline: "Learn networks and APIs hands-on, from zero to load testing.",
    image: "docs-academy",
    intro:
      "A course built into Zorvik. Each lesson is a short reading with diagrams, a lab you do in the real workbench against practice servers on your own computer, and a quick check. The Lab Guide ticks steps off the moment you get them right.",
    features: [
      "17 units: networks, DNS, HTTP, sending data, auth and JWT, TLS, environments, testing, GraphQL and gRPC, WebSocket and SSE, TCP and UDP, mocking, load testing, automation, MCP for AI agents, and a capstone",
      "Labs start their own servers and fill in a Lab environment; nothing leaves your machine",
      "Hints from a nudge to the exact clicks, and Do it for me when you're stuck",
      "XP, levels, ranks, streaks and badges; finish the capstone for the Zorvik Bootcamp Graduate certificate",
      "The Training Bootcamp workspace is always there and can't be deleted; Reset it from the Academy menu (progress stays)",
    ],
    tryIt: ["Choose Training Bootcamp at the top of the workspace menu (or on the welcome screen), then Start the Bootcamp.", "Stuck in a lab? Open a hint in the Lab Guide on the right."],
    tip: "Already know a topic? Take the unit's Test out quiz to earn its badge right away.",
  },
  {
    id: "requests",
    group: "Build & send",
    title: "HTTP requests",
    tagline: "Craft any call and see exactly what happened on the wire.",
    image: "docs-requests",
    intro:
      "Every request shows its status, time and size. It also shows how that time was spent, which certificate answered, where redirects went, and the headers that actually left your machine.",
    features: [
      "Any method (custom ones too), a params table kept in sync with the URL, and `:path` variables",
      "Bodies: JSON, text, XML, form, multipart with files, or a binary file",
      "HTTP/1.1, HTTP/2 and HTTP/3, per-request timeouts, redirects and TLS checks",
      "Pretty JSON, raw, HTML and image previews, and a hex view",
      "Filter a response with JSONPath, jq or XPath (the funnel icon above the body)",
      "Save as example: keep responses in the request (JSON indented), with editable status, headers and body, as documentation and for mocks",
      "Docs in Markdown for requests, folders, the workspace, servers and load tests, shown as formatted text, with Mermaid diagrams in ```mermaid blocks",
      "A timing waterfall: DNS → connect → TLS → first byte → download",
      "The console ([mod+J]): every request Zorvik sends, with the headers and body that went out and came back and why a failed one failed, and what scripts log, in order",
      "Save a response to a file, or copy any request as cURL or code in 16 languages (JavaScript, Python, Go, Java, C#, …)",
      "Query parameters keep their descriptions; hover the ⓘ next to a name",
    ],
    tryIt: [
      "Press [mod+N], paste a URL, then [mod+Enter].",
      "Press [mod+J] and click the request's line in the console to see what was sent and what came back.",
      "Open Timing and Info on the response to see where the time went.",
      "Click the funnel above a JSON body and type `$..id` to see every id.",
      "Open a request's Docs tab, write a `# Heading` and a `- list`, then click Preview.",
    ],
    tip: "Hover any `{{variable}}`, in the URL, a body, headers or a script, to see its value and where it comes from. Undefined ones turn red before you send.",
  },
  {
    id: "mcp",
    group: "Build & send",
    title: "MCP: test AI tools",
    tagline: "See what AI agents see: call, test and mock MCP servers.",
    image: "docs-mcp",
    intro:
      "AI apps and agents reach tools through the Model Context Protocol. A model picks tools by their descriptions and schemas and acts on the answers, often with nobody watching. An MCP call connects to a server (a URL, or a program Zorvik starts), lists its tools, resources and prompts, and makes the call with your arguments, so you can test what an agent relies on.",
    features: [
      "Streamable HTTP, the older HTTP+SSE transport, and stdio programs such as `npx -y @modelcontextprotocol/server-everything`",
      "Connect, then pick a tool, resource or prompt in the Server tab: its arguments start from the input schema",
      "Results as an AI app gets them: text, images, structured content, failed calls (isError) and JSON-RPC errors",
      "Every JSON-RPC message in the Messages tab, with a program's own log",
      "Tests on the answer (`pm.response.json()`), collection runs and `zorvik run` in CI",
      "MCP servers of your own (Servers → + → MCP server) for AI apps and MCP clients, over HTTP or `zorvik serve … --stdio`",
      "A workspace starts a program only after you allowed that exact command, folder and environment",
    ],
    tryIt: [
      "Click + in the tab bar, choose MCP call (AI tools), paste an MCP server's URL and press Connect in the result pane.",
      "Servers → + → MCP server → Start, then connect to its address from an MCP call.",
    ],
    tip: "Tool errors should come back as a result with isError and words the model can act on. Test for that: `pm.expect(pm.response.json().isError).to.eql(true)`.",
  },
  {
    id: "graphql",
    group: "Build & send",
    title: "GraphQL",
    tagline: "Queries that know your schema.",
    image: "docs-graphql",
    intro:
      "Point a GraphQL request at an endpoint and Zorvik fetches its schema by itself, with the same auth and headers the request uses. From then on the editor completes fields, checks your query and explains types.",
    features: [
      "Autocomplete and inline errors from the live schema",
      "Variables as JSON, and an operation picker when a document has several",
      "A schema explorer to browse types, fields and deprecations",
      "Prettify with one click; auth, headers and environments work as for HTTP",
      "Subscriptions stream their results live, over WebSocket (graphql-transport-ws or the legacy protocol) or SSE",
    ],
    tryIt: [
      "In the collection, choose New → GraphQL request.",
      "Type `{` in the query and let autocomplete suggest the fields.",
      "Write a `subscription`: Send turns into Subscribe, and results arrive in the log.",
    ],
  },
  {
    id: "grpc",
    group: "Build & send",
    title: "gRPC",
    tagline: "Call services by reflection or `.proto` files: unary and streaming.",
    image: "docs-grpc",
    intro:
      "Use `grpc://` or `grpcs://` and pick a method. Services come from server reflection, or from your `.proto` files and their imports. Messages are plain JSON with a template to start from.",
    features: [
      "Unary, server, client and bidirectional streaming calls",
      "Saved messages and On connect steps for streams: send messages, wait for an answer (`$.status == READY`), keep sending one, then end the stream",
      "Stream a file (in real time for WAV audio) or the microphone into a client or bidirectional stream, each chunk in a field such as `audioContent`: live speech-to-text with Google's Speech API and others",
      "Collection runs, `zorvik run` and AI agents make calls to their end: each wait is a test, scripts see `pm.response.json()` (a stream's messages as an array)",
      "Metadata, headers and trailers, and statuses with their details",
      "TLS, custom certificates and OAuth 2.0, the same as HTTP requests",
    ],
    tryIt: ["Choose New → gRPC request, enter `grpc://host:port`, and pick a method from the list."],
  },
  {
    id: "realtime",
    group: "Build & send",
    title: "WebSocket, Socket.IO, SSE, TCP, UDP & MQTT",
    tagline: "Talk to live connections and watch every message.",
    image: "docs-realtime",
    intro:
      "Connection requests keep a live log of everything sent and received, so you can follow a conversation and filter it. DNS queries are a request type too.",
    features: [
      "WebSocket: text, JSON or binary (hex) messages, sent once, every few seconds, or as a ping; close with a code; subprotocols",
      "Saved messages, and On connect steps that log in, wait for the answer (`$.type == welcome`) and keep a heartbeat going",
      "Filter the log by text or a JSON condition, see reply times and the gaps between messages, and export it",
      "Open a message to see it as pretty JSON, with JSON sent inside strings (Socket.IO arguments) expanded, or raw; open an error to read all of it",
      "Scripts: a Before connecting script (set variables, change the URL or headers), and On message scripts that run on the messages that match, test them, keep values and reply with `pm.connection.send` or `.emit`",
      "Stream a file (paced: N bytes every M ms, a range, looped) or the microphone (PCM, G.711, Opus or AAC) as binary messages",
      "Socket.IO 3 and 4: namespaces, events with acknowledgements, binary, WebSocket or long-polling",
      "Socket.IO saved emits and On connect steps (wait for an event, keep emitting), answers to the server's acknowledgements, and event chips that show one event or hide noisy ones",
      "Server-Sent Events: every event as it arrives",
      "Raw TCP (plain or TLS) and UDP, with message framing, sent once or every few seconds",
      "MQTT: subscriptions, QoS and retained messages, and topic chips to follow one topic",
      "DNS: any record type over UDP, TCP, TLS or HTTPS",
    ],
    tryIt: ["Choose New → WebSocket, enter a `ws://` or `wss://` URL, and press [mod+Enter] to connect."],
  },
  {
    id: "variables",
    group: "Organize",
    title: "Environments, variables & secrets",
    tagline: "One request, many environments, without leaking secrets into Git.",
    image: "docs-variables",
    intro:
      "Write `{{baseUrl}}/users/{{id}}` once and switch between Local, Staging and Production in the title bar. Secret values stay on this computer and never go into your workspace files.",
    features: [
      "Environments have their own section in the left rail ([mod+E]); each one opens in a tab, next to the workspace's variables and globals",
      "The check mark before an environment makes it the active one; the picker in the title bar switches too",
      "170 dynamic values, all of Postman's and more: `{{$uuid}}`, `{{$randomFullName}}`, `{{$randomInt(1, 100)}}`, `{{$isoDate(+3d)}}`, valid test card numbers and IBANs",
      "Secret variables: stored locally, shown as ••••••",
      "Values set by scripts are kept on this computer, never written to your files, and shown under Set by scripts",
    ],
    tryIt: ["Press [mod+E], choose + for a new environment, add `baseUrl`, press [mod+S], and choose Set active.", "Type `{{$` in a body to browse the dynamic values, with an example of each."],
    tip: "An undefined host stops the send with a clear message instead of a confusing network error.",
  },
  {
    id: "auth",
    group: "Organize",
    title: "Auth",
    tagline: "Set it once on a folder; every request inside inherits it.",
    image: "docs-auth",
    intro:
      "Auth and headers flow down from the collection to its folders and requests, and any level can override them. OAuth 2.0 tokens are fetched, cached and refreshed for you; signed auth is signed fresh for every send.",
    features: [
      "Basic, Bearer and API key (header or query)",
      "OAuth 2.0: client credentials, password, authorization code with PKCE, and implicit",
      "Signed for every send: AWS Signature v4, OAuth 1.0, JWT (HS, RS, PS, ES), Hawk, Akamai EdgeGrid, Atlassian ASAP",
      "Challenge auth: Digest (MD5, SHA-256) and NTLM for Windows servers",
      "Custom CA certificates, client certificates (mTLS) and proxies in Settings",
    ],
    tryIt: ["Right-click a folder → Folder settings… → Auth, and leave its requests on Inherit."],
  },
  {
    id: "scripts",
    group: "Test",
    title: "Scripts & tests",
    tagline: "Postman-compatible JavaScript before and after every request.",
    image: "docs-scripts",
    intro:
      "Pre-request scripts can prepare a request; post-response scripts check what came back. Scripts run on the collection, its folders and each request, outermost first, in a sandbox with time and memory limits.",
    features: [
      "The `pm` API: `pm.environment`, `pm.variables`, `pm.request`, `pm.response` and more",
      "`pm.test` with `pm.expect` assertions, and `pm.response.to.have.jsonSchema`; results show in the Tests tab",
      "`pm.sendRequest` (callback or `await`) to log in or set up data first; `pm.cookies` and the cookie jar; timers",
      "`pm.visualizer.set(template, data)` turns a response into a table in the Visualize tab",
      "Postman's libraries built in, no download: `require('lodash')`, crypto-js (`CryptoJS`), moment, ajv, uuid, chai, tv4, csv-parse, xml2js, cheerio, handlebars, assert, and SugarJS methods such as `responseBody.has(…)`",
      "The older `postman.*` and `tests[…]` API too, so collections written years ago still run",
      "Console output next to the response, and in the app's console ([mod+J]) in order with the requests sent",
      "WebSocket and Socket.IO: Before connecting and On message scripts with `pm.message` (`text()`, `json()`, `args`, `event`) and `pm.connection.send(data)` / `.emit(event, …args)`",
      "Postman collections (v1, v2.0 and v2.1) keep their scripts when imported",
    ],
    tip: "A typo in a `pm.expect` chain (`to.be.ture`) fails the test with “Invalid Chai property”, as in Postman.",
    tryIt: ["In a request's Scripts tab, add: `pm.test('ok', () => pm.response.to.have.status(200));`"],
  },
  {
    id: "runner",
    group: "Test",
    title: "Collection runner",
    tagline: "Run a whole folder end to end, with data files and reports.",
    image: "docs-runner",
    intro:
      "Run a folder, or the whole collection, in order with all its scripts and tests. Feed it a CSV or JSON file and it runs once per row.",
    features: [
      "Choose and reorder requests, set iterations and a delay",
      "Data files: each column becomes a `{{variable}}`",
      "Repeat until: send a request again until a condition holds, e.g. `pm.response.json().status === \"done\"`, to wait for a job",
      "Event streams (SSE) run too: they stop at a named event, a number of events or a time limit, and tests see `pm.response.events`",
      "WebSocket and Socket.IO requests run their On connect steps: each wait is a test, and their On message scripts' tests count",
      "gRPC calls run too, streams with their On connect steps",
      "Open a result to see its tests and console, the request it sent (headers, body) and the response it got",
      "Stop at the first failure, and watch the results arrive live; skipped requests say why",
      "Export JSON or JUnit XML for your CI",
    ],
    tryIt: [
      "Right-click a folder → Run…, then press [mod+Enter].",
      "To poll, open a request's Settings → Repeat until, and give a condition and a time limit.",
    ],
  },
  {
    id: "scenarios",
    group: "Test",
    title: "Scenarios",
    tagline: "Chain saved requests into a flow: pass values on, check, branch and loop.",
    image: "docs-runner",
    intro:
      "A scenario runs saved requests one after the other as steps, the way you test by hand: create something, read it back, check it is there. A step saves values from its response as outputs, and later steps use them as `{{name}}`. No scripts needed, and scripts still work.",
    features: [
      "Steps send saved requests; the same request can be a step as often as you like, each time with its own inputs",
      "Outputs save a value of the response by JSON path, header, cookie, regex, status or body; pick one from the last response with a click",
      "Changes let a step send its request with another body, URL, method or headers; the saved request stays as it is",
      "Inputs give a step its own values, joined from earlier ones (`{{userId}}-{{cartId}}`) or worked out with JavaScript (`= Number(total) + 1`)",
      "Checks on status, headers, body and JSON values: each is a test in the results",
      "If / else if / else, For each over a list, Repeat (a number of times or until a condition holds), and steps that run at the same time",
      "Set values, Wait, Stop, Script, Ask for a value (a one-time code) and Run scenario (a shared login)",
      "Run to here and Run only this step, to build a scenario one step at a time",
      "A scenario's values are its own: the environment and collection variables are read, never changed. See and clear what the last run left under Variables",
      "A data file runs it once per row; steps under Always at the end clean up whatever happened",
      "Folders, and folders in folders, to keep scenarios organized: drag scenarios in and out, or use Move to…",
      "Run all on a folder runs every scenario in it, one after the other, as one report",
      "Docs for each scenario; the same file runs with `zorvik run --scenario` (a folder with `--scenario-folder`) and from AI agents",
    ],
    tryIt: [
      "Right-click a folder → New scenario…, then press [mod+Enter].",
      "Hover a step and press Run to here. Open the step, choose Pick from the response, and use the new value in the next step as `{{name}}`.",
    ],
    tip: "Start a value with `=` to work it out with JavaScript: variables are there by name, and all of them in `vars`.",
  },
  {
    id: "load",
    group: "Test",
    title: "Load testing",
    tagline: "Find the breaking point before your users do.",
    image: "docs-load",
    intro:
      "Turn saved requests into a load test, watch it live, and get honest numbers. The arrival-rate model measures from the scheduled start, so a slow server can't hide its queueing.",
    features: [
      "Virtual users or arrival rate, with ramp, hold and spike stages",
      "Weighted targets, a fixed or random think time, a warm-up left out of the numbers, and keep-alive options",
      "Live throughput, latency percentiles, errors, status codes and the generator's CPU",
      "Thresholds such as p95 < 300 ms that pass or fail the run, and can stop it early when they keep failing",
      "A data file gives each virtual user its own row, so the test doesn't hit the same id every time",
      "Captures save a value from a response, e.g. `$.id` of a new order, for that user's next requests",
      "Timing: time to first byte, transfer and connect, plus the server's own time when it sends a Server-Timing header",
      "Run history with HTML, JSON and CSV reports, status codes per request, and Compare to see how a run differs from an earlier one",
    ],
    tryIt: [
      "Right-click a request → Load test…, pick a shape, and press [mod+Enter].",
      "After a second run, open Compare in the results and pick the earlier run.",
      "On the error-rate threshold, click Stop early: a run against a broken server stops after 10 s instead of running to the end.",
    ],
    tip: "Hosts outside this computer and your network need your confirmation first. Only load test systems you're allowed to.",
  },
  {
    id: "servers",
    group: "Simulate",
    title: "Mock servers & servers",
    tagline: "Stand in for backends that don't exist yet.",
    image: "docs-servers",
    intro:
      "Start a mock API in seconds from a folder, an OpenAPI file or a response. You can also run MCP servers for AI apps, WebSocket, Socket.IO, SSE, TCP, UDP and DNS servers, or a relay to watch the traffic between two sides.",
    features: [
      "Mock routes with templates, delays, faults, CORS, and a fallback or forward to the real backend",
      "Answer sequences (503, 503, then 200) to test retries, JSON body conditions and `{{request.json.id}}`, and Save as route to record a real backend's answers",
      "A TCP relay with faults: delay, bandwidth limit and dropped connections",
      "Live traffic for every server, and replies to one client or all of them",
      "WebSocket servers answer by rules (JSON conditions, `{{message.id}}` in replies, closing with a code) and send scheduled messages such as a price ticker",
      "Socket.IO servers that socket.io-client apps connect to: echo, rules with acknowledgements and broadcasts, and events on a timer",
      "MCP servers with tools, resources and prompts that AI apps and MCP clients use, over HTTP or stdio",
      "Servers keep running in the background; the title bar shows what's running",
      "Saved in the workspace, so your team gets the same mocks",
      "A port that's taken says which program holds it",
    ],
    tryIt: ["Right-click a folder → Mock this folder…, then start it from the Servers rail."],
    tip: "Mock bodies can echo the request: `{{request.params.id}}`, `{{request.query.q}}`, `{{request.headers.name}}`, `{{request.body}}` and one value of a JSON body, `{{request.json.user.id}}`.",
  },
  {
    id: "tools",
    group: "Inspect",
    title: "Tools",
    tagline: "A pocket toolkit for when something's off.",
    image: "docs-tools",
    intro: "Answer quick questions about a host, a certificate or a payload without leaving the app. Each tool opens in its own tab.",
    features: [
      "TLS inspector: certificate chain, expiry, protocols and ciphers",
      "DNS lookup with any resolver; port check; ping over ICMP or TCP",
      "Your network interfaces, so other devices can reach your servers",
      "Encoders: Base64, URL, hex, JWT, hashes and timestamps",
      "HTTP/3 check",
      "Certificate decoder: PEM chains, CSRs and keys, chain order, which certificate a key belongs to",
      "JSON compare: added, removed and changed paths between two documents or recent responses",
      "Filter playground: JSONPath, jq and XPath as you type",
      "Regex tester: matches and groups with the syntax reply rules and captures use",
    ],
    tryIt: [
      "Open the Tools rail and pick TLS inspector; enter a host such as `example.com`.",
      "Open JSON compare and click From history on each side to compare two responses.",
    ],
  },
  {
    id: "import",
    group: "Organize",
    title: "Import & export",
    tagline: "Bring your collections; take your requests anywhere.",
    image: "docs-import",
    intro:
      "Move from other tools in a minute, or start from the API catalog. Scripts and variables come along, and nothing leaves your machine.",
    features: [
      "API catalog: OpenAI, Anthropic, Gemini, Stripe, GitHub, Slack, Google, AWS and many more in one step, with sign-in set up and an environment ready for your key",
      "Postman collections and environments",
      "OpenAPI 3 and Swagger 2, from a file, by drag and drop, or from a URL, with realistic example bodies; Google Discovery documents and AWS service models too",
      "OpenAPI path parameters become variables: `{session_id}` turns into `{{sessionId}}` in the new environment",
      "Responses to imported requests are checked against the spec: a test named “Matches the API spec” fails when a field or type drifts",
      "Update from API spec: a new version adds and updates operations and keeps your edits; removed ones stay, crossed out",
      "cURL commands (bash, cmd and PowerShell) by pasting",
      "Copy any request as cURL, HTTPie, Wget or code: JavaScript, Python, Go, Java, Kotlin, Swift, C#, PHP, Ruby, Rust, Dart, C, PowerShell",
    ],
    tryIt: [
      "Open the collection menu → Import…, then drop a file, paste a cURL command, or enter a URL.",
      "On the Import window's API catalog tab, search for “anthropic” and choose Import.",
      "After the API changes, right-click the imported folder → Update from API spec… and preview the changes.",
    ],
    tip: "The imported document is kept in `specs/` in your workspace. Switch the checks off in Folder settings → API spec.",
  },
  {
    id: "workspace",
    group: "Organize",
    title: "Workspaces, Git & history",
    tagline: "Your collection is a folder of YAML: review it, diff it, share it.",
    image: "docs-workspace",
    intro:
      "Requests, environments, scenarios, load tests and servers are small readable YAML files. Commit them, review them in pull requests, and pull your teammates' changes; the app reloads as files change.",
    features: [
      "`requests/`, `environments/`, `scenarios/`, `loadtests/` and `servers/` folders",
      "Secret values stay out of the files",
      "Searchable history of every send, and a cookie jar per workspace",
      "Tabs come back as you left them",
      "No account and no cloud: the only connection Zorvik makes by itself is the update check to GitHub, and it sends nothing about you",
    ],
    tryIt: ["Press [mod+K] to find any request, scenario, server, load test or tool.", "Choose automatic updates, notify only or off in Settings → Updates."],
  },
  {
    id: "cli",
    group: "Automate",
    title: "Command line & CI",
    tagline: "The same engine in your terminal and your pipelines.",
    image: "docs-cli",
    intro:
      "`zorvik` is installed with the app. Run your collection's tests in CI, gate a deployment on load-test thresholds, or start a mock server for integration tests.",
    features: [
      "`zorvik run <workspace>`: environments, folders, data files, JUnit and JSON reports (`--allow-programs` for MCP calls that start a program)",
      "`zorvik run <workspace> --scenario <name>`: a saved scenario's steps, with `--var` for the values it asks for",
      "`zorvik load <workspace> <test>`: exits with 1 when a threshold fails; `--csv-seconds` and `--csv-requests` save CSV files",
      "`zorvik serve <workspace> <server>`: runs a saved mock or server; `--stdio` serves an MCP server to an AI app that starts it",
      "`zorvik mcp`: the connection for AI agents",
    ],
    tryIt: [
      "In a terminal: `zorvik run ./my-api --env Staging --junit report.xml`",
      "On a CI machine without the app, download `zorvik-cli-…` from the latest release: just the command.",
    ],
    tip: "On macOS, Settings → AI agents → Add zorvik to PATH makes the command available everywhere.",
  },
  {
    id: "agents",
    group: "Automate",
    title: "AI agents",
    tagline: "Let Claude Code, Codex or Gemini drive Zorvik while you watch.",
    image: "docs-agents",
    intro:
      "Connect your coding agent once, then ask it to map the APIs in your code to a collection, send requests, run tests or start a load test. Every action shows up live in the app, and risky ones wait for your OK.",
    features: [
      "One command to connect (Settings → AI agents shows it for your agent)",
      "Agents can build and run mock servers (MCP servers too), call MCP servers, read their traffic, read streams, variables, history and the console, and export code",
      "Agents can build and run scenarios: steps, the values passed between them, checks and flow; the scenario's tab shows the run live",
      "Agents can open WebSocket, Socket.IO, TCP, UDP and MQTT connections, send messages and wait for replies; you see the conversation live in a tab",
      "Deletes, load tests, servers, programs and requests to outside hosts ask you first",
      "The AI agents panel lists every action; follow mode opens what the agent touches",
      "Secret values are masked in everything the agent sees",
    ],
    tryIt: ["Ask your agent: “Map the APIs in this repo to Zorvik and run them.”"],
    tip: "In Claude Code, `/mcp__zorvik__map_apis` starts a guided mapping of your codebase.",
  },
];
