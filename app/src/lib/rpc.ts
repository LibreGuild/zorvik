// Transport to the Rust API: Tauri IPC in the desktop app, the dev bridge
// (HTTP) when running in a browser. Both call the same `zorvik_api::Api::call`.
import { invoke } from "@tauri-apps/api/core";
import type { ChunkMessage } from "../bindings/ChunkMessage";
import type { FileStreamInfo } from "../bindings/FileStreamInfo";
import type { SavedMessage } from "../bindings/SavedMessage";
import type { FileStreamStarted } from "../bindings/FileStreamStarted";
import type { FilterLanguage } from "../bindings/FilterLanguage";
import type { FilterResult } from "../bindings/FilterResult";
import type { ApiError } from "../bindings/ApiError";
import type { ActiveLoadRun } from "../bindings/ActiveLoadRun";
import type { AppInfo } from "../bindings/AppInfo";
import type { AutoStartResult } from "../bindings/AutoStartResult";
import type { CatalogEntry } from "../bindings/CatalogEntry";
import type { CatalogImport } from "../bindings/CatalogImport";
import type { CatalogPreview } from "../bindings/CatalogPreview";
import type { ConsoleDetails } from "../bindings/ConsoleDetails";
import type { ConsoleLine } from "../bindings/ConsoleLine";
import type { Auth } from "../bindings/Auth";
import type { CookieInfo } from "../bindings/CookieInfo";
import type { CurlFlavor } from "../bindings/CurlFlavor";
import type { SnippetLanguage } from "../bindings/SnippetLanguage";
import type { SpecUpdate } from "../bindings/SpecUpdate";
import type { CurlImportResult } from "../bindings/CurlImportResult";
import type { DataPreview } from "../bindings/DataPreview";
import type { DnsQueryResult } from "../bindings/DnsQueryResult";
import type { Environment } from "../bindings/Environment";
import type { EnvironmentEntry } from "../bindings/EnvironmentEntry";
import type { FolderMeta } from "../bindings/FolderMeta";
import type { GraphqlSchema } from "../bindings/GraphqlSchema";
import type { GrpcDescribeResult } from "../bindings/GrpcDescribeResult";
import type { GrpcInvokeResult } from "../bindings/GrpcInvokeResult";
import type { GrpcStartResult } from "../bindings/GrpcStartResult";
import type { HistoryEntry } from "../bindings/HistoryEntry";
import type { ImportSummary } from "../bindings/ImportSummary";
import type { LoadRunRecord } from "../bindings/LoadRunRecord";
import type { LocalValue } from "../bindings/LocalValue";
import type { LoadStarted } from "../bindings/LoadStarted";
import type { LoadTest } from "../bindings/LoadTest";
import type { McpCatalog } from "../bindings/McpCatalog";
import type { McpOpened } from "../bindings/McpOpened";
import type { McpProgram } from "../bindings/McpProgram";
import type { LoadTestNode } from "../bindings/LoadTestNode";
import type { MockCreated } from "../bindings/MockCreated";
import type { MockRoute } from "../bindings/MockRoute";
import type { NetInterface } from "../bindings/NetInterface";
import type { OutgoingMessage } from "../bindings/OutgoingMessage";
import type { PingMode } from "../bindings/PingMode";
import type { PingStarted } from "../bindings/PingStarted";
import type { PortCheckStarted } from "../bindings/PortCheckStarted";
import type { RecentWorkspace } from "../bindings/RecentWorkspace";
import type { Request } from "../bindings/Request";
import type { RunningServerInfo } from "../bindings/RunningServerInfo";
import type { RunDetails } from "../bindings/RunDetails";
import type { RunStarted } from "../bindings/RunStarted";
import type { Scenario } from "../bindings/Scenario";
import type { ScenarioNode } from "../bindings/ScenarioNode";
import type { ScenarioValue } from "../bindings/ScenarioValue";
import type { SendResult } from "../bindings/SendResult";
import type { Server } from "../bindings/Server";
import type { ServerNode } from "../bindings/ServerNode";
import type { Settings } from "../bindings/Settings";
import type { Summary } from "../bindings/Summary";
import type { SocketConnectResult } from "../bindings/SocketConnectResult";
import type { SocketOutgoing } from "../bindings/SocketOutgoing";
import type { StreamOpened } from "../bindings/StreamOpened";
import type { TlsReport } from "../bindings/TlsReport";
import type { TokenStatus } from "../bindings/TokenStatus";
import type { TrafficEntry } from "../bindings/TrafficEntry";
import type { TreeNode } from "../bindings/TreeNode";
import type { VariableInfo } from "../bindings/VariableInfo";
import type { WorkspaceInfo } from "../bindings/WorkspaceInfo";
import type { WorkspaceMeta } from "../bindings/WorkspaceMeta";
import type { WsOutgoing } from "../bindings/WsOutgoing";
import type { CertDecodeReport } from "../bindings/CertDecodeReport";
import type { JsonDiff } from "../bindings/JsonDiff";
import type { RecentResponseBody } from "../bindings/RecentResponseBody";
import type { RecentResponseInfo } from "../bindings/RecentResponseInfo";
import type { RegexFlags } from "../bindings/RegexFlags";
import type { RegexTestResult } from "../bindings/RegexTestResult";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export class RpcError extends Error {
  code: string;
  networkKind: ApiError["networkKind"];
  constructor(e: ApiError) {
    super(e.message);
    this.code = e.code;
    this.networkKind = e.networkKind;
  }
}

