export function activate(ctx) {
  ctx.registerView({
    id: "library",
    name: "Anki flashcards",
    async mount(container, signal) {
      container.classList.add("anki-flashcards");
      const heading = document.createElement("h1");
      heading.textContent = "Anki flashcards";
      const status = document.createElement("p");
      const error = document.createElement("p");
      error.setAttribute("role", "alert");

      const decksHeading = document.createElement("h2");
      decksHeading.textContent = "Decks";
      const deckForm = document.createElement("form");
      const deckName = document.createElement("input");
      deckName.placeholder = "Deck name, e.g. Biology";
      const deckButton = document.createElement("button");
      deckButton.type = "submit";
      deckButton.textContent = "Create deck";
      deckForm.append(deckName, deckButton);
      const deckList = document.createElement("div");
      deckList.className = "anki-decks";

      const cardsHeading = document.createElement("h2");
      cardsHeading.textContent = "Cards";
      const noteForm = document.createElement("form");
      const noteDeck = document.createElement("select");
      noteDeck.setAttribute("aria-label", "Deck");
      const front = document.createElement("textarea");
      front.placeholder = "Front";
      const back = document.createElement("textarea");
      back.placeholder = "Back";
      const tags = document.createElement("input");
      tags.placeholder = "Tags, comma separated";
      const noteButton = document.createElement("button");
      noteButton.type = "submit";
      noteButton.textContent = "Create card";
      noteForm.append(noteDeck, front, back, tags, noteButton);
      const search = document.createElement("input");
      search.placeholder = "Search Anki, e.g. deck:Default mitochondria";
      const list = document.createElement("div");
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

      const showError = (err) => {
        error.textContent = err instanceof Error ? err.message : String(err);
      };

      function fillDeckSelect(decks, selected) {
        const current = selected || noteDeck.value || "Default";
        noteDeck.replaceChildren();
        for (const deck of decks) {
          const option = document.createElement("option");
          option.value = deck.name;
          option.textContent = deck.name;
          noteDeck.append(option);
        }
        if ([...noteDeck.options].some((option) => option.value === current)) {
          noteDeck.value = current;
        } else if (noteDeck.options.length) {
          noteDeck.value = noteDeck.options[0].value;
        }
      }

      async function refresh() {
        if (signal.aborted) return;
        error.textContent = "";
        const info = await ctx.call("status");
        status.textContent = `${info.noteCount} notes in ${info.deckCount} decks`;
        const decks = await ctx.call("list-decks");
        fillDeckSelect(decks.decks);
        deckList.replaceChildren();
        for (const deck of decks.decks) {
          const row = document.createElement("article");
          const title = document.createElement("strong");
          title.textContent = deck.name;
          const meta = document.createElement("p");
          meta.textContent = `${deck.noteCount} notes`;
          const open = document.createElement("button");
          open.type = "button";
          open.textContent = "Show cards";
          open.addEventListener("click", async () => {
            search.value = `deck:"${deck.name}"`;
            noteDeck.value = deck.name;
            try {
              await refresh();
            } catch (err) {
              showError(err);
            }
          }, { signal });
          const rename = document.createElement("button");
          rename.type = "button";
          rename.textContent = "Rename";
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
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "Delete";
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
          const card = document.createElement("article");
          const title = document.createElement("strong");
          title.textContent = note.front;
          const answer = document.createElement("p");
          answer.textContent = note.back;
          const meta = document.createElement("p");
          meta.textContent = `#${note.id} · ${note.deck}${note.tags.length ? " · " + note.tags.join(", ") : ""}`;
          const edit = document.createElement("button");
          edit.type = "button";
          edit.textContent = "Edit";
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
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "Delete";
          remove.addEventListener("click", async () => {
            if (!window.confirm(`Delete card #${note.id}?`)) return;
            try {
              await ctx.call("delete-note", { id: note.id });
              await refresh();
            } catch (err) {
              showError(err);
            }
          }, { signal });
          card.append(title, answer, meta, edit, remove);
          list.append(card);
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
      return () => container.replaceChildren();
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
