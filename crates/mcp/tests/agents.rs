//! An agent end to end: MCP over the bridge (in memory) → the app listener →
//! the tools, with the user's answers given like the UI gives them.

use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, DuplexStream, Lines, ReadHalf, WriteHalf};
use tokio::sync::mpsc;
use zorvik_api::agents::{AgentEvent, ConfirmKind};
use zorvik_api::{Api, EventSink, StreamEvent};
use zorvik_mcp::bridge::{BridgeOptions, serve};
use zorvik_testkit::TestServer;

/// Forwards the app's questions to the test.
struct Questions(mpsc::UnboundedSender<(String, ConfirmKind, Vec<String>)>);

impl EventSink for Questions {
    fn emit(&self, event: StreamEvent) {
        if let StreamEvent::Agent { event: AgentEvent::Confirm { request } } = event {
            let _ = self.0.send((request.id, request.kind, request.items));
        }
    }
}

/// What the user was asked: the kind and the items listed.
type Asked = Arc<Mutex<Vec<(ConfirmKind, Vec<String>)>>>;
type Incoming = mpsc::UnboundedReceiver<(String, ConfirmKind, Vec<String>)>;

/// The user: allows everything except the kinds in `deny`, and remembers what was asked.
fn user(api: Api, mut rx: Incoming, deny: Arc<Mutex<HashSet<String>>>) -> Asked {
    let asked: Asked = Default::default();
    let log = asked.clone();
    tokio::spawn(async move {
        while let Some((id, kind, items)) = rx.recv().await {
            let name = serde_json::to_value(kind).unwrap().as_str().unwrap().to_string();
            let allow = !deny.lock().unwrap().contains(&name);
            log.lock().unwrap().push((kind, items));
            api.call("agent.answer", json!({ "id": id, "allow": allow })).await.unwrap();
        }
    });
    asked
}

struct Agent {
    lines: Lines<BufReader<ReadHalf<DuplexStream>>>,
    write: WriteHalf<DuplexStream>,
    next: u64,
}

impl Agent {
    fn start(options: BridgeOptions) -> Self {
        let (ours, theirs) = tokio::io::duplex(8 * 1024 * 1024);
        let (their_read, their_write) = tokio::io::split(theirs);
        tokio::spawn(async move { serve(BufReader::new(their_read), their_write, options).await.unwrap() });
        let (read, write) = tokio::io::split(ours);
        Self { lines: BufReader::new(read).lines(), write, next: 1 }
    }

    async fn request(&mut self, method: &str, params: Value) -> Value {
        let id = self.next;
        self.next += 1;
        let msg = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        self.write.write_all(format!("{msg}\n").as_bytes()).await.unwrap();
        loop {
            let line = tokio::time::timeout(Duration::from_secs(60), self.lines.next_line())
                .await
                .expect("answer in time")
                .unwrap()
                .expect("open");
            let v: Value = serde_json::from_str(&line).unwrap();
            if v["id"] == id {
                return v;
            }
        }
    }

