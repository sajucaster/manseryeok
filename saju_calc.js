/* 사주캐스터 「나의 인생 날씨 만세력」 계산 엔진 (2026-12-21, 로드)
 *
 * 계산은 직접 추측하지 않고 검증된 공개 라이브러리 두 개에 맡긴다.
 *  - lunar-javascript 1.7.9 (MIT): 24절기 절입 시각, 천간·지지 계산
 *      ※ 이 라이브러리의 절입 시각은 중국 표준시(UTC+8) 기준이다.
 *        2024년 8개 절기를 한국천문연구원 발표 시각(한국 시각)과 대조하니 정확히 1시간 차이였다(tests 참고).
 *        그래서 년주·월주는 "태어난 순간"을 UTC+8 시계로 바꿔서 라이브러리에 넣는다.
 *  - korean-lunar-calendar 0.4.0 (MIT): 한국천문연구원 기준 음력→양력 변환 (중국 음력을 쓰지 않음)
 *  - 과거 한국 표준시(1954~1961 UTC+8:30)와 서머타임은 브라우저 내장 국제 시간대 자료(Asia/Seoul)로 처리한다.
 *
 * 입력값은 어디에도 보내거나 저장하지 않는다. 네트워크 호출 코드 없음.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./vendor/lunar-javascript-1.7.9.js'), require('./vendor/korean-lunar-calendar-0.4.0.min.js'));
  } else {
    root.SajuCalc = factory({ Solar: root.Solar }, root.KoreanLunarCalendar);
  }
})(typeof self !== 'undefined' ? self : this, function (L, KoreanLunarCalendar) {
  'use strict';
  var Solar = L.Solar;

  var GAN = '甲乙丙丁戊己庚辛壬癸', ZHI = '子丑寅卯辰巳午未申酉戌亥';
  var GAN_KO = '갑을병정무기경신임계', ZHI_KO = '자축인묘진사오미신유술해';
  var GAN_EL = ['목', '목', '화', '화', '토', '토', '금', '금', '수', '수'];
  var ZHI_EL = ['수', '토', '목', '목', '토', '화', '화', '토', '금', '금', '토', '수'];

  // 출생 지역 대표 경도 (시·도청 소재지 부근, 소수 둘째 자리). 진태양시(평균태양시) 보정에만 쓴다.
  var CITIES = [
    ['서울', 126.98], ['부산', 129.08], ['대구', 128.60], ['인천', 126.71], ['광주', 126.85],
    ['대전', 127.38], ['울산', 129.31], ['세종', 127.29], ['경기(수원)', 127.03], ['강원(춘천)', 127.73],
    ['충북(청주)', 127.49], ['충남(홍성)', 126.66], ['전북(전주)', 127.15], ['전남(무안)', 126.46],
    ['경북(안동)', 128.73], ['경남(창원)', 128.68], ['제주', 126.53]
  ];

  // 기본 보정: 한국 공통 동경 127.5도 (지금 한국 시계 기준 −30분). 널리 쓰이는 만세력 앱과 같은 방식 (2026-12-21 결정).
  var DEFAULT_LONGITUDE = 127.5, DEFAULT_ZI_SECT = 2;

  var MIN_YEAR = 1930, MAX_YEAR = 2049;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // 특정 순간(UTC 밀리초)의 한국 시계 오프셋(분). 서머타임·UTC+8:30 시기 포함.
  var seoulFmt = null;
  function seoulOffsetMin(utcMs) {
    if (!seoulFmt) {
      seoulFmt = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Seoul', hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
    }
    var p = {};
    seoulFmt.formatToParts(new Date(utcMs)).forEach(function (x) { p[x.type] = x.value; });
    var asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return Math.round((asUtc - utcMs) / 60000);
  }

  // 한국 시계 시각 → 실제 순간(UTC 밀리초)
  function seoulClockToUtc(y, mo, d, h, mi) {
    var naive = Date.UTC(y, mo - 1, d, h, mi);
    var off = seoulOffsetMin(naive - 9 * 3600000);
    var utc = naive - off * 60000;
    var off2 = seoulOffsetMin(utc);
    if (off2 !== off) utc = naive - off2 * 60000;
    return { utc: utc, offsetMin: seoulOffsetMin(utc) };
  }

  function solarFromMs(ms) { // ms를 "그 시계의 벽시계 시각"으로 해석
    var t = new Date(ms);
    return Solar.fromYmdHms(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds());
  }

  // 년주·월주: 태어난 순간을 UTC+8 시계로 바꿔 절입 시각과 비교
  function yearMonthAt(utcMs) {
    var lunar = solarFromMs(utcMs + 8 * 3600000).getLunar();
    return { year: lunar.getYearInGanZhiExact(), month: lunar.getMonthInGanZhiExact() };
  }

  function pillar(gz) {
    var g = GAN.indexOf(gz.charAt(0)), z = ZHI.indexOf(gz.charAt(1));
    return {
      hanja: gz, ko: GAN_KO.charAt(g) + ZHI_KO.charAt(z),
      stem: { hanja: gz.charAt(0), ko: GAN_KO.charAt(g), el: GAN_EL[g], yang: g % 2 === 0 },
      branch: { hanja: gz.charAt(1), ko: ZHI_KO.charAt(z), el: ZHI_EL[z], yang: z % 2 === 0 }
    };
  }

  function validPair(gz) { // 계산 기준 A: 양간-양지, 음간-음지만 배합
    return GAN.indexOf(gz.charAt(0)) % 2 === ZHI.indexOf(gz.charAt(1)) % 2;
  }

  /*
   * opts = {
   *   calendar: 'solar' | 'lunar', year, month, day, leap (음력 윤달),
   *   hour, minute (모르면 hour = null),
   *   longitude: 숫자 (진태양시 보정) 또는 null (입력 시각 그대로),
   *   ziSect: 1 (밤 11시에 날짜 바뀜) | 2 (자정에 날짜 바뀜, 야자시)
   * }
   */
  function calculate(opts) {
    var y = +opts.year, m = +opts.month, d = +opts.day;
    if (!(y >= MIN_YEAR && y <= MAX_YEAR)) return { error: MIN_YEAR + '년부터 ' + MAX_YEAR + '년 사이의 생년월일만 계산할 수 있습니다.' };
    var notes = [];

    // 1) 음력이면 한국천문연구원 기준으로 양력 날짜로 바꾼다
    var sy = y, sm = m, sd = d, lunarInput = null;
    if (opts.calendar === 'lunar') {
      var klc = new KoreanLunarCalendar();
      if (!klc.setLunarDate(y, m, d, !!opts.leap)) {
        return { error: opts.leap ? '그해 그 달에는 윤달이 없거나, 없는 날짜입니다. 음력 날짜와 윤달 선택을 확인해 주세요.' : '음력 달력에 없는 날짜입니다. (작은달은 29일까지) 날짜를 확인해 주세요.' };
      }
      var s = klc.getSolarCalendar();
      sy = s.year; sm = s.month; sd = s.day;
      lunarInput = { year: y, month: m, day: d, leap: !!opts.leap };
    } else {
      var chk = new Date(Date.UTC(y, m - 1, d));
      if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) return { error: '달력에 없는 날짜입니다. 날짜를 확인해 주세요.' };
    }

    var sect = opts.ziSect === 2 ? 2 : 1;
    var lon = (opts.longitude === null || opts.longitude === undefined || opts.longitude === '') ? null : +opts.longitude;
    var timeKnown = opts.hour !== null && opts.hour !== undefined && opts.hour !== '';
    var res = { solarDate: sy + '-' + pad(sm) + '-' + pad(sd), lunarInput: lunarInput, timeKnown: timeKnown, notes: notes, uncertain: {} };

    if (timeKnown) {
      var hh = +opts.hour, mi = +(opts.minute || 0);
      var abs = seoulClockToUtc(sy, sm, sd, hh, mi);
      if (abs.offsetMin !== 540) {
        notes.push('이 날짜의 한국 시계는 국제 표준시보다 ' + (abs.offsetMin / 60) + '시간 빨랐어요(당시 표준시·서머타임). 이를 반영해 계산했어요.');
      }
      var ym = yearMonthAt(abs.utc);
      // 일주·시주: 진태양시(경도 보정) 또는 입력 시각 그대로
      //   경도 보정은 "실제 순간(UTC) + 경도×4분"이라, 과거 표준시·서머타임 시기에도 그 순간의 실제 해 위치를 따른다.
      //   화면 표시와 계산이 어긋나지 않게 분 단위로 반올림한다 (예: 17:37 −32분은 17:05로 표시).
      var clockMs = Date.UTC(sy, sm - 1, sd, hh, mi);
      var localMs = (lon === null) ? clockMs : Math.round((abs.utc + lon * 4 * 60000) / 60000) * 60000;
      var ec = solarFromMs(localMs).getLunar().getEightChar();
      ec.setSect(sect);
      var lt = new Date(localMs);
      res.localTime = pad(lt.getUTCHours()) + ':' + pad(lt.getUTCMinutes());
      res.localDate = lt.getUTCFullYear() + '-' + pad(lt.getUTCMonth() + 1) + '-' + pad(lt.getUTCDate());
      if (lon !== null) res.correctionMin = Math.round((localMs - clockMs) / 60000);
      res.pillars = { year: pillar(ym.year), month: pillar(ym.month), day: pillar(ec.getDay()), hour: pillar(ec.getTime()) };
    } else {
      // 시간을 모르면: 그날 0시와 23시 59분 사이에 년주·월주가 바뀌는지 확인 (절입일)
      var a = yearMonthAt(seoulClockToUtc(sy, sm, sd, 0, 0).utc);
      var b = yearMonthAt(seoulClockToUtc(sy, sm, sd, 23, 59).utc);
      var dayEc = Solar.fromYmdHms(sy, sm, sd, 12, 0, 0).getLunar().getEightChar();
      dayEc.setSect(sect);
      res.pillars = { year: pillar(a.year), month: pillar(a.month), day: pillar(dayEc.getDay()), hour: null };
      if (a.month !== b.month) {
        // 절입 순간을 1초 단위로 찾아 한국 시계 시각(분 반올림)으로 보여 준다
        var lo = seoulClockToUtc(sy, sm, sd, 0, 0).utc, hi = seoulClockToUtc(sy, sm, sd, 23, 59).utc;
        while (hi - lo > 1000) { var mid = Math.floor((lo + hi) / 2); if (yearMonthAt(mid).month === a.month) lo = mid; else hi = mid; }
        var jt = new Date(Math.round((hi + seoulOffsetMin(hi) * 60000) / 60000) * 60000);
        var isIpchun = a.year !== b.year;
        res.uncertain.month = pillar(b.month);
        if (isIpchun) res.uncertain.year = pillar(b.year);
        res.jeolip = { time: pad(jt.getUTCHours()) + ':' + pad(jt.getUTCMinutes()), ipchun: isIpchun, before: { year: pillar(a.year), month: pillar(a.month) }, after: { year: pillar(b.year), month: pillar(b.month) } };
        var bf = isIpchun ? a.year + '(' + pillar(a.year).ko + ')년·' : '', af = isIpchun ? b.year + '(' + pillar(b.year).ko + ')년·' : '';
        notes.push((isIpchun ? '이날은 입춘이에요. 입춘 시각(' : '이날은 절기가 바뀌는 날이에요. 절입 시각(') + res.jeolip.time + ') 전에 태어났다면 ' +
          bf + a.month + '(' + pillar(a.month).ko + ')월, 그 이후라면 ' + af + b.month + '(' + pillar(b.month).ko + ')월이에요.');
      }
      if (sect === 1) notes.push('밤 11시 이후에 태어났다면 일주가 다음 날로 넘어갈 수 있어요.');
      else if (lon !== null) {
        // 그날 낮 12시 기준 실제 보정 분 (1954~61년·서머타임 시기에는 30분과 다름)
        var nAbs = seoulClockToUtc(sy, sm, sd, 12, 0).utc, nClock = Date.UTC(sy, sm - 1, sd, 12, 0);
        var nCorr = Math.round((nAbs + lon * 4 * 60000 - nClock) / 60000);
        if (nCorr < 0) notes.push('이 설정에서는 자정이 지난 뒤 약 ' + (-nCorr) + '분 안에 태어났다면, 태어난 날을 나타내는 두 글자(일주)가 전날 기준으로 나올 수 있어요.');
      }
    }

    // 배합 검사 (계산 기준 A)
    ['year', 'month', 'day', 'hour'].forEach(function (k) {
      var p = res.pillars[k];
      if (p && !validPair(p.hanja)) throw new Error('육십갑자 배합 오류: ' + k + ' ' + p.hanja);
    });

    // 겉으로 보이는 오행 개수 (천간·지지 글자만, 지장간 제외)
    var count = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 }, total = 0;
    ['year', 'month', 'day', 'hour'].forEach(function (k) {
      var p = res.pillars[k];
      if (!p) return;
      count[p.stem.el]++; count[p.branch.el]++; total += 2;
    });
    res.elements = count; res.letterCount = total;
    return res;
  }

  return { calculate: calculate, CITIES: CITIES, DEFAULT_LONGITUDE: DEFAULT_LONGITUDE, DEFAULT_ZI_SECT: DEFAULT_ZI_SECT, MIN_YEAR: MIN_YEAR, MAX_YEAR: MAX_YEAR, _yearMonthAt: yearMonthAt, _seoulClockToUtc: seoulClockToUtc };
});
