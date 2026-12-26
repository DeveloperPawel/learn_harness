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

function imageUrlFrom(tool) {
  const output = tool.output && typeof tool.output === "object" ? tool.output : {};
  return output.imageUrl || output.resultUrl || null;
}

export function activate(ctx) {
  ctx.registerSettings((container, signal) => {
    container.classList.add("topview-plugin");
    const heading = el("h2", { text: "Topview image generation" });
    const note = el("p", { text: "Authorize Topview once so the teaching agent can generate lesson images. This is not a Topview client." });
    const status = el("p");
    const error = el("p", { role: "alert" });
    const connect = el("button", { type: "button", text: "Authorize Topview" });
    const disconnect = el("button", { type: "button", text: "Disconnect" });
    container.append(heading, note, status, error, connect, disconnect);

    const showError = (err) => {
      error.textContent = err instanceof Error ? err.message : String(err);
    };

    async function refresh() {
      const info = await ctx.call("status");
      status.textContent = info.connected
        ? `Topview ${info.version} is authorized for agent image generation.`
        : `Topview ${info.version} needs authorization before the teacher can generate images.`;
    }

    connect.addEventListener("click", async () => {
      error.textContent = "";
      try {
        const started = await ctx.call("connect");
        window.open(started.authorizeUrl, "_blank", "noopener,noreferrer");
        status.textContent = "Finish Topview authorization in the browser, then return here.";
      } catch (err) {
        showError(err);
      }
    }, { signal });

    disconnect.addEventListener("click", async () => {
      error.textContent = "";
      try {
        await ctx.call("disconnect");
        await refresh();
      } catch (err) {
        showError(err);
      }
    }, { signal });

    const stop = ctx.onNotification(event => {
      if (event.topic === "topview-connected") refresh().catch(showError);
    });
    signal.addEventListener("abort", () => stop(), { once: true });
    refresh().catch(showError);
    return () => container.replaceChildren();
  });

  ctx.registerToolRenderer({
    toolName: "topview_generate_image",
    mount(container, tool) {
      const wrap = el("figure", { class: "topview-image" });
      const caption = el("figcaption");
      const image = el("img", { alt: "Generated lesson image" });
      wrap.append(image, caption);
      container.append(wrap);

      const render = (current) => {
        const url = imageUrlFrom(current);
        const prompt = current.input && typeof current.input === "object" ? current.input.prompt : "";
        if (current.state === "output-error") {
          image.hidden = true;
          caption.textContent = current.errorText || "Image generation failed.";
          return;
        }
        if (!url) {
          image.hidden = true;
          caption.textContent = current.state === "output-available"
            ? "Topview finished without an image address."
            : "Generating lesson image…";
          return;
        }
        image.hidden = false;
        image.src = url;
        caption.textContent = prompt || "Generated lesson image";
      };

      render(tool);
      return () => wrap.remove();
    },
  });
}
