import { element, button, safeJson, safeWrite } from "../shared.js";

export function mount({ root, widget }) {
    const key = "360_widget_todo_" + widget.id;
    const saved = safeJson(key, []);
    let tasks = Array.isArray(saved)
        ? saved.filter(task => task && typeof task.text === "string").map(task => ({
            text: task.text.slice(0, 80),
            done: task.done === true
        }))
        : [];

    const form = element("form", "wg-todo-input-row");
    const input = element("input", "wg-todo-input");
    input.placeholder = "Add a task…";
    input.maxLength = 80;
    input.setAttribute("aria-label", "New task");
    const add = button("+", "wg-todo-add");
    add.type = "submit";
    add.setAttribute("aria-label", "Add task");
    form.append(input, add);

    const toolbar = element("div", "wg-todo-toolbar");
    const count = element("span", "wg-todo-count");
    const clear = button("Clear completed", "wg-todo-clear");
    toolbar.append(count, clear);
    const list = element("div", "wg-todo-list");
    root.append(form, toolbar, list);

    function save() {
        safeWrite(key, JSON.stringify(tasks));
    }

    function render() {
        list.replaceChildren();
        const completed = tasks.filter(task => task.done).length;
        count.textContent = tasks.length ? (tasks.length - completed) + " remaining" : "No tasks";
        clear.disabled = completed === 0;
        if (!tasks.length) {
            list.appendChild(element("div", "wg-widget-message", "Add a task to get started."));
            return;
        }

        tasks.forEach((task, index) => {
            const row = element("div", "wg-todo-item" + (task.done ? " done" : ""));
            const checkbox = element("input");
            checkbox.type = "checkbox";
            checkbox.checked = task.done;
            checkbox.setAttribute("aria-label", "Mark " + task.text + (task.done ? " incomplete" : " complete"));
            checkbox.addEventListener("change", () => {
                tasks[index].done = checkbox.checked;
                save();
                render();
            });

            const label = element("span", "wg-todo-text", task.text);
            const remove = button("×", "wg-todo-del");
            remove.setAttribute("aria-label", "Remove " + task.text);
            remove.addEventListener("click", () => {
                tasks.splice(index, 1);
                save();
                render();
            });
            row.append(checkbox, label, remove);
            list.appendChild(row);
        });
    }

    form.addEventListener("submit", event => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        tasks.unshift({ text: text.slice(0, 80), done: false });
        input.value = "";
        save();
        render();
        input.focus();
    });

    clear.addEventListener("click", () => {
        tasks = tasks.filter(task => !task.done);
        save();
        render();
    });

    render();
}
