import type { TaskItem, TaskStatus } from "../lib/schemas";

interface Props {
  tasks: TaskItem[];
  onChange: (index: number, next: TaskItem) => void;
}

const STATUSES: TaskStatus[] = ["proposed", "accepted", "in_progress", "done", "dismissed"];
const STATUS_LABELS: Record<TaskStatus, string> = {
  proposed: "Proposed",
  accepted: "Accepted",
  in_progress: "In progress",
  done: "Done",
  dismissed: "Dismissed",
};

export function TaskReviewList({ tasks, onChange }: Props) {
  if (tasks.length === 0) {
    return <p className="empty-note">No tasks were extracted from this brief.</p>;
  }
  return (
    <div>
      {tasks.map((task, idx) => (
        <article key={idx} className={`task-card ${task.status === "dismissed" ? "dismissed" : ""} ${task.status === "done" ? "done" : ""}`}>
          <div className="task-top">
            <div>
              <label className="field-label" htmlFor={`task-title-${idx}`}>Task title</label>
              <input
                id={`task-title-${idx}`}
                type="text"
                value={task.title}
                maxLength={160}
                onChange={(e) => onChange(idx, { ...task, title: e.target.value })}
              />
            </div>
            <div>
              <label className="field-label" htmlFor={`task-status-${idx}`}>Status</label>
              <select
                id={`task-status-${idx}`}
                value={task.status}
                onChange={(e) => onChange(idx, { ...task, status: e.target.value as TaskStatus })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor={`task-desc-${idx}`}>Description</label>
            <textarea
              id={`task-desc-${idx}`}
              className="task-desc"
              value={task.description}
              rows={3}
              onChange={(e) => onChange(idx, { ...task, description: e.target.value })}
            />
          </div>

          <div className="task-fields" style={{ marginTop: 12 }}>
            <div>
              <label className="field-label" htmlFor={`task-owner-${idx}`}>Owner</label>
              <input
                id={`task-owner-${idx}`}
                type="text"
                placeholder="Unassigned — set in review"
                value={task.owner ?? ""}
                maxLength={80}
                onChange={(e) => onChange(idx, { ...task, owner: e.target.value.trim() ? e.target.value : null })}
              />
            </div>
            <div>
              <label className="field-label" htmlFor={`task-due-${idx}`}>Due date</label>
              <input
                id={`task-due-${idx}`}
                type="date"
                value={task.due_date && /^\d{4}-\d{2}-\d{2}$/.test(task.due_date) ? task.due_date : ""}
                onChange={(e) => onChange(idx, { ...task, due_date: e.target.value || null })}
              />
            </div>
            <div>
              <label className="field-label">Priority</label>
              <select
                aria-label={`Priority for task ${idx + 1}`}
                value={task.priority}
                onChange={(e) => onChange(idx, { ...task, priority: e.target.value as TaskItem["priority"] })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className={`priority-chip pr-${task.priority}`}>{task.priority} priority</span>
            {task.status === "dismissed" ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(idx, { ...task, status: "proposed" })}>
                Restore task
              </button>
            ) : (
              <button type="button" className="btn btn-danger btn-sm" onClick={() => onChange(idx, { ...task, status: "dismissed" })}>
                Dismiss task
              </button>
            )}
          </div>

          {task.source_evidence && (
            <p className="evidence" style={{ marginTop: 12 }}>
              <strong>Source evidence:</strong> “{task.source_evidence}”
            </p>
          )}
        </article>
      ))}
    </div>
  );
}
