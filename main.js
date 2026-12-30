(function () {
  var KEY = "theme";
  var root = document.documentElement;
  var chosenTheme = null;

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
      // A manual choice still belongs to this visit when storage is unavailable.
      chosenTheme = next;
      try {
        localStorage.setItem(KEY, next);
      } catch (err) {}
      applyTheme(next);
    });
  }

  var scheme = window.matchMedia("(prefers-color-scheme: light)");
  if (scheme.addEventListener) {
    scheme.addEventListener("change", function () {
      if (!chosenTheme && !storedTheme()) applyTheme(systemTheme());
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

    var revealObserver = new IntersectionObserver(
      function (entries) {
        if (observer !== revealObserver) return;
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-in");
          revealObserver.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -5% 0px", threshold: 0.12 }
    );
    observer = revealObserver;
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
    var enoughVisible = false;

    function syncIntro() {
      if (!introObserver) return;
      var allowed = enoughVisible && !document.hidden && !reduce.matches &&
        !(navigator.connection && navigator.connection.saveData) && !animation.ended;
      if (allowed && !automaticPlayback) {
        startAnimation(true);
      } else if (!allowed && automaticPlayback) {
        automaticPlayback = false;
        animation.pause();
      }
    }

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
        document.removeEventListener("visibilitychange", syncIntro);
        if (navigator.connection?.removeEventListener) navigator.connection.removeEventListener("change", syncIntro);
      }
    }

    animation.addEventListener("play", updateAnimationLabel);
    animation.addEventListener("pause", updateAnimationLabel);
    animation.addEventListener("ended", function () {
      stopWatchingIntro();
      automaticPlayback = false;
      updateAnimationLabel();
    });
    animationToggle.addEventListener("click", function () {
      stopWatchingIntro();
      automaticPlayback = false;
      if (!animation.paused) {
        animation.pause();
        return;
      }
      startAnimation(false);
    });
    animationToggle.hidden = false;

    if (!prefersReduce() && !(navigator.connection && navigator.connection.saveData)) {
      introObserver = new IntersectionObserver(function (entries) {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        enoughVisible = entry.isIntersecting && entry.intersectionRatio >= 0.55;
        syncIntro();
      }, { threshold: 0.55 });
      document.addEventListener("visibilitychange", syncIntro);
      if (navigator.connection?.addEventListener) navigator.connection.addEventListener("change", syncIntro);
      introObserver.observe(animation);
    }
    if (reduce.addEventListener) {
      reduce.addEventListener("change", function () {
        if (!reduce.matches) return;
        syncIntro();
        stopWatchingIntro();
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
      if ((reduce.matches || scene.hidden) && document.activeElement === pause) {
        viewButton?.focus({ preventScroll: true });
      }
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
      var latest = entries[entries.length - 1];
      if (!latest) return;
      visible = latest.isIntersecting;
      sync();
    });
    watch.observe(scene);
    viewButton.addEventListener("click", sync);
    if (reduce.addEventListener) reduce.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
  }

  if (document.getElementById("tour-nav")) {
    import("./tour.mjs?v=3f79950c8c61").then(function (module) { module.mountTour(); }).catch(function () {
      // Existing demo links and the project index work without the optional tour.
    });
    addWeather(document.getElementById("snow"), document.getElementById("yard-motion"));
    var motion = document.getElementById("train-motion");
    var train = document.querySelector(".sunset");
    // Keep the landscape beside the introduction even when the two columns stack.
    // Move the one scene, so reading order and keyboard order follow its controls.
    var landscape = train.closest(".sunset-stage");
    var shortcuts = document.querySelector("#tour-intro .hero-shortcuts");
    var tourBar = document.getElementById("tour-nav");
    var compact = window.matchMedia("(max-width: 51rem)");
    function placeLandscape() {
      var next = compact.matches ? shortcuts : tourBar;
      if (!next || landscape.nextElementSibling === next) return;
      var parent = next.parentNode;
      var focused = landscape.contains(document.activeElement) && document.activeElement;
      if (typeof parent.moveBefore === "function") {
        parent.moveBefore(landscape, next);
      } else {
        parent.insertBefore(landscape, next);
        if (focused) focused.focus({ preventScroll: true });
      }
    }
    placeLandscape();
    if (compact.addEventListener) compact.addEventListener("change", placeLandscape);

    // Scrolling back into view must respect a visitor's explicit pause.
    if (window.IntersectionObserver) {
      var viewOfTrain = new IntersectionObserver(function (entries) {
        var latest = entries[entries.length - 1];
        landscape.classList.toggle("offscreen", !latest.isIntersecting);
      });
      viewOfTrain.observe(landscape);
    }

    var stopped = false;
    function syncTrain() {
      if (reduce.matches && document.activeElement === motion) {
        document.getElementById("animas-evening")?.focus({ preventScroll: true });
      }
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

  var menuButton = document.getElementById("portfolio-menu");
  var menuLinks = document.getElementById("portfolio-links");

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
      return value.toLowerCase().replace(/[\s_\-\u2010-\u2014]+/g, " ").trim()
        .replace(/\bcyber security\b/g, "cybersecurity")
        .replace(/\bback end\b/g, "backend")
        .replace(/\bcontinuous integration\b/g, "ci")
        .replace(/\bts\b/g, "typescript")
        .replace(/\bjs\b/g, "javascript")
        .replace(/\bapis\b/g, "api")
        .replace(/\bincidents\b/g, "incident")
        .replace(/\blogs\b/g, "log")
        .replace(/\btests\b/g, "test");
    }

    function includesTerm(text, term) {
      // "incident" is not CI, and JSONL is a different format from JSON.
      if (["ci", "qa", "ai", "json", "go"].includes(term)) return text.split(/[^a-z0-9]+/).includes(term);
      return text.includes(term);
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

    // Search by the problem shown in a project, even when its name uses different words.
    // Identify labs by heading so a link can point to any host or a specific case.
    var projectTerms = new Map([
      ["project-api-test-suite", "API regression testing contract JSON CI"],
      ["ticket-triage", "backend REST API regression testing"],
      ["status-monitor-project", "backend uptime monitoring incident response"],
      ["project-flaskappenhanced", "backend JSON"],
      ["project-workshop-booking", "backend API SQLite concurrency reservation idempotency retry TypeScript Flask"],
      ["project-sla-breach-radar", "backend API SQLite SLA webhook FastAPI pytest escalation handoff"],
      ["project-http-security-auditor", "HTTP security headers cookie flags HTTPS redirect TLS SARIF fail-under SSRF pytest"],
      ["project-webhook-replay-debugger", "backend HMAC SHA256 signature replay window constant-time idempotency DLQ backoff jitter Node webhook"],
      ["project-domain-exposure-review", "lookalike domains forgotten subdomains dangling CNAME SPF DMARC CAA snapshot Go CLI"],
      ["project-playwright-qa-demo", "browser testing"],
      ["ci-regression-report", "Playwright testing JSON"],
      ["name-ci-coverage", "Playwright testing"],
      ["project-log-watcher", "log monitoring"],
      ["incident-timeline", "incident response"],
      ["name-incident-timeline", "incident response timeline"],
      ["name-signal-replay", "uptime monitoring incident response"],
      ["name-json", "API regression testing JSON example payload"]
    ]);
    var index = Array.from(document.querySelectorAll(
      ".lab-route, .project-card[id], .studio-security-item[id], .studio-archive-item[id]"
    )).map(function (item) {
      var lab = item.matches(".lab-route");
      var group = lab ? "Interactive labs" : item.closest("section[aria-labelledby]").querySelector("h2").textContent.trim();
      var heading = item.querySelector("h3");
      var id = lab ? heading.id : item.id;
      var name = heading.textContent.trim();
      var repo = Array.from(item.querySelectorAll("a[href]"), repository).find(Boolean) || "";
      var stack = technologies.get(repo) || [];
      var subject = searchText([name, repo, ...stack, projectTerms.get(id)].join(" "));
      return {
        id: id,
        name: name,
        group: group,
        title: searchText(repo || name),
        subject: subject,
        keywords: searchText([group, subject, item.textContent].join(" ")),
        url: lab ? item.getAttribute("href") : "#" + item.id
      };
    });
    // The portfolio itself is the HTML and CSS example in the developer stack.
    index.push({
      id: "portfolio-source",
      name: "Portfolio website",
      group: "Developer stack",
      title: "portfolio website",
      subject: "portfolio website",
      keywords: searchText(["portfolio website dkupratis-debug.github.io", ...(technologies.get("dkupratis-debug.github.io") || [])].join(" ")),
      url: "#portfolio-source"
    });

    // Each list starts with the example shown in the finder. Search stays local.
    var roles = [
      { name: "software engineering", hash: "#role-software", aliases: ["software engineer", "software developer"],
        projects: ["ticket-triage", "invoice-reconciliation", "status-monitor-project", "project-flaskappenhanced", "project-workshop-booking", "project-sla-breach-radar", "project-http-security-auditor", "project-webhook-replay-debugger", "name-json"] },
      { name: "qa automation", hash: "#role-qa",
        aliases: ["qa engineer", "quality assurance", "test automation", "sdet", "automated test", "automated testing", "automation testing", "automated qa"],
        projects: ["ci-regression-report", "project-playwright-qa-demo", "project-api-test-suite", "project-support-qa-toolkit", "project-sla-breach-radar", "project-http-security-auditor", "project-webhook-replay-debugger", "name-ci-coverage", "name-json"] },
      { name: "support engineering", hash: "#role-support", aliases: ["support engineer", "technical support"],
        projects: ["status-monitor-project", "ticket-triage", "project-log-watcher", "project-support-qa-toolkit", "project-sla-breach-radar", "project-webhook-replay-debugger", "name-signal-replay", "name-incident-timeline"] },
      { name: "defensive security", hash: "#role-security", aliases: ["cybersecurity", "security", "security engineer", "cybersecurity analyst"],
        projects: ["access-review-diff", "name-recovery", ...index.filter(function (item) {
          return item.group === "Defensive security" && item.id !== "access-review-diff";
        }).map(function (item) { return item.id; }), "project-http-security-auditor", "project-domain-exposure-review"] }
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
        if (role.projects.includes(item.id)) {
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
      var access = terms.includes("access");
      // Exact names win. Then prefer titles and subjects to incidental mentions in card copy.
      function rank(item) {
        if (role) return role.projects.indexOf(item.id);
        if (!phrase || item.title === phrase) return 0;
        if (item.title.startsWith(phrase + " ")) return 1;
        if (terms.some(function (t) { return item.title.split(" ").includes(t); })) return 2;
        if (terms.every(function (t) { return includesTerm(item.subject, t); })) return 3;
        return 4;
      }
      var filtered = index.map(function (item) {
        if (item.id !== "name-recovery" || (!access && !terms.includes("restore"))) return item;
        var name = access ? "Access Review Diff" : "Restore Drill";
        return {
          ...item,
          name: item.name + " · " + name,
          keywords: item.keywords + " " + searchText(name),
          url: item.url + (access ? "#access" : "#files")
        };
      }).filter(function (item) {
        if (category.value && item.group !== category.value) return false;
        if (role) return role.projects.includes(item.id);
        // A report download alone does not make a project a JSON example.
        // Keep report labels searchable with a category or a qualifying term.
        var text = phrase === "json" && !category.value ? item.subject : item.keywords;
        return terms.every(function (term) { return includesTerm(text, term); });
      }).sort(function (a, b) {
        return rank(a) - rank(b);
      });
      picks.forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.roleQuery.toLowerCase() === role?.name));
      });
      examples.forEach(function (example) {
        example.hidden = example.dataset.focusRole.toLowerCase() !== role?.name ||
          filtered[0]?.id !== role?.projects[0];
      });
      // A forwarded link opens the complete list for a role, without private search text.
      setRoleLink(!category.value && examples.some(function (example) { return !example.hidden; }) ? role : null);
      if (linkedRole() && location.hash !== shareableRole?.hash) {
        // Keep the query string. Never put a visitor's free-form search in a URL.
        const nextUrl = shareableRole ? shareableRole.hash : location.pathname + location.search;
        history.replaceState(history.state, "", nextUrl);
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
      count.disabled = !filtered.length;
      count.textContent = filtered.length ? "Show " + filtered.length + (filtered.length === 1 ? " match" : " matches") : "No matches. Try clearing the filters.";
    }

    // Reach the list even when a role's example fills the rest of a phone screen.
    count.addEventListener("click", function () {
      var first = results.querySelector("a");
      if (!first) return;
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: "start", behavior: "instant" });
    });

    function resetSearch() {
      query.value = "";
      category.value = "";
      search();
    }

    var roleOptions = document.getElementById("role-options");
    var compactFinder = window.matchMedia("(max-height: 35rem), (max-width: 30rem)");
    var queryHint = query.placeholder;
    function fitFinder(showRoles) {
      if (!roleOptions) return;
      roleOptions.open = showRoles || !compactFinder.matches;
      query.placeholder = compactFinder.matches ? "Try Flask or SDET" : queryHint;
    }

    function presentFinder() {
      // Opening search collapses the phone menu. Restore a visible button on Escape.
      if (menuButton && !menuButton.hidden && menuLinks?.contains(document.activeElement)) {
        menuButton.focus({ preventScroll: true });
      }
      finder.showModal();
    }

    function showFinder(showRoles) {
      resetSearch();
      fitFinder(showRoles === true);
      presentFinder();
      finder.scrollTop = 0;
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
      fitFinder(true);
      search();
      if (!finder.open) presentFinder();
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
    function closeForLink(event) {
      if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.target.closest("a")) {
        finder.close();
      }
    }
    examples.forEach(function (example) {
      example.addEventListener("click", closeForLink);
    });
    document.getElementById("finder-contact")?.addEventListener("click", closeForLink);
    var browseRoles = document.getElementById("browse-roles");
    if (browseRoles) {
      browseRoles.hidden = false;
      browseRoles.addEventListener("click", function () {
        showFinder(true);
        picks[0]?.click();
        picks[0]?.focus();
      });
    }
    openFinder.hidden = false;
    openFinder.title = "Find a project (Ctrl or ⌘ + K, or /)";
    openFinder.setAttribute("aria-keyshortcuts", "Control+k Meta+k /");
    openFinder.addEventListener("click", showFinder);
    document.getElementById("close-finder").addEventListener("click", function () { finder.close(); });
    query.addEventListener("input", function () {
      fitFinder(false);
      search();
    });
    category.addEventListener("change", search);
    clear.addEventListener("click", function () {
      resetSearch();
      query.focus();
    });
    results.addEventListener("click", closeForLink);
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
      if (projectPreview.open) return;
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

  // Without JavaScript the full list of links remains in the header.
  if (menuButton && menuLinks) {
    var narrowBar = window.matchMedia("(max-width: 59rem)");
    function setMenu(open) {
      menuButton.setAttribute("aria-expanded", String(open));
    }
    function fitMenu() {
      var moveToLinks = !narrowBar.matches && document.activeElement === menuButton;
      menuButton.hidden = !narrowBar.matches;
      setMenu(narrowBar.matches && menuLinks.contains(document.activeElement));
      if (moveToLinks) menuLinks.querySelector("a").focus({ preventScroll: true });
    }
    function dismissOutside(event) {
      if (!menuButton.contains(event.target) && !menuLinks.contains(event.target)) setMenu(false);
    }
    menuButton.addEventListener("click", function () {
      setMenu(menuButton.getAttribute("aria-expanded") !== "true");
    });
    menuLinks.addEventListener("click", function (event) {
      if (event.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || menuButton.getAttribute("aria-expanded") !== "true") return;
      setMenu(false);
      menuButton.focus({ preventScroll: true });
    });
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    if (narrowBar.addEventListener) narrowBar.addEventListener("change", fitMenu);
    else if (narrowBar.addListener) narrowBar.addListener(fitMenu);
    fitMenu();
  }

  // Mark the section in view. Leave the address alone while the reader scrolls.
  var bar = document.querySelector(".site-bar");
  var stops = Array.from(document.querySelectorAll('.site-nav a[href^="#"]'), function (link) {
    return { link: link, target: document.getElementById(link.hash.slice(1)) };
  }).filter(function (item) { return item.target; });
  if (bar && stops.length) {
    var currentStop = null;
    var markerFrame = 0;

    function markSection() {
      markerFrame = 0;
      // Leave room for the page when large text wraps the navigation.
      root.classList.toggle("tall-nav", bar.getBoundingClientRect().height > window.innerHeight * .4);
      var atBottom = window.scrollY + window.innerHeight >= root.scrollHeight - 2;
      var boundary = Math.max(bar.getBoundingClientRect().bottom, 0) + window.innerHeight * 0.2;
      var next = null;
      stops.forEach(function (item) {
        if (item.target.getBoundingClientRect().top <= boundary) next = item.link;
      });
      if (atBottom && window.scrollY > 0) next = stops[stops.length - 1].link;
      if (next === currentStop) return;
      if (currentStop) currentStop.removeAttribute("aria-current");
      currentStop = next;
      if (next) next.setAttribute("aria-current", "location");
    }
    function scheduleMarker() {
      if (!markerFrame) markerFrame = window.requestAnimationFrame(markSection);
    }
    window.addEventListener("scroll", scheduleMarker, { passive: true });
    window.addEventListener("resize", scheduleMarker);
    window.addEventListener("pageshow", scheduleMarker);
    if ("ResizeObserver" in window) {
      var pageSize = new ResizeObserver(scheduleMarker);
      pageSize.observe(document.body);
      pageSize.observe(bar);
    }
    scheduleMarker();
  }

  // Leave the river still off screen and honor the separate pause control on return.
  var river = document.querySelector(".river-sky");
  if (river && "IntersectionObserver" in window) {
    var riverView = new IntersectionObserver(function (entries) {
      var last = entries[entries.length - 1];
      if (last) river.classList.toggle("offscreen", !last.isIntersecting);
    });
    riverView.observe(river);
  }

  // A local replay of the decision recorded by the priority regression test.
  function mountPriority(root) {
    if (!root) return;
    var panel = root.querySelector(".trace-step");
    var next = root.querySelector("#trace-next");
    var message = root.querySelector("#trace-outcome");
    var agent = root.querySelector(".decision-flow div:last-child strong");
    var corrected = agent.textContent;
    var step = 0;
    var trace = [
      ["reported", "The customer chose Urgent. The rule assigns Low for a typo.", "Set to High"],
      ["corrected", "The agent chose High. Will the rule overwrite that choice?", "Rerun triage"],
      ["retained", "Still High after the rerun. The original Urgent request stays on file.", "Start over"]
    ];
    function drawTrace() {
      var frame = trace[step];
      root.dataset.phase = frame[0];
      agent.textContent = step ? corrected : "Pending";
      message.textContent = frame[1];
      next.textContent = frame[2];
    }
    next.addEventListener("click", function () {
      step = (step + 1) % trace.length;
      drawTrace();
    });
    drawTrace();
    panel.hidden = false;
  }
  mountPriority(document.getElementById("priority-trace"));

  // A finite illustration of linked evidence. Reading the evidence never needs playback.
  var evidenceRoute = document.getElementById("evidence-route");
  if (evidenceRoute) {
    var routeToggle = document.getElementById("evidence-route-toggle");
    var routeStatus = document.getElementById("evidence-route-status");
    var routeTrace = evidenceRoute.querySelector(".evidence-route__trace");
    var routeVisible = !("IntersectionObserver" in window);
    var routeEnoughVisible = false;
    var routeStarted = false;
    var routeFinished = false;
    var routeWanted = false;
    var routeManual = false;
    var routeAutomatic = "IntersectionObserver" in window && !reduce.matches;
    var routeConnection = navigator.connection;

    function routeSaveData() { return !!(routeConnection && routeConnection.saveData); }

    function syncEvidenceRoute() {
      if (reduce.matches && routeStarted) {
        routeFinished = true;
        routeWanted = false;
      }
      if (reduce.matches) routeAutomatic = false;
      if (!routeStarted && routeAutomatic && routeEnoughVisible && !document.hidden && !routeSaveData()) {
        routeStarted = true;
        routeWanted = true;
        routeAutomatic = false;
      }
      var running = routeStarted && !routeFinished && routeWanted && routeVisible &&
        !document.hidden && !reduce.matches && (routeManual || !routeSaveData());
      var state = routeFinished ? "complete" : !routeStarted ? "idle" : running ? "running" : "paused";
      evidenceRoute.dataset.motion = state;
      routeToggle.textContent = running ? "Pause route" : routeFinished ? "Replay route" : "Play route";
      routeToggle.setAttribute("aria-disabled", String(reduce.matches));
      var routeStatusText = reduce.matches ? "Motion is off for your reduced-motion preference." :
        routeFinished ? "Route complete. Explore the evidence below." :
        running ? "Four-second route playing. Evidence stays available." :
        routeStarted ? "Route paused. Evidence stays available." :
        "All three steps are available below.";
      if (routeStatus.textContent !== routeStatusText) routeStatus.textContent = routeStatusText;
    }

    routeToggle.addEventListener("click", function () {
      if (reduce.matches) return;
      routeAutomatic = false;
      if (evidenceRoute.dataset.motion === "running") {
        routeWanted = false;
      } else {
        if (routeFinished) {
          // Remove the completed animation before starting a deliberate replay.
          evidenceRoute.dataset.motion = "idle";
          void evidenceRoute.offsetWidth;
        }
        routeStarted = true;
        routeFinished = false;
        routeWanted = true;
        routeManual = true;
      }
      syncEvidenceRoute();
    });
    routeTrace.addEventListener("animationend", function (event) {
      if (event.target !== routeTrace || event.animationName !== "evidence-route-trace" ||
          evidenceRoute.dataset.motion !== "running") return;
      routeFinished = true;
      routeWanted = false;
      syncEvidenceRoute();
    });
    if ("IntersectionObserver" in window) {
      var routeObserver = new IntersectionObserver(function (entries) {
        var latest = entries[entries.length - 1];
        if (!latest) return;
        // Edge adjacency can intersect at ratio 0 without another event before .55.
        // Honor that intersection for manual play; the separate gate limits autoplay.
        routeVisible = latest.isIntersecting;
        routeEnoughVisible = latest.isIntersecting && latest.intersectionRatio >= 0.55;
        syncEvidenceRoute();
      }, { threshold: [0, 0.55] });
      routeObserver.observe(document.getElementById("evidence-route-art"));
    }
    document.addEventListener("visibilitychange", syncEvidenceRoute);
    if (reduce.addEventListener) reduce.addEventListener("change", syncEvidenceRoute);
    else if (reduce.addListener) reduce.addListener(syncEvidenceRoute);
    if (routeConnection && routeConnection.addEventListener) routeConnection.addEventListener("change", syncEvidenceRoute);
    routeToggle.hidden = false;
    syncEvidenceRoute();
  }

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
