function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "text") node.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value != null) node.setAttribute(key, value);
  }
  for (const child of children) node.append(child);
  return node;
}

export function activate(ctx) {
  ctx.registerView({
    id: "research",
    name: "Teaching research",
    async mount(container, signal) {
      container.classList.add("teaching-research");
      const heading = el("h1", { text: "Teaching research" });
      const status = el("p");
      const error = el("p", { role: "alert" });
      const form = el("form");
      const query = el("input", { placeholder: "Search the web for a teaching source" });
      const submit = el("button", { type: "submit", text: "Search" });
      form.append(query, submit);
      const results = el("div");
      container.append(heading, status, error, form, results);

      const showError = (err) => {
        error.textContent = err instanceof Error ? err.message : String(err);
      };

      const renderItems = (payload) => {
        results.replaceChildren();
        if (!payload?.ok) {
          error.textContent = payload?.error?.message || "Research failed.";
          return;
        }
        for (const item of payload.items || []) {
          const card = el("article");
          card.append(
            el("strong", { text: item.title || item.url || "Result" }),
            el("p", { text: item.url || "" }),
            el("pre", { text: item.text || "" }),
          );
          results.append(card);
        }
      };

      async function refresh() {
        const info = await ctx.call("status");
        const names = (info.channels || []).map(channel => channel.name).join(", ");
        status.textContent = info.ok
          ? `Agent Reach ${info.version?.version || ""} · ${names}`
          : "Agent Reach is not ready.";
      }

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        error.textContent = "";
        try {
          renderItems(await ctx.call("search", { query: query.value, limit: 5 }));
        } catch (err) {
          showError(err);
        }
      }, { signal });

      await refresh();
      return () => container.replaceChildren();
    },
  });

  ctx.registerAction({
    id: "open-research",
    name: "Open teaching research",
    run: () => ctx.app.openView("research"),
  });
  ctx.placeAction({ id: "research-sidebar", actionId: "open-research", location: "sidebar" });
  ctx.placeAction({ id: "research-session", actionId: "open-research", location: "top-bar", sessions: ["teaching"] });
}
