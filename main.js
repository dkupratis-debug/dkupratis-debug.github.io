(function () {
  var KEY = "theme";
  var root = document.documentElement;

  function storedTheme() {
    try {
      var value = localStorage.getItem(KEY);
      return value === "light" || value === "dark" ? value : null;
    } catch (err) {
      return null;
    }
  }

  function systemTheme() {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#f4f1e9" : "#0b131f");
  }

  var toggle = document.getElementById("theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      try {
        localStorage.setItem(KEY, next);
      } catch (err) {}
      applyTheme(next);
    });
  }

  var scheme = window.matchMedia("(prefers-color-scheme: light)");
  if (scheme.addEventListener) {
    scheme.addEventListener("change", function () {
      if (!storedTheme()) applyTheme(systemTheme());
    });
  }

  var nodes = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var observer = null;

  function prefersReduce() {
    return reduce.matches || !("IntersectionObserver" in window);
  }

  function armMotion() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (prefersReduce()) {
      root.classList.remove("motion");
      nodes.forEach(function (el) {
        el.classList.remove("pending");
        el.classList.add("is-in");
      });
      return;
    }

    var viewH = window.innerHeight || root.clientHeight || 800;
    nodes.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      var inView = rect.bottom > 0 && rect.top < viewH - 24;
      if (inView) {
        el.classList.add("is-in");
        el.classList.remove("pending");
      } else if (!el.classList.contains("is-in")) {
        el.classList.add("pending");
      }
    });
    root.classList.add("motion");

    observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -5% 0px", threshold: 0.12 }
    );
    nodes.forEach(function (el) {
      if (el.classList.contains("pending") && !el.classList.contains("is-in")) observer.observe(el);
    });
  }

  document.addEventListener("focusin", function (event) {
    var el = event.target.closest && event.target.closest(".reveal");
    if (el) el.classList.add("is-in");
  });

  if (reduce.addEventListener) reduce.addEventListener("change", armMotion);
  armMotion();

  var animation = document.getElementById("workbench-animation");
  var animationToggle = document.getElementById("workbench-toggle");
  var animationStatus = document.getElementById("workbench-status");
  if (animation && animationToggle && animationStatus) {
    var introObserver = null;
    var automaticPlayback = false;

    function updateAnimationLabel() {
      if (animation.ended) {
        animationToggle.textContent = "Replay animation";
      } else {
        animationToggle.textContent = animation.paused ? "Play animation" : "Pause animation";
      }
    }

    function startAnimation(automatic) {
      automaticPlayback = automatic;
      animationStatus.textContent = "";
      if (animation.ended) animation.currentTime = 0;
      animation.play().catch(function (error) {
        if (!automatic && error.name !== "AbortError") {
          animationStatus.textContent = "The dispatch animation could not play.";
        }
      });
    }

    function stopWatchingIntro() {
      if (introObserver) {
        introObserver.disconnect();
        introObserver = null;
      }
    }

    animation.addEventListener("play", updateAnimationLabel);
    animation.addEventListener("pause", updateAnimationLabel);
    animation.addEventListener("ended", updateAnimationLabel);
    animationToggle.addEventListener("click", function () {
      stopWatchingIntro();
      if (!animation.paused) {
        animation.pause();
        return;
      }
      startAnimation(false);
    });
    animationToggle.hidden = false;

    if (!prefersReduce() && !(navigator.connection && navigator.connection.saveData)) {
      introObserver = new IntersectionObserver(function (entries) {
        if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
        stopWatchingIntro();
        if (!document.hidden && !reduce.matches) startAnimation(true);
      }, { threshold: 0.55 });
      introObserver.observe(animation);
    }
    if (reduce.addEventListener) {
      reduce.addEventListener("change", function () {
        if (!reduce.matches) return;
        stopWatchingIntro();
        if (automaticPlayback) animation.pause();
      });
    }
  }

  // Give the illustration a working view switch without depending on JS for the main scene.
  var scene = document.getElementById("landscape");
  var plan = document.getElementById("plan");
  var viewButton = document.getElementById("switch-view");
  if (scene && plan && viewButton) {
    viewButton.parentElement.hidden = false;
    viewButton.addEventListener("click", function () {
      scene.hidden = !scene.hidden;
      plan.hidden = !scene.hidden;
      viewButton.setAttribute("aria-pressed", String(scene.hidden));
      viewButton.querySelector("span").textContent = plan.hidden ? "View blueprint" : "View landscape";
    });
  }

  // Draw only when the yard is visible. The still photograph is the fallback.
  function addWeather(canvas, pause) {
    var context = canvas.getContext("2d");
    if (!context || !window.IntersectionObserver || (navigator.connection && navigator.connection.saveData)) {
      scene.classList.add("scenery-paused");
      return;
    }
    var visible = false;
    var disabled = false;
    var last = 0;
    var frame = 0;
    var snow = Array.from({ length: 90 }, function () {
      return { x: Math.random(), y: Math.random(), z: .25 + Math.random() * .75, drift: Math.random() * 6 };
    });
    canvas.width = 1320;
    canvas.height = 777;

    function paint(time) {
      frame = requestAnimationFrame(paint);
      if (time - last < 33) return;
      var dt = Math.min(60, time - last) / 1000;
      last = time;
      context.clearRect(0, 0, 1320, 777);
      context.fillStyle = "#fcfdff";
      snow.forEach(function (flake) {
        flake.drift += dt * .9;
        flake.x -= (.022 + Math.sin(flake.drift) * .016) * flake.z * dt;
        flake.y += .096 * flake.z * dt;
        if (flake.y > 1) flake.y -= 1;
        if (flake.x < 0) flake.x += 1;
        context.globalAlpha = flake.z * .74;
        context.beginPath();
        context.arc(flake.x * 1320, flake.y * 777, .4 + 1.6 * flake.z, 0, Math.PI * 2);
        context.fill();
      });
    }
    function sync() {
      var idle = disabled || reduce.matches || document.hidden || !visible || scene.hidden;
      scene.classList.toggle("scenery-paused", idle);
      canvas.hidden = reduce.matches;
      pause.hidden = reduce.matches || scene.hidden;
      if (idle) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (!frame) frame = requestAnimationFrame(paint);
    }
    pause.addEventListener("click", function () {
      disabled = !disabled;
      pause.title = disabled ? "Resume scenery" : "Pause scenery";
      pause.setAttribute("aria-label", pause.title);
      pause.querySelector("path").setAttribute("d", disabled ? "M4 2 14 8 4 14Z" : "M4 2h3v12H4zm5 0h3v12H9z");
      sync();
    });
    var watch = new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      sync();
    });
    watch.observe(scene);
    viewButton.addEventListener("click", sync);
    if (reduce.addEventListener) reduce.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
  }

  if (document.getElementById("tour-nav")) {
    import("./tour.mjs?v=93c0c601d8c5").then(function (module) { module.mountTour(); }).catch(function () {
      // Existing demo links and the project index work without the optional tour.
    });
    addWeather(document.getElementById("snow"), document.getElementById("yard-motion"));
    var motion = document.getElementById("train-motion");
    var train = document.querySelector(".sunset");
    var stopped = false;
    function syncTrain() {
      motion.hidden = reduce.matches;
      train.classList.toggle("running", !reduce.matches && !document.hidden && !stopped);
      motion.title = stopped ? "Resume train" : "Pause train";
      motion.setAttribute("aria-label", motion.title);
      motion.querySelector("path").setAttribute("d", stopped ? "M4 2 14 8 4 14Z" : "M4 2h3v12H4zm5 0h3v12H9z");
    }
    motion.addEventListener("click", function () { stopped = !stopped; syncTrain(); });
    if (reduce.addEventListener) reduce.addEventListener("change", syncTrain);
    document.addEventListener("visibilitychange", syncTrain);
    syncTrain();
  }

  // Build the index from the visible work so a new project never needs a second listing.
  var finder = document.getElementById("finder");
  if (finder && typeof finder.showModal === "function") {
    var openFinder = document.getElementById("open-finder");
    var query = document.getElementById("project-query");
    var category = document.getElementById("project-group");
    var clear = document.getElementById("finder-clear");
    var results = document.getElementById("matches");
    var count = document.getElementById("match-count");

    function searchText(value) {
      return value.toLowerCase().replace(/[\s_-]+/g, " ").trim()
        .replace(/\bcyber security\b/g, "cybersecurity")
        .replace(/\bback end\b/g, "backend");
    }

    // Match the actual repository, not a mention of its name in a URL or label.
    function repository(link) {
      var match = /^https:\/\/github\.com\/dkupratis-debug\/([\w.-]+)(?:[/?#]|$)/i.exec(link.href);
      return match ? match[1].toLowerCase() : "";
    }

    var technologies = new Map();
    document.querySelectorAll(".stack-directory a[href]").forEach(function (link) {
      var repo = repository(link);
      var name = link.querySelector("span")?.firstChild?.textContent.trim();
      if (!repo || !name) return;
      if (!technologies.has(repo)) technologies.set(repo, []);
      technologies.get(repo).push(name);
    });

    // Keep job-search terminology tied to projects that demonstrate it.
    var projectTerms = new Map([
      ["api-test-suite", "api testing api tests contract testing"],
      ["ticket-triage-service", "backend"],
      ["status-monitor", "backend"],
      ["flaskappenhanced", "backend"]
    ]);
    var index = Array.from(document.querySelectorAll(
      ".lab-route, .project-card[id], .studio-security-item[id], .studio-archive-item[id]"
    )).map(function (item) {
      var lab = item.matches(".lab-route");
      var group = lab ? "Interactive labs" : item.closest("section[aria-labelledby]").querySelector("h2").textContent.trim();
      var name = item.querySelector("h3").textContent.trim();
      var repo = Array.from(item.querySelectorAll("a[href]"), repository).find(Boolean) || "";
      var stack = technologies.get(repo) || [];
      return {
        name: name,
        group: group,
        title: searchText(repo || name),
        keywords: searchText([group, repo, item.textContent, ...stack, projectTerms.get(repo)].join(" ")),
        url: lab ? item.getAttribute("href") : "#" + item.id
      };
    });
    // The portfolio itself is the HTML and CSS example in the developer stack.
    index.push({
      name: "Portfolio website",
      group: "Developer stack",
      title: "portfolio website",
      keywords: searchText(["portfolio website dkupratis-debug.github.io", ...(technologies.get("dkupratis-debug.github.io") || [])].join(" ")),
      url: "#portfolio-source"
    });

    // Each list starts with the example shown in the finder. Search stays local.
    var roles = [
      { name: "software engineering", hash: "#role-software", aliases: ["software engineer", "software developer"],
        projects: ["#ticket-triage", "#invoice-reconciliation", "#status-monitor-project", "#project-flaskappenhanced"] },
      { name: "qa automation", hash: "#role-qa", aliases: ["qa engineer", "quality assurance", "test automation", "sdet"],
        projects: ["#ci-regression-report", "#project-playwright-qa-demo", "#project-api-test-suite", "#project-support-qa-toolkit"] },
      { name: "support engineering", hash: "#role-support", aliases: ["support engineer", "technical support"],
        projects: ["#status-monitor-project", "#ticket-triage", "#project-log-watcher", "#project-support-qa-toolkit"] },
      { name: "defensive security", hash: "#role-security", aliases: ["cybersecurity", "security", "security engineer", "cybersecurity analyst"],
        projects: ["#access-review-diff", "/labs/recovery-review/", ...index.filter(function (item) {
          return item.group === "Defensive security" && item.url !== "#access-review-diff";
        }).map(function (item) { return item.url; })] }
    ];
    var picks = Array.from(document.querySelectorAll("#finder [data-role-query]"));
    var examples = Array.from(document.querySelectorAll("#finder [data-focus-role]"));
    var copyRole = document.getElementById("copy-role");
    var roleUrl = document.getElementById("role-url");
    var shareableRole;
    var copyRevision = 0;
    var copyTimer;
    function roleFor(phrase) {
      return roles.find(function (role) {
        return role.name === phrase || role.aliases.includes(phrase);
      });
    }
    function linkedRole() {
      return roles.find(function (role) { return role.hash === location.hash; });
    }
    function setRoleLink(role) {
      shareableRole = role;
      copyRevision++;
      clearTimeout(copyTimer);
      roleUrl.hidden = true;
      copyRole.hidden = !role;
      copyRole.textContent = "Copy role link";
    }
    copyRole.addEventListener("click", async function () {
      if (!shareableRole) return;
      var revision = ++copyRevision;
      var url = "https://dkupratis-debug.github.io/" + shareableRole.hash;
      clearTimeout(copyTimer);
      roleUrl.hidden = true;
      copyRole.textContent = "Copy role link";
      try {
        await navigator.clipboard.writeText(url);
        if (revision !== copyRevision) return;
        copyRole.textContent = "Copied ✓";
        copyTimer = setTimeout(function () { copyRole.textContent = "Copy role link"; }, 2000);
      } catch {
        if (revision !== copyRevision) return;
        roleUrl.value = url;
        roleUrl.hidden = false;
        roleUrl.focus();
        roleUrl.select();
      }
    });
    index.forEach(function (item) {
      roles.forEach(function (role) {
        if (role.projects.includes(item.url)) {
          item.keywords += " " + [role.name, ...role.aliases].join(" ");
        }
      });
    });
    new Set(index.map(function (item) { return item.group; })).forEach(function (group) {
      category.add(new Option(group, group));
    });

    function search() {
      var phrase = searchText(query.value);
      var role = roleFor(phrase);
      var terms = phrase.split(" ");
      var apiTesting = phrase === "api testing" || phrase === "api tests";
      var access = terms.includes("access");
      var filtered = index.map(function (item) {
        if (item.url !== "/labs/recovery-review/" || (!access && !terms.includes("restore"))) return item;
        var name = access ? "Access Review Diff" : "Restore Drill";
        return {
          ...item,
          name: item.name + " · " + name,
          keywords: item.keywords + " " + searchText(name),
          url: item.url + (access ? "#access" : "#files")
        };
      }).filter(function (item) {
        return (!category.value || item.group === category.value) &&
          (role ? role.projects.includes(item.url) : terms.every(function (term) { return item.keywords.includes(term); }));
      }).sort(function (a, b) {
        if (role) return role.projects.indexOf(a.url) - role.projects.indexOf(b.url);
        if (apiTesting) return Number(b.url === "#project-api-test-suite") - Number(a.url === "#project-api-test-suite");
        return Number(b.title === phrase) - Number(a.title === phrase);
      });
      picks.forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.roleQuery.toLowerCase() === role?.name));
      });
      examples.forEach(function (example) {
        example.hidden = example.dataset.focusRole.toLowerCase() !== role?.name ||
          filtered[0]?.url !== role?.projects[0];
      });
      // A forwarded link opens the complete list for a role, without private search text.
      setRoleLink(!category.value && examples.some(function (example) { return !example.hidden; }) ? role : null);
      if (role && linkedRole() && location.hash !== role.hash) {
        history.replaceState(history.state, "", role.hash);
      }
      results.replaceChildren();
      filtered.forEach(function (item) {
        var li = document.createElement("li");
        var link = document.createElement("a");
        var label = document.createElement("small");
        link.href = item.url;
        label.textContent = item.group;
        link.append(item.name, label);
        li.append(link);
        results.append(li);
      });
      results.scrollTop = 0;
      clear.hidden = !query.value && !category.value;
      count.textContent = filtered.length ? filtered.length + (filtered.length === 1 ? " match" : " matches") : "No matches. Try clearing the filters.";
    }

    function resetSearch() {
      query.value = "";
      category.value = "";
      search();
    }

    function showFinder() {
      resetSearch();
      finder.showModal();
    }

    function restoreRole() {
      var role = linkedRole();
      if (!role) {
        if (finder.open) finder.close();
        return;
      }
      var pick = picks.find(function (button) { return button.dataset.roleQuery.toLowerCase() === role.name; });
      category.value = "";
      query.value = pick?.dataset.roleQuery || role.name;
      search();
      if (!finder.open) finder.showModal();
      finder.scrollTop = 0;
      pick?.focus({ preventScroll: true });
    }
    window.addEventListener("hashchange", restoreRole);
    finder.addEventListener("close", function () {
      // The close event can arrive after navigation to another page fragment.
      if (finder.open) return;
      setRoleLink(null);
      if (linkedRole()) history.replaceState(history.state, "", location.pathname + location.search);
    });
    restoreRole();

    picks.forEach(function (button) {
      button.addEventListener("click", function () {
        query.value = button.getAttribute("aria-pressed") === "true" ? "" : button.dataset.roleQuery;
        search();
      });
    });
    examples.forEach(function (example) {
      example.addEventListener("click", function (event) {
        if (event.target.closest("a") && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) finder.close();
      });
    });
    var browseRoles = document.getElementById("browse-roles");
    if (browseRoles) {
      browseRoles.hidden = false;
      browseRoles.addEventListener("click", function () {
        showFinder();
        picks[0]?.click();
        picks[0]?.focus();
      });
    }
    openFinder.hidden = false;
    openFinder.title = "Find a project (Ctrl or ⌘ + K, or /)";
    openFinder.setAttribute("aria-keyshortcuts", "Control+k Meta+k /");
    openFinder.addEventListener("click", showFinder);
    document.getElementById("close-finder").addEventListener("click", function () { finder.close(); });
    query.addEventListener("input", search);
    category.addEventListener("change", search);
    clear.addEventListener("click", function () {
      resetSearch();
      query.focus();
    });
    results.addEventListener("click", function (event) {
      if (event.target.closest("a") && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) finder.close();
    });
    document.addEventListener("keydown", function (event) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey) return;
      var shortcut = event.key.toLowerCase() === "k" && event.ctrlKey !== event.metaKey;
      var slash = event.key === "/" && !event.ctrlKey && !event.metaKey;
      if ((!shortcut && !slash) || document.querySelector("dialog[open]")) return;
      var target = event.target;
      if (target.isContentEditable || target.closest?.("input, textarea, select, [role='textbox'], [role='searchbox']")) return;
      event.preventDefault();
      showFinder();
    });
    finder.addEventListener("keydown", function (event) {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      // The native select handles its own arrow keys and dismissal.
      if (event.target === category) return;
      if (event.key === "Escape") {
        event.preventDefault();
        finder.close();
        return;
      }
      var links = Array.from(results.querySelectorAll("a"));
      if (!links.length) return;
      if (event.target === query && event.key === "Enter") {
        event.preventDefault();
        links[0].click();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      var current = links.indexOf(event.target);
      if (current === -1 && event.target !== query) return;
      event.preventDefault();
      var next = event.key === "ArrowDown" ? current + 1 : (current === -1 ? links.length : current) - 1;
      (links[next] || query).focus();
    });
  }


  var projectPreview = document.getElementById("project-preview");
  if (projectPreview && typeof projectPreview.showModal === "function") {
    var previewTitle = document.getElementById("project-preview-title");
    var previewMedia = document.getElementById("project-preview-media");
    var previewOriginal = document.getElementById("project-preview-original");
    var previewOpener = null;
    document.querySelectorAll(".project-image").forEach(function (link) {
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", function (event) {
        if (event.defaultPrevented || event.button !== 0 ||
            event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

        previewTitle.textContent = link.dataset.projectTitle;
        var image = new Image();
        image.alt = link.querySelector("img").alt;
        image.src = link.href;
        previewMedia.replaceChildren(image);
        previewOriginal.href = link.href;
        projectPreview.showModal();
        event.preventDefault();
        previewOpener = link;
      });
    });
    document.getElementById("project-preview-close").addEventListener("click", function () {
      projectPreview.close();
    });
    projectPreview.addEventListener("close", function () {
      previewMedia.replaceChildren();
      if (previewOpener) previewOpener.focus({ preventScroll: true });
    });
  }

  document.querySelectorAll(".walkthrough").forEach(function (details) {
    var template = details.querySelector("template");
    var preview = details.querySelector(".walkthrough-preview");
    details.addEventListener("toggle", function () {
      var player = preview.querySelector("video");
      if (player) player.pause();
      preview.replaceChildren();
      if (details.open) preview.appendChild(template.content.cloneNode(true));
    });
  });

  // One health check for the public ticket-triage demo. Failure, timeout, and
  // a CORS block all stay on the neutral label already in the page.
  if (window.fetch && window.AbortController && typeof document.querySelector === "function") {
    var demoStatus = document.querySelector(".demo-status[data-demo-health]");
    if (demoStatus) {
      var demoLabel = demoStatus.querySelector(".demo-status-label");
      var demoController = new AbortController();
      var demoTimer = window.setTimeout(function () { demoController.abort(); }, 20000);
      fetch(demoStatus.getAttribute("data-demo-health"), {
        method: "GET",
        cache: "no-store",
        credentials: "omit",
        signal: demoController.signal
      }).then(function (response) {
        if (!response.ok) throw new Error("not-ok");
        return response.json();
      }).then(function (body) {
        if (!body || body.status !== "ok") throw new Error("not-ok");
        demoStatus.setAttribute("data-state", "live");
        if (demoLabel) demoLabel.textContent = "Live";
      }).catch(function () {
        demoStatus.setAttribute("data-state", "waking");
        if (demoLabel) demoLabel.textContent = "Demo may be waking up";
      }).finally(function () {
        window.clearTimeout(demoTimer);
      });
    }
  }
})();
