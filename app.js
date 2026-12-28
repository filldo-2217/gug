(function () {
  var SCRIPT_URL = ((window.ARCHIVE_CONFIG || {}).scriptUrl || "").trim();
  var MAX_BYTES = 200 * 1024 * 1024;
  var SUBJECTS = ["국어", "수학", "영어", "한국사", "사회", "과학", "정보", "예체능", "기타"];
  var SAMPLE = [
    { no: "1", title: "쎈 고2 수학 정리 파일", grade: "2학년", subject: "수학", uploader: "예시: 김민지", date: "2026-12-21", fileName: "쎈_고2_수학_정리.pdf", link: "", sample: true },
  ];

  var $ = function (id) { return document.getElementById(id); };
  var GRADE = "2학년";
  var state = { items: [], subject: "", query: "", demo: !SCRIPT_URL };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function downloadUrl(link) {
    var m = /\/d\/([\w-]{10,})/.exec(link) || /[?&]id=([\w-]{10,})/.exec(link);
    if (m) return "https://drive.google.com/uc?export=download&id=" + m[1];
    return /^https:\/\//.test(link) ? link : "";
  }

  function fillSubjects() {
    var seen = SUBJECTS.slice();
    state.items.forEach(function (it) {
      if (it.subject && seen.indexOf(it.subject) === -1) seen.push(it.subject);
    });
    if (seen.indexOf(state.subject) === -1) state.subject = "";
    var filter = $("subjectFilter");
    filter.textContent = "";
    [""].concat(seen).forEach(function (s) {
      var b = el("button", null, s || "전체");
      b.type = "button";
      b.dataset.subject = s;
      b.setAttribute("aria-pressed", String(s === state.subject));
      filter.appendChild(b);
    });

    var form = $("fSubject");
    if (form.length === 1) SUBJECTS.forEach(function (s) { form.add(new Option(s, s)); });
  }

  function visibleItems() {
    var q = state.query.toLowerCase();
    return state.items
      .filter(function (it) {
        return (!state.subject || it.subject === state.subject) &&
          (!q || String(it.title).toLowerCase().indexOf(q) !== -1);
      })
      .sort(function (a, b) { return (Number(b.no) || 0) - (Number(a.no) || 0); });
  }

  function metaCell(label, value, extra) {
    var span = el("span", "meta" + (extra ? " " + extra : ""));
    span.appendChild(el("span", "label", label + " "));
    span.appendChild(document.createTextNode(value || "-"));
    return span;
  }

  function render() {
    var list = $("list");
    var items = visibleItems();
    list.textContent = "";

    items.forEach(function (it) {
      var li = el("li", "item");

      var main = el("div", "main");
      var title = el("h2", "title");
      title.appendChild(el("span", "subject-tag", it.subject || "기타"));
      title.appendChild(document.createTextNode(it.title));
      if (it.sample) title.appendChild(el("span", "sample-tag", "예시"));
      main.appendChild(title);
      main.appendChild(el("span", "file", it.fileName));
      li.appendChild(main);

      li.appendChild(metaCell("올린 사람", it.uploader));
      li.appendChild(metaCell("올린 날짜", it.date, "date"));

      var url = downloadUrl(it.link || "");
      var dl;
      if (url) {
        dl = el("a", "btn btn-green dl", "다운로드");
        dl.href = url;
        dl.target = "_blank";
        dl.rel = "noopener";
        dl.setAttribute("aria-label", it.title + " 다운로드");
      } else {
        dl = el("button", "btn btn-green dl", "다운로드");
        dl.type = "button";
        dl.addEventListener("click", function () {
          toast(it.sample ? "예시 자료라서 받을 파일이 없어요." : "파일 링크가 없어요. 시트의 파일 링크 칸을 확인해 주세요.");
        });
      }
      li.appendChild(dl);
      list.appendChild(li);
    });

    var filtered = state.subject || state.query;
    $("count").textContent = filtered
      ? "조건에 맞는 자료 " + items.length + "건 (전체 " + state.items.length + "건)"
      : "전체 자료 " + state.items.length + "건";

    var empty = $("empty");
    empty.hidden = items.length > 0;
    if (!items.length) {
      $("emptyText").textContent = filtered
        ? "조건에 맞는 자료가 없어요."
        : "아직 올라온 자료가 없어요. 첫 자료를 올려 보세요.";
      $("emptyAction").textContent = filtered ? "필터 지우기" : "자료 올리기";
    }
  }

  function resetFilters() {
    state.subject = ""; state.query = "";
    $("search").value = "";
    syncChips();
    render();
  }

  function syncChips() {
    Array.prototype.forEach.call($("subjectFilter").children, function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.subject === state.subject));
    });
  }

  var toastTimer;
  function toast(message) {
    var t = $("toast");
    t.textContent = message;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3500);
  }

  function load() {
    if (state.demo) {
      state.items = SAMPLE;
      $("demoNotice").hidden = false;
      fillSubjects();
      render();
      return Promise.resolve();
    }
    var list = $("list");
    if (!state.items.length) {
      list.textContent = "";
      for (var i = 0; i < 3; i++) list.appendChild(el("li", "skeleton"));
      $("count").textContent = "자료를 불러오는 중이에요.";
    }
    return fetch(SCRIPT_URL)
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data.ok) throw new Error(data.error || "");
        state.items = data.items || [];
        $("loadError").hidden = true;
        fillSubjects();
        render();
      })
      .catch(function () {
        list.textContent = "";
        $("count").textContent = "";
        var box = $("loadError");
        box.textContent = "자료 목록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요. 계속 안 되면 Apps Script 배포의 액세스 권한이 '모든 사용자'인지 확인해 주세요.";
        box.hidden = false;
      });
  }

  function readBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(",")[1] || ""); };
      reader.onerror = function () { reject(new Error("파일을 읽지 못했어요. 다시 선택해 주세요.")); };
      reader.readAsDataURL(blob);
    });
  }

  function post(payload, triesLeft) {
    return fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    })
      .then(function (res) { return res.json(); })
      .catch(function (err) {
        if (triesLeft > 0) return post(payload, triesLeft - 1);
        throw err;
      })
      .then(function (result) {
        if (!result.ok) throw new Error(result.error || "올리지 못했어요. 다시 시도해 주세요.");
        return result;
      });
  }

  function sendChunks(file, id, chunkSize, onProgress) {
    function next(offset) {
      return readBase64(file.slice(offset, offset + chunkSize))
        .then(function (data) { return post({ action: "chunk", id: id, offset: offset, data: data }, 2); })
        .then(function (result) {
          var sent = Math.min(offset + chunkSize, file.size);
          onProgress(sent / file.size);
          if (result.done) return result.item;
          if (sent >= file.size) throw new Error("올리기가 끝나지 않았어요. 다시 시도해 주세요.");
          return next(sent);
        });
    }
    return next(0);
  }

  function showFormError(message) {
    var box = $("formError");
    box.textContent = message;
    box.hidden = !message;
  }

  function submitUpload(event) {
    event.preventDefault();
    var form = $("uploadForm");
    var title = form.title.value.trim();
    var file = form.file.files[0];

    if (!title) return showFormError("제목을 입력해 주세요.");
    if (!form.subject.value) return showFormError("과목을 선택해 주세요.");
    if (!file) return showFormError("올릴 파일을 선택해 주세요.");
    if (!file.size) return showFormError("빈 파일은 올릴 수 없어요.");
    if (file.size > MAX_BYTES) return showFormError("파일이 너무 커요. 200MB 이하로 올려 주세요.");
    if (state.demo) return showFormError("아직 구글 시트와 연결되지 않아 올릴 수 없어요. 연결을 마친 뒤 다시 시도해 주세요.");

    showFormError("");
    var button = $("submitUpload");
    button.disabled = true;
    button.textContent = "올리는 중…";

    post({
      action: "start",
      title: title,
      grade: GRADE,
      subject: form.subject.value,
      uploader: form.uploader.value.trim(),
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
    }, 0)
      .then(function (started) {
        if (!started.id) throw new Error("큰 파일을 받으려면 Apps Script 코드를 새 버전으로 바꿔 다시 배포해야 해요.");
        return sendChunks(file, started.id, started.chunkSize, function (ratio) {
          button.textContent = "올리는 중… " + Math.floor(ratio * 100) + "%";
        });
      })
      .then(function (item) {
        var result = { item: item };
        state.items = state.items.concat([result.item]);
        form.reset();
        $("uploadDialog").close();
        resetFilters();
        toast("'" + title + "' 자료를 올렸어요.");
        load();
      })
      .catch(function (err) {
        var known = err && err.message && /[가-힣]/.test(err.message);
        showFormError(known ? err.message : "올리지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      })
      .then(function () {
        button.disabled = false;
        button.textContent = "올리기";
      });
  }

  function openUpload() {
    showFormError("");
    $("uploadDialog").showModal();
  }

  $("openUpload").addEventListener("click", openUpload);
  $("cancelUpload").addEventListener("click", function () { $("uploadDialog").close(); });
  $("uploadForm").addEventListener("submit", submitUpload);
  $("uploadDialog").addEventListener("click", function (e) {
    if (e.target === e.currentTarget && !$("submitUpload").disabled) e.currentTarget.close();
  });
  $("subjectFilter").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    state.subject = b.dataset.subject;
    syncChips();
    render();
  });
  $("search").addEventListener("input", function (e) { state.query = e.target.value.trim(); render(); });
  $("emptyAction").addEventListener("click", function () {
    if (state.subject || state.query) resetFilters(); else openUpload();
  });

  load();
})();