function toRpcError(e: unknown): RpcError {
  if (e instanceof RpcError) return e;
  if (e && typeof e === "object" && "message" in e && "code" in e) return new RpcError(e as ApiError);
  return new RpcError({ code: "internal", message: String((e as Error)?.message ?? e), networkKind: null });
}

async function call<T>(method: string, params: unknown = {}): Promise<T> {
  try {
    if (isTauri) return await invoke<T>("rpc", { method, params });
    const res = await fetch("/bridge/rpc", {
      method: "POST",
      headers: { "content-type": "application/json", "x-zorvik-bridge": "1" },
      body: JSON.stringify({ method, params }),
    });
    if (!res.ok) throw new RpcError({ code: "internal", message: `Bridge error ${res.status}`, networkKind: null });
    const data = (await res.json()) as { result?: T; error?: ApiError };
    if (data.error) throw new RpcError(data.error);
    return data.result as T;
  } catch (e) {
    throw toRpcError(e);
  }
}

export const api = {
  appInfo: () => call<AppInfo>("app.info"),
  getSettings: () => call<Settings>("settings.get"),
  saveSettings: (settings: Settings) => call<null>("settings.save", { settings }),

  recentWorkspaces: () => call<RecentWorkspace[]>("workspace.recent"),
  removeRecent: (path: string) => call<null>("workspace.removeRecent", { path }),
  createWorkspace: (path: string, name: string) => call<WorkspaceInfo>("workspace.create", { path, name }),
  openWorkspace: (path: string) => call<WorkspaceInfo>("workspace.open", { path }),
  currentWorkspace: () => call<WorkspaceInfo | null>("workspace.current"),
  reloadWorkspace: () => call<WorkspaceInfo>("workspace.reload"),
  closeWorkspace: () => call<null>("workspace.close"),
  tree: () => call<TreeNode[]>("workspace.tree"),
  saveWorkspaceMeta: (meta: WorkspaceMeta) => call<WorkspaceMeta>("workspace.saveMeta", { meta }),

  readRequest: (path: string) => call<Request>("request.read", { path }),
  saveRequest: (path: string, request: Request) => call<null>("request.save", { path, request }),
  createRequest: (parent: string, request: Request) => call<string>("request.create", { parent, request }),
  createFolder: (parent: string, name: string) => call<string>("folder.create", { parent, name }),
  readFolder: (path: string) => call<FolderMeta>("folder.read", { path }),
  saveFolder: (path: string, meta: FolderMeta) => call<null>("folder.save", { path, meta }),
  renameItem: (path: string, name: string) => call<string>("item.rename", { path, name }),
  deleteItem: (path: string) => call<null>("item.delete", { path }),
  duplicateItem: (path: string) => call<string>("item.duplicate", { path }),
  moveItem: (path: string, parent: string, index: number | null) => call<string>("item.move", { path, parent, index }),

  listEnvironments: () => call<EnvironmentEntry[]>("env.list"),
  createEnvironment: (environment: Environment) => call<string>("env.create", { environment }),
  saveEnvironment: (id: string, environment: Environment) => call<string>("env.save", { id, environment }),
  deleteEnvironment: (id: string) => call<null>("env.delete", { id }),
  setActiveEnvironment: (id: string | null) => call<null>("env.setActive", { id }),
  variables: () => call<VariableInfo[]>("vars.list"),
  renderVariables: (text: string) => call<string>("vars.render", { text }),
  /** Values scripts set (environments of the open workspace, the workspace, globals). */
  localValues: () => call<LocalValue[]>("vars.local"),
  /** Forget one script-set value, or all of a scope when `key` is null. */
  clearLocalValues: (scope: "environment" | "workspace" | "globals", environmentId: string | null, key: string | null) =>
    call<null>("vars.clearLocal", { scope, environmentId, key }),

  send: (requestId: string, request: Request, path: string | null, opts?: { standalone?: boolean }) =>
    call<SendResult>("http.send", { requestId, request, path, standalone: opts?.standalone ?? false }),
  cancel: (requestId: string) => call<null>("http.cancel", { requestId }),
  saveResponse: (responseId: string, path: string) => call<null>("response.save", { responseId, path }),
  /** The whole body as text; `pretty` re-indents a JSON object or array (numbers kept exactly). */
  responseText: (responseId: string, pretty = false) => call<{ text: string }>("response.text", { responseId, pretty }),
  filterResponse: (responseId: string, language: FilterLanguage, expression: string) =>
    call<FilterResult>("response.filter", { responseId, language, expression }),

  wsConnect: (connId: string, request: Request, path: string | null) =>
    call<StreamOpened>("ws.connect", { connId, request, path }),
  wsSend: (connId: string, message: WsOutgoing) => call<null>("ws.send", { connId, message }),
  wsClose: (connId: string, code = 1000, reason = "") => call<null>("ws.close", { connId, code, reason }),
  /** Keep sending `message` (variables filled in each time) until wsStopRepeat or the connection ends. */
  wsRepeat: (connId: string, message: SavedMessage, everyMs: number) => call<null>("ws.repeat", { connId, message, everyMs }),
  wsStopRepeat: (connId: string) => call<null>("ws.stopRepeat", { connId }),
  sseConnect: (connId: string, request: Request, path: string | null) =>
    call<StreamOpened>("sse.connect", { connId, request, path }),
  sseClose: (connId: string) => call<null>("sse.close", { connId }),

  socketConnect: (connId: string, request: Request, path: string | null) =>
    call<SocketConnectResult>("socket.connect", { connId, request, path }),
  socketSend: (connId: string, message: SocketOutgoing) => call<null>("socket.send", { connId, message }),
  socketClose: (connId: string) => call<null>("socket.close", { connId }),
  /** Keep sending `message` (variables filled in each time; Socket.IO: an emit of its event) until socketStopRepeat. */
  socketRepeat: (connId: string, message: SavedMessage, everyMs: number) => call<null>("socket.repeat", { connId, message, everyMs }),
  socketStopRepeat: (connId: string) => call<null>("socket.stopRepeat", { connId }),
  /** A file's size and, for a WAV file, its audio format. */
  fileStreamInfo: (path: string) => call<FileStreamInfo>("fileStream.info", { path }),
  /** Stream a file over an open connection; progress comes as "fileStream" events. */
  fileStreamStart: (p: {
    connId: string;
    path: string;
    chunkSize: number;
    intervalMs: number;
    offset: number;
    length: number | null;
    repeat: boolean;
    message: ChunkMessage;
  }) => call<FileStreamStarted>("fileStream.start", p),
  fileStreamStop: (connId: string) => call<null>("fileStream.stop", { connId }),
  /** Save text or bytes (base64) the UI holds to a file the user picked. */
  saveFile: (path: string, content: { text: string } | { base64: string }) => call<null>("file.save", { path, ...content }),

  /** DNS query of a request (name = url, type = method). `requestId` lets `cancel` stop it. */
  dnsQuery: (requestId: string | null, request: Request, path: string | null) =>
    call<DnsQueryResult>("dns.query", { requestId, request, path }),
  /** Introspect a GraphQL request's schema with its URL, headers and auth (cached until `refresh`). */
  graphqlSchema: (request: Request, path: string | null, refresh = false) =>
    call<GraphqlSchema>("graphql.schema", { request, path, refresh }),

  /** gRPC services from the request's .proto files or server reflection (cached until `refresh`). */
  grpcDescribe: (request: Request, path: string | null, refresh = false) =>
    call<GrpcDescribeResult>("grpc.describe", { request, path, refresh }),
  /** Unary gRPC call; `cancel(requestId)` stops it. */
  grpcInvoke: (requestId: string, request: Request, path: string | null) =>
    call<GrpcInvokeResult>("grpc.invoke", { requestId, request, path }),
  /** Open a streaming call; events `grpc {sessionId}`. `cancel(requestId)` stops it too. */
  grpcStart: (sessionId: string, requestId: string, request: Request, path: string | null) =>
    call<GrpcStartResult>("grpc.start", { sessionId, requestId, request, path }),
  grpcSend: (sessionId: string, message: string) => call<null>("grpc.send", { sessionId, message }),
  grpcEnd: (sessionId: string) => call<null>("grpc.end", { sessionId }),
  grpcCancel: (sessionId: string) => call<null>("grpc.cancel", { sessionId }),

  /** Open a tab's MCP session (`connId` = the tab id: its sends reuse the session); events `mcp {connId}`. */
  mcpConnect: (connId: string, request: Request, path: string | null) =>
    call<McpOpened>("mcp.connect", { connId, request, path }),
  /** The tools, resources and prompts an open session's server offers. */
  mcpCatalog: (connId: string) => call<McpCatalog>("mcp.catalog", { connId }),
  mcpClose: (connId: string) => call<null>("mcp.close", { connId }),
  /** The program an MCP request starts (command, folder, environment), and whether it is trusted. */
  mcpProgram: (request: Request, path: string | null) => call<McpProgram>("mcp.program", { request, path }),
  /** Let this workspace start the request's program (this command, folder and environment). */
  mcpTrust: (request: Request, path: string | null) => call<null>("mcp.trust", { request, path }),

  servers: () => call<ServerNode[]>("server.list"),
  readServer: (id: string) => call<Server>("server.read", { id }),
  createServer: (server: Server) => call<string>("server.create", { server }),
  saveServer: (id: string, server: Server) => call<string>("server.save", { id, server }),
  duplicateServer: (id: string) => call<string>("server.duplicate", { id }),
  deleteServer: (id: string) => call<null>("server.delete", { id }),
  reorderServers: (ids: string[]) => call<null>("server.reorder", { ids }),
  startServer: (id: string, server: Server) => call<RunningServerInfo>("server.start", { id, server }),
  autoStartServers: () => call<AutoStartResult>("server.autoStart"),
  stopServer: (runId: string) => call<null>("server.stop", { runId }),
  stopAllServers: () => call<null>("server.stopAll"),
  runningServers: () => call<RunningServerInfo[]>("server.running"),
  updateServer: (runId: string, server: Server) => call<{ applied: boolean }>("server.update", { runId, server }),
  serverSend: (runId: string, conn: number | null, message: OutgoingMessage) => call<number>("server.send", { runId, conn, message }),
  serverDisconnect: (runId: string, conn: number) => call<null>("server.disconnect", { runId, conn }),
  serverLog: (runId: string) => call<TrafficEntry[]>("server.log", { runId }),
  clearServerLog: (runId: string) => call<null>("server.clearLog", { runId }),

  /** New mock API from the HTTP requests in a folder ("" = the whole collection). */
  mockFromFolder: (folder: string, name: string) => call<MockCreated>("mock.fromFolder", { folder, name }),
  /** New mock API from an OpenAPI/Swagger document: pasted text, a file path or a URL. */
  mockFromOpenApi: (source: { text: string } | { path: string } | { url: string }, name: string) =>
    call<MockCreated>("mock.fromOpenApi", { ...source, name }),
  /** Append a route to a saved mock API (a running copy picks it up); returns the server id. */
  mockAddRoute: (serverId: string, route: MockRoute) => call<string>("mock.addRoute", { serverId, route }),

  loadTests: () => call<LoadTestNode[]>("load.list"),
  readLoadTest: (id: string) => call<LoadTest>("load.read", { id }),
  createLoadTest: (test: LoadTest) => call<string>("load.create", { test }),
  saveLoadTest: (id: string, test: LoadTest) => call<string>("load.save", { id, test }),
  duplicateLoadTest: (id: string) => call<string>("load.duplicate", { id }),
  deleteLoadTest: (id: string) => call<null>("load.delete", { id }),
  reorderLoadTests: (ids: string[]) => call<null>("load.reorder", { ids }),
  /** Fails with code `confirmTarget` when the plan hits hosts outside this computer/network, unless `confirmed`. */
  startLoadTest: (id: string, test: LoadTest, confirmed = false) => call<LoadStarted>("load.start", { id, test, confirmed }),
  stopLoadTest: (runId: string) => call<null>("load.stop", { runId }),
  activeLoadTest: () => call<ActiveLoadRun | null>("load.active"),
  loadRuns: (id: string) => call<LoadRunRecord[]>("load.runs", { id }),
  loadRun: (id: string, runId: string) => call<Summary>("load.run", { id, runId }),
  deleteLoadRun: (id: string, runId: string) => call<null>("load.deleteRun", { id, runId }),
  exportLoadRun: (id: string, runId: string, path: string, format: "json" | "html" | "secondsCsv" | "requestsCsv") =>
    call<null>("load.export", { id, runId, path, format }),

  /** Run requests of a folder ("" = the collection) or `requests` in that order; events `runner {runId}`. */
  startRun: (params: RunnerStartParams) => call<RunStarted>("runner.start", params),
  stopRun: (runId: string) => call<null>("runner.stop", { runId }),
  /** The first rows of a data file (relative to the workspace or absolute) and its row count. */
  previewRunData: (dataFile: string) => call<DataPreview>("runner.preview", { dataFile }),
  /** Save one of the last finished runs as a JSON report or JUnit XML. */
  exportRun: (runId: string, path: string, format: "json" | "junit") => call<null>("runner.export", { runId, path, format }),
  /** What a result sent and got (null once the app no longer keeps it). */
  runDetails: (runId: string, seq: number) => call<RunDetails | null>("runner.details", { runId, seq }),

  /** The scenarios and their folders, as a tree. */
  scenarios: () => call<ScenarioNode[]>("scenario.list"),
  readScenario: (id: string) => call<Scenario>("scenario.read", { id }),
  createScenario: (scenario: Scenario, folder = "") => call<string>("scenario.create", { scenario, folder }),
  saveScenario: (id: string, scenario: Scenario) => call<string>("scenario.save", { id, scenario }),
  duplicateScenario: (id: string) => call<string>("scenario.duplicate", { id }),
  deleteScenario: (id: string) => call<null>("scenario.delete", { id }),
  createScenarioFolder: (parent: string, name: string) => call<string>("scenario.createFolder", { parent, name }),
  renameScenarioFolder: (id: string, name: string) => call<string>("scenario.renameFolder", { id, name }),
  deleteScenarioFolder: (id: string) => call<null>("scenario.deleteFolder", { id }),
  /** Move a scenario or a folder (`folder`) into `parent` at `index` (last: null); returns its new id. */
  moveScenario: (id: string, folder: boolean, parent: string, index: number | null) =>
    call<string>("scenario.move", { id, folder, parent, index }),
  /**
   * Run a scenario as edited (`scenario`): all of it, up to and including the step at `to`, or
   * `only` that step with the values the last run left. Events `runner {runId}`; stop with `stopRun`.
   */
  runScenario: (id: string, scenario: Scenario, part: { to?: string; only?: string } = {}) =>
    call<RunStarted>("scenario.run", { id, scenario, ...part }),
  /**
   * Run every scenario in a folder of scenarios ("" = all of them) as saved, one after the other.
   * Events `runner {runId}`; stop with `stopRun`.
   */
  runScenarioFolder: (folder: string) => call<RunStarted>("scenario.runFolder", { folder }),
  /** The value an "ask" step of a run waits for (null: none, the step fails). */
  answerScenario: (runId: string, value: string | null) => call<null>("scenario.answer", { runId, value }),
  /** The values the last run of a scenario left (kept in memory, secret ones hidden). */
  scenarioValues: (id: string) => call<ScenarioValue[]>("scenario.values", { id }),
  /** Forget them: all, or the one named `key`. */
  clearScenarioValues: (id: string, key?: string) => call<null>("scenario.clearValues", { id, key }),

  /** The console's lines, oldest first (new ones come as `console` events). */
  consoleList: () => call<ConsoleLine[]>("console.list"),
  /** What a console request sent and got (null once the app no longer keeps it). */
  consoleDetails: (id: number) => call<ConsoleDetails | null>("console.details", { id }),
  consoleClear: () => call<null>("console.clear"),

  /** Generic call for feature modules (DNS, tools) that own their method names. */
  call: <T>(method: string, params: unknown = {}) => call<T>(method, params),

  // Network tools. Port check and ping stream "tool" events tagged with `runId`.
  tlsInspect: (host: string, sni: string | null, runId: string) => call<TlsReport>("tools.tlsInspect", { host, sni, runId }),
  portCheck: (runId: string, host: string, ports: string, timeoutMs: number) =>
    call<PortCheckStarted>("tools.portCheck", { runId, host, ports, timeoutMs }),
  ping: (runId: string, host: string, count: number, intervalMs: number, mode: PingMode, port: number) =>
    call<PingStarted>("tools.ping", { runId, host, count, intervalMs, mode, port }),
  netInterfaces: () => call<NetInterface[]>("tools.interfaces"),
  cancelTool: (runId: string) => call<null>("tools.cancel", { runId }),
  jsonDiff: (left: string, right: string, ignoreArrayOrder: boolean) => call<JsonDiff>("tools.jsonDiff", { left, right, ignoreArrayOrder }),
  regexTest: (pattern: string, flags: RegexFlags, text: string) => call<RegexTestResult>("tools.regexTest", { pattern, flags, text }),
  /** PEM (or base64 DER) text, or a file the user picked. */
  certDecode: (source: { text: string } | { path: string }) => call<CertDecodeReport>("tools.certDecode", source),
  /** Responses sent from the app whose bodies are still kept (the last ones), newest first. */
  recentResponses: () => call<RecentResponseInfo[]>("tools.recentResponses"),
  recentResponse: (historyId: number) => call<RecentResponseBody>("tools.recentResponse", { historyId }),
  /** JSONPath or jq over a JSON text (the response filter's engine). */
  filterText: (text: string, language: FilterLanguage, expression: string) => call<FilterResult>("response.filter", { text, language, expression }),

  oauthGetToken: (auth: Auth, path: string | null) => call<TokenStatus>("oauth2.getToken", { auth, path }),
  oauthStatus: (auth: Auth, path: string | null) => call<TokenStatus>("oauth2.status", { auth, path }),
  oauthClear: (auth: Auth, path: string | null) => call<null>("oauth2.clear", { auth, path }),

  history: (search: string, limit = 300, offset = 0) => call<HistoryEntry[]>("history.list", { search, limit, offset }),
  deleteHistory: (id: number) => call<null>("history.delete", { id }),
  clearHistory: () => call<null>("history.clear"),

  cookies: () => call<CookieInfo[]>("cookies.list"),
  deleteCookie: (c: Pick<CookieInfo, "domain" | "path" | "name">) =>
    call<null>("cookies.delete", { domain: c.domain, path: c.path, name: c.name }),
  clearCookies: () => call<null>("cookies.clear"),

  importCurl: (text: string) => call<CurlImportResult>("import.curl", { text }),
  importFile: (path: string, parent: string, baseUrl?: string) => call<ImportSummary>("import.file", { path, parent, baseUrl }),
  importText: (text: string, parent: string, baseUrl?: string) => call<ImportSummary>("import.file", { text, parent, baseUrl }),
  importUrl: (url: string, parent: string, baseUrl?: string) => call<ImportSummary>("import.url", { url, parent, baseUrl }),
  catalogList: () => call<CatalogEntry[]>("catalog.list"),
  catalogPreview: (id: string) => call<CatalogPreview>("catalog.preview", { id }),
  /** `groups`: the groups (first tags) to import; left out, the entry's preset or everything. */
  catalogImport: (id: string, parent: string, groups?: string[]) => call<CatalogImport>("catalog.import", { id, parent, groups }),
  specUpdate: (folder: string, from: { text?: string; path?: string; url?: string }, apply: boolean) =>
    call<SpecUpdate>(apply ? "import.update" : "import.updatePreview", { folder, ...from }),
  exportCurl: (request: Request, path: string | null, flavor: CurlFlavor, resolveVariables: boolean) =>
    call<string>("export.curl", { request, path, flavor, resolveVariables }),
  exportSnippet: (request: Request, path: string | null, language: SnippetLanguage, resolveVariables: boolean) =>
    call<string>("export.snippet", { request, path, language, resolveVariables }),
};

export interface RunnerStartParams {
  folder: string;
  requests?: string[];
  /** Default: one per data row, or 1. */
  iterations?: number;
  delayMs?: number;
  dataFile?: string;
  stopOnFailure?: boolean;
}

export function errorMessage(e: unknown): string {
  return toRpcError(e).message;
}
