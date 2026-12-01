(function () {
  var D, cat = "Todos";
  var $ = function (i) { return document.getElementById(i); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function col(c) { return /^#[0-9a-f]{3,8}$/i.test(c) ? c : "#f6c90e"; }
  function safeImg(u) { return /^(\/api\/img\/[a-z0-9]+|https?:\/\/[^\s"'<>]+)$/i.test(u || "") ? u : ""; }
  function money(v) { return "$ " + Number(v || 0).toLocaleString("es-AR"); }
  function wa(t) { return "https://wa.me/" + D.settings.wa + "?text=" + encodeURIComponent(t); }

  // Un solo pedido a la función (cacheado en el CDN). Si falla, usa products.json estático.
  function load() {
    return fetch("/api/content").then(function (r) { return r.json(); })
      .then(function (d) { return d && d.products ? d : Promise.reject(); })
      .catch(function () { return fetch("/products.json").then(function (r) { return r.json(); }); });
  }

  function render() {
    var gr = $("grid"); gr.innerHTML = "";
    D.products.filter(function (x) { return x.visible !== false && (cat === "Todos" || x.cat === cat); }).forEach(function (x) {
      var c = col(x.color), el = document.createElement("article"); el.className = "card";
      el.innerHTML = '<div class="thumb" style="background:linear-gradient(135deg,' + c + '33,#2a2a2a)"><span class="tag">' + esc(x.cat) + '</span><svg viewBox="0 0 40 300" style="color:' + c + '" aria-hidden="true"><use href="#b"/></svg></div>' +
        '<h3>' + esc(x.name) + '</h3><p>' + esc(x.desc) + '</p><div class="row"><span class="price">' + money(x.price) + '</span><a class="btn" target="_blank" rel="noopener" href="' + wa("Hola, quiero pedir la bombilla " + x.name + ".") + '">Pedir</a></div>';
      var u = safeImg(x.img);
      if (u) {
        var th = el.querySelector(".thumb"), im = new Image();
        im.alt = x.name; im.loading = "lazy";
        im.onload = function () { th.classList.add("has"); };
        im.onerror = function () { im.remove(); };
        im.src = u; th.appendChild(im);
      }
      gr.appendChild(el);
    });
  }

  function filters() {
    var fl = $("filters"), cats = ["Todos"];
    D.products.forEach(function (x) { if (x.visible !== false && cats.indexOf(x.cat) < 0) cats.push(x.cat); });
    if (cats.indexOf(cat) < 0) cat = "Todos";
    fl.innerHTML = "";
    cats.forEach(function (c) {
      var b = document.createElement("button"); b.textContent = c; b.setAttribute("aria-pressed", c === cat);
      b.onclick = function () { cat = c; filters(); render(); };
      fl.appendChild(b);
    });
  }

  load().then(function (d) {
    D = d;
    [].forEach.call(document.querySelectorAll("[data-k]"), function (e) {
      var v = D.texts && D.texts[e.getAttribute("data-k")]; if (v != null) e.textContent = v;
    });
    $("waMain").href = wa("Hola, quiero consultar por las bombillas.");
    $("igMain").href = "https://instagram.com/" + D.settings.ig;
    filters(); render();
  });

  [].forEach.call(document.querySelectorAll("a.wa"), function (a) { a.onclick = function () { $("contacto").scrollIntoView(); return false; }; });
  $("yr").textContent = new Date().getFullYear();

  var links = [].slice.call(document.querySelectorAll("nav a"));
  var secs = links.map(function (a) { return document.querySelector(a.getAttribute("href")); });
  window.addEventListener("scroll", function () {
    var y = window.scrollY + 140, cur = 0;
    secs.forEach(function (s, i) { if (s && s.offsetTop <= y) cur = i; });
    links.forEach(function (a, i) { a.classList.toggle("on", i === cur); });
  }, { passive: true });
})();