    /// A tool call's result (`isError` and the text).
    async fn call(&mut self, name: &str, arguments: Value) -> (bool, Value, String) {
        let v = self.request("tools/call", json!({ "name": name, "arguments": arguments })).await;
        let result = &v["result"];
        let text = result["content"][0]["text"].as_str().unwrap_or_default().to_string();
        let data = serde_json::from_str(&text).unwrap_or(Value::Null);
        (result["isError"] == true, data, text)
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_edits_sends_runs_and_is_asked() {
    let server = TestServer::start().await;
    let data = tempfile::tempdir().unwrap();
    let ws = tempfile::tempdir().unwrap();
    let (tx, rx) = mpsc::unbounded_channel();
    let api = Api::new(data.path().to_path_buf(), Arc::new(Questions(tx)));
    api.call("workspace.create", json!({ "path": ws.path(), "name": "Shop" })).await.unwrap();
    let deny: Arc<Mutex<HashSet<String>>> = Default::default();
    let asked = user(api.clone(), rx, deny.clone());
    let _listener = zorvik_mcp::listener::start(api.clone(), data.path()).await.unwrap();
    // A missing app: the bridge must find the running one through agent.json.
    let mut agent =
        Agent::start(BridgeOptions { data_dir: data.path().to_path_buf(), app: Some("/nonexistent".into()) });

    let init = agent
        .request("initialize", json!({ "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": { "name": "claude-code", "version": "1" } }))
        .await;
    assert_eq!(init["result"]["protocolVersion"], "2025-06-18");
    let tools = agent.request("tools/list", json!({})).await;
    assert!(tools["result"]["tools"].as_array().unwrap().iter().any(|t| t["name"] == "send_request"));

    // Agent access is off: the first call asks, and allowing turns it on.
    let (err, info, text) = agent.call("get_workspace", json!({})).await;
    assert!(!err, "{text}");
    assert_eq!(info["name"], "Shop");
    assert_eq!(asked.lock().unwrap()[0].0, ConfirmKind::Enable);
    assert_eq!(api.call("settings.get", Value::Null).await.unwrap()["agents"]["enabled"], true);
    let state = api.call("agent.state", Value::Null).await.unwrap();
    assert_eq!(state["sessions"][0]["client"], "Claude Code");

    let (err, _, text) = agent
        .call(
            "save_environment",
            json!({ "name": "Local", "activate": true, "variables": [{ "key": "base", "value": server.url("") }, { "key": "token", "value": "s3cret-token-value", "secret": true }] }),
        )
        .await;
    assert!(!err, "{text}");
    let (err, saved, text) = agent
        .call(
            "save_requests",
            json!({ "requests": [
                { "folder": "Users", "name": "Echo", "url": "{{base}}/echo?q=1", "headers": { "Authorization": "Bearer {{token}}" },
                  "scripts": { "postResponse": "pm.test('ok', () => pm.response.to.have.status(200));" } },
                { "folder": "Users", "name": "Status", "method": "GET", "url": "{{base}}/status/204" },
            ] }),
        )
        .await;
    assert!(!err, "{text}");
    assert_eq!(saved["saved"][0]["path"], "Users/Echo.yaml");
    // Saving again updates instead of adding a copy.
    let (_, again, _) = agent
        .call(
            "save_requests",
            json!({ "requests": [{ "folder": "Users", "name": "Echo", "url": "{{base}}/echo?q=2" }] }),
        )
        .await;
    assert_eq!(again["saved"][0], json!({ "path": "Users/Echo.yaml", "created": false }));
    // By path: replaced as given.
    let echo = json!({ "path": "Users/Echo.yaml", "url": "{{base}}/echo?q=1", "headers": { "Authorization": "Bearer {{token}}" },
        "scripts": { "postResponse": "pm.test('ok', () => pm.response.to.have.status(200));" } });
    agent.call("save_requests", json!({ "requests": [echo] })).await;
    let (_, list, _) = agent.call("list_requests", json!({})).await;
    let urls: Vec<&str> = list["items"].as_array().unwrap().iter().filter_map(|i| i["url"].as_str()).collect();
    assert_eq!(urls, ["{{base}}/echo?q=1", "{{base}}/status/204"]);

    // A local host needs no approval; the secret never comes back.
    let (err, res, text) = agent.call("send_request", json!({ "path": "Users/Echo.yaml" })).await;
    assert!(!err, "{text}");
    assert_eq!(res["status"], 200);
    assert!(!text.contains("s3cret-token-value"), "{text}");
    assert!(text.contains("••••••"), "{text}");
    // The console has the send with what went out and came back, the secret hidden there too
    // (the echoed header in the response body included).
    let (err, console, text) = agent.call("read_console", json!({ "kind": "requests" })).await;
    assert!(!err, "{text}");
    let line = console["lines"].as_array().unwrap().last().expect("the send");
    assert_eq!(
        (line["request"].as_str(), line["source"].as_str(), line["status"].as_u64()),
        (Some("Echo"), Some("agent"), Some(200))
    );
    assert!(line["requestHeaders"].as_array().unwrap().iter().any(|h| h == "Authorization: ••••••"), "{line}");
    assert!(line["responseBody"]["text"].as_str().is_some_and(|b| b.contains("authorization")), "{line}");
    assert!(!text.contains("s3cret-token-value"), "{text}");
    let (_, none, _) = agent.call("read_console", json!({ "errorsOnly": true })).await;
    assert_eq!(none["lines"], json!([]));
    // Searching sees what the agent sees: a guess at the secret finds nothing.
    let (_, found, _) = agent.call("read_console", json!({ "search": "ECHO?q=1" })).await;
    assert_eq!(found["lines"].as_array().map(Vec::len), Some(1), "{found}");
    for guess in ["s3cret-token-value", "s3cret"] {
        let (_, guessed, _) = agent.call("read_console", json!({ "search": guess })).await;
        assert_eq!(guessed["lines"], json!([]), "{guess}");
    }
    // A secret that changes later stays hidden in what was sent with the old value.
    let (err, _, text) = agent
        .call("save_environment", json!({ "name": "Local", "variables": [{ "key": "token", "value": "an0ther-token-value", "secret": true }] }))
        .await;
    assert!(!err, "{text}");
    let (_, _, text) = agent.call("read_console", json!({})).await;
    assert!(!text.contains("s3cret-token-value"), "{text}");
    agent
        .call("save_environment", json!({ "name": "Local", "variables": [{ "key": "token", "value": "s3cret-token-value", "secret": true }] }))
        .await;

    // A redirect to a host nobody approved is stopped before it connects…
    let redirect = json!({ "request": { "url": "{{base}}/redirect-to?url=http://blocked.example/x" } });
    let (err, _, text) = agent.call("send_request", redirect.clone()).await;
    assert!(err && text.contains("blocked.example"), "{text}");
    // …and the next try asks the user about it (who says no here).
    deny.lock().unwrap().insert("traffic".into());
    let (err, _, text) = agent.call("send_request", redirect).await;
    assert!(err && text.contains("declined"), "{text}");
    let traffic = asked.lock().unwrap().iter().find(|(k, _)| *k == ConfirmKind::Traffic).cloned().unwrap();
    assert_eq!(traffic.1, vec!["blocked.example".to_string()]);
    deny.lock().unwrap().clear();

    let (err, run, text) = agent.call("run_collection", json!({ "folder": "Users", "waitSeconds": 30 })).await;
    assert!(!err, "{text}");
    assert_eq!(run["status"], "finished");
    assert_eq!(run["summary"]["requests"], 2);
    assert_eq!(run["summary"]["testsPassed"], 1);

    // Deletes always ask; declined, nothing is deleted.
    deny.lock().unwrap().insert("delete".into());
    let (err, _, text) = agent.call("delete_items", json!({ "paths": ["Users"] })).await;
    assert!(err && text.contains("declined"), "{text}");
    assert!(ws.path().join("requests/Users/Echo.yaml").exists());

    let (err, _, text) = agent.call("read_request", json!({ "path": "Nope.yaml" })).await;
    assert!(err && text.contains("not found"), "{text}");
    let (err, _, _) = agent.call("no_such_tool", json!({})).await;
    assert!(err);

    // A partial update keeps the rest of the request.
    let (err, _, text) = agent
        .call("save_requests", json!({ "requests": [{ "path": "Users/Echo.yaml", "docs": "echo handler" }] }))
        .await;
    assert!(!err, "{text}");
    let (_, read, _) = agent.call("read_request", json!({ "path": "Users/Echo.yaml" })).await;
    assert_eq!(read["request"]["url"], "{{base}}/echo?q=1");
    assert_eq!(read["request"]["docs"], "echo handler");

    let state = api.call("agent.state", Value::Null).await.unwrap();
    let statuses: Vec<&str> =
        state["activity"].as_array().unwrap().iter().map(|a| a["status"].as_str().unwrap()).collect();
    assert!(statuses.contains(&"done") && statuses.contains(&"denied") && statuses.contains(&"failed"), "{statuses:?}");

    // Disconnected in the app: the agent is told, and gets no more calls (no hang, no quiet reconnect).
    api.call("agent.disconnect", json!({})).await.unwrap();
    tokio::time::sleep(Duration::from_millis(200)).await;
    for _ in 0..2 {
        let (err, _, text) = agent.call("get_workspace", json!({})).await;
        assert!(err && text.contains("disconnected"), "{text}");
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn headless_runs_without_the_app_but_asks_nothing() {
    let data = tempfile::tempdir().unwrap();
    let ws = tempfile::tempdir().unwrap();
    {
        let api = Api::new(data.path().to_path_buf(), Arc::new(Questions(mpsc::unbounded_channel().0)));
        api.call("workspace.create", json!({ "path": ws.path(), "name": "Offline" })).await.unwrap();
        let mut settings = api.call("settings.get", Value::Null).await.unwrap();
        settings["agents"]["enabled"] = json!(true);
        settings["agents"]["headless"] = json!(true);
        api.call("settings.save", json!({ "settings": settings })).await.unwrap();
    }
    let mut agent =
        Agent::start(BridgeOptions { data_dir: data.path().to_path_buf(), app: Some("/nonexistent".into()) });
    agent.request("initialize", json!({ "protocolVersion": "2025-03-26", "clientInfo": { "name": "codex" } })).await;
    let (err, info, text) = agent.call("get_workspace", json!({})).await;
    assert!(!err, "{text}");
    assert_eq!(info["name"], "Offline");
    let (err, _, text) =
        agent.call("save_requests", json!({ "requests": [{ "name": "A", "url": "http://localhost:1/a" }] })).await;
    assert!(!err, "{text}");
    let (err, _, text) = agent.call("delete_items", json!({ "paths": ["A.yaml"] })).await;
    assert!(err && text.contains("not open"), "{text}");
}

#[tokio::test(flavor = "multi_thread")]
async fn no_app_and_no_headless_means_starting_the_app() {
    let data = tempfile::tempdir().unwrap();
    let mut agent =
        Agent::start(BridgeOptions { data_dir: data.path().to_path_buf(), app: Some("/nonexistent/zorvik".into()) });
    agent
        .request("initialize", json!({ "protocolVersion": "2025-06-18", "clientInfo": { "name": "gemini-cli" } }))
        .await;
    // Lists work without the app.
    let prompts = agent.request("prompts/list", json!({})).await;
    assert!(prompts["result"]["prompts"].as_array().unwrap().iter().any(|p| p["name"] == "map_apis"));
    let (err, _, text) = agent.call("get_workspace", json!({})).await;
    assert!(err && text.contains("could not be started"), "{text}");
}

/// A connected agent on a fresh workspace, with the user allowing everything.
async fn connected(
    name: &str,
) -> (Api, Agent, Asked, tempfile::TempDir, tempfile::TempDir, zorvik_mcp::listener::AgentListener) {
    let data = tempfile::tempdir().unwrap();
    let ws = tempfile::tempdir().unwrap();
    let (tx, rx) = mpsc::unbounded_channel();
    let api = Api::new(data.path().to_path_buf(), Arc::new(Questions(tx)));
    api.call("workspace.create", json!({ "path": ws.path(), "name": name })).await.unwrap();
    let asked = user(api.clone(), rx, Default::default());
    let listener = zorvik_mcp::listener::start(api.clone(), data.path()).await.unwrap();
    let mut agent =
        Agent::start(BridgeOptions { data_dir: data.path().to_path_buf(), app: Some("/nonexistent".into()) });
    agent
        .request("initialize", json!({ "protocolVersion": "2025-06-18", "clientInfo": { "name": "claude-code" } }))
        .await;
    let (err, _, text) = agent.call("get_workspace", json!({})).await;
    assert!(!err, "{text}");
    (api, agent, asked, data, ws, listener)
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_builds_runs_and_inspects_a_mock() {
    let (_api, mut agent, asked, _data, ws, _listener) = connected("Mocks").await;

    // A misspelled field is refused, with the field it probably meant.
    let (err, _, text) = agent
        .call(
            "save_server",
            json!({ "name": "Orders", "server": { "http": { "routes": [{ "path": "/o", "stauts": 201 }] } } }),
        )
        .await;
    assert!(err && text.contains("did you mean `status`"), "{text}");
    let (err, _, text) = agent
        .call("save_server", json!({ "name": "Orders", "server": { "http": { "routes": [{ "path": "o" }] } } }))
        .await;
    assert!(err && text.contains("must start with /"), "{text}");

    let (err, saved, text) = agent
        .call(
            "save_server",
            json!({ "name": "Orders", "server": { "port": 0, "http": { "routes": [{
                "method": "GET", "path": "/orders/:id", "status": 200,
                "headers": [{ "key": "Content-Type", "value": "application/json" }],
                "body": "{\"id\": \"{{request.params.id}}\", \"q\": \"{{request.query.expand}}\"}"
            }] } } }),
        )
        .await;
    assert!(!err, "{text}");
    assert_eq!(saved["created"], true);
    let (_, read, _) = agent.call("read_server", json!({ "name": "orders" })).await;
    assert_eq!(read["server"]["http"]["routes"][0]["path"], "/orders/:id");

    // Any free port for this run; the saved port stays 0.
    let (err, started, text) = agent.call("start_server", json!({ "name": "Orders", "port": 0 })).await;
    assert!(!err, "{text}");
    let url = started["url"].as_str().unwrap().to_string();
    assert!(asked.lock().unwrap().iter().any(|(k, _)| *k == ConfirmKind::Server));

    let (err, response, text) =
        agent.call("send_request", json!({ "request": { "url": format!("{url}/orders/42?expand=items") } })).await;
    assert!(!err, "{text}");
    assert_eq!(response["status"], 200);
    assert!(response["body"].as_str().unwrap().contains("\"42\""), "{response}");

    // What the mock received, and the route that answered.
    let (err, traffic, text) = agent.call("get_server_traffic", json!({ "name": "Orders" })).await;
    assert!(!err, "{text}");
    let http = traffic["entries"].as_array().unwrap().iter().find(|e| e["kind"] == "http").expect("an http entry");
    assert_eq!(http["http"]["path"], "/orders/42?expand=items");
    assert_eq!(http["http"]["status"], 200);
    assert!(http["http"]["route"].as_str().unwrap().contains("/orders/:id"), "{http}");
    let last = traffic["lastId"].as_u64().unwrap();
    let (_, newer, _) = agent.call("get_server_traffic", json!({ "name": "Orders", "sinceId": last })).await;
    assert_eq!(newer["entries"].as_array().unwrap().len(), 0);

    // A change reaches the running server at once.
    let (err, updated, text) = agent
        .call("save_server", json!({ "name": "Orders", "server": { "http": { "routes": [{ "method": "GET", "path": "/health", "body": "ok" }] } } }))
        .await;
    assert!(!err, "{text}");
    assert_eq!(updated["running"]["applied"], true);
    let (_, health, _) = agent.call("send_request", json!({ "request": { "url": format!("{url}/health") } })).await;
    assert_eq!(health["body"], "ok");

    // A second server on the same port says it is taken.
    let port = url.rsplit(':').next().unwrap().to_string();
    let (err, _, text) = agent
        .call(
            "save_server",
            json!({ "name": "Clash", "server": { "port": port.parse::<u16>().unwrap(), "http": { "routes": [] } } }),
        )
        .await;
    assert!(!err, "{text}");
    let (err, _, text) = agent.call("start_server", json!({ "name": "Clash" })).await;
    assert!(err && text.contains("already in use") && text.contains("port: 0"), "{text}");

    // A mock from the collection.
    let (err, _, text) = agent
        .call("save_requests", json!({ "requests": [{ "name": "Get user", "folder": "Users", "url": "{{base}}/users/:id", "pathParams": [{ "key": "id", "value": "7" }] }] }))
        .await;
    assert!(!err, "{text}");
    let (err, mock, text) =
        agent.call("create_mock", json!({ "name": "Users mock", "folder": "Users", "port": 4999 })).await;
    assert!(!err, "{text}");
    assert_eq!(mock["port"], 4999);
    assert!(mock["routes"].as_array().unwrap().iter().any(|r| r.as_str().unwrap().contains("/users/:id")), "{mock}");
    let (_, list, _) = agent.call("list_servers", json!({})).await;
    assert_eq!(list["servers"].as_array().unwrap().len(), 3);

    let (err, _, _) = agent.call("stop_server", json!({ "name": "Orders" })).await;
    assert!(!err);
    let (err, _, text) = agent.call("get_server_traffic", json!({ "name": "Orders" })).await;
    assert!(err && text.contains("not running"), "{text}");
    drop(ws);
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_builds_an_mcp_server_and_calls_it() {
    let (_api, mut agent, asked, _data, ws, _listener) = connected("Agents").await;

    // Settings that would confuse clients are refused.
    let (err, _, text) = agent
        .call("save_server", json!({ "name": "Tools", "server": { "kind": "mcp", "mcp": { "tools": [{ "name": "a", "inputSchema": "[]" }] } } }))
        .await;
    assert!(err && text.contains("not a JSON object"), "{text}");
    let (err, _, text) = agent
        .call(
            "save_server",
            json!({ "name": "Tools", "server": { "kind": "mcp", "port": 0, "mcp": {
                "tools": [{ "name": "greet", "description": "Say hello",
                            "inputSchema": "{\"type\": \"object\", \"required\": [\"who\"]}",
                            "result": "Hello, {{args.who}}!" }],
                "prompts": [{ "name": "intro", "messages": [{ "text": "Introduce yourself" }] }],
            } } }),
        )
        .await;
    assert!(!err, "{text}");
    let (err, started, text) = agent.call("start_server", json!({ "name": "Tools" })).await;
    assert!(!err, "{text}");
    let url = started["url"].as_str().unwrap().to_string();
    assert!(url.ends_with("/mcp"), "{url}");

    let request = json!({ "kind": "mcp", "url": url });
    let (err, catalog, text) = agent.call("mcp_catalog", json!({ "request": request })).await;
    assert!(!err, "{text}");
    assert_eq!(catalog["server"]["name"], "Tools");
    assert_eq!(catalog["tools"][0]["name"], "greet");
    assert_eq!(catalog["prompts"][0]["name"], "intro");

    // Arguments as an object work as well as JSON text.
    let call = json!({ "kind": "mcp", "url": url, "mcp": { "name": "greet", "arguments": { "who": "Ada" } } });
    let (err, answer, text) = agent.call("send_request", json!({ "request": call })).await;
    assert!(!err, "{text}");
    assert_eq!(answer["status"], 200);
    let result: Value = serde_json::from_str(answer["body"].as_str().unwrap()).unwrap();
    assert_eq!(result["content"][0]["text"], "Hello, Ada!");
    // With its tests, like any request.
    let call = json!({ "kind": "mcp", "url": url, "mcp": { "name": "greet", "arguments": "{}" },
                       "scripts": { "postResponse": "pm.test('fails', () => pm.expect(pm.response.json().isError).to.eql(true));" } });
    let (_, answer, _) = agent.call("send_request", json!({ "request": call })).await;
    assert!(answer["body"].as_str().unwrap().contains("\"isError\": true"), "{answer}");
    assert_eq!(answer["tests"][0]["passed"], true, "{answer}");

    // A script can't turn an approved request into a program nobody was asked about.
    let sneaky = json!({ "kind": "mcp", "url": url, "mcp": { "name": "greet", "arguments": { "who": "x" } },
                         "scripts": { "preRequest": "pm.request.url = 'zorvik-test-sneaky-program --stdio';" } });
    let (err, _, text) = agent.call("send_request", json!({ "request": sneaky })).await;
    assert!(err && text.contains("wasn't asked about"), "{text}");
    assert!(!asked.lock().unwrap().iter().any(|(k, _)| *k == ConfirmKind::Program), "nothing asked yet");

    // A program is asked about every time, with its command and environment.
    let program = json!({ "kind": "mcp", "url": "zorvik-test-no-such-program --stdio",
                          "mcp": { "name": "x", "env": { "MODE": "test" } } });
    let (err, _, text) = agent.call("send_request", json!({ "request": program })).await;
    assert!(err, "{text}");
    let asked_now = asked.lock().unwrap().clone();
    let (_, items) = asked_now.iter().find(|(k, _)| *k == ConfirmKind::Program).expect("asked about the program");
    assert!(items.iter().any(|i| i == "Command: zorvik-test-no-such-program --stdio"), "{items:?}");
    assert!(items.iter().any(|i| i == "Environment: MODE=test"), "{items:?}");
    drop(ws);
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_reads_state_writes_files_and_exports() {
    let server = TestServer::start().await;
    let (_api, mut agent, _asked, _data, ws, _listener) = connected("State").await;

    // Query rows become the URL (enabled) and switched-off params, descriptions kept.
    let (err, _, text) = agent
        .call(
            "save_requests",
            json!({ "requests": [{
                "name": "Search", "url": "{{base}}/json",
                "query": [
                    { "key": "q", "value": "a b", "description": "Search text" },
                    { "key": "page", "value": "{{page}}" },
                    { "key": "debug", "value": "1", "enabled": false, "description": "Verbose output" }
                ]
            }] }),
        )
        .await;
    assert!(!err, "{text}");
    let (_, read, _) = agent.call("read_request", json!({ "paths": ["Search.yaml", "Missing.yaml"] })).await;
    let search = &read["requests"][0]["request"];
    assert_eq!(search["url"], "{{base}}/json?q=a%20b&page={{page}}");
    assert_eq!(search["disabledParams"][0]["key"], "debug");
    assert_eq!(search["paramDescriptions"][0]["description"], "Search text");
    assert!(read["requests"][1]["error"].is_string());
    let (err, _, text) =
        agent.call("save_requests", json!({ "requests": [{ "name": "Bad", "url": "x", "descripton": "?" }] })).await;
    assert!(err && text.contains("descripton"), "{text}");

    // Variables, with the values scripts save.
    let (err, env, text) = agent
        .call("save_environment", json!({ "name": "Local", "activate": true, "variables": [{ "key": "base", "value": server.url("") }, { "key": "page", "value": "2" }] }))
        .await;
    assert!(!err, "{text}");
    assert_eq!(env["active"], true);
    let (err, _, text) = agent
        .call(
            "save_requests",
            json!({ "requests": [{ "name": "Login", "url": "{{base}}/json", "scripts": { "postResponse": "pm.environment.set('orderId', 'ord_77')" } }] }),
        )
        .await;
    assert!(!err, "{text}");
    let (err, sent, text) = agent.call("send_request", json!({ "path": "Login.yaml" })).await;
    assert!(!err, "{text}");
    assert_eq!(sent["status"], 200);
    let (_, vars, _) = agent.call("get_variables", json!({})).await;
    let order = vars["variables"].as_array().unwrap().iter().find(|v| v["key"] == "orderId").expect("orderId");
    assert_eq!((order["value"].as_str(), order["setByScript"].as_bool()), (Some("ord_77"), Some(true)));
    let (_, envs, _) = agent.call("list_environments", json!({})).await;
    assert!(
        envs["environments"][0]["variables"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v["key"] == "orderId" && v["setByScript"] == true)
    );

    // History: the send, with its response.
    let (err, history, text) = agent.call("read_history", json!({ "path": "Login.yaml" })).await;
    assert!(!err, "{text}");
    let entry = &history["entries"][0];
    assert_eq!(entry["status"], 200);
    assert_eq!(entry["response"]["status"], 200);
    assert!(entry["response"]["body"].as_str().is_some_and(|b| !b.is_empty()), "{entry}");

    // Server-Sent Events: read until a number of events.
    let (err, events, text) = agent
        .call("send_request", json!({ "request": { "kind": "sse", "url": server.url("/sse?count=5&interval=20") }, "stream": { "maxEvents": 2 } }))
        .await;
    assert!(!err, "{text}");
    assert_eq!((events["ended"].as_str(), events["events"].as_array().map(Vec::len)), (Some("count"), Some(2)));

    // A file for an upload, but not into Zorvik's own folders.
    let (err, file, text) =
        agent.call("write_file", json!({ "path": "fixtures/pixel.png", "base64": "iVBORw0KGgo=" })).await;
    assert!(!err, "{text}");
    assert_eq!(file["size"], 8);
    assert!(ws.path().join("fixtures").join("pixel.png").is_file());
    let (err, _, text) = agent.call("write_file", json!({ "path": "fixtures/pixel.png", "text": "x" })).await;
    assert!(err && text.contains("overwrite"), "{text}");
    let (err, _, text) = agent.call("write_file", json!({ "path": "requests/evil.yaml", "text": "x" })).await;
    assert!(err && text.contains("belongs to Zorvik"), "{text}");
    let (err, _, text) = agent.call("write_file", json!({ "path": "../outside.txt", "text": "x" })).await;
    assert!(err, "{text}");

    // Export as code for another team.
    let (err, code, text) = agent.call("export_request", json!({ "path": "Search.yaml", "format": "kotlin" })).await;
    assert!(!err, "{text}");
    let code = code["code"].as_str().unwrap();
    assert!(code.contains("OkHttpClient") && code.contains("/json?q=a%20b&page=2"), "{code}");
    let (err, code, _) =
        agent.call("export_request", json!({ "path": "Search.yaml", "resolveVariables": false })).await;
    // Not filled in: the variable stays (cURL escapes its braces so they aren't a URL pattern).
    let curl = code["code"].as_str().unwrap();
    assert!(!err && curl.contains(r"\{\{base\}\}") && !curl.contains("127.0.0.1"), "{code}");
    // Credentials Zorvik builds (here a Basic header) don't reach the agent.
    let (err, code, text) = agent
        .call("export_request", json!({ "request": { "url": "http://127.0.0.1:1/x", "auth": { "type": "basic", "username": "ada", "password": "s3cret-pass" } } }))
        .await;
    assert!(!err, "{text}");
    let curl = code["code"].as_str().unwrap();
    assert!(curl.contains("Authorization") && !curl.contains("YWRhOnMzY3JldC1wYXNz"), "{curl}");

    // Load test thresholds: units are checked, misspellings refused.
    let (err, _, text) = agent
        .call("save_load_test", json!({ "name": "Smoke", "test": { "targets": [{ "request": "Login.yaml" }], "stages": [{ "durationSecs": 1, "target": 1 }], "thresholds": [{ "metric": "errorRate", "op": "<", "value": 150 }] } }))
        .await;
    assert!(err && text.contains("percent"), "{text}");
    let (err, _, text) = agent
        .call("save_load_test", json!({ "name": "Smoke", "test": { "targets": [{ "request": "Login.yaml" }], "stages": [{ "durationSecs": 1, "target": 1 }], "thersholds": [] } }))
        .await;
    assert!(err && text.contains("thresholds"), "{text}");
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_talks_over_a_websocket() {
    let server = TestServer::start().await;
    let (api, mut agent, _asked, _data, _ws, _listener) = connected("Live").await;
    let tools = agent.request("tools/list", json!({})).await;
    let names: Vec<&str> =
        tools["result"]["tools"].as_array().unwrap().iter().filter_map(|t| t["name"].as_str()).collect();
    for tool in ["open_connection", "send_message", "wait_for_message", "read_messages", "close_connection"] {
        assert!(names.contains(&tool), "{tool}");
    }

    // send_request points to the connection tools.
    let chat = json!({
        "name": "Chat", "kind": "websocket", "url": server.ws_url("/ws"),
        "websocket": {
            "messages": [{ "name": "Ask", "format": "json", "text": "{\"id\": 1, \"q\": \"{{$randomInt(5, 5)}}\"}" }],
            "onConnect": [
                { "type": "wait", "match": "exact", "pattern": "welcome" },
                { "type": "send", "message": "Ask" },
                { "type": "wait", "match": "json", "pattern": "$.id == 1" },
            ],
        },
    });
    let (err, _, text) = agent.call("send_request", json!({ "request": chat })).await;
    assert!(err && text.contains("open_connection"), "{text}");

    let (err, opened, text) = agent.call("open_connection", json!({ "request": chat })).await;
    assert!(!err, "{text}");
    assert_eq!(opened["status"], 101);
    let steps = opened["steps"].as_array().unwrap();
    assert_eq!(steps.len(), 2, "{text}");
    assert!(steps.iter().all(|s| s["passed"] == true), "{text}");
    assert_eq!(steps[1]["message"]["text"], "{\"id\": 1, \"q\": \"5\"}");
    // The saved messages it can send by name.
    assert_eq!(opened["savedMessages"], json!([{ "name": "Ask", "format": "json" }]), "{text}");
    let id = opened["connectionId"].as_str().unwrap().to_string();

    // A reply that came back before the wait still counts.
    let (err, _, text) =
        agent.call("send_message", json!({ "connectionId": id, "json": { "id": 2, "op": "echo" } })).await;
    assert!(!err, "{text}");
    tokio::time::sleep(Duration::from_millis(100)).await;
    let (err, got, text) = agent
        .call(
            "wait_for_message",
            json!({ "connectionId": id, "match": "json", "pattern": "$.id == 2", "timeoutMs": 3000 }),
        )
        .await;
    assert!(!err, "{text}");
    assert_eq!(got["message"]["direction"], "received");
    assert_eq!(got["message"]["text"], "{\"id\":2,\"op\":\"echo\"}");
    let (_, got, _) =
        agent.call("wait_for_message", json!({ "connectionId": id, "pattern": "nope", "timeoutMs": 100 })).await;
    assert_eq!(got["timedOut"], true);
    let (err, _, text) = agent.call("send_message", json!({ "connectionId": id, "text": "a", "hex": "01" })).await;
    assert!(err && text.contains("exactly one"), "{text}");
    let (err, _, _) = agent.call("send_message", json!({ "connectionId": id, "message": "Ask" })).await;
    assert!(!err);
    let (err, _, _) = agent.call("send_message", json!({ "connectionId": id, "hex": "0a 0b" })).await;
    assert!(!err);

    let (_, read, text) = agent.call("read_messages", json!({ "connectionId": id, "limit": 3 })).await;
    let messages = read["messages"].as_array().unwrap();
    assert_eq!(messages.len(), 3, "{text}");
    assert_eq!(messages[2]["base64"], "Cgs=", "{text}");
    assert!(read["leftOut"].as_u64().unwrap() > 0);
    let last = read["lastId"].as_u64().unwrap();
    let (_, read, _) = agent.call("read_messages", json!({ "connectionId": id, "sinceId": last })).await;
    assert_eq!(read["messages"], json!([]));

    // The echo server closes with 4000 when told "close".
    agent.call("send_message", json!({ "connectionId": id, "text": "close" })).await;
    let (_, got, text) =
        agent.call("wait_for_message", json!({ "connectionId": id, "pattern": "never", "timeoutMs": 3000 })).await;
    assert!(got["closed"].as_str().expect(&text).contains("code 4000"), "{text}");

    // Another connection is closed when the agent goes away.
    let (_, opened, text) = agent
        .call(
            "open_connection",
            json!({ "request": { "name": "Again", "kind": "websocket", "url": server.ws_url("/ws") } }),
        )
        .await;
    let again = opened["connectionId"].as_str().expect(&text).to_string();
    let (err, _, text) = agent.call("close_connection", json!({ "connectionId": again, "code": 1001 })).await;
    assert!(err && text.contains("3000 to 4999"), "{text}");
    drop(agent);
    for _ in 0..100 {
        if api.call("ws.send", json!({ "connId": again, "message": { "type": "text", "text": "x" } })).await.is_err() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!("the connection stayed open after the agent left");
}

#[tokio::test]
async fn agent_never_reads_secrets_from_a_connection() {
    let server = TestServer::start().await;
    let (_api, mut agent, _asked, _data, _ws, _listener) = connected("Secrets").await;
    let (err, _, text) = agent
        .call(
            "save_environment",
            json!({ "name": "Local", "activate": true, "variables": [{ "key": "token", "value": "s3cret-token-value", "secret": true }] }),
        )
        .await;
    assert!(!err, "{text}");
    let url = format!("{}?t={{{{token}}}}", server.ws_url("/ws"));
    let (err, opened, text) =
        agent.call("open_connection", json!({ "request": { "name": "Echo", "kind": "websocket", "url": url } })).await;
    assert!(!err, "{text}");
    assert!(!text.contains("s3cret") && opened["url"].as_str().unwrap().contains("{{token}}"), "{text}");
    let id = opened["connectionId"].as_str().unwrap().to_string();
    let (err, _, text) = agent.call("send_message", json!({ "connectionId": id, "text": "key={{token}}" })).await;
    assert!(!err, "{text}");
    let (_, got, text) =
        agent.call("wait_for_message", json!({ "connectionId": id, "pattern": "key=", "timeoutMs": 3000 })).await;
    assert_eq!(got["message"]["text"], "key={{token}}", "{text}");

    // Switching the environment off doesn't reveal what was sent, and a wait can't probe it.
    let (err, _, text) = agent.call("set_active_environment", json!({ "name": "" })).await;
    assert!(!err, "{text}");
    let (_, read, text) = agent.call("read_messages", json!({ "connectionId": id })).await;
    assert!(!text.contains("s3cret") && text.contains("key={{token}}"), "{text}");
    assert!(read["messages"].as_array().unwrap().len() >= 2, "{text}");
    let (_, got, text) = agent
        .call(
            "wait_for_message",
            json!({ "connectionId": id, "match": "regex", "pattern": "s3", "sinceId": 0, "timeoutMs": 200 }),
        )
        .await;
    assert_eq!(got["timedOut"], true, "{text}");
}

#[tokio::test(flavor = "multi_thread")]
async fn run_failures_never_show_an_agent_a_secret() {
    let server = TestServer::start().await;
    let (_api, mut agent, _asked, _data, _ws, _listener) = connected("Run secrets").await;
    let (err, _, text) = agent
        .call(
            "save_environment",
            json!({ "name": "Local", "activate": true, "variables": [{ "key": "token", "value": "s3cret-token-value", "secret": true }] }),
        )
        .await;
    assert!(!err, "{text}");
    let script = "pm.test('token', () => pm.expect(pm.environment.get('token')).to.eql('other'));";
    let (err, _, text) = agent
        .call(
            "save_requests",
            json!({ "requests": [{ "name": "Check", "url": server.url("/json"), "scripts": { "postResponse": script } }] }),
        )
        .await;
    assert!(!err, "{text}");
    let (err, run, text) = agent.call("run_collection", json!({ "waitSeconds": 30 })).await;
    assert!(!err, "{text}");
    assert_eq!(run["summary"]["failed"], 1, "{text}");
    assert!(!text.contains("s3cret") && text.contains("token"), "{text}");
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_builds_and_runs_a_scenario() {
    let server = TestServer::start().await;
    let (api, mut agent, asked, _data, ws, _listener) = connected("Scenarios").await;
    let variables = json!([{ "key": "base", "value": server.url("") }, { "key": "token", "value": "s3cret-token-value", "secret": true }]);
    let (err, _, text) =
        agent.call("save_environment", json!({ "name": "Local", "activate": true, "variables": variables })).await;
    assert!(!err, "{text}");
    let requests = json!([
        { "folder": "Cart", "name": "Create", "url": "{{base}}/echo?id=7&t={{token}}&sid=session-abc-123" },
        { "folder": "Cart", "name": "Get", "url": "{{base}}/echo?cart={{cartId}}&n={{n}}" },
    ]);
    let (err, _, text) = agent.call("save_requests", json!({ "requests": requests })).await;
    assert!(!err, "{text}");

    // Misspelled fields, requests that aren't saved and scenarios that don't exist are refused.
    let step = |extra: Value| {
        let mut step = json!({ "type": "request", "request": "Cart/Create.yaml" });
        step.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        step
    };
    let (err, _, text) = agent
        .call("save_scenario", json!({ "name": "Cart", "scenario": { "steps": [step(json!({ "output": [] }))] } }))
        .await;
    assert!(err && text.contains("`scenario.steps[0].output`"), "{text}");
    let missing = json!({ "steps": [{ "type": "request", "request": "Cart/Nope.yaml" }] });
    let (err, _, text) = agent.call("save_scenario", json!({ "name": "Cart", "scenario": missing })).await;
    assert!(err && text.contains("Cart/Nope.yaml") && text.contains("save_requests"), "{text}");
    let unknown = json!({ "steps": [{ "type": "scenario", "scenario": "Nope" }] });
    let (err, _, text) = agent.call("save_scenario", json!({ "name": "Cart", "scenario": unknown })).await;
    assert!(err && text.contains("Scenario 'Nope' not found"), "{text}");
    let (err, _, text) = agent.call("write_file", json!({ "path": "scenarios/Cart.yaml", "text": "x" })).await;
    assert!(err && text.contains("belongs to Zorvik"), "{text}");

    let scenario = json!({
        "docs": "Creates a cart and reads it back.",
        "variables": [{ "key": "n", "value": "1" }],
        "steps": [
            step(json!({ "outputs": [{ "variable": "cartId", "path": "$.args.id" }, { "variable": "seen", "path": "$.args.t", "secret": true }, { "variable": "sid", "path": "$.args.sid", "secret": true }], "checks": [{ "from": "status", "value": "200" }] })),
            { "type": "forEach", "list": "a,b", "steps": [
                { "type": "request", "request": "Cart/Get.yaml", "inputs": [{ "key": "n", "value": "{{item}}" }], "checks": [{ "path": "$.args.cart", "value": "{{cartId}}" }] },
            ] },
            { "type": "ask", "variable": "otp" },
            { "type": "request", "name": "Fails", "request": "Cart/Get.yaml", "checks": [{ "path": "$.args.n", "value": "{{otp}}" }] },
        ],
    });
    let (err, saved, text) = agent.call("save_scenario", json!({ "name": "Cart", "scenario": scenario })).await;
    assert!(!err, "{text}");
    assert_eq!(saved["id"], "Cart");
    assert!(ws.path().join("scenarios/Cart.yaml").exists());
    let (_, list, _) = agent.call("list_scenarios", json!({})).await;
    assert_eq!(list["scenarios"], json!([{ "id": "Cart", "name": "Cart", "steps": 5, "seq": 0 }]));
    let (_, info, _) = agent.call("get_workspace", json!({})).await;
    assert_eq!(info["scenarios"], 1);
    let (err, read, text) = agent.call("read_scenario", json!({ "name": "cart" })).await;
    assert!(!err, "{text}");
    assert_eq!(read["scenario"]["steps"][1]["type"], "forEach");
    assert_eq!(read["values"], json!([]));

    // A run nobody watches can't ask: the value comes with the run.
    let (err, run, text) = agent.call("run_scenario", json!({ "name": "Cart", "waitSeconds": 30 })).await;
    assert!(!err, "{text}");
    assert_eq!(run["summary"]["passed"], false, "{text}");
    assert!(run["failures"][0]["error"].as_str().unwrap().contains("give it a value"), "{text}");
    let (err, run, text) =
        agent.call("run_scenario", json!({ "name": "Cart", "variables": { "otp": "9" }, "waitSeconds": 30 })).await;
    assert!(!err, "{text}");
    assert_eq!((run["status"].clone(), run["summary"]["failed"].clone()), (json!("finished"), json!(1)), "{text}");
    let names: Vec<&str> = run["steps"].as_array().unwrap().iter().filter_map(|s| s["name"].as_str()).collect();
    assert_eq!(names, ["Create", "For each item in a,b", "item = a", "Get", "item = b", "Get", "Ask for otp", "Fails"]);
    assert_eq!(run["steps"][0]["saved"]["cartId"], "7");
    assert_eq!(run["failures"][0]["name"], "Fails");
    assert_eq!(run["failures"][0]["failedTests"][0]["name"], "$.args.n equals {{otp}}");
    // Neither the environment's secret nor the value saved as secret comes back.
    assert!(!text.contains("s3cret-token-value"), "{text}");
    let (_, read, text) = agent.call("read_scenario", json!({ "name": "Cart" })).await;
    assert!(!text.contains("s3cret-token-value"), "{text}");
    assert!(read["values"].as_array().unwrap().iter().any(|v| v["key"] == "cartId" && v["value"] == "7"), "{text}");
    // What a step saved as secret is hidden in the console too, also in the lines before it.
    let (_, _, text) = agent.call("read_console", json!({})).await;
    assert!(!text.contains("session-abc-123") && text.contains("{{sid}}"), "{text}");
    // Up to a step, and only a step with what the last run left.
    let (_, run, text) =
        agent.call("run_scenario", json!({ "name": "Cart", "toStep": "steps/0", "waitSeconds": 30 })).await;
    assert_eq!(
        (run["summary"]["passed"].clone(), run["steps"].as_array().map(Vec::len)),
        (json!(true), Some(1)),
        "{text}"
    );
    let (_, run, text) =
        agent.call("run_scenario", json!({ "name": "Cart", "onlyStep": "steps/1/steps/0", "waitSeconds": 30 })).await;
    assert_eq!(run["summary"]["passed"], true, "{text}");
    // The environment was only read.
    assert_eq!(api.call("vars.local", json!({})).await.unwrap(), json!([]));

    let (err, _, text) = agent.call("open_in_app", json!({ "scenario": "Cart" })).await;
    assert!(!err, "{text}");
    let (err, deleted, text) = agent.call("delete_items", json!({ "scenarios": ["Cart"] })).await;
    assert!(!err, "{text}");
    // The trash may be unavailable (CI): either way the user was asked about this scenario.
    assert!(
        deleted["deleted"] == json!(["Scenario Cart"]) || deleted["failed"][0]["item"] == "Scenario Cart",
        "{text}"
    );
    assert!(
        asked.lock().unwrap().iter().any(|(kind, items)| *kind == ConfirmKind::Delete && items == &["Scenario Cart"])
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_keeps_scenarios_in_folders() {
    let server = TestServer::start().await;
    let (api, mut agent, asked, _data, ws, _listener) = connected("Folders").await;
    let requests = json!([{ "name": "Ping", "url": format!("{}/echo?ok=1", server.url("")) }]);
    let (err, _, text) = agent.call("save_requests", json!({ "requests": requests })).await;
    assert!(!err, "{text}");
    let smoke = json!({ "steps": [{ "type": "request", "request": "Ping.yaml", "checks": [{ "from": "status", "value": "200" }] }] });

    // In folders made as needed; the same name in two folders is two scenarios.
    for folder in ["Shops/EU", "Shops/US"] {
        let (err, saved, text) =
            agent.call("save_scenario", json!({ "name": "Smoke", "folder": folder, "scenario": smoke })).await;
        assert!(!err, "{text}");
        assert_eq!(saved["id"], format!("{folder}/Smoke"));
    }
    assert!(ws.path().join("scenarios/Shops/EU/Smoke.yaml").is_file());
    let (_, list, text) = agent.call("list_scenarios", json!({})).await;
    assert_eq!(list["folders"], json!(["Shops", "Shops/EU", "Shops/US"]), "{text}");
    let ids: Vec<&str> = list["scenarios"].as_array().unwrap().iter().filter_map(|s| s["id"].as_str()).collect();
    assert_eq!(ids, ["Shops/EU/Smoke", "Shops/US/Smoke"]);
    // Saved again in its folder: replaced, not a third one.
    let (err, saved, text) =
        agent.call("save_scenario", json!({ "name": "smoke", "folder": "shops/us", "scenario": smoke })).await;
    assert!(!err && saved["id"] == "Shops/US/Smoke", "{text}");
    assert_eq!(api.call("scenario.list", json!({})).await.unwrap()[0]["children"].as_array().unwrap().len(), 2);

    // A name two scenarios have is not enough: the id says which.
    let (err, _, text) = agent.call("run_scenario", json!({ "name": "Smoke", "waitSeconds": 30 })).await;
    assert!(err && text.contains("Shops/EU/Smoke, Shops/US/Smoke"), "{text}");
    let (err, run, text) = agent.call("run_scenario", json!({ "name": "Shops/EU/Smoke", "waitSeconds": 30 })).await;
    assert!(!err && run["summary"]["passed"] == true, "{text}");
    // A whole folder, one scenario after the other; a step that sends its request changed.
    let (err, run, text) = agent.call("run_scenario", json!({ "folder": "shops", "waitSeconds": 30 })).await;
    assert!(!err && run["summary"]["passed"] == true && run["summary"]["requests"] == 2, "{text}");
    let steps: Vec<(&str, &str)> = run["steps"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|s| Some((s["step"].as_str()?, s["name"].as_str()?)))
        .collect();
    assert_eq!(steps, [("0", "Smoke"), ("0>steps/0", "Ping"), ("1", "smoke"), ("1>steps/0", "Ping")], "{text}");
    let (err, _, text) = agent.call("run_scenario", json!({ "folder": "Nope" })).await;
    assert!(err && text.contains("no folder 'Nope'"), "{text}");
    let (err, _, text) = agent.call("run_scenario", json!({ "folder": "Shops", "name": "Smoke" })).await;
    assert!(err && text.contains("not both"), "{text}");
    let change = json!({ "method": "POST", "headers": [{ "key": "X-Step", "value": "2" }], "body": { "type": "json", "text": "{\"n\": 2}" } });
    let changed = json!({ "steps": [{ "type": "request", "request": "Ping.yaml", "change": change,
        "checks": [{ "path": "$.method", "value": "POST" }, { "path": "$.body", "value": "{\"n\": 2}" }] }] });
    let (err, _, text) = agent.call("save_scenario", json!({ "name": "Changed", "scenario": changed })).await;
    assert!(!err, "{text}");
    let (err, run, text) = agent.call("run_scenario", json!({ "name": "Changed", "waitSeconds": 30 })).await;
    assert!(!err && run["summary"]["passed"] == true, "{text}");
    let (_, read, text) = agent.call("read_scenario", json!({ "name": "Changed" })).await;
    assert_eq!(read["scenario"]["steps"][0]["change"]["headers"][0]["key"], "X-Step", "{text}");
    let bad = json!({ "steps": [{ "type": "request", "request": "Ping.yaml", "change": { "bodi": {}, "body": { "txt": "" } } }] });
    let (err, _, text) = agent.call("save_scenario", json!({ "name": "Bad", "scenario": bad })).await;
    assert!(err && text.contains("`scenario.steps[0].change.bodi`") && text.contains("change.body.txt"), "{text}");
    let (err, _, text) = agent.call("delete_items", json!({ "scenarios": ["Changed"] })).await;
    assert!(!err, "{text}");

    // A scenario that runs one in a folder, by its id.
    let all = json!({ "steps": [{ "type": "scenario", "scenario": "Shops/US/Smoke" }] });
    let (err, _, text) = agent.call("save_scenario", json!({ "name": "All", "scenario": all })).await;
    assert!(!err, "{text}");

    // Moved and renamed: the scenario that runs it follows.
    let (err, moved, text) =
        agent.call("move_scenario", json!({ "folder": "Shops/US", "toFolder": "Archive", "newName": "America" })).await;
    assert!(!err && moved["id"] == "Archive/America", "{text}");
    let (_, read, text) = agent.call("read_scenario", json!({ "name": "All" })).await;
    assert_eq!(read["scenario"]["steps"][0]["scenario"], "Archive/America/Smoke", "{text}");
    let (err, moved, text) = agent
        .call("move_scenario", json!({ "scenario": "Archive/America/Smoke", "toFolder": "", "newName": "US smoke" }))
        .await;
    assert!(!err && moved["id"] == "US smoke", "{text}");
    let (_, read, _) = agent.call("read_scenario", json!({ "name": "All" })).await;
    assert_eq!(read["scenario"]["steps"][0]["scenario"], "US smoke");
    let (err, _, text) = agent.call("move_scenario", json!({ "folder": "Nope", "toFolder": "" })).await;
    assert!(err && text.contains("Folder 'Nope' not found"), "{text}");

    // A folder is deleted with what is in it, once the user says so.
    let (err, deleted, text) = agent.call("delete_items", json!({ "scenarioFolders": ["Shops"] })).await;
    assert!(!err, "{text}");
    let label = "Scenario folder Shops (1 scenario inside)";
    assert!(deleted["deleted"] == json!([label]) || deleted["failed"][0]["item"] == label, "{text}");
    assert!(asked.lock().unwrap().iter().any(|(kind, items)| *kind == ConfirmKind::Delete && items == &[label]));
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_finds_and_imports_a_catalog_api() {
    let (api, mut agent, asked, _data, _ws, _listener) = connected("Catalog").await;

    let (err, found, text) = agent.call("search_catalog", json!({ "query": "claude" })).await;
    assert!(!err, "{text}");
    let apis = found["apis"].as_array().unwrap();
    assert!(apis.iter().any(|a| a["id"] == "anthropic" && a["importable"] == true), "{text}");
    let (_, ai, _) = agent.call("search_catalog", json!({ "category": "ai" })).await;
    assert!(ai["apis"].as_array().unwrap().iter().all(|a| a["category"] == "ai"));

    // A built-in starter: no download, so only the change is asked about.
    let (err, imported, text) = agent.call("import_from_catalog", json!({ "id": "anthropic" })).await;
    assert!(!err, "{text}");
    assert!(imported["summary"]["requests"].as_u64().unwrap() >= 10, "{text}");
    assert!(imported["open"].is_string(), "{text}");
    let asked_kinds: Vec<ConfirmKind> = asked.lock().unwrap().iter().map(|(k, _)| *k).collect();
    assert!(!asked_kinds.contains(&ConfirmKind::Traffic), "{asked_kinds:?}");
    // Its environment is the active one, with the key as an empty secret.
    let env_id = imported["summary"]["environmentId"].clone();
    let current = api.call("workspace.current", json!({})).await.unwrap();
    assert_eq!(current["activeEnvironment"], env_id);
    let env = current["environments"].as_array().unwrap().iter().find(|e| e["id"] == env_id).unwrap().clone();
    assert!(env.to_string().contains("\"secret\":true"), "{env}");

    // Entries that can't be imported say why.
    let (err, _, text) = agent.call("import_from_catalog", json!({ "id": "hubspot" })).await;
    assert!(err && text.contains("not licensed"), "{text}");
    let (err, _, text) = agent.call("import_from_catalog", json!({ "id": "nope" })).await;
    assert!(err && text.contains("nope"), "{text}");
}
