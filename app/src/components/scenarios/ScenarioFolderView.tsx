// The run of a folder of scenarios: header (run/stop, status), on the left the scenarios it
// runs, in order, on the right the results; one pane at a time when narrow.
import { useMemo } from "react";
import { Loader2, Play, Square, TriangleAlert, Workflow } from "lucide-react";
import type { ScenarioNode } from "../../bindings/ScenarioNode";
import { modKey } from "../../lib/platform";
import { stopRun, useRunner } from "../../store/runner";
import { runScenarioFolder, scenariosIn, useScenarios } from "../../store/scenarios";
import { openScenario, type RunnerTab, updateRunnerTab } from "../../store/tabs";
import { useUi } from "../../store/ui";
import { useElementWidth } from "../loadtests/parts";
import { RunnerResults } from "../runner/RunnerResults";
import { EditorSection } from "../servers/ServerView";
import { Splitter } from "../Splitter";
import { Banner, Button, cx, Segmented, Tooltip } from "../ui";
import { findFolderName, folderNames } from "./model";

/** Below this width the list and the results share the space as two panes. */
const NARROW = 760;

export function ScenarioFolderView({ tab }: { tab: RunnerTab }) {
  const tree = useScenarios((s) => s.tree);
  const loaded = useScenarios((s) => s.loaded);
  // Until the tree is read, a folder that isn't in it is not known to be gone.
  const gone = loaded && !scenariosIn(tree, tab.folder);
  const scenarios = useMemo(() => scenariosIn(tree, tab.folder), [tree, tab.folder]);
  const title = useMemo(() => (tab.folder ? (findFolderName(tree, tab.folder) ?? tab.name) : "All scenarios"), [tree, tab.folder, tab.name]);
  const running = useRunner((s) => s.active === tab.id);
  const other = useRunner((s) => (s.active && s.active !== tab.id ? (s.runs[s.active]?.name ?? "Another run") : null));
  const starting = useRunner((s) => s.starting === tab.id);
  const busy = useRunner((s) => s.starting !== null);
  const stopping = useRunner((s) => !!s.runs[tab.id]?.stopping);
  const hasRun = useRunner((s) => !!s.runs[tab.id]);
  const split = useUi((s) => s.loadSplit);
  const [area, width] = useElementWidth<HTMLDivElement>();
  const narrow = width > 0 && width < NARROW;
  const pane = tab.pane ?? "settings";
  const problem = gone ? "This folder no longer exists" : !loaded ? "Reading the scenarios…" : !scenarios?.length ? "No scenarios to run" : null;

  const start = () => {
    if (narrow) updateRunnerTab(tab.id, () => ({ pane: "results" }));
    void runScenarioFolder(tab);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg" data-testid="scenario-folder-view">
      {gone && <Banner tone="warning">This folder was deleted or moved outside Zorvik.</Banner>}
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 pb-2 pt-2">
        <span className="flex h-9 items-center gap-2 rounded-xl bg-panel-2 px-3 text-[12px] font-bold text-accent">
          <Workflow size={15} />
          Run scenarios
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold text-fg">{title}</div>
          <StatusLine tab={tab} problem={problem} other={other} count={scenarios?.length ?? 0} />
        </div>
        {/* One button for Run and Stop with a tooltip that always has content, so keyboard focus
            stays on it when a run starts or ends (see LoadTestView). */}
        <Tooltip content={running ? `Stop (${modKey}+Enter)` : other ? `“${other}” is running. One run at a time.` : (problem ?? `Run (${modKey}+Enter)`)}>
          <span className="inline-flex">
            <Button
              variant={running ? "secondary" : "primary"}
              icon={starting || stopping ? <Loader2 size={14} className="zv-spin" /> : running ? <Square size={13} /> : <Play size={14} />}
              disabled={!running && ((busy && !starting) || !!other || !!problem)}
              aria-disabled={starting || stopping || undefined}
              onClick={running ? () => void stopRun(tab.id) : start}
              className="h-9 w-[104px] rounded-xl"
              data-testid={running ? "scenario-folder-stop" : "scenario-folder-start"}
            >
              {running ? (stopping ? "Stopping" : "Stop") : "Run"}
            </Button>
          </span>
        </Tooltip>
      </div>
      {running && (
        <div className="h-[3px] shrink-0 overflow-hidden bg-line/60" role="progressbar" aria-label="Run in progress">
          <div className="zv-indeterminate h-full w-1/3 bg-accent" />
        </div>
      )}
      {narrow && (
        <div className="flex shrink-0 justify-center border-t border-line/60 py-1.5">
          <Segmented
            items={[
              { id: "settings", label: "Scenarios" },
              { id: "results", label: running ? "Results ●" : "Results" },
            ]}
            value={pane}
            onChange={(p) => updateRunnerTab(tab.id, () => ({ pane: p }))}
          />
        </div>
      )}
      <div ref={area} className={cx("flex min-h-0 flex-1", !running && "border-t border-line/60")}>
        {(!narrow || pane === "settings") && (
          <div style={narrow ? undefined : { width: `${split * 100}%` }} className={cx("min-h-0 min-w-0 overflow-auto", narrow ? "flex-1" : "shrink-0")}>
            <EditorSection title={`Scenarios${scenarios?.length ? ` ${scenarios.length}` : ""}`}>
              <p className="text-[12px] leading-relaxed text-muted">
                They run one after the other, in this order, as saved. Each runs as it does alone: with its own values, its data file and its times. One that fails
                doesn't stop the others.
              </p>
              {scenarios?.length ? (
                <div className="overflow-hidden rounded-xl border border-line" data-testid="scenario-folder-list">
                  {scenarios.map((s, i) => (
                    <ScenarioLine key={s.id} node={s} index={i} tree={tree} folder={tab.folder} />
                  ))}
                </div>
              ) : (
                <p className="text-[12px] italic text-faint">{gone ? "The folder is gone." : loaded ? "This folder has no scenarios yet." : "Reading the scenarios…"}</p>
              )}
            </EditorSection>
          </div>
        )}
        {!narrow && (
          <Splitter
            direction="horizontal"
            onResize={(delta) => {
              const el = area.current;
              if (!el) return;
              useUi.setState((s) => ({ loadSplit: Math.min(0.65, Math.max(0.28, s.loadSplit + delta / el.clientWidth)) }));
            }}
          />
        )}
        {(!narrow || pane === "results") && (
          <div className={cx("min-h-0 min-w-0 flex-1 overflow-auto", hasRun && "bg-panel/40")}>
            <RunnerResults tabId={tab.id} scenario folder />
          </div>
        )}
      </div>
    </div>
  );
}

