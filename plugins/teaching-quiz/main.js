import { mountMarkdownWithDiagrams } from "../mermaid-diagrams/src/player.js";
import { hasDiagramFence } from "../mermaid-diagrams/src/split.js";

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

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function quizIdFromTool(tool) {
  const output = tool.output && typeof tool.output === "object" ? tool.output : {};
  return output.quiz?.id || output.quizId || null;
}

function buttonLabelFromTool(tool) {
  const output = tool.output && typeof tool.output === "object" ? tool.output : {};
  return output.buttonLabel || output.quiz?.buttonLabel || "Take quiz";
}

export function activate(ctx) {
  function mountRichText(container, text, signal, className) {
    const host = el("div", { class: className || "quiz-rich" });
    container.append(host);
    return mountMarkdownWithDiagrams(host, text || "", ctx, signal);
  }

  function mountQuizPlayer(container, options) {
    const signal = options.signal;
    const embedded = Boolean(options.embedded);
    const root = el("div", { class: embedded ? "teaching-quiz teaching-quiz-embedded" : "teaching-quiz" });
    const status = el("p", { class: "quiz-status" });
    const error = el("p", { role: "alert" });
    const timer = el("p", { class: "timer" });
    const stage = el("div", { class: "quiz-stage" });
    root.append(status, error, timer, stage);
    container.append(root);

    let quiz = options.quiz || null;
    let index = 0;
    let remaining = null;
    let questionRemaining = null;
    let tick = null;
    let submitting = false;
    let flushCurrent = () => {};
    const draft = {};
    let richCleanups = [];

    const clearRich = () => {
      for (const cleanup of richCleanups.splice(0)) cleanup();
    };

    const showError = (err) => {
      error.textContent = err instanceof Error ? err.message : String(err);
    };

    function stopTimer() {
      if (tick) clearInterval(tick);
      tick = null;
    }

    function startTimers() {
      stopTimer();
      if (!quiz || quiz.submitted || !quiz.timed) {
        timer.textContent = quiz?.timed ? "" : "";
        return;
      }
      if (quiz.timeLimitSeconds) {
        const elapsed = quiz.startedAt ? Math.floor((Date.now() - quiz.startedAt) / 1000) : 0;
        remaining = Math.max(0, quiz.timeLimitSeconds - elapsed);
      } else remaining = null;
      questionRemaining = quiz.perQuestionSeconds || null;
      const render = () => {
        const parts = [];
        if (remaining != null) parts.push(`Quiz ${formatTime(remaining)}`);
        if (questionRemaining != null) parts.push(`Question ${formatTime(questionRemaining)}`);
        timer.textContent = parts.join(" · ");
      };
      render();
      tick = setInterval(() => {
        if (remaining != null) remaining -= 1;
        if (questionRemaining != null) questionRemaining -= 1;
        render();
        if (remaining != null && remaining <= 0) {
          submitQuiz(true).catch(showError);
          return;
        }
        if (questionRemaining != null && questionRemaining <= 0) {
          expireQuestion().catch(showError);
        }
      }, 1000);
    }

    function currentAnswer(question) {
      if (draft[question.id]) return draft[question.id];
      if (quiz?.answers?.[question.id]) return quiz.answers[question.id];
      if (question.type === "coding") return { code: question.starterCode || "" };
      if (question.type === "short_answer") return { text: "" };
      return {};
    }

    function renderQuestion() {
      flushCurrent = () => {};
      clearRich();
      stage.replaceChildren();
      error.textContent = "";
      if (!quiz) return;
      if (quiz.submitted && quiz.result) {
        stopTimer();
        timer.textContent = "";
        status.textContent = quiz.title;
        const summary = el("div", { class: "quiz-result" });
        summary.append(el("h2", { text: `Score ${quiz.result.correct} / ${quiz.result.total}` }));
        if (quiz.teachingUpdate?.content) {
          richCleanups.push(mountRichText(summary, quiz.teachingUpdate.content, signal, "teaching-followup"));
        }
        if (!embedded && options.onDone) {
          const back = el("button", { type: "button", class: "quiz-button", text: "Back to topics" });
          back.addEventListener("click", () => options.onDone(), { signal });
          summary.append(back);
        }
        stage.append(summary);
        for (const item of quiz.result.items) {
          const question = quiz.questions.find(entry => entry.id === item.id);
          const card = el("article", { class: "quiz-card" });
          richCleanups.push(mountRichText(card, question.prompt, signal, "quiz-prompt"));
          card.append(el("p", { class: item.correct ? "ok" : "bad", text: item.correct ? "Correct" : "Incorrect" }));
          if (!item.correct && item.expected) richCleanups.push(mountRichText(card, `Expected: ${item.expected}`, signal));
          if (item.stdout) card.append(el("pre", { text: item.stdout }));
          if (question.explanation) richCleanups.push(mountRichText(card, question.explanation, signal, "quiz-explain"));
          stage.append(card);
        }
        options.onSubmitted?.(quiz);
        return;
      }

      const question = quiz.questions[index];
      status.textContent = `${quiz.title} · question ${index + 1} of ${quiz.questions.length}`;
      const card = el("article", { class: "quiz-card" });
      richCleanups.push(mountRichText(card, question.prompt, signal, "quiz-prompt"));
      if (question.type === "multiple_choice") {
        const choices = el("div", { class: "choices" });
        const selected = currentAnswer(question).choiceIndex;
        question.choices.forEach((choice, choiceIndex) => {
          const choose = () => {
            draft[question.id] = { choiceIndex };
            ctx.call("answer", { questionId: question.id, answer: draft[question.id] }).catch(showError);
            renderQuestion();
          };
          if (hasDiagramFence(choice)) {
            const wrap = el("div", { class: selected === choiceIndex ? "quiz-choice is-selected" : "quiz-choice" });
            richCleanups.push(mountRichText(wrap, choice, signal));
            const button = el("button", { type: "button", class: "quiz-button", text: "Choose this figure" });
            button.addEventListener("click", choose, { signal });
            wrap.append(button);
            choices.append(wrap);
            return;
          }
          const button = el("button", {
            type: "button",
            class: selected === choiceIndex ? "quiz-choice is-selected" : "quiz-choice",
            text: choice,
          });
          button.addEventListener("click", choose, { signal });
          choices.append(button);
        });
        card.append(choices);
      } else if (question.type === "short_answer") {
        const input = el("textarea", { class: "quiz-input", placeholder: "Short answer" });
        input.value = currentAnswer(question).text || "";
        const sync = () => { draft[question.id] = { text: input.value }; };
        input.addEventListener("input", sync, { signal });
        input.addEventListener("change", sync, { signal });
        flushCurrent = sync;
        card.append(input);
      } else {
        card.append(el("p", { class: "quiz-meta", text: `Language: ${question.language}` }));
        const input = el("textarea", { class: "quiz-input quiz-code" });
        input.value = currentAnswer(question).code || "";
        const sync = () => { draft[question.id] = { code: input.value }; };
        input.addEventListener("input", sync, { signal });
        input.addEventListener("change", sync, { signal });
        flushCurrent = sync;
        card.append(input);
      }
      const nav = el("div", { class: "quiz-nav" });
      if (index > 0) {
        const prev = el("button", { type: "button", class: "quiz-button", text: "Previous" });
        prev.addEventListener("click", () => { flushCurrent(); saveDraft(question); index -= 1; startTimers(); renderQuestion(); }, { signal });
        nav.append(prev);
      }
      if (index < quiz.questions.length - 1) {
        const next = el("button", { type: "button", class: "quiz-button quiz-button-primary", text: "Next" });
        next.addEventListener("click", () => { flushCurrent(); saveDraft(question); index += 1; startTimers(); renderQuestion(); }, { signal });
        nav.append(next);
      } else {
        const submit = el("button", { type: "button", class: "quiz-button quiz-button-primary", text: "Submit quiz" });
        submit.addEventListener("click", () => submitQuiz(false).catch(showError), { signal });
        nav.append(submit);
      }
      card.append(nav);
      stage.append(card);
    }

    function saveDraft(question) {
      const answer = draft[question.id];
      if (!answer) return;
      ctx.call("answer", { questionId: question.id, answer }).catch(showError);
    }

    async function expireQuestion() {
      if (!quiz || quiz.submitted) return;
      stopTimer();
      const question = quiz.questions[index];
      if (question && !draft[question.id] && !quiz.answers[question.id]) {
        draft[question.id] = { timedOut: true };
        await ctx.call("answer", { questionId: question.id, answer: draft[question.id] });
      } else if (question) {
        saveDraft(question);
      }
      if (index < quiz.questions.length - 1) {
        index += 1;
        startTimers();
        renderQuestion();
        return;
      }
      await submitQuiz(true);
    }

    async function submitQuiz(timedOut) {
      if (!quiz || quiz.submitted || submitting) return;
      submitting = true;
      flushCurrent();
      stopTimer();
      const question = quiz.questions[index];
      if (question) saveDraft(question);
      if (timedOut) {
        for (const item of quiz.questions) {
          if (!draft[item.id] && !quiz.answers[item.id]) {
            await ctx.call("answer", { questionId: item.id, answer: { timedOut: true } });
          }
        }
      }
      try {
        const result = await ctx.call("submit");
        quiz = result.quiz;
        quiz.result = result.result;
        quiz.teachingUpdate = result.teaching || quiz.teachingUpdate;
        renderQuestion();
      } catch (err) {
        submitting = false;
        showError(err);
        startTimers();
      }
    }

    async function loadQuiz() {
      if (!quiz) {
        const info = await ctx.call("status");
        quiz = info.quiz && (!options.quizId || info.quiz.id === options.quizId) ? info.quiz : null;
      }
      if (!quiz) {
        status.textContent = "No quiz is ready.";
        return;
      }
      index = 0;
      startTimers();
      renderQuestion();
    }

    loadQuiz().catch(showError);
    return () => {
      stopTimer();
      clearRich();
      root.remove();
    };
  }

  function mountTeachingOffer(container, tool) {
    const wrap = el("div", { class: "teaching-quiz-offer" });
    container.append(wrap);
    let quiz = null;
    let player = null;
    const expectedId = quizIdFromTool(tool);

    const clearPlayer = () => {
      if (player) player();
      player = null;
    };

    const renderOffer = () => {
      clearPlayer();
      wrap.replaceChildren();
      wrap.classList.remove("is-open");
      const heading = el("strong");
      const body = el("p");
      const button = el("button", { type: "button", class: "quiz-button quiz-button-primary" });
      wrap.append(heading, body, button);

      if (tool.state === "output-error") {
        heading.textContent = "Quiz offer failed";
        body.textContent = tool.errorText || "The teacher could not create this quiz.";
        button.hidden = true;
        return;
      }
      if (tool.state !== "output-available") {
        heading.textContent = "Preparing quiz";
        body.textContent = "The teaching quiz will appear here.";
        button.hidden = true;
        return;
      }
      heading.textContent = quiz?.title || "Teaching quiz";
      if (quiz?.submitted && quiz.teachingUpdate) {
        body.textContent = quiz.teachingUpdate.content;
        button.textContent = "Review quiz";
        button.hidden = false;
        button.addEventListener("click", () => openQuiz(true), { signal: tool.signal });
        return;
      }
      body.textContent = "Take the quiz here. The lesson continues from your score.";
      button.textContent = quiz?.buttonLabel || buttonLabelFromTool(tool);
      button.hidden = false;
      button.addEventListener("click", () => openQuiz(false), { signal: tool.signal });
    };

    const openQuiz = (review) => {
      clearPlayer();
      wrap.replaceChildren();
      wrap.classList.add("is-open");
      player = mountQuizPlayer(wrap, {
        signal: tool.signal,
        embedded: true,
        quizId: expectedId,
        quiz: review ? quiz : quiz,
        onSubmitted: (next) => { quiz = next; },
      });
    };

    const refresh = async () => {
      try {
        const info = await ctx.call("status");
        quiz = info.quiz && (!expectedId || info.quiz.id === expectedId) ? info.quiz : quiz;
      } catch {
        quiz = null;
      }
      if (wrap.classList.contains("is-open") && quiz && !quiz.submitted) return;
      if (wrap.classList.contains("is-open") && quiz?.submitted) {
        openQuiz(true);
        return;
      }
      renderOffer();
    };

    const stop = ctx.onNotification(event => {
      if (event.topic === "quiz-scored" || event.topic === "quiz-offered") refresh();
    });
    refresh();
    return () => {
      stop();
      clearPlayer();
      wrap.remove();
    };
  }

  for (const toolName of ["quiz_offer", "quiz_start", "quiz_generate"]) {
    ctx.registerToolRenderer({
      toolName,
      mount(container, tool) {
        return mountTeachingOffer(container, tool);
      },
    });
  }

  function mountChoiceEditor(container, context, publish) {
    const wrap = el("div", { class: "choices" });
    const choices = context.input.payload.choices || [];
    let selected = context.answer?.status === "ready" ? context.answer.value.choiceIndex : null;
    const cleanups = [];
    const buttons = choices.map((choice, index) => {
      const button = el("button", { type: "button", class: selected === index ? "quiz-choice is-selected" : "quiz-choice", text: choice });
      button.addEventListener("click", () => {
        if (!context.active) return;
        selected = index;
        buttons.forEach((item, itemIndex) => {
          item.classList.toggle("is-selected", itemIndex === selected);
        });
        publish({ status: "ready", value: { choiceIndex: selected } });
      });
      wrap.append(button);
      return button;
    });
    container.append(wrap);
    if (selected != null) publish({ status: "ready", value: { choiceIndex: selected } });
    else publish({ status: "empty" });
    return {
      update(next) {
        context = next;
        if (next.answer?.status === "ready") selected = next.answer.value.choiceIndex;
      },
      focus() { buttons[0]?.focus(); },
      dispose() {
        for (const cleanup of cleanups) cleanup();
        wrap.remove();
      },
    };
  }

  function mountTextEditor(container, context, publish, field, multiline) {
    const input = el(multiline ? "textarea" : "input", { class: "quiz-input", placeholder: field === "code" ? "Write your code" : "Short answer" });
    const current = context.answer?.status === "ready" || context.answer?.status === "unready"
      ? context.answer.value[field]
      : (field === "code" ? context.input.payload.starterCode || "" : "");
    input.value = current || "";
    const sync = () => {
      const value = input.value;
      publish(value.trim() ? { status: "ready", value: { [field]: value } } : { status: "unready", value: { [field]: value } });
    };
    input.addEventListener("input", sync);
    container.append(input);
    sync();
    return {
      update(next) {
        context = next;
        input.disabled = !next.active;
      },
      focus() { input.focus(); },
      dispose() { input.remove(); },
    };
  }

  ctx.registerQuestionRenderer({
    id: "quiz-mc",
    supportedContractVersions: [1],
    mountAnswerEditor(container, context) {
      return mountChoiceEditor(container, context, context.onChange);
    },
    formatGradingBadge(grading) {
      if (grading && "result" in grading) return { text: grading.result.correct ? "Correct" : "Incorrect" };
    },
  });
  ctx.registerQuestionRenderer({
    id: "quiz-short",
    supportedContractVersions: [1],
    mountAnswerEditor(container, context) {
      return mountTextEditor(container, context, context.onChange, "text", true);
    },
    formatGradingBadge(grading) {
      if (grading && "result" in grading) return { text: grading.result.correct ? "Correct" : "Incorrect" };
    },
  });
  ctx.registerQuestionRenderer({
    id: "quiz-code",
    supportedContractVersions: [1],
    mountQuestion(container, context) {
      container.append(el("p", { class: "quiz-meta", text: `Language: ${context.input.payload.language}` }));
    },
    mountAnswerEditor(container, context) {
      return mountTextEditor(container, context, context.onChange, "code", true);
    },
    formatGradingBadge(grading) {
      if (grading && "result" in grading) return { text: grading.result.correct ? "Correct" : "Check output" };
    },
  });

  ctx.registerView({
    id: "quiz",
    name: "Teaching quiz",
    async mount(container, signal) {
      container.classList.add("teaching-quiz", "teaching-quiz-page");
      const heading = el("h1", { text: "Teaching drills" });
      const lead = el("p", { class: "quiz-lead", text: "Choose a teaching topic, then complete that drill." });
      const error = el("p", { role: "alert" });
      const catalog = el("div", { class: "drill-catalog" });
      const playerHost = el("div", { class: "drill-player" });
      container.append(heading, lead, error, catalog, playerHost);

      let player = null;
      const showError = (err) => {
        error.textContent = err instanceof Error ? err.message : String(err);
      };

      function clearPlayer() {
        if (player) player();
        player = null;
        playerHost.replaceChildren();
      }

      function showCatalog() {
        clearPlayer();
        catalog.hidden = false;
        lead.hidden = false;
      }

      async function startDrill(topicId) {
        error.textContent = "";
        try {
          const result = await ctx.call("start-drill", { topicId });
          catalog.hidden = true;
          lead.hidden = true;
          clearPlayer();
          player = mountQuizPlayer(playerHost, {
            signal,
            quiz: result.quiz,
            onDone: showCatalog,
          });
        } catch (err) {
          showError(err);
        }
      }

      try {
        const info = await ctx.call("list-drills");
        for (const subject of info.subjects || []) {
          const section = el("section", { class: "drill-subject" });
          section.append(el("h2", { text: subject.title }));
          const list = el("div", { class: "drill-topics" });
          for (const topic of subject.topics || []) {
            const button = el("button", { type: "button", class: "drill-topic" });
            button.append(
              el("strong", { text: topic.title }),
              el("span", { text: `${topic.questionCount} questions` }),
            );
            button.addEventListener("click", () => startDrill(topic.id), { signal });
            list.append(button);
          }
          section.append(list);
          catalog.append(section);
        }
      } catch (err) {
        showError(err);
      }

      return () => {
        clearPlayer();
        container.replaceChildren();
      };
    },
  });

  ctx.registerAction({
    id: "open-quiz",
    name: "Open teaching quiz",
    run: () => ctx.app.openView("quiz"),
  });
  ctx.placeAction({ id: "quiz-sidebar", actionId: "open-quiz", location: "sidebar" });
}
