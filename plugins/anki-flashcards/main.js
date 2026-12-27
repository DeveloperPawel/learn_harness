import { mountDiagramPlayer } from "../mermaid-diagrams/src/player.js";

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

function layoutOf(note) {
  if (note?.layout && Array.isArray(note.layout.front) && Array.isArray(note.layout.back)) {
    return note.layout;
  }
  return {
    front: [{ type: "text", content: note?.front || "", placement: "center", align: "left" }],
    back: [{ type: "text", content: note?.back || "", placement: "center", align: "left" }],
  };
}

export function activate(ctx) {
  ctx.registerView({
    id: "library",
    name: "Anki flashcards",
    async mount(container, signal) {
      container.classList.add("anki-flashcards");
      const heading = el("h1", { text: "Anki flashcards" });
      const status = el("p");
      const error = el("p", { role: "alert" });

      const decksHeading = el("h2", { text: "Decks" });
      const deckForm = el("form");
      const deckName = el("input", { placeholder: "Deck name, e.g. Biology" });
      const deckButton = el("button", { type: "submit", text: "Create deck" });
      deckForm.append(deckName, deckButton);
      const deckList = el("div", { class: "anki-decks" });

      const cardsHeading = el("h2", { text: "Cards" });
      const noteForm = el("form");
      const noteDeck = el("select", { "aria-label": "Deck" });
      const front = el("textarea", { placeholder: "Front" });
      const back = el("textarea", { placeholder: "Back" });
      const tags = el("input", { placeholder: "Tags, comma separated" });
      const noteButton = el("button", { type: "submit", text: "Create card" });
      noteForm.append(noteDeck, front, back, tags, noteButton);
      const search = el("input", { placeholder: "Search Anki, e.g. deck:Default mitochondria" });
      const list = el("div", { class: "anki-cards" });
      container.append(
        heading,
        status,
        error,
        decksHeading,
        deckForm,
        deckList,
        cardsHeading,
        noteForm,
        search,
        list,
      );

      const mediaCache = new Map();
      const cleanups = [];

      const showError = (err) => {
        error.textContent = err instanceof Error ? err.message : String(err);
      };

      function fillDeckSelect(decks, selected) {
        const current = selected || noteDeck.value || "Default";
        noteDeck.replaceChildren();
        for (const deck of decks) {
          const option = el("option", { value: deck.name, text: deck.name });
          noteDeck.append(option);
        }
        if ([...noteDeck.options].some((option) => option.value === current)) {
          noteDeck.value = current;
        } else if (noteDeck.options.length) {
          noteDeck.value = noteDeck.options[0].value;
        }
      }

      async function mediaUrl(file) {
        if (!file) return "";
        if (mediaCache.has(file)) return mediaCache.get(file);
        const media = await ctx.call("get-media", { file });
        const url = `data:${media.mime};base64,${media.data}`;
        mediaCache.set(file, url);
        return url;
      }

      function disposeCard(card) {
        const items = card._cleanups || [];
        for (const cleanup of items.splice(0)) cleanup();
      }

      async function playAudio(file) {
        const url = await mediaUrl(file);
        if (!url) return;
        const audio = new Audio(url);
        await audio.play();
      }

      async function mountMarkdown(host, text) {
        if (ctx?.ui?.mountMarkdown) {
          const widget = ctx.ui.mountMarkdown(host, { text: text || "" }, { signal });
          return () => widget.dispose();
        }
        host.textContent = text || "";
        return () => {};
      }

      async function renderBlock(block) {
        const wrap = el("div", {
          class: `anki-block anki-block-${block.type || "text"} place-${block.placement || "below"} align-${block.align || "left"}`,
        });
        if (block.type === "text") {
          const host = el("div", { class: "anki-text" });
          wrap.append(host);
          wrap._cleanup = await mountMarkdown(host, block.content || "");
          return wrap;
        }
        if (block.type === "audio") {
          const button = el("button", { type: "button", text: block.language === "es" ? "Play Spanish audio" : "Play audio" });
          button.addEventListener("click", () => { playAudio(block.file).catch(showError); }, { signal });
          wrap.append(button);
          if (block.text) wrap.append(el("p", { class: "anki-audio-text", text: block.text }));
          return wrap;
        }
        if (block.type === "image" || block.type === "plot") {
          const image = el("img", { alt: block.alt || (block.type === "plot" ? "Plot" : "Card image") });
          wrap.append(image);
          image.src = await mediaUrl(block.file);
          return wrap;
        }
        if (block.type === "diagram") {
          const host = el("div", { class: "anki-diagram" });
          wrap.append(host);
          const player = mountDiagramPlayer(host, { source: block.source || "", signal, autoplay: true });
          wrap._cleanup = () => player.dispose();
          return wrap;
        }
        wrap.textContent = block.content || "";
        return wrap;
      }

      async function renderSide(host, blocks, autoplay) {
        host.replaceChildren();
        const cleanupsForSide = [];
        for (const block of blocks) {
          const node = await renderBlock(block);
          host.append(node);
          if (node._cleanup) cleanupsForSide.push(node._cleanup);
          if (autoplay && block.type === "audio" && block.file) {
            playAudio(block.file).catch(() => {});
          }
        }
        return () => {
          for (const cleanup of cleanupsForSide.splice(0)) cleanup();
        };
      }

      async function refresh() {
        if (signal.aborted) return;
        error.textContent = "";
        for (const cleanup of cleanups.splice(0)) cleanup();
        const info = await ctx.call("status");
        status.textContent = `${info.noteCount} notes in ${info.deckCount} decks`;
        const decks = await ctx.call("list-decks");
        fillDeckSelect(decks.decks);
        deckList.replaceChildren();
        for (const deck of decks.decks) {
          const row = el("article");
          const title = el("strong", { text: deck.name });
          const meta = el("p", { text: `${deck.noteCount} notes` });
          const open = el("button", { type: "button", text: "Show cards" });
          open.addEventListener("click", async () => {
            search.value = `deck:"${deck.name}"`;
            noteDeck.value = deck.name;
            try {
              await refresh();
            } catch (err) {
              showError(err);
            }
          }, { signal });
          const rename = el("button", { type: "button", text: "Rename" });
          rename.addEventListener("click", async () => {
            const nextName = window.prompt("Rename deck", deck.name);
            if (nextName == null || nextName.trim() === "" || nextName.trim() === deck.name) return;
            try {
              await ctx.call("rename-deck", { name: deck.name, new_name: nextName.trim() });
              if (noteDeck.value === deck.name) noteDeck.value = nextName.trim();
              if (search.value === `deck:"${deck.name}"`) search.value = `deck:"${nextName.trim()}"`;
              await refresh();
            } catch (err) {
              showError(err);
            }
          }, { signal });
          const remove = el("button", { type: "button", text: "Delete" });
          remove.disabled = deck.name === "Default";
          remove.addEventListener("click", async () => {
            if (!window.confirm(`Delete deck ${deck.name}? Cards in this deck are removed with it.`)) return;
            try {
              await ctx.call("delete-deck", { name: deck.name });
              if (search.value === `deck:"${deck.name}"`) search.value = "";
              await refresh();
            } catch (err) {
              showError(err);
            }
          }, { signal });
          row.append(title, meta, open, rename, remove);
          deckList.append(row);
        }

        const result = await ctx.call("search-notes", { query: search.value.trim(), limit: 50 });
        list.replaceChildren();
        for (const note of result.notes) {
          const layout = layoutOf(note);
          const card = el("article", { class: "anki-card" });
          const meta = el("p", { class: "anki-meta", text: `#${note.id} · ${note.deck}${note.tags.length ? " · " + note.tags.join(", ") : ""}` });
          const frontHost = el("div", { class: "anki-side anki-front" });
          const backHost = el("div", { class: "anki-side anki-back" });
          backHost.hidden = true;
          const show = el("button", { type: "button", text: "Show answer" });
          const edit = el("button", { type: "button", text: "Edit" });
          const remove = el("button", { type: "button", text: "Delete" });
          card.append(meta, frontHost, backHost, show, edit, remove);
          list.append(card);

          const cardCleanups = [];
          card._cleanups = cardCleanups;
          cleanups.push(() => disposeCard(card));
          const onlyCard = result.notes.length === 1;
          cardCleanups.push(await renderSide(frontHost, layout.front, onlyCard));

          show.addEventListener("click", async () => {
            const revealing = backHost.hidden;
            backHost.hidden = !revealing;
            show.textContent = revealing ? "Hide answer" : "Show answer";
            if (revealing && !backHost.dataset.ready) {
              cardCleanups.push(await renderSide(backHost, layout.back, true));
              backHost.dataset.ready = "1";
            }
          }, { signal });

          edit.addEventListener("click", async () => {
            const nextFront = window.prompt("Front", note.front);
            if (nextFront == null) return;
            const nextBack = window.prompt("Back", note.back);
            if (nextBack == null) return;
            const nextDeck = window.prompt("Deck", note.deck);
            if (nextDeck == null) return;
            try {
              await ctx.call("update-note", {
                id: note.id,
                front: nextFront,
                back: nextBack,
                deck: nextDeck,
              });
              await refresh();
            } catch (err) {
              showError(err);
            }
          }, { signal });
          remove.addEventListener("click", async () => {
            if (!window.confirm(`Delete card #${note.id}?`)) return;
            try {
              await ctx.call("delete-note", { id: note.id });
              await refresh();
            } catch (err) {
              showError(err);
            }
          }, { signal });
        }
      }

      deckForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
          await ctx.call("create-deck", { name: deckName.value });
          deckName.value = "";
          await refresh();
        } catch (err) {
          showError(err);
        }
      }, { signal });

      noteForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
          await ctx.call("create-note", {
            deck: noteDeck.value,
            front: front.value,
            back: back.value,
            tags: tags.value.split(",").map((tag) => tag.trim()).filter(Boolean),
          });
          front.value = "";
          back.value = "";
          await refresh();
        } catch (err) {
          showError(err);
        }
      }, { signal });

      search.addEventListener("change", () => { refresh().catch(showError); }, { signal });
      await refresh();
      return () => {
        for (const cleanup of cleanups.splice(0)) cleanup();
        container.replaceChildren();
      };
    },
  });
  ctx.registerAction({
    id: "open-library",
    name: "Open Anki flashcards",
    run: () => ctx.app.openView("library"),
  });
  ctx.placeAction({ id: "anki-sidebar", actionId: "open-library", location: "sidebar" });
  ctx.placeAction({ id: "anki-session", actionId: "open-library", location: "top-bar", sessions: ["teaching", "practice"] });
}
