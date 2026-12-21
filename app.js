/* 「나의 인생 날씨 만세력」 화면 (2026-12-21, 로드). 입력값은 저장·전송하지 않는다. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var C = window.SajuCalc;
  var EL_ORDER = ['목', '화', '토', '금', '수'];
  var EL_HANJA = { 목: '木', 화: '火', 토: '土', 금: '金', 수: '水' };

  function opt(sel, value, text, selected) {
    var o = document.createElement('option'); o.value = value; o.textContent = text; if (selected) o.selected = true; sel.appendChild(o);
  }
  for (var y = C.MAX_YEAR; y >= C.MIN_YEAR; y--) opt($('y'), y, y + '년', y === 1990);
  for (var m = 1; m <= 12; m++) opt($('m'), m, m + '월', m === 1);
  for (var h = 0; h < 24; h++) opt($('hh'), h, h === 0 ? '밤 12시 (0시)' : h === 12 ? '낮 12시' : (h < 12 ? '오전 ' + h + '시' : '오후 ' + (h - 12) + '시'), h === 12);
  for (var mi = 0; mi < 60; mi++) opt($('mm'), mi, mi + '분', mi === 0);
  opt($('city'), C.DEFAULT_LONGITUDE, '한국 공통 약 30분 보정 (기본)', true);
  C.CITIES.forEach(function (c) { opt($('city'), c[1], '지역별: ' + c[0]); });
  opt($('city'), '', '보정 안 함 (입력한 시각 그대로)');

  function isLunar() { return $('calLunar').checked; }
  function fillDays() {
    var sel = $('d'), keep = +sel.value || 1, max;
    if (isLunar()) max = 30;
    else max = new Date(Date.UTC(+$('y').value, +$('m').value, 0)).getUTCDate();
    sel.innerHTML = '';
    for (var d = 1; d <= max; d++) opt(sel, d, d + '일', d === Math.min(keep, max));
  }
  function syncCal() { $('leapWrap').hidden = !isLunar(); if (!isLunar()) $('leap').checked = false; fillDays(); }
  ['calSolar', 'calLunar'].forEach(function (id) { $(id).addEventListener('change', syncCal); });
  $('y').addEventListener('change', fillDays); $('m').addEventListener('change', fillDays);
  $('noTime').addEventListener('change', function () { $('hh').disabled = $('mm').disabled = this.checked; });
  fillDays();

  function tile(part, label) {
    var d = document.createElement('div');
    d.className = 'tile el-' + part.el;
    d.innerHTML = '<span class="h serif"></span><span class="k"></span><span class="e"></span>';
    d.querySelector('.h').textContent = part.hanja;
    d.querySelector('.k').textContent = part.ko;
    d.querySelector('.e').textContent = (part.yang ? '양' : '음') + ' · ' + part.el + '(' + EL_HANJA[part.el] + ')';
    d.setAttribute('aria-label', label + ' ' + part.ko + ', ' + part.el);
    return d;
  }
  function unknownTile() {
    var d = document.createElement('div'); d.className = 'tile unknown';
    d.innerHTML = '<span class="h">모름</span>'; return d;
  }

  function render(r, input) {
    var P = r.pillars, wrap = $('pillars');
    wrap.innerHTML = '';
    var cols = [['hour', '시주'], ['day', '일주'], ['month', '월주'], ['year', '년주']];
    cols.forEach(function (c) {
      var col = document.createElement('div');
      var hd = document.createElement('div'); hd.className = 'head'; hd.textContent = c[1]; col.appendChild(hd);
      var p = P[c[0]];
      if (p) { col.appendChild(tile(p.stem, c[1] + ' 천간')); col.appendChild(tile(p.branch, c[1] + ' 지지')); }
      else { col.appendChild(unknownTile()); col.appendChild(unknownTile()); }
      if (r.uncertain[c[0]]) {
        var a = document.createElement('div'); a.className = 'alt';
        a.textContent = '태어난 시각에 따라 달라져요'; col.appendChild(a);
      }
      wrap.appendChild(col);
    });

    var meta = '양력 ' + r.solarDate.replace(/-/g, '.');
    if (r.lunarInput) meta = '음력 ' + r.lunarInput.year + '.' + r.lunarInput.month + '.' + r.lunarInput.day + (r.lunarInput.leap ? '(윤달)' : '') + ' → ' + meta;
    if (r.timeKnown) {
      meta += ' ' + String(input.hour).padStart(2, '0') + ':' + String(input.minute).padStart(2, '0');
      if (r.correctionMin !== undefined) meta += ' · 일주·시주용 시간 보정 ' + r.correctionMin + '분 → ' + r.localTime;
    } else meta += ' · 시간 모름';
    $('meta').textContent = meta;
    $('resultTitle').textContent = r.timeKnown ? '나의 사주 여덟 글자' : '태어난 시간 없이 본 내 사주';

    var notes = $('notes'); notes.innerHTML = '';
    var list = r.notes.slice();
    list.push('네 기둥은 오른쪽부터 년·월·일·시 순서로 읽어요. 위 글자는 천간, 아래 글자는 지지예요.');
    list.forEach(function (t) { var li = document.createElement('li'); li.textContent = t; notes.appendChild(li); });

    var cm = '겉으로 보이는 글자 ' + r.letterCount + '개 기준' + (r.timeKnown ? '' : ' (태어난 시간을 몰라 시주 두 글자는 빼고 셌어요)');
    if (r.jeolip) {
      var j = r.jeolip, b = j.before;
      cm += '. 아래 막대는 ' + (j.ipchun ? '입춘' : '절입') + ' 시각(' + j.time + ') 전인 ' +
        (j.ipchun ? b.year.ko + '년·' : '') + b.month.ko + '월을 기준으로 센 예예요. 그 이후에 태어났다면 개수가 달라질 수 있어요.';
    }
    $('countMeta').textContent = cm;
    var bars = $('bars'); bars.innerHTML = '';
    EL_ORDER.forEach(function (e) {
      var n = r.elements[e];
      var row = document.createElement('div'); row.className = 'bar';
      row.innerHTML = '<span class="name"><span class="sw el-' + e + '"></span>' + e + '(' + EL_HANJA[e] + ')</span><div class="track"><div class="fill el-' + e + '"></div></div><span class="n">' + n + '</span>';
      bars.appendChild(row);
      var f = row.querySelector('.fill');
      requestAnimationFrame(function () { requestAnimationFrame(function () { f.style.width = (n / r.letterCount * 100) + '%'; }); });
    });

    $('result').style.display = 'block';
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    $('err').textContent = '';
    var noTime = $('noTime').checked;
    var input = {
      calendar: isLunar() ? 'lunar' : 'solar', year: +$('y').value, month: +$('m').value, day: +$('d').value, leap: $('leap').checked,
      hour: noTime ? null : +$('hh').value, minute: noTime ? null : +$('mm').value,
      longitude: $('city').value === '' ? null : +$('city').value, ziSect: +$('zi').value
    };
    var r;
    try { r = C.calculate(input); } catch (e) { $('err').textContent = '계산 중 문제가 생겼습니다. 입력을 확인해 주세요.'; return; }
    if (r.error) { $('err').textContent = r.error; $('result').style.display = 'none'; return; }
    render(r, input);
  });
  // 공개 예약 영상 링크는 공개일부터 보여 준다
  Array.prototype.forEach.call(document.querySelectorAll('[data-show-from]'), function (a) {
    if (Date.now() >= Date.parse(a.getAttribute('data-show-from'))) a.hidden = false;
  });

  $('again').addEventListener('click', function () {
    $('result').style.display = 'none';
    $('inputCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
})();
