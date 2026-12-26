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

function playAudio(base64, mime) {
  const audio = new Audio(`data:${mime || "audio/wav"};base64,${base64}`);
  return audio.play().then(() => audio);
}

function sessionIdFrom(context) {
  const page = context.readContext();
  return page && page.surface === "session" ? page.sessionId : "";
}

function sessionIdFromPath(pathname) {
  const match = /^\/chat\/([^/?#]+)/.exec(String(pathname || ""));
  return match ? decodeURIComponent(match[1]) : "";
}

function lastTutorText() {
  const nodes = [...document.querySelectorAll("[data-transcript-entry-text]")]
    .filter(node => !node.closest("[data-testid='user-message'], [data-learner-passage]"));
  const node = nodes.at(-1);
  return node ? (node.innerText || "").replace(/\s+/g, " ").trim() : "";
}

function spokenBase(previous, current) {
  if (!previous) return "";
  if (current.startsWith(previous)) return previous;
  if (previous.startsWith(current)) return current;
  const tail = previous.slice(-80);
  if (tail && current.includes(tail)) return current;
  return "";
}

function takeSpeakable(previous, current, flush) {
  const base = spokenBase(previous, current);
  if (base === current) return { spoken: current, chunks: [] };
  const added = current.slice(base.length).trim();
  if (!added) return { spoken: previous || current, chunks: [] };
  if (flush) return { spoken: current, chunks: splitChunks(added) };
  const match = added.match(/^(.*[.!?])(?:\s+|$)/s);
  if (!match) return { spoken: previous, chunks: [] };
  const chunk = match[1].trim();
  const spoken = current.slice(0, current.length - (added.length - match[0].length)).trim();
  return { spoken: spoken || current, chunks: chunk ? splitChunks(chunk) : [] };
}

function splitChunks(text) {
  const line = String(text || "").replace(/\s+/g, " ").trim();
  if (!line) return [];
  if (line.length <= 2000) return [line];
  const chunks = [];
  let rest = line;
  while (rest.length > 2000) {
    const slice = rest.slice(0, 2000);
    const cut = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf(" "));
    const size = cut > 200 ? cut + 1 : 2000;
    chunks.push(rest.slice(0, size).trim());
    rest = rest.slice(size).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function activate(ctx) {
  if (window.__lhSpeechStop) window.__lhSpeechStop();
  const speakerId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const electron = /\bElectron\b/.test(navigator.userAgent);
  let activeSession = "";
  let speakOn = true;
  let spoken = "";
  let idleTimer = 0;
  let queue = Promise.resolve();
  let currentAudio = null;
  let watchReady = false;
  let syncing = false;
  let pendingSync = false;
  const spokenLines = new Set();

  const stopAudio = () => {
    if (!currentAudio) return;
    currentAudio.pause();
    currentAudio = null;
  };

  const heartbeat = () => {
    if (!activeSession) return Promise.resolve();
    return ctx.call("speaker-heartbeat", {
      clientId: speakerId,
      sessionId: activeSession,
      focused: document.hasFocus(),
      visible: document.visibilityState === "visible",
      electron,
    }).catch(() => {});
  };

  const isSpeaker = () => document.visibilityState === "visible" && (document.hasFocus() || electron);

  const enqueueSpeak = (text) => {
    const line = String(text || "").replace(/\s+/g, " ").trim();
    if (!line || !speakOn || spokenLines.has(line) || !isSpeaker()) return;
    spokenLines.add(line);
    queue = queue.then(async () => {
      if (!speakOn || ctx.signal.aborted || !isSpeaker()) return;
      await heartbeat();
      const spokenLine = await ctx.call("speak", { text: line.slice(0, 2000), sessionId: activeSession, clientId: speakerId });
      if (!speakOn || ctx.signal.aborted || !spokenLine || spokenLine.play === false || !spokenLine.audio || !isSpeaker()) return;
      try {
        currentAudio = await playAudio(spokenLine.audio, spokenLine.mime);
        await new Promise(resolve => {
          if (!currentAudio) return resolve();
          currentAudio.addEventListener("ended", resolve, { once: true });
          currentAudio.addEventListener("pause", resolve, { once: true });
        });
      } catch {
        // Autoplay can be blocked; the next written sentence still tries.
      }
    }).catch(() => {});
  };

  const consider = (flush) => {
    if (!watchReady || !activeSession || !speakOn) return;
    const current = lastTutorText();
    if (!current) return;
    const next = takeSpeakable(spoken, current, flush);
    spoken = next.spoken;
    for (const chunk of next.chunks) enqueueSpeak(chunk);
  };

  const scheduleIdleFlush = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => consider(true), 1200);
  };

  const syncSession = async () => {
    if (syncing) {
      pendingSync = true;
      return;
    }
    syncing = true;
    try {
      const sessionId = sessionIdFromPath(ctx.app.pathname());
      if (sessionId === activeSession && watchReady) {
        consider(false);
        scheduleIdleFlush();
        return;
      }
      stopAudio();
      queue = Promise.resolve();
      activeSession = sessionId;
      watchReady = false;
      speakOn = true;
      spoken = "";
      spokenLines.clear();
      if (!sessionId) return;
      const [kind, state] = await Promise.all([
        ctx.call("session-kind", { sessionId }),
        ctx.call("speak-enabled", { sessionId }),
      ]);
      if (ctx.signal.aborted || sessionIdFromPath(ctx.app.pathname()) !== sessionId) return;
      if (kind.kind === "practice") return;
      speakOn = Boolean(state.enabled);
      spoken = lastTutorText();
      watchReady = true;
      heartbeat();
    } catch {
      watchReady = false;
    } finally {
      syncing = false;
      if (pendingSync) {
        pendingSync = false;
        syncSession().catch(() => {});
      }
    }
  };

  ctx.registerTopBarItem({
    id: "speak-toggle",
    label: "Speak",
    sessions: ["teaching"],
    width: 88,
    mount(container, context) {
      const sessionId = sessionIdFrom(context);
      const button = el("button", {
        type: "button",
        class: "speech-speak-toggle",
        "aria-pressed": "true",
        title: "Speak lesson text as it is written in this teaching session",
      });
      button.textContent = "Speak on";
      container.append(button);

      const render = (enabled) => {
        button.setAttribute("aria-pressed", enabled ? "true" : "false");
        button.textContent = enabled ? "Speak on" : "Speak off";
        button.disabled = !sessionId;
      };

      async function refresh() {
        if (!sessionId || context.signal.aborted) return;
        const state = await ctx.call("speak-enabled", { sessionId });
        if (!context.signal.aborted) render(Boolean(state.enabled));
      }

      button.addEventListener("click", async () => {
        if (!sessionId || button.disabled) return;
        const next = button.getAttribute("aria-pressed") !== "true";
        button.disabled = true;
        try {
          const state = await ctx.call("set-speak-enabled", { sessionId, enabled: next });
          if (!context.signal.aborted) render(Boolean(state.enabled));
        } catch {
          if (!context.signal.aborted) render(button.getAttribute("aria-pressed") === "true");
        }
      }, { signal: context.signal });

      const stop = ctx.onNotification(event => {
        if (event.topic === "speak-changed" && event.data && event.data.sessionId === sessionId) {
          render(Boolean(event.data.enabled));
        }
      });
      context.signal.addEventListener("abort", () => stop(), { once: true });
      refresh().catch(() => {
        if (!context.signal.aborted) render(true);
      });
      return () => button.remove();
    },
  });

  const onDomChange = () => {
    const sessionId = sessionIdFromPath(ctx.app.pathname());
    if (sessionId !== activeSession || !watchReady) {
      syncSession().catch(() => {});
      return;
    }
    consider(false);
    scheduleIdleFlush();
  };

  const observer = new MutationObserver(onDomChange);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  const poll = setInterval(onDomChange, 500);
  const beat = setInterval(() => {
    heartbeat();
  }, 500);
  const stopSpeak = ctx.onNotification(event => {
    if (event.topic !== "speak-changed" || !event.data || event.data.sessionId !== activeSession) return;
    speakOn = Boolean(event.data.enabled);
    if (!speakOn) {
      stopAudio();
      queue = Promise.resolve();
    }
    spoken = lastTutorText();
  });
  const stopAll = () => {
    observer.disconnect();
    clearInterval(poll);
    clearInterval(beat);
    clearTimeout(idleTimer);
    stopSpeak();
    stopAudio();
    if (window.__lhSpeechStop === stopAll) window.__lhSpeechStop = null;
  };
  window.__lhSpeechStop = stopAll;
  ctx.cleanup(stopAll);
  syncSession().catch(() => {});

  ctx.registerToolRenderer({
    toolName: "speech_speak",
    mount(container, tool) {
      const wrap = el("div", { class: "agent-speech" });
      const status = el("p");
      wrap.append(status);
      container.append(wrap);

      const output = tool.output && typeof tool.output === "object" ? tool.output : {};
      if (tool.state === "output-error") {
        status.textContent = tool.errorText || "The agent could not speak.";
        return () => wrap.remove();
      }
      if (tool.state !== "output-available" || !output.audio) {
        status.textContent = "Speaking…";
        return () => wrap.remove();
      }

      status.textContent = output.text ? `Spoken: ${output.text}` : "Spoken.";
      if (document.visibilityState === "visible" && (document.hasFocus() || /\bElectron\b/.test(navigator.userAgent))) {
        playAudio(output.audio, output.mime).catch(() => {
          const play = el("button", { type: "button", text: "Play spoken lesson" });
          play.addEventListener("click", () => {
            playAudio(output.audio, output.mime).catch(() => {
              status.textContent = "Spoken audio is ready, but playback was blocked.";
            });
          }, { signal: tool.signal });
          wrap.append(play);
        });
      }
      return () => wrap.remove();
    },
  });
}
