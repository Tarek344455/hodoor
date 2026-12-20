(function () {
  "use strict";

  var API = "https://pudaizumdahrlbckpyzq.supabase.co/functions/v1/hodoor";
  var STORE = "hodoor.orders.v1";
  var ERRORS = {
    forbidden: "غير مصرح",
    server_error: "حصلت مشكلة مؤقتة في السيرفر. جرّب تاني بعد لحظات.",
    not_found: "الطلب غير موجود",
    bad_json: "بيانات غير صالحة",
    bad_decision: "بيانات غير صالحة",
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmtAmount(a) {
    var n = Number(a);
    if (!isFinite(n)) return String(a || "");
    return n.toFixed(2);
  }

  function api(method, path, body, token) {
    var headers = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (token) headers["authorization"] = "Bearer " + token;
    return fetch(API + path, {
      method: method,
      headers: headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok || !data || !data.ok) {
          var code = (data && data.error) || "server_error";
          var err = new Error(ERRORS[code] || code || ("خطأ " + res.status));
          err.code = code;
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  function toast(msg) {
    var el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  function copyText(text, okMsg) {
    var done = function () { toast(okMsg || "تم النسخ"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      done();
    } catch (e) {
      toast("انسخ الرابط يدويًا");
    }
  }

  function bindCopy() {
    document.addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("[data-copy]") : null;
      if (!btn) return;
      ev.preventDefault();
      var val = btn.getAttribute("data-copy");
      var target = btn.getAttribute("data-copy-target");
      if (target) {
        var node = $(target);
        if (node) val = node.textContent.trim();
      }
      copyText(val || "", btn.getAttribute("data-copy-msg") || "تم النسخ");
    });
  }

  function loadOrders() {
    try {
      var raw = localStorage.getItem(STORE);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveOrders(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list.slice(0, 30))); } catch (e) {}
  }

  function rememberOrder(o) {
    var list = loadOrders().filter(function (x) { return x.id !== o.id; });
    list.unshift(o);
    saveOrders(list);
  }

  function findOrder(id) {
    return loadOrders().filter(function (x) { return x.id === id; })[0] || null;
  }

  function fileToB64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { reject(new Error("تعذر قراءة الصورة")); };
      r.readAsDataURL(file);
    });
  }

  function compressImage(file) {
    if (!file) return Promise.reject(new Error("اختر صورة إشعار التحويل"));
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return Promise.reject(new Error("ارفع صورة PNG أو JPG من إشعار الدفع"));
    if (file.size > 15 * 1024 * 1024) return Promise.reject(new Error("الصورة كبيرة جدًا"));
    if (file.type === "image/png" && file.size <= 1200000) return fileToB64(file);
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var max = 1600;
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          if (!w || !h) throw new Error("تعذر قراءة الصورة");
          var scale = Math.min(1, max / Math.max(w, h));
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          var c = document.createElement("canvas");
          c.width = w; c.height = h;
          var ctx = c.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          var b64 = c.toDataURL("image/jpeg", 0.86).split(",")[1] || "";
          if (!b64 || b64.length < 2000) throw new Error("الصورة غير واضحة أو صغيرة جدًا");
          if (Math.floor(b64.length * 3 / 4) > 2400000) throw new Error("الصورة كبيرة جدًا");
          resolve(b64);
        } catch (e2) { reject(e2); }
        finally { URL.revokeObjectURL(url); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("تعذر قراءة الصورة")); };
      img.src = url;
    });
  }

  function statusInfo(status) {
    var map = {
      pending_payment: { label: "بانتظار الدفع", cls: "warn" },
      payment_submitted: { label: "جاري التحقق من الإشعار", cls: "warn" },
      payment_review: { label: "الإيصال غير واضح", cls: "bad" },
      paid: { label: "تم تأكيد الدفع — جاري تجهيز الموقع", cls: "ok" },
      delivered: { label: "تم التسليم", cls: "ok" },
      rejected: { label: "مرفوض", cls: "bad" },
      cancelled: { label: "ملغي", cls: "bad" },
    };
    return map[status] || { label: status || "غير معروف", cls: "" };
  }

  function orderLink(id, token) {
    var base = location.href.replace(/[^/]*$/, "");
    return base + "status.html#id=" + encodeURIComponent(id) + "&t=" + encodeURIComponent(token);
  }

  function bindSupport() {
    var form = $("#support-form");
    if (!form) return;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var btn = $("button[type=submit]", form);
      var box = $("#support-msg");
      var fd = new FormData(form);
      var data = {
        name: String(fd.get("name") || "").trim(),
        contact: String(fd.get("contact") || "").trim(),
        message: String(fd.get("message") || "").trim(),
        website: String(fd.get("website") || ""),
      };
      if (!data.contact || data.contact.length < 3) { showMsg(box, "اكتب رقم واتساب أو وسيلة تواصل", "bad"); return; }
      if (!data.message || data.message.length < 5) { showMsg(box, "اكتب رسالتك", "bad"); return; }
      btn.disabled = true;
      api("POST", "/support", data).then(function () {
        showMsg(box, "وصلتنا رسالتك. هنتواصل معاك على وسيلة التواصل اللي كتبتها.", "ok");
        form.reset();
      }).catch(function (err) {
        showMsg(box, err.message || "حصلت مشكلة. جرّب تاني.", "bad");
      }).then(function () { btn.disabled = false; });
    });
  }

  function showMsg(box, text, kind) {
    if (!box) { toast(text); return; }
    box.textContent = text;
    box.className = "form-msg show " + (kind === "ok" ? "ok" : "bad");
  }

  var PLANS = {
    basic: { name: "حضور أساسي", price: 690, desc: "موقعك الاحترافي على الإنترنت" },
    pro: { name: "حضور احترافي", price: 1190, desc: "موقع + محتوى نشر 30 يوم" },
    growth: { name: "حضور نمو", price: 1790, desc: "موقع + محتوى + خطة نمو 30 يوم" },
  };

  function catLabel(c) {
    var m = {
      clinic: "عيادة أو مركز طبي", cafe: "كافيه أو مطعم", gym: "جيم أو مركز رياضي",
      phone: "موبايلات وصيانة", ac: "تكييفات وتبريد", nursery: "حضانة أو تعليم أطفال",
      realestate: "عقارات", furniture: "أثاث ومطابخ", pharmacy: "صيدلية",
      beauty: "صالون وتجميل", events: "قاعة ومناسبات", generic: "نشاط آخر",
    };
    return m[c] || c;
  }

  function bindOrderPage() {
    var page = $("#order-page");
    if (!page) return;

    var form = $("#order-form");
    var formStage = $("#stage-form");
    var payStage = $("#stage-pay");
    var statusStage = $("#stage-status");
    var resumeBox = $("#resume-box");
    var lastResume = loadOrders()[0];
    if (lastResume && resumeBox) {
      resumeBox.classList.remove("hidden");
      resumeBox.innerHTML =
        '<div><b>عندك طلب سابق</b><div class="hint">' + esc(lastResume.id) + " — " + esc(PLANS[lastResume.plan] ? PLANS[lastResume.plan].name : lastResume.plan) + "</div></div>" +
        '<a class="btn btn-ink btn-sm" href="' + esc(orderLink(lastResume.id, lastResume.token)) + '">استكمال / متابعة</a>';
    }

    var params = new URLSearchParams(location.search);
    var prePlan = params.get("plan");
    if (prePlan && PLANS[prePlan]) {
      var radio = $('input[name="plan"][value="' + prePlan + '"]', form);
      if (radio) radio.checked = true;
    }

    function selectedPlan() {
      var r = $('input[name="plan"]:checked', form);
      return r ? r.value : "pro";
    }

    function refreshPlans() {
      $$(".plan-opt", form).forEach(function (el) {
        var input = $("input", el);
        el.classList.toggle("sel", !!(input && input.checked));
      });
      var plan = selectedPlan();
      var info = PLANS[plan];
      var sum = $("#summary-plan");
      if (sum && info) {
        sum.innerHTML = "<b>" + esc(info.name) + '</b><div class="hint">' + esc(info.desc) + '</div>';
      }
      var price = $("#summary-price");
      if (price && info) price.textContent = info.price + " جنيه";
    }

    $$('input[name="plan"]', form).forEach(function (r) {
      r.addEventListener("change", refreshPlans);
    });
    refreshPlans();

    function showStage(which) {
      [formStage, payStage, statusStage].forEach(function (s) { if (s) s.classList.add("hidden"); });
      if (which === "form" && formStage) formStage.classList.remove("hidden");
      if (which === "pay" && payStage) payStage.classList.remove("hidden");
      if (which === "status" && statusStage) statusStage.classList.remove("hidden");
    }

    var current = null;
    var pollTimer = null;

    function renderPayment(order) {
      current = order;
      rememberOrder(order);
      var amount = fmtAmount(order.amount);
      var pub = {
        link: "https://ipn.eg/S/khaled-elsharnopy/instapay/1qHYN7",
        handle: "khaled-elsharnopy@instapay",
        phone: "01001679668",
        name: "Khaled Elsharnopy",
      };
      $("#pay-order-id").textContent = order.id;
      $("#pay-amount").textContent = amount;
      $("#pay-link").textContent = pub.link;
      $("#pay-handle").textContent = pub.handle;
      $("#pay-phone").textContent = pub.phone;
      $("#pay-name").textContent = pub.name;
      var btnLink = $("#copy-link");
      if (btnLink) btnLink.setAttribute("data-copy", pub.link);
      var btnHandle = $("#copy-handle");
      if (btnHandle) btnHandle.setAttribute("data-copy", pub.handle);
      var btnPhone = $("#copy-phone");
      if (btnPhone) btnPhone.setAttribute("data-copy", pub.phone);
      var statusLink = $("#open-status");
      if (statusLink) statusLink.href = orderLink(order.id, order.token);
      var payForm = $("#pay-form");
      if (payForm) { payForm.reset(); payForm.classList.remove("hidden"); }
      var payMsg = $("#pay-msg");
      if (payMsg) { payMsg.className = "form-msg"; payMsg.textContent = ""; }
      showStage("pay");
      window.scrollTo({ top: payStage.offsetTop - 90, behavior: "smooth" });
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var errBox = $("#order-error");
      errBox.classList.remove("show");
      errBox.textContent = "";
      var fd = new FormData(form);
      var plan = selectedPlan();
      var payload = {
        plan: plan,
        business_name: String(fd.get("business_name") || "").trim(),
        category: String(fd.get("category") || ""),
        area: String(fd.get("area") || "").trim(),
        address: String(fd.get("address") || "").trim(),
        phone: String(fd.get("phone") || "").trim(),
        hours_main: String(fd.get("hours_main") || "").trim(),
        hours_fri: String(fd.get("hours_fri") || "").trim(),
        notes: String(fd.get("notes") || "").trim(),
        website: String(fd.get("website") || ""),
      };
      var err = "";
      if (payload.business_name.length < 2) err = "اكتب اسم النشاط";
      else if (!payload.category) err = "اختر نوع النشاط";
      else if (payload.area.length < 2) err = "اكتب المدينة أو المنطقة";
      else if (!/^[0-9+\s\-()]{8,20}$/.test(payload.phone)) err = "اكتب رقم تليفون صحيح (مثل 01012345678)";
      if (err) { errBox.textContent = err; errBox.classList.add("show"); return; }
      var btn = $("#order-submit");
      btn.disabled = true;
      btn.textContent = "جاري إنشاء الطلب…";
      api("POST", "/orders", payload).then(function (data) {
        var o = data.order;
        renderPayment({
          id: o.id, token: data.access_token, amount: o.amount, plan: o.plan,
          plan_name: o.plan_name, business_name: payload.business_name,
          created_at: new Date().toISOString(), status: o.status,
        });
      }).catch(function (e2) {
        errBox.textContent = e2.message || "حصلت مشكلة. جرّب تاني.";
        errBox.classList.add("show");
      }).then(function () {
        btn.disabled = false;
        btn.textContent = "إنشاء الطلب والمتابعة للدفع";
      });
    });

    function bindReceiptForm(formEl, msgEl, buttonEl) {
      formEl.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var errBox = msgEl;
        errBox.className = "form-msg";
        errBox.textContent = "";
        if (!current) return;
        var fd = new FormData(formEl);
        var ref = String(fd.get("payment_ref") || "").trim();
        var file = fd.get("receipt");
        if (ref.length < 4) {
          errBox.textContent = "اكتب رقم العملية أو الرقم المرجعي من إشعار إنستاباي";
          errBox.className = "form-msg show bad";
          return;
        }
        buttonEl.disabled = true;
        var old = buttonEl.textContent;
        buttonEl.textContent = "جاري رفع الإيصال…";
        compressImage(file).then(function (b64) {
          return api("POST", "/orders/" + encodeURIComponent(current.id) + "/payment", {
            payment_ref: ref,
            receipt_base64: "data:image/jpeg;base64," + b64,
          }, current.token);
        }).then(function () {
          errBox.textContent = "تم استلام الإيصال. جاري التحقق تلقائيًا…";
          errBox.className = "form-msg show ok";
          formEl.reset();
          startStatus(current.id, current.token, true);
        }).catch(function (e2) {
          errBox.textContent = e2.message || "حصلت مشكلة. جرّب تاني.";
          errBox.className = "form-msg show bad";
        }).then(function () {
          buttonEl.disabled = false;
          buttonEl.textContent = old;
        });
      });
    }

    bindReceiptForm($("#pay-form"), $("#pay-msg"), $("#pay-submit"));
    bindReceiptForm($("#reupload-form"), $("#reupload-msg"), $("#reupload-submit"));

    function renderOrderStatus(order) {
      var info = statusInfo(order.status);
      var pill = $("#st-pill");
      pill.textContent = info.label;
      pill.className = "pill " + info.cls;
      $("#st-order-id").textContent = order.id;
      $("#st-amount").textContent = fmtAmount(order.amount) + " جنيه";
      $("#st-plan").textContent = order.plan_name || order.plan;
      $("#st-name").textContent = order.business_name || "";
      var linkBox = $("#st-link-box");
      var link = $("#st-link");
      if (order.status === "delivered" && order.live_url) {
        linkBox.classList.remove("hidden");
        link.href = order.live_url;
        link.textContent = order.live_url;
      } else {
        linkBox.classList.add("hidden");
      }
      var waitBox = $("#st-wait");
      var reviewBox = $("#st-review");
      var deliverBox = $("#st-deliver");
      waitBox.classList.add("hidden");
      reviewBox.classList.add("hidden");
      deliverBox.classList.add("hidden");
      if (order.status === "pending_payment") waitBox.classList.remove("hidden");
      if (order.status === "payment_review") reviewBox.classList.remove("hidden");
      if (order.status === "delivered") {
        deliverBox.classList.remove("hidden");
        renderKit(order);
      }
      var paidBox = $("#st-paid-info");
      if (paidBox) {
        paidBox.classList.toggle("hidden", !(order.paid_at || order.status === "delivered"));
        var paidAt = $("#st-paid-at");
        if (paidAt && order.paid_at) paidAt.textContent = new Date(order.paid_at).toLocaleString("ar-EG");
      }
      var badge = findOrder(order.id);
      if (badge) {
        badge.status = order.status;
        badge.live_url = order.live_url || "";
        rememberOrder(badge);
      }
    }

    function renderKit(order) {
      var kit = order.kit || {};
      var box = $("#kit-box");
      if (!box) return;
      var parts = [];
      function add(key, title) {
        if (!kit[key]) return;
        var id = "kit-" + key;
        parts.push(
          '<details class="kit-item" open><summary>' + esc(title) + "</summary>" +
          '<pre id="' + id + '">' + esc(kit[key]) + "</pre>" +
          '<button class="btn btn-ghost btn-sm" type="button" data-copy-target="#' + id + '" data-copy-msg="تم النسخ">نسخ المحتوى</button></details>'
        );
      }
      add("posts", "بوستات 30 يوم");
      add("gbp", "نصوص صفحة جوجل (GBP)");
      add("wa", "ردود واتساب الجاهزة");
      add("growth", "خطة النمو 30 يومًا");
      box.innerHTML = parts.length ? parts.join("") : '<p class="hint">ملف المحتوى هيكون جاهز مع رابط الموقع.</p>';
    }

    function startStatus(id, token, force) {
      current = { id: id, token: token };
      showStage("status");
      var errBox = $("#st-error");
      errBox.classList.add("hidden");
      $("#st-pill").textContent = "جاري التحديث…";
      var poll = function () {
        if (document.hidden && !force) return;
        api("GET", "/orders/" + encodeURIComponent(id), undefined, token).then(function (data) {
          renderOrderStatus(data.order);
          if (["delivered", "rejected", "cancelled"].indexOf(data.order.status) >= 0) {
            if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
          }
        }).catch(function (e2) {
          if (e2.status === 404 || e2.code === "not_found") {
            errBox.textContent = "مش قادرين نلاقي الطلب. تأكد إن الرابط اللي فتحته صح.";
            errBox.classList.remove("hidden");
            if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
          }
        });
      };
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      poll();
      pollTimer = setInterval(poll, 7000);
    }

    var statusLink = $("#open-status");
    if (statusLink) {
      statusLink.addEventListener("click", function (ev) {
        if (!current) return;
        ev.preventDefault();
        startStatus(current.id, current.token, true);
      });
    }

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && pollTimer && current && current.id) {
        api("GET", "/orders/" + encodeURIComponent(current.id), undefined, current.token).then(function (data) {
          renderOrderStatus(data.order);
        }).catch(function () {});
      }
    });
  }

  function bindStatusPage() {
    var page = $("#status-page");
    if (!page) return;
    var lookup = $("#lookup-form");
    var errBox = $("#status-error");
    var main = $("#status-main");
    var empty = $("#status-empty");
    var timer = null;

    function getIdToken() {
      var h = location.hash || "";
      if (h.indexOf("id=") >= 0) {
        var p = new URLSearchParams(h.slice(1));
        var id = p.get("id"), t = p.get("t");
        if (id && t) return { id: id, token: t };
      }
      var params = new URLSearchParams(location.search);
      if (params.get("id") && params.get("t")) return { id: params.get("id"), token: params.get("t") };
      return null;
    }

    function showError(msg) {
      errBox.textContent = msg;
      errBox.classList.remove("hidden");
      main.classList.add("hidden");
      empty.classList.remove("hidden");
    }

    function render(order) {
      empty.classList.add("hidden");
      errBox.classList.add("hidden");
      main.classList.remove("hidden");
      var info = statusInfo(order.status);
      var pill = $("#st-pill");
      pill.textContent = info.label;
      pill.className = "pill " + info.cls;
      $("#st-order-id").textContent = order.id;
      $("#st-amount").textContent = fmtAmount(order.amount) + " جنيه";
      $("#st-plan").textContent = order.plan_name || order.plan;
      $("#st-name").textContent = order.business_name || "";
      var linkBox = $("#st-link-box");
      var link = $("#st-link");
      if (order.status === "delivered" && order.live_url) {
        linkBox.classList.remove("hidden");
        link.href = order.live_url;
        link.textContent = order.live_url;
      } else {
        linkBox.classList.add("hidden");
      }
      var waitBox = $("#st-wait");
      var reviewBox = $("#st-review");
      var deliverBox = $("#st-deliver");
      waitBox.classList.add("hidden");
      reviewBox.classList.add("hidden");
      deliverBox.classList.add("hidden");
      if (order.status === "pending_payment") waitBox.classList.remove("hidden");
      if (order.status === "payment_review") reviewBox.classList.remove("hidden");
      if (order.status === "delivered") deliverBox.classList.remove("hidden");
      var paidBox = $("#st-paid-info");
      if (paidBox) paidBox.classList.toggle("hidden", !(order.paid_at || order.status === "delivered"));
      var kit = order.kit || {};
      var box = $("#kit-box");
      if (box) {
        var parts = [];
        function add(key, title) {
          if (!kit[key]) return;
          var id = "kit-" + key;
          parts.push(
            '<details class="kit-item" open><summary>' + esc(title) + "</summary>" +
            '<pre id="' + id + '">' + esc(kit[key]) + "</pre>" +
            '<button class="btn btn-ghost btn-sm" type="button" data-copy-target="#' + id + '" data-copy-msg="تم النسخ">نسخ المحتوى</button></details>'
          );
        }
        add("posts", "بوستات 30 يوم");
        add("gbp", "نصوص صفحة جوجل (GBP)");
        add("wa", "ردود واتساب الجاهزة");
        add("growth", "خطة النمو 30 يومًا");
        box.innerHTML = order.status === "delivered" ? (parts.join("") || "") : "";
      }
      var saved = findOrder(order.id);
      if (saved) {
        saved.token = saved.token || "";
        saved.status = order.status;
        saved.live_url = order.live_url || "";
        rememberOrder(saved);
      }
    }

    function load(id, token) {
      if (!/^HD-[A-Z0-9]{6,12}$/.test(id)) { showError("رقم الطلب غير صحيح"); return; }
      if (timer) { clearInterval(timer); timer = null; }
      var saved = findOrder(id);
      if (saved && !saved.token) saved.token = token;
      function tick() {
        api("GET", "/orders/" + encodeURIComponent(id), undefined, token).then(function (data) {
          render(data.order);
          if (saved) { saved.token = token; saved.status = data.order.status; rememberOrder(saved); }
          if (["delivered", "rejected", "cancelled"].indexOf(data.order.status) >= 0 && timer) {
            clearInterval(timer); timer = null;
          }
        }).catch(function (e2) {
          if (e2.status === 404 || e2.code === "not_found") {
            showError("مش قادرين نلاقي الطلب. تأكد من رقم الطلب والرابط.");
            if (timer) { clearInterval(timer); timer = null; }
          }
        });
      }
      tick();
      timer = setInterval(tick, 7000);
    }

    var initial = getIdToken();
    if (initial) load(initial.id, initial.token);

    if (lookup) {
      lookup.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var fd = new FormData(lookup);
        var id = String(fd.get("order_id") || "").trim().toUpperCase();
        var token = String(fd.get("token") || "").trim();
        var url = new URL(location.href);
        url.hash = "id=" + encodeURIComponent(id) + "&t=" + encodeURIComponent(token);
        location.hash = url.hash;
        load(id, token);
      });
    }

    var reupload = $("#reupload-form");
    if (reupload) {
      reupload.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var ident = getIdToken();
        if (!ident) return;
        var msg = $("#reupload-msg");
        var fd = new FormData(reupload);
        var ref = String(fd.get("payment_ref") || "").trim();
        var file = fd.get("receipt");
        if (ref.length < 4) { msg.textContent = "اكتب رقم المرجع"; msg.className = "form-msg show bad"; return; }
        var btn = $("#reupload-submit");
        btn.disabled = true;
        var old = btn.textContent;
        btn.textContent = "جاري الرفع…";
        var shrink = compressImage(file);
        shrink.then(function (b64) {
          return api("POST", "/orders/" + encodeURIComponent(ident.id) + "/payment", {
            payment_ref: ref, receipt_base64: "data:image/jpeg;base64," + b64,
          }, ident.token);
        }).then(function () {
          msg.textContent = "وصلت الصورة. جاري التحقق…";
          msg.className = "form-msg show ok";
          reupload.reset();
        }).catch(function (e2) {
          msg.textContent = e2.message || "جرّب صورة أوضح";
          msg.className = "form-msg show bad";
        }).then(function () { btn.disabled = false; btn.textContent = old; });
      });
    }

    window.addEventListener("hashchange", function () {
      var it = getIdToken();
      if (it) load(it.id, it.token);
    });
  }

  function bindHomeLinks() {
    $$("[data-plan-link]").forEach(function (a) {
      a.href = "order.html?plan=" + encodeURIComponent(a.getAttribute("data-plan-link"));
    });
  }

  bindCopy();
  bindSupport();
  bindOrderPage();
  bindStatusPage();
  bindHomeLinks();
})();
