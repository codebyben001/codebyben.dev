const initial = [
  {
    id: "expand",
    state: "working",
    title: "Schema expansion",
    owner: "Schema owner",
    revision: 3,
    evidence:
      "The nullable column exists in the proposed schema. Older workers still read legacy_status.",
    question: "Keep both columns while readers overlap.",
  },
  {
    id: "backfill",
    state: "blocked",
    title: "Backfill worker",
    owner: "Database owner",
    revision: 7,
    evidence:
      "Replica lag reached 42 s. The migration budget is 15 s. The last confirmed batch ends at row 8000.",
    question: "What should happen before batch 9?",
    choices: [
      "Pause until lag stays below 15 s for five minutes.",
      "Request a smaller batch and a new lag sample.",
    ],
  },
  {
    id: "rollout",
    state: "review",
    title: "Consumer rollout",
    owner: "Service owner",
    revision: 4,
    evidence:
      "The new reader accepts versioned events. The queue still contains events without a version.",
    question: "What evidence does rollout need?",
    choices: [
      "Require an old-producer contract test.",
      "Request a separate drain plan for old events.",
    ],
  },
];
const el = (id) => document.getElementById(id);
function add(parent, tag, text, className = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
}
let tasks, selected, inboxOnly;
function reset() {
  tasks = structuredClone(initial);
  selected = "backfill";
  inboxOnly = false;
  render();
}
function render(message = "") {
  const pending = tasks.filter((task) => task.choices && !task.answer);
  el("inbox").textContent = "Inbox (" + pending.length + ")";
  el("inbox").setAttribute("aria-pressed", String(inboxOnly));
  el("all").setAttribute("aria-pressed", String(!inboxOnly));
  el("notice").textContent = message;
  const list = el("tasks"),
    detail = el("detail");
  list.replaceChildren();
  detail.replaceChildren();
  const shown = inboxOnly ? pending : tasks;
  const current = shown.find((t) => t.id === selected) || shown[0];
  if (!current) {
    add(list, "p", "Inbox empty. Open All tasks to inspect answers.");
    return;
  }
  for (const task of shown) {
    const button = add(list, "button", "", "task");
    button.setAttribute("aria-pressed", String(task === current));
    const line = add(button, "span", "", "line");
    add(line, "strong", task.title);
    add(line, "span", task.state, task.state);
    add(
      button,
      "small",
      task.answer
        ? "Answered · awaiting resume"
        : task.choices
          ? "Needs a decision"
          : "In progress",
    );
    button.onclick = () => {
      selected = task.id;
      render();
      detail.focus();
    };
  }
  const task = current;
  add(detail, "div", task.owner + " · " + task.id + " r" + task.revision, "scope");
  add(detail, "h2", task.question);
  add(detail, "p", task.evidence);
  if (task.answer) {
    add(detail, "p", "Recorded for r" + task.revision + " · " + task.answer);
    if (task.id === "backfill" && task.revision === 7) {
      add(detail, "button", "Simulate a revised checkpoint").onclick = () => {
        task.revision++;
        task.evidence =
          "Lag fell to 12 s for one minute. The five-minute recovery window is incomplete.";
        delete task.answer;
        render("Backfill r7 answer expired. Review r8 before any resume.");
        detail.focus();
      };
    }
  } else if (task.choices) {
    const group = add(detail, "div", "", "choices");
    for (const choice of task.choices) {
      add(group, "button", choice).onclick = () => {
        task.answer = choice;
        selected = task.id;
        inboxOnly = false;
        render(
          "Decision recorded for " + task.id + " r" + task.revision + ". Awaiting separate resume.",
        );
        detail.focus();
      };
    }
  }
}
el("all").onclick = () => {
  inboxOnly = false;
  render();
};
el("inbox").onclick = () => {
  inboxOnly = true;
  render();
};
el("reset").onclick = reset;
reset();
