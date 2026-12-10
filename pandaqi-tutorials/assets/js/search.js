// Hugo builds the search index and the client module. This file only renders
// the results and keeps the query in the URL.
(() => {
  const roots = Array.from(document.querySelectorAll("[data-search-page]"));
  if (roots.length === 0) return;

  const clients = new Map();
  const getClient = (url) => {
    if (!url) return Promise.reject(new Error("Search is not enabled"));
    if (!clients.has(url)) {
      clients.set(
        url,
        import(url).then(async ({ createSearch }) => {
          const client = createSearch();
          await client.init();
          return client;
        }),
      );
    }
    return clients.get(url);
  };

  const normalize = (value) =>
    String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

  const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Add <mark> around matching words without putting query text into innerHTML.
  const addHighlighted = (element, text, query) => {
    const source = String(text ?? "");
    const words = normalize(query).split(/\s+/).filter((word) => word.length > 1);
    if (!source || words.length === 0) {
      element.textContent = source;
      return;
    }

    let pattern;
    try {
      pattern = new RegExp(`(${words.map(escapeRegExp).join("|")})`, "gi");
    } catch {
      element.textContent = source;
      return;
    }

    let last = 0;
    for (const match of source.matchAll(pattern)) {
      const index = match.index ?? 0;
      if (index > last) element.append(document.createTextNode(source.slice(last, index)));
      const mark = document.createElement("mark");
      mark.textContent = match[0];
      element.append(mark);
      last = index + match[0].length;
    }
    if (last < source.length) element.append(document.createTextNode(source.slice(last)));
  };

  const createResult = (result, query) => {
    const item = document.createElement("li");
    item.className = "search-result";

    const heading = document.createElement("h2");
    heading.className = "search-result-title";
    const link = document.createElement("a");
    link.href = result.url || result.pageUrl || "#";
    addHighlighted(
      link,
      result.title || result.pageCrumbs?.[result.pageCrumbs.length - 1] || result.url || "",
      query,
    );
    heading.append(link);

    const card = document.createElement("div");
    card.className = "search-result-card";

    const body = document.createElement("div");
    body.className = "search-result-body";

    const crumbs = [...(result.pageCrumbs || []), ...(result.localCrumbs || [])]
      .filter(Boolean)
      .join(" › ");
    if (crumbs) {
      const meta = document.createElement("p");
      meta.className = "search-result-meta";
      meta.textContent = crumbs;
      body.append(meta);
    }

    const excerpt = document.createElement("p");
    excerpt.className = "search-result-excerpt";
    addHighlighted(excerpt, result.snippet || "", query);
    body.append(excerpt);
    card.append(body);
    item.append(heading, card);
    return item;
  };

  const setup = (root) => {
    const clientUrl = root.dataset.searchClient || "";
    const form = root.querySelector("[data-search-form]");
    const input = root.querySelector("[data-search-input]");
    const status = root.querySelector("[data-search-status]");
    const list = root.querySelector("[data-search-results]");
    const more = root.querySelector("[data-search-more]");
    const pageSize = Math.max(1, Number(root.dataset.pageSize) || 10);
    const labels = {
      loading: root.dataset.labelLoading || "Searching…",
      result: root.dataset.labelResult || "result for",
      results: root.dataset.labelResults || "results for",
      none: root.dataset.labelNone || "No results found.",
      unavailable: root.dataset.labelUnavailable || "Search is unavailable right now.",
    };

    if (!clientUrl || !input) return;

    let query = "";
    let results = [];
    let total = 0;
    let requestId = 0;
    let timer = 0;

    const setStatus = (text) => {
      if (status) status.textContent = text;
    };

    const updateUrl = (value) => {
      const url = new URL(window.location.href);
      if (value) url.searchParams.set("q", value);
      else url.searchParams.delete("q");
      window.history.replaceState(null, "", url);
    };

    const search = async (term, append = false) => {
      const clean = String(term ?? "").trim();
      query = clean;
      const current = ++requestId;

      if (!append) {
        results = [];
        total = 0;
        if (list) list.replaceChildren();
        if (more) more.hidden = true;
      }

      if (!clean) {
        setStatus("");
        updateUrl("");
        return;
      }

      setStatus(labels.loading);
      try {
        const client = await getClient(clientUrl);
        if (current !== requestId) return;
        const response = await client.search(clean, {
          limit: pageSize,
          offset: append ? results.length : 0,
        });
        if (current !== requestId) return;

        const batch = Array.isArray(response.results) ? response.results : [];
        if (!append) results = [];
        results.push(...batch);
        total = Number(response.total) || results.length;

        if (list) {
          for (const result of batch) list.append(createResult(result, clean));
        }

        if (total === 0) {
          setStatus(labels.none);
        } else {
          setStatus(`${total} ${total === 1 ? labels.result : labels.results} “${clean}”`);
        }
        if (more) more.hidden = results.length >= total;
        updateUrl(clean);
      } catch {
        if (current === requestId) setStatus(labels.unavailable);
      }
    };

    form?.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (value && value === query && results.length > 0) {
        window.location.assign(results[0].url || results[0].pageUrl || "#");
        return;
      }
      void search(value);
    });

    input.addEventListener("input", () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void search(input.value), 200);
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        input.value = "";
        void search("");
        return;
      }
      if (event.key === "ArrowDown") {
        const first = list?.querySelector("a");
        if (first) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    list?.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const links = Array.from(list.querySelectorAll("a"));
      const index = links.indexOf(document.activeElement);
      if (index < 0) return;
      const next = event.key === "ArrowDown" ? links[index + 1] : links[index - 1];
      if (next) {
        event.preventDefault();
        next.focus();
      }
    });

    more?.addEventListener("click", () => void search(query, true));

    const params = new URLSearchParams(window.location.search);
    const initial = params.get("q") || params.get("query") || "";
    if (initial) {
      input.value = initial;
      void search(initial);
    } else {
      input.focus();
    }
  };

  roots.forEach(setup);

  // The quiz surface opens the same search in a dialog from the header.
  const dialog = document.querySelector("[data-search-dialog]");
  const triggers = Array.from(document.querySelectorAll("[data-search-open]"));
  if (dialog && triggers.length > 0) {
    let lastTrigger = triggers[0];
    const openDialog = (trigger) => {
      if (dialog.open) return;
      lastTrigger = trigger;
      trigger.closest("[data-menu-dialog]")?.close();
      dialog.showModal();
      dialog.querySelector("[data-search-input]")?.focus();
    };

    for (const trigger of triggers) {
      trigger.addEventListener("click", (event) => {
        event.preventDefault();
        openDialog(trigger);
      });
    }

    dialog.querySelector("[data-search-close]")?.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => lastTrigger.focus());
  }
})();
