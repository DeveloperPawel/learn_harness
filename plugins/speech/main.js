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

function audioFromBase64(base64, mime) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: mime || "audio/wav" }));
  const audio = new Audio(url);
  const revoke = () => URL.revokeObjectURL(url);
  audio.addEventListener("ended", revoke, { once: true });
  audio.addEventListener("pause", revoke, { once: true });
  return audio;
}

function playAudio(base64, mime, speed) {
  const audio = audioFromBase64(base64, mime);
  audio.playbackRate = speed || 1;
  audio.preservesPitch = true;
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

function clampSpeed(value) {
  const speed = Number(value);
  if (!Number.isFinite(speed)) return 1;
  return Math.min(2.5, Math.max(1, Math.round(speed * 10) / 10));
}

function formatSpeed(speed) {
  return `${clampSpeed(speed).toFixed(1).replace(/\.0$/, "")}x`;
}

export function activate(ctx) {
  if (window.__lhSpeechStop) window.__lhSpeechStop();
  const speakerId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const electron = /\bElectron\b/.test(navigator.userAgent);
  let activeSession = "";
  let sessionKind = "teach";
  let speakOn = true;
  let spoken = "";
  let idleTimer = 0;
  let currentAudio = null;
  let watchReady = false;
  let syncing = false;
  let pendingSync = false;
  let speed = 1;
  let playChain = Promise.resolve();
  let playing = false;
  const spokenLines = new Set();
  const jobs = [];
  let readPlayer = null;
  let mountToken = 0;

  const stopAudio = () => {
    if (!currentAudio) return;
    currentAudio.pause();
    currentAudio = null;
  };

  const applySpeed = (audio) => {
    if (!audio) return;
    audio.playbackRate = speed;
    audio.preservesPitch = true;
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

  const pumpPlay = () => {
    playChain = playChain.then(async () => {
      while (jobs.length) {
        const job = jobs[0];
        const spokenLine = await job.ready;
        jobs.shift();
        if (!speakOn || ctx.signal.aborted || !spokenLine || spokenLine.play === false || !spokenLine.audio || !isSpeaker()) continue;
        try {
          playing = true;
          currentAudio = await playAudio(spokenLine.audio, spokenLine.mime, speed);
          applySpeed(currentAudio);
          await new Promise(resolve => {
            if (!currentAudio) return resolve();
            currentAudio.addEventListener("ended", resolve, { once: true });
            currentAudio.addEventListener("pause", resolve, { once: true });
          });
        } catch {
          // Autoplay can be blocked; the next written sentence still tries.
        } finally {
          playing = false;
          currentAudio = null;
        }
      }
    }).catch(() => {});
  };

  const enqueueSpeak = (text) => {
    const line = String(text || "").replace(/\s+/g, " ").trim();
    if (!line || !speakOn || spokenLines.has(line) || !isSpeaker() || sessionKind === "read") return;
    spokenLines.add(line);
    const job = {
      text: line,
      ready: (async () => {
        if (!speakOn || ctx.signal.aborted || !isSpeaker()) return null;
        await heartbeat();
        return ctx.call("speak", { text: line.slice(0, 2000), sessionId: activeSession, clientId: speakerId });
      })().catch(() => null),
    };
    jobs.push(job);
    pumpPlay();
  };

  const consider = (flush) => {
    if (!watchReady || !activeSession || !speakOn || sessionKind !== "teach") return;
    const current = lastTutorText();
    if (!current) return;
    const next = takeSpeakable(spoken, current, flush);
    spoken = next.spoken;
    for (const chunk of next.chunks) enqueueSpeak(chunk);
  };

  const scheduleIdleFlush = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => consider(true), 350);
  };

  const hideReadPlayer = () => {
    mountToken += 1;
    if (readPlayer) readPlayer.stop();
    document.querySelectorAll("[data-speech-read-player], [data-speech-read-controls]").forEach(node => node.remove());
    readPlayer = null;
  };

  const placeReadUi = (column, controls) => {
    const transcript = document.querySelector("[data-session-find-root]");
    if (transcript && column.parentElement !== transcript) transcript.prepend(column);
    const toolbar = document.querySelector(".lh-composer-toolbar");
    if (toolbar && toolbar.parentElement && (controls.parentElement !== toolbar.parentElement || controls.nextElementSibling !== toolbar)) {
      toolbar.parentElement.insertBefore(controls, toolbar);
    }
  };

  const mountReadPlayer = async (sessionId) => {
    const token = ++mountToken;
    hideReadPlayer();
    mountToken = token;
    if (!sessionId) return;
    const playlist = await ctx.call("read-playlist", { sessionId }).catch(() => null);
    if (token !== mountToken || !playlist || !Array.isArray(playlist.clips) || !playlist.clips.length) return;
    if (sessionIdFromPath(ctx.app.pathname()) !== sessionId) return;

    const column = el("section", { class: "speech-read-column", "data-speech-read-player": sessionId });
    const title = el("p", { class: "speech-read-title", text: playlist.title || "Reading" });
    const status = el("p", { class: "speech-read-status", text: `${playlist.clips.length} saved sentence${playlist.clips.length === 1 ? "" : "s"}` });
    const controls = el("div", { class: "speech-read-dock", "data-speech-read-controls": sessionId });
    const transport = el("div", { class: "speech-read-transport" });
    const back = el("button", { type: "button", class: "speech-read-skip", text: "−5s", "aria-label": "Back 5 seconds" });
    const toggle = el("button", { type: "button", class: "speech-read-toggle", "aria-label": "Play", "aria-pressed": "false" });
    const glyph = el("span", { class: "speech-read-glyph", "aria-hidden": "true", text: "▶" });
    toggle.append(glyph);
    const forward = el("button", { type: "button", class: "speech-read-skip", text: "+5s", "aria-label": "Forward 5 seconds" });
    transport.append(back, toggle, forward);
    const speedLabel = el("label", { class: "speech-read-speed" });
    const speedValue = el("span", { text: formatSpeed(speed) });
    const slider = el("input", {
      type: "range",
      min: "1",
      max: "2.5",
      step: "0.1",
      value: String(speed),
      "aria-label": "Reading speed",
    });
    speedLabel.append(el("span", { text: "Speed" }), slider, speedValue);
    controls.append(speedLabel, transport);
    const passage = el("div", { class: "speech-read-passage" });
    column.append(title, status, passage);

    const lines = playlist.clips.map((clip, index) => {
      const line = el("p", { class: "speech-read-line", "data-index": String(index), text: clip.text });
      passage.append(line);
      return line;
    });

    let index = 0;
    let offset = 0;
    let paused = true;
    let finished = false;
    let generation = 0;
    let localAudio = null;
    const clipCache = new Map();
    const durations = new Map();

    const setActive = (next) => {
      lines.forEach((line, i) => line.classList.toggle("is-active", i === next));
      const active = lines[next];
      if (active) active.scrollIntoView({ block: "nearest" });
    };

    const loadClip = async (clip) => {
      if (clipCache.has(clip.key)) return clipCache.get(clip.key);
      const loaded = await ctx.call("read-clip", { key: clip.key });
      clipCache.set(clip.key, loaded);
      return loaded;
    };

    const clipDuration = async (clip) => {
      if (durations.has(clip.key)) return durations.get(clip.key);
      const loaded = await loadClip(clip);
      const audio = audioFromBase64(loaded.audio, loaded.mime || "audio/mpeg");
      const duration = await new Promise((resolve, reject) => {
        audio.addEventListener("loadedmetadata", () => resolve(Number.isFinite(audio.duration) ? audio.duration : 0), { once: true });
        audio.addEventListener("error", () => reject(new Error("Could not read clip duration.")), { once: true });
      }).finally(() => {
        audio.pause();
      });
      durations.set(clip.key, duration);
      return duration;
    };

    const currentTime = () => (localAudio && Number.isFinite(localAudio.currentTime) ? localAudio.currentTime : offset);

    const renderTransport = () => {
      const playing = !paused && !finished;
      toggle.setAttribute("aria-label", playing ? "Pause" : "Play");
      toggle.setAttribute("aria-pressed", playing ? "true" : "false");
      glyph.textContent = playing ? "❚❚" : "▶";
    };

    const stopAudio = () => {
      if (!localAudio) return;
      localAudio.pause();
      localAudio = null;
    };

    const stopLocal = () => {
      paused = true;
      generation += 1;
      stopAudio();
      renderTransport();
    };

    const waitForClip = (audio, gen) => new Promise(resolve => {
      const finish = (reason) => {
        audio.removeEventListener("ended", onEnded);
        audio.removeEventListener("pause", onPause);
        resolve(reason);
      };
      const onEnded = () => finish("ended");
      const onPause = () => finish(gen !== generation ? "interrupted" : paused ? "paused" : "interrupted");
      audio.addEventListener("ended", onEnded, { once: true });
      audio.addEventListener("pause", onPause, { once: true });
    });

    const playFromCurrent = async () => {
      const gen = ++generation;
      paused = false;
      finished = false;
      renderTransport();
      if (index >= playlist.clips.length) {
        index = 0;
        offset = 0;
      }
      while (gen === generation && index < playlist.clips.length) {
        if (paused || ctx.signal.aborted) return;
        setActive(index);
        status.textContent = `Sentence ${index + 1} of ${playlist.clips.length}`;
        const loaded = await loadClip(playlist.clips[index]);
        if (index + 1 < playlist.clips.length) loadClip(playlist.clips[index + 1]).catch(() => {});
        if (gen !== generation || paused) return;
        try {
          stopAudio();
          localAudio = audioFromBase64(loaded.audio, loaded.mime || "audio/mpeg");
          currentAudio = localAudio;
          applySpeed(localAudio);
          if (offset > 0) {
            await new Promise((resolve, reject) => {
              if (localAudio.readyState >= 1) return resolve();
              localAudio.addEventListener("loadedmetadata", resolve, { once: true });
              localAudio.addEventListener("error", reject, { once: true });
            });
            if (gen !== generation || paused) return;
            localAudio.currentTime = Math.min(offset, Number.isFinite(localAudio.duration) ? localAudio.duration : offset);
          }
          await localAudio.play();
          const reason = await waitForClip(localAudio, gen);
          if (reason !== "ended") {
            offset = currentTime();
            return;
          }
        } catch {
          paused = true;
          status.textContent = "Playback was blocked. Press Play to continue.";
          renderTransport();
          return;
        }
        offset = 0;
        index += 1;
      }
      if (gen !== generation) return;
      paused = true;
      finished = true;
      index = Math.max(0, playlist.clips.length - 1);
      offset = 0;
      status.textContent = "Reading finished. Saved audio is ready to reuse.";
      renderTransport();
    };

    const seekBy = async (delta) => {
      const resume = !paused && !finished;
      const timeNow = currentTime();
      generation += 1;
      stopAudio();
      let remaining = Math.abs(delta);
      let nextIndex = finished ? playlist.clips.length - 1 : index;
      let nextOffset = finished ? await clipDuration(playlist.clips[nextIndex]) : timeNow;
      if (delta >= 0) {
        while (remaining > 0 && nextIndex < playlist.clips.length) {
          const duration = await clipDuration(playlist.clips[nextIndex]);
          const left = Math.max(0, duration - nextOffset);
          if (remaining < left) {
            nextOffset += remaining;
            remaining = 0;
          } else {
            remaining -= left;
            nextIndex += 1;
            nextOffset = 0;
          }
        }
        if (nextIndex >= playlist.clips.length) {
          index = Math.max(0, playlist.clips.length - 1);
          offset = 0;
          finished = true;
          paused = true;
          setActive(index);
          status.textContent = "Reading finished. Saved audio is ready to reuse.";
          renderTransport();
          return;
        }
      } else {
        finished = false;
        while (remaining > 0) {
          if (nextOffset >= remaining) {
            nextOffset -= remaining;
            remaining = 0;
          } else {
            remaining -= nextOffset;
            if (nextIndex === 0) {
              nextOffset = 0;
              break;
            }
            nextIndex -= 1;
            nextOffset = await clipDuration(playlist.clips[nextIndex]);
          }
        }
      }
      index = nextIndex;
      offset = nextOffset;
      setActive(index);
      status.textContent = `Sentence ${index + 1} of ${playlist.clips.length}`;
      if (resume) {
        playFromCurrent().catch(() => {
          status.textContent = "Could not play the saved reading.";
          paused = true;
          renderTransport();
        });
        return;
      }
      paused = true;
      renderTransport();
    };

    toggle.addEventListener("click", () => {
      if (!paused && !finished) {
        offset = currentTime();
        paused = true;
        generation += 1;
        stopAudio();
        status.textContent = `Paused at sentence ${index + 1} of ${playlist.clips.length}`;
        renderTransport();
        return;
      }
      if (finished) {
        index = 0;
        offset = 0;
      }
      playFromCurrent().catch(() => {
        status.textContent = "Could not play the saved reading.";
        paused = true;
        renderTransport();
      });
    });

    back.addEventListener("click", () => {
      seekBy(-5).catch(() => {
        status.textContent = "Could not skip backward.";
      });
    });

    forward.addEventListener("click", () => {
      seekBy(5).catch(() => {
        status.textContent = "Could not skip forward.";
      });
    });

    slider.addEventListener("input", () => {
      speed = clampSpeed(slider.value);
      speedValue.textContent = formatSpeed(speed);
      applySpeed(localAudio);
      applySpeed(currentAudio);
      ctx.call("set-speech-speed", { speed }).catch(() => {});
    });

    placeReadUi(column, controls);
    readPlayer = {
      stop: stopLocal,
      place: () => placeReadUi(column, controls),
    };
    renderTransport();
    playFromCurrent().catch(() => {});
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
      jobs.length = 0;
      playChain = Promise.resolve();
      hideReadPlayer();
      activeSession = sessionId;
      watchReady = false;
      speakOn = true;
      spoken = "";
      spokenLines.clear();
      sessionKind = "teach";
      if (!sessionId) return;
      const [kind, state, rate] = await Promise.all([
        ctx.call("session-kind", { sessionId }),
        ctx.call("speak-enabled", { sessionId }),
        ctx.call("speech-speed"),
      ]);
      if (ctx.signal.aborted || sessionIdFromPath(ctx.app.pathname()) !== sessionId) return;
      sessionKind = kind.kind || "teach";
      speed = clampSpeed(rate && rate.speed);
      if (sessionKind === "practice") return;
      if (sessionKind === "read") {
        watchReady = true;
        await mountReadPlayer(sessionId);
        return;
      }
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

  ctx.registerTopBarItem({
    id: "speech-speed",
    label: "Speed",
    sessions: ["teaching", "practice", "read"],
    width: 148,
    mount(container, context) {
      const wrap = el("label", { class: "speech-speed-control", title: "Spoken sentence speed" });
      const value = el("span", { text: formatSpeed(speed) });
      const slider = el("input", {
        type: "range",
        min: "1",
        max: "2.5",
        step: "0.1",
        value: String(speed),
        "aria-label": "Speech speed",
      });
      wrap.append(slider, value);
      container.append(wrap);

      const render = (next) => {
        speed = clampSpeed(next);
        slider.value = String(speed);
        value.textContent = formatSpeed(speed);
        applySpeed(currentAudio);
      };

      slider.addEventListener("input", () => {
        render(slider.value);
        ctx.call("set-speech-speed", { speed }).catch(() => {});
      }, { signal: context.signal });

      const stop = ctx.onNotification(event => {
        if (event.topic === "speech-speed" && event.data) render(event.data.speed);
      });
      context.signal.addEventListener("abort", () => stop(), { once: true });
      ctx.call("speech-speed").then(state => {
        if (!context.signal.aborted) render(state.speed);
      }).catch(() => {});
      return () => wrap.remove();
    },
  });

  const onDomChange = () => {
    const sessionId = sessionIdFromPath(ctx.app.pathname());
    if (sessionId !== activeSession || !watchReady) {
      syncSession().catch(() => {});
      return;
    }
    if (readPlayer) readPlayer.place();
    consider(false);
    scheduleIdleFlush();
  };

  const observer = new MutationObserver(onDomChange);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  const poll = setInterval(onDomChange, 400);
  const beat = setInterval(() => {
    heartbeat();
  }, 500);
  const stopSpeak = ctx.onNotification(event => {
    if (event.topic === "read-ready" && event.data && event.data.sessionId === activeSession) {
      mountReadPlayer(activeSession).catch(() => {});
      return;
    }
    if (event.topic === "speech-speed" && event.data) {
      speed = clampSpeed(event.data.speed);
      applySpeed(currentAudio);
      return;
    }
    if (event.topic !== "speak-changed" || !event.data || event.data.sessionId !== activeSession) return;
    speakOn = Boolean(event.data.enabled);
    if (!speakOn) {
      stopAudio();
      jobs.length = 0;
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
    hideReadPlayer();
    if (window.__lhSpeechStop === stopAll) window.__lhSpeechStop = null;
  };
  window.__lhSpeechStop = stopAll;
  ctx.cleanup(stopAll);
  ctx.call("speech-speed").then(state => {
    speed = clampSpeed(state && state.speed);
  }).catch(() => {});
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
        playAudio(output.audio, output.mime, speed).then(audio => {
          currentAudio = audio;
          applySpeed(audio);
        }).catch(() => {
          const play = el("button", { type: "button", text: "Play spoken lesson" });
          play.addEventListener("click", () => {
            playAudio(output.audio, output.mime, speed).catch(() => {
              status.textContent = "Spoken audio is ready, but playback was blocked.";
            });
          }, { signal: tool.signal });
          wrap.append(play);
        });
      }
      return () => wrap.remove();
    },
  });

  ctx.registerToolRenderer({
    toolName: "read_aloud",
    mount(container, tool) {
      const wrap = el("div", { class: "agent-speech" });
      const status = el("p");
      wrap.append(status);
      container.append(wrap);
      if (tool.state === "output-error") {
        status.textContent = tool.errorText || "The reading could not be prepared.";
        return () => wrap.remove();
      }
      if (tool.state !== "output-available") {
        status.textContent = "Preparing saved reading audio…";
        return () => wrap.remove();
      }
      const output = tool.output && typeof tool.output === "object" ? tool.output : {};
      status.textContent = output.clipCount
        ? `Reading ready: ${output.clipCount} sentence${output.clipCount === 1 ? "" : "s"} saved for reuse.`
        : "Reading ready.";
      const sessionId = sessionIdFromPath(ctx.app.pathname());
      if (sessionId) mountReadPlayer(sessionId).catch(() => {});
      return () => wrap.remove();
    },
  });
}
