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
      viewButton.querySelector("span").textContent = plan.hidden ? "View blueprint" : "View landscape";
    });
  }

  // Build the index from the visible work so a new project never needs a second listing.
  var finder = document.getElementById("finder");
  if (finder && typeof finder.showModal === "function") {
    var openFinder = document.getElementById("open-finder");
    var query = document.getElementById("project-query");
    var results = document.getElementById("matches");
    var count = document.getElementById("match-count");
    var index = Array.from(document.querySelectorAll(
      ".lab-route, .project-card[id], .studio-security-item[id], .studio-archive-item[id]"
    )).map(function (item) {
      var lab = item.matches(".lab-route");
      var group = lab ? "Interactive lab" : item.closest("section[aria-labelledby]").querySelector("h2").textContent;
      return {
        name: item.querySelector("h3").textContent,
        group: group,
        keywords: (group + " " + item.textContent).replace(/\s+/g, " ").toLowerCase(),
        url: lab ? item.getAttribute("href") : "#" + item.id
      };
    });
    function search() {
      var terms = query.value.trim().toLowerCase().split(/\s+/);
      var filtered = index.filter(function (item) {
        return terms.every(function (term) { return item.keywords.includes(term); });
      });
      results.replaceChildren();
      filtered.forEach(function (item) {
        var li = document.createElement("li");
        var link = document.createElement("a");
        var label = document.createElement("small");
        link.href = item.url;
        label.textContent = item.group;
        link.append(item.name, label);
        link.addEventListener("click", function (event) {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          finder.close();
        });
        li.append(link);
        results.append(li);
      });
      results.scrollTop = 0;
      count.textContent = filtered.length ? filtered.length + (filtered.length === 1 ? " match" : " matches") : "No matches. Try another keyword.";
    }
    openFinder.hidden = false;
    openFinder.addEventListener("click", function () {
      query.value = "";
      search();
      finder.showModal();
    });
    document.getElementById("close-finder").addEventListener("click", function () { finder.close(); });
    query.addEventListener("input", search);
    query.addEventListener("keydown", function (event) {
      if (event.isComposing || !results.firstElementChild) return;
      var firstLink = results.querySelector("a");
      if (event.key === "ArrowDown") {
        event.preventDefault();
        firstLink.focus();
      } else if (event.key === "Enter") {
        event.preventDefault();
        firstLink.click();
      }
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
})();