/** One scenario of the folder: its place, its name (opens it), the folders it is in below the one that runs. */
function ScenarioLine({ node, index, tree, folder }: { node: ScenarioNode; index: number; tree: ScenarioNode[]; folder: string }) {
  const depth = folder ? folder.split("/").length : 0;
  const trail = folderNames(node.id, tree).slice(depth).join(" / ");
  return (
    <button
      type="button"
      onClick={() => void openScenario(node.id)}
      title={node.error ?? `Open ${node.name}`}
      className="flex w-full items-center gap-2.5 border-b border-line/60 px-2.5 py-1.5 text-left last:border-b-0 hover:bg-hover/70"
      data-testid="scenario-folder-item"
    >
      <span className="w-5 shrink-0 text-right text-[11px] tabular-nums text-faint">{index + 1}</span>
      {node.error ? <TriangleAlert size={13} className="shrink-0 text-warning" /> : <Workflow size={13} className="shrink-0 text-muted" />}
      <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">
        {trail && <span className="text-faint">{trail} / </span>}
        {node.name}
      </span>
      <span className="shrink-0 text-[11px] tabular-nums text-faint">
        {node.error ? "can't be read" : `${node.steps} ${node.steps === 1 ? "step" : "steps"}`}
      </span>
    </button>
  );
}

/** "Running · 12 steps so far" or what a run would do. */
function StatusLine({ tab, problem, other, count }: { tab: RunnerTab; problem: string | null; other: string | null; count: number }) {
  const run = useRunner((s) => (s.active === tab.id ? s.runs[tab.id] : null));
  const starting = useRunner((s) => s.starting === tab.id);
  let dot = "bg-faint";
  let text: React.ReactNode;
  if (run) {
    dot = "bg-accent animate-pulse";
    text = (
      <>
        <span className="font-medium text-fg">{run.stopping ? "Stopping" : "Running"}</span>
        <span className="tabular-nums">
          · {run.counts.requests} {run.counts.requests === 1 ? "step" : "steps"} so far
          {run.counts.failed ? <span className="text-danger"> · {run.counts.failed} failed</span> : null}
        </span>
      </>
    );
  } else if (starting) {
    dot = "bg-accent";
    text = <span>Starting…</span>;
  } else if (problem) {
    dot = "bg-warning";
    text = <span className="text-warning">{problem}</span>;
  } else {
    text = (
      <span className="truncate">
        {count} {count === 1 ? "scenario" : "scenarios"}, one after the other
        {other ? <span className="text-faint"> · “{other}” is running</span> : null}
      </span>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted" data-testid="scenario-folder-status">
      <span className={cx("h-2 w-2 shrink-0 rounded-full", dot)} />
      {text}
    </div>
  );
}
