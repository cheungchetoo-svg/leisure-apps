(function () {
  "use strict";

  var HKJC_GQL_URL = "https://info.cld.hkjc.com/graphql/base/";
  var HKO_URL = "https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=tc";
  var REFRESH_SEC = 30;
  var TOTAL_BUDGET = 500;

  var GQL_RACE_MEETINGS = "query raceMeetings($date: String, $venueCode: String) {\n            timeOffset {\n              rc\n            }\n            activeMeetings : raceMeetings\n            {\n              id\n              venueCode\n              date\n              status\n              races {\n                no\n                postTime\n                status\n                wageringFieldSize\n              }\n              poolInvs: pmPools(oddsTypes: [WIN,PLA,QIN,QPL,CWA,CWB,CWC,IWN,FCT,TCE,TRI,FF,QTT,DBL,TBL,DT,TT,SixUP]) {\n                status\n              }\n            }\n            raceMeetings(date: $date, venueCode: $venueCode)\n            {\n              id\n              status\n              venueCode\n              date\n              totalNumberOfRace\n              currentNumberOfRace\n              dateOfWeek\n              meetingType\n              totalInvestment\n              country {\n                code\n                namech\n                nameen\n                seq\n              }\n              races {\n                ...raceFragment\n                runners {\n                    id\n                    no\n                    standbyNo\n                    status\n                    name_ch\n                    name_en\n                    horse {\n                      id\n                      code\n                    }\n                    color\n                    barrierDrawNumber\n                    handicapWeight\n                    currentWeight\n                    currentRating\n                    internationalRating\n                    gearInfo\n                    racingColorFileName\n                    allowance\n                    trainerPreference\n                    last6run\n                    saddleClothNo\n                    trumpCard\n                    priority\n                    finalPosition\n                    deadHeat\n                    winOdds\n                    jockey {\n                      code\n                      name_en\n                      name_ch\n                    }\n                    trainer {\n                      code\n                      name_en\n                      name_ch\n                    }\n                }\n              }\n              obSt: pmPools(oddsTypes: [WIN, PLA]) {\n                leg {\n                  races\n                }\n                oddsType\n                comingleStatus\n              }\n              poolInvs: pmPools(oddsTypes: [WIN,PLA,QIN,QPL,CWA,CWB,CWC,IWN,FCT,TCE,TRI,FF,QTT,DBL,TBL,DT,TT,SixUP]) {\n                id\n                leg {\n                  number\n                  races\n                }\n                status\n                sellStatus\n                oddsType\n                investment\n                mergedPoolId\n                lastUpdateTime\n              }\n              ...racingBlockFragment\n              pmPools(oddsTypes: []) {\n                id\n              }\n              jkcInstNo : foPools(oddsTypes: [JKC], filters: [\"top\"]) {\n                instNo\n              }\n              tncInstNo : foPools(oddsTypes: [TNC], filters: [\"top\"]) {\n                instNo\n              }\n            }\n        }\nfragment raceFragment on Race {\n    id\n    no\n    status\n    raceName_en\n    raceName_ch\n    postTime\n    country_en\n    country_ch\n    distance\n    wageringFieldSize\n    go_en\n    go_ch\n    ratingType\n    raceTrack {\n      description_en\n      description_ch\n    }\n    raceCourse {\n      description_en\n      description_ch\n      displayCode\n    }\n    claCode\n    raceClass_en\n    raceClass_ch\n    judgeSigns {\n      value_en\n    }\n  }\nfragment racingBlockFragment on RaceMeeting {\n    jpEsts: pmPools(oddsTypes: [WIN,PLA,TCE,TRI,FF,QTT,DT,TT,SixUP], filters: [\"jackpot\", \"estimatedDividend\"]) {\n      leg {\n        number\n        races\n      }\n      oddsType\n      jackpot\n      estimatedDividend\n      mergedPoolId\n    }\n    poolInvs: pmPools(oddsTypes: [WIN,PLA,QIN,QPL,CWA,CWB,CWC,IWN,FCT,TCE,TRI,FF,QTT,DBL,TBL,DT,TT,SixUP]) {\n      id\n      leg {\n        races\n      }\n    }\n    penetrometerReadings(filters:[\"first\"]) {\n      reading\n      readingTime\n    }\n    hammerReadings(filters:[\"first\"]) {\n      reading\n      readingTime\n    }\n    changeHistories(filters:[\"top3\"]) {\n      type\n      time\n      raceNo\n      runnerNo\n      horseName_ch\n      horseName_en\n      jockeyName_ch\n      jockeyName_en\n      scratchHorseName_ch\n      scratchHorseName_en\n      handicapWeight\n      scrResvIndicator\n    }\n  }";
  var GQL_PM_POOL = "\n      query sp4e_racing_pmPool($date: String, $venueCode: String, $oddsTypes: [OddsType], $raceNo: Int) {\n          raceMeetings(date: $date, venueCode: $venueCode)\n          {\n            pmPools(oddsTypes: $oddsTypes, raceNo: $raceNo) {\n              id\n              status\n              sellStatus\n              oddsType\n              lastUpdateTime\n              oddsLastUpdateTime\n              guarantee\n              minTicketCost\n              name_en\n              name_ch\n              leg {\n                number\n                races\n              }\n              cWinSelections {\n                composite\n                name_ch\n                name_en\n                starters\n              }\n              oddsNodes {\n                combString\n                oddsValue\n                hotFavourite\n                oddsDropValue\n                bankerOdds {\n                  combString\n                  oddsValue\n                }\n              }\n            }\n          }\n      }\n";
  var GQL_DIVIDENDS = "query rbcMeeting($date: String, $venueCode: String) {\n      raceMeetings(all: false, date: $date, venueCode: $venueCode, rebateCalOnly: true)\n      {\n        date\n        venueCode\n        totalNumberOfRace\n        status\n        races {\n            no\n            status\n            runners {\n                no\n                status\n            }\n        }\n        pmPools(oddsTypes: [WIN, PLA, QIN, QPL, IWN, FCT, TCE, TRI, QTT, FF, DBL, TBL, DT, TT, SixUP,CWA, CWB, CWC]) {\n            oddsType\n            status\n            rebateRate\n            leg {\n                number\n                races\n            }\n            cWinSelections {\n                composite\n                starters\n            }\n            dividends {\n                winComb\n                div\n                partialUnit\n            }\n        }\n        cwInfo: pmPools(oddsTypes: [CWA, CWB, CWC]) {\n          oddsType\n          leg {\n              races\n          }\n          oddsNodes {\n            combString\n            oddsValue\n          }\n        }\n      }\n    }";

  var BRAND_YEAR_MAP = {
    A: 2016, B: 2017, C: 2018, D: 2019, E: 2020,
    G: 2021, H: 2022, J: 2023, K: 2024, L: 2025, M: 2026,
    P: 2012, S: 2013, T: 2014, V: 2015
  };

  var COEF_V10 = {
    "log_p_base": 1.3907,
    "cd:na|na": 2.0685,
    "cd:up_nw|longer": 0.1269,
    "cd:up_nw|same": 0.3718,
    "cd:up_nw|shorter": 0.2068,
    "cd:up_w|longer": 0.3918,
    "cd:up_w|same": 0.5563,
    "cd:up_w|shorter": 0.1217,
    "wt:gain_big:HV": 0.3210,
    "wt:gain_big:ST": 0.3393,
    "wt:gain:HV": 0.1514,
    "wt:gain:ST": 0.0760,
    "wt:drop:HV": -0.1926,
    "wt:drop:ST": -0.1111,
    "draw10+:HV": 0.2672,
    "draw10+xgain:HV": 0.1114,
    "draw10+:ST": 0.3341,
    "draw10+xgain:ST": 0.0950,
    "dsl:<15": 0.0091,
    "dsl:60-180": -0.0123,
    "dsl:180+": -0.0859,
    "camp:2nd_up": 0.0596,
    "camp:3rd_up": 0.0609,
    "starts:1-5": 0.4380,
    "starts:16-30": -0.1931,
    "starts:31+": -0.2325,
    "yrs:0-1": 0.2349,
    "yrs:4": -0.1888,
    "yrs:5+": -0.2832,
    "draw10+:ST:route": -0.5761,
    "form_cold3": -0.3707
  };

  var POOL_CODE_TO_CH = {
    WIN: "獨贏",
    PLA: "位置",
    QIN: "連贏",
    QPL: "位置Q",
    TCE: "三重彩",
    FF: "四連環",
    QTT: "四重彩"
  };

  var STATE = {
    bundle: null,
    divsByRace: {},
    selectedRaceNo: null,
    ticketFilter: "UPCOMING",
    syncRemainSec: REFRESH_SEC,
    isFetching: false,
    lastLiveTimeStr: "",
    celebratedKeys: {}
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtEv(val) {
    if (val == null || isNaN(val)) return '<span class="ev-neg">-</span>';
    var num = Number(val);
    var cls = num >= 3 ? "ev-pos" : (num <= -28 ? "ev-hot" : "ev-neg");
    var sign = num > 0 ? "+" : "";
    return '<span class="' + cls + '">' + sign + num.toFixed(1) + "%</span>";
  }

  function getHktClock() {
    var now = new Date();
    var utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    var hkt = new Date(utcMs + 8 * 3600000);
    var yyyy = hkt.getFullYear();
    var mm = String(hkt.getMonth() + 1).padStart(2, "0");
    var dd = String(hkt.getDate()).padStart(2, "0");
    var hh = String(hkt.getHours()).padStart(2, "0");
    var mi = String(hkt.getMinutes()).padStart(2, "0");
    var ss = String(hkt.getSeconds()).padStart(2, "0");
    return {
      year: yyyy,
      dateStr: yyyy + "-" + mm + "-" + dd,
      timeStr: hh + ":" + mi + ":" + ss,
      minOfDay: hkt.getHours() * 60 + hkt.getMinutes(),
      secOfDay: hkt.getHours() * 3600 + hkt.getMinutes() * 60 + hkt.getSeconds()
    };
  }

  /* ==================== THREE.JS 3D CELEBRATION ENGINE ==================== */

  var CELEB = {
    animId: null,
    hideTimer: null,
    renderer: null
  };

  function playVictoryChime() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      var notes = [523.25, 659.25, 783.99, 1046.50];
      notes.forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = freq;
        var t0 = ctx.currentTime + idx * 0.09;
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.48);
      });
    } catch (e) {}
  }

  function launch3dCelebration(titleText, subText) {
    var overlay = document.getElementById("celebrationOverlay");
    var canvas = document.getElementById("celebrationCanvas");
    if (!overlay || !canvas) return;

    document.getElementById("celebTitle").textContent = titleText || "🎉 恭喜贏錢！注單派彩命中！";
    document.getElementById("celebSub").textContent = subText || "Gerri Win Money 實時派彩入帳！";
    overlay.hidden = false;
    playVictoryChime();

    if (CELEB.animId) cancelAnimationFrame(CELEB.animId);
    if (CELEB.hideTimer) clearTimeout(CELEB.hideTimer);

    if (!window.THREE) {
      CELEB.hideTimer = setTimeout(stop3dCelebration, 6500);
      return;
    }

    var THREE = window.THREE;
    var W = window.innerWidth || 1024;
    var H = window.innerHeight || 768;

    if (!CELEB.renderer) {
      try {
        CELEB.renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
        CELEB.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      } catch (err) {
        CELEB.hideTimer = setTimeout(stop3dCelebration, 6500);
        return;
      }
    }
    CELEB.renderer.setSize(W, H);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 100);
    camera.position.set(0, 0, 18);

    var amb = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(amb);
    var dir1 = new THREE.DirectionalLight(0xfff0b3, 1.35);
    dir1.position.set(6, 10, 12);
    scene.add(dir1);
    var pt = new THREE.PointLight(0xffbe3b, 1.2, 40);
    pt.position.set(-6, 4, 10);
    scene.add(pt);

    var goldMat = new THREE.MeshStandardMaterial({
      color: 0xffc933,
      metalness: 0.72,
      roughness: 0.24,
      emissive: 0x3a2400,
      emissiveIntensity: 0.25
    });

    // Centerpiece: 3D Golden Lucky Horseshoe
    var shoeGeo = new THREE.TorusGeometry(2.35, 0.42, 18, 48, Math.PI * 1.35);
    var horseshoe = new THREE.Mesh(shoeGeo, goldMat);
    horseshoe.rotation.z = -Math.PI * 0.175;
    horseshoe.position.set(0, -0.5, 0);
    scene.add(horseshoe);

    // 60 Spinning 3D Golden Coins
    var coinGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.11, 24);
    var coins = [];
    for (var i = 0; i < 60; i++) {
      var cm = new THREE.Mesh(coinGeo, goldMat);
      var ang = Math.random() * Math.PI * 2;
      var spd = 0.08 + Math.random() * 0.22;
      cm.position.set((Math.random() - 0.5) * 4, -0.5 + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3);
      cm.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      scene.add(cm);
      coins.push({
        mesh: cm,
        vx: Math.cos(ang) * spd,
        vy: 0.12 + Math.random() * 0.22,
        vz: (Math.random() - 0.5) * 0.14,
        rx: 0.06 + Math.random() * 0.12,
        ry: 0.06 + Math.random() * 0.12
      });
    }

    // 100 Turf-Emerald, Gold & Coral 3D Confetti Tiles
    var palette = [0x1db978, 0xf7be38, 0xff6b6b, 0x845ef7, 0x38d9a9];
    var confGeo = new THREE.PlaneGeometry(0.32, 0.18);
    var confetti = [];
    for (var c = 0; c < 100; c++) {
      var cMat = new THREE.MeshBasicMaterial({
        color: palette[c % palette.length],
        side: THREE.DoubleSide
      });
      var cf = new THREE.Mesh(confGeo, cMat);
      cf.position.set((Math.random() - 0.5) * 22, 7 + Math.random() * 8, (Math.random() - 0.5) * 6);
      scene.add(cf);
      confetti.push({
        mesh: cf,
        vy: -0.06 - Math.random() * 0.09,
        vx: (Math.random() - 0.5) * 0.05,
        rz: (Math.random() - 0.5) * 0.14,
        rx: 0.05 + Math.random() * 0.09
      });
    }

    var frame = 0;
    function animate() {
      frame++;
      horseshoe.rotation.y += 0.045;
      horseshoe.position.y = -0.5 + Math.sin(frame * 0.06) * 0.35;

      coins.forEach(function (co) {
        co.mesh.position.x += co.vx;
        co.mesh.position.y += co.vy;
        co.mesh.position.z += co.vz;
        co.vy -= 0.0048;
        co.mesh.rotation.x += co.rx;
        co.mesh.rotation.y += co.ry;
        if (co.mesh.position.y < -9) {
          co.mesh.position.set((Math.random() - 0.5) * 16, 9 + Math.random() * 3, (Math.random() - 0.5) * 3);
          co.vy = -0.05 - Math.random() * 0.06;
          co.vx = (Math.random() - 0.5) * 0.04;
        }
      });

      confetti.forEach(function (cf) {
        cf.mesh.position.y += cf.vy;
        cf.mesh.position.x += cf.vx + Math.sin(frame * 0.05 + cf.rx * 20) * 0.02;
        cf.mesh.rotation.x += cf.rx;
        cf.mesh.rotation.z += cf.rz;
        if (cf.mesh.position.y < -9) {
          cf.mesh.position.y = 9 + Math.random() * 3;
        }
      });

      CELEB.renderer.render(scene, camera);
      CELEB.animId = requestAnimationFrame(animate);
    }
    animate();

    CELEB.hideTimer = setTimeout(stop3dCelebration, 7000);
  }

  function stop3dCelebration() {
    if (CELEB.animId) {
      cancelAnimationFrame(CELEB.animId);
      CELEB.animId = null;
    }
    if (CELEB.hideTimer) {
      clearTimeout(CELEB.hideTimer);
      CELEB.hideTimer = null;
    }
    var overlay = document.getElementById("celebrationOverlay");
    if (overlay) overlay.hidden = true;
  }

  /* ==================== GERRI WIN MONEY v10 QUANT ENGINE ==================== */

  function hvDrawLogPrior(distance, draw) {
    var d = Math.max(1, Math.min(14, draw));
    var tbl;
    if (distance <= 1050) tbl = {1:0.36,2:0.31,3:0.22,4:0.14,5:0.06,6:-0.02,7:-0.08,8:-0.15,9:-0.22,10:-0.32,11:-0.42,12:-0.52};
    else if (distance <= 1300) tbl = {1:0.34,2:0.28,3:0.20,4:0.13,5:0.05,6:-0.01,7:-0.07,8:-0.13,9:-0.20,10:-0.30,11:-0.39,12:-0.48};
    else if (distance <= 1700) tbl = {1:0.30,2:0.25,3:0.18,4:0.12,5:0.05,6:0.00,7:-0.06,8:-0.12,9:-0.19,10:-0.29,11:-0.38,12:-0.46};
    else tbl = {1:0.22,2:0.18,3:0.13,4:0.09,5:0.04,6:0.00,7:-0.04,8:-0.09,9:-0.14,10:-0.21,11:-0.28,12:-0.34};
    return tbl[d] !== undefined ? tbl[d] : -0.50;
  }

  function v10DrawPrior(venue, surface, distance, draw) {
    var d = Math.max(1, Math.min(14, draw));
    if (venue === "HV") return { w: 0.55, sc: hvDrawLogPrior(distance, d), tag: d <= 3 ? "黃金內檔" : (d >= 10 ? "外檔蝕位" : "") };
    if (surface === "AWT") {
      if (distance <= 1300) {
        if (d <= 4) return { w: 0.58, sc: 0.35 - 0.03 * (d - 1), tag: "🔥泥地黃金1-4檔" };
        if (d <= 8) return { w: 0.58, sc: 0.01 - 0.02 * (d - 5), tag: "" };
        return { w: 0.58, sc: -0.36 - 0.04 * (d - 9), tag: "泥地外檔重扣" };
      }
      return { w: 0.45, sc: d <= 4 ? 0.22 : (d <= 8 ? 0.0 : -0.24), tag: d <= 4 ? "泥地內檔" : "" };
    }
    if (distance === 1000) {
      if (d >= 6 && d <= 9) return { w: 0.48, sc: 0.24, tag: "🔥直路黃金6-9檔" };
      if (d >= 10) return { w: 0.48, sc: 0.20, tag: "直路外欄好檔" };
      return { w: 0.48, sc: -0.26 + 0.03 * (d - 1), tag: "直路內檔吃虧" };
    }
    if (distance >= 1600) {
      if (d <= 4) return { w: 0.46, sc: 0.28 - 0.03 * (d - 1), tag: "🔥一哩黃金1-4檔" };
      if (d <= 9) return { w: 0.46, sc: 0.02 - 0.025 * (d - 5), tag: "" };
      return { w: 0.46, sc: -0.30 - 0.03 * (d - 10), tag: "一哩大外檔重蝕" };
    }
    if (d <= 4) return { w: 0.38, sc: 0.20 - 0.025 * (d - 1), tag: "沙田內檔" };
    if (d <= 9) return { w: 0.38, sc: 0.02 - 0.02 * (d - 5), tag: "" };
    return { w: 0.38, sc: -0.20 - 0.025 * (d - 10), tag: "外檔偏蝕" };
  }

  function softmaxWithCap(scores, temp, cap) {
    if (!scores.length) return [];
    var scaled = scores.map(function (s) { return s / temp; });
    var m = Math.max.apply(null, scaled);
    var exps = scaled.map(function (x) { return Math.exp(x - m); });
    var tot = exps.reduce(function (a, b) { return a + b; }, 0) || 1.0;
    var probs = exps.map(function (e) { return e / tot; });
    if (cap != null && probs.length > 1) {
      for (var iter = 0; iter < 8; iter++) {
        var over = [], under = [];
        for (var i = 0; i < probs.length; i++) {
          if (probs[i] > cap + 1e-9) over.push(i); else under.push(i);
        }
        if (!over.length) break;
        if (!under.length) return probs.map(function () { return 1.0 / probs.length; });
        var remMass = 1.0 - over.length * cap;
        var underSum = under.reduce(function (s, idx) { return s + probs[idx]; }, 0);
        over.forEach(function (idx) { probs[idx] = cap; });
        under.forEach(function (idx) {
          probs[idx] = underSum > 0 ? (probs[idx] / underSum * remMass) : (remMass / under.length);
        });
      }
    }
    return probs;
  }

  function powerDevig(oddsList) {
    var inv = oddsList.map(function (o) { return 1.0 / Math.max(1.01, o); });
    var s0 = inv.reduce(function (a, b) { return a + b; }, 0);
    if (s0 <= 1.0001) return inv.map(function (x) { return x / (s0 || 1.0); });
    var lo = 0.5, hi = 4.0;
    for (var step = 0; step < 45; step++) {
      var mid = 0.5 * (lo + hi);
      var val = inv.reduce(function (acc, x) { return acc + Math.pow(x, mid); }, 0);
      if (val > 1.0) lo = mid; else hi = mid;
    }
    var k = 0.5 * (lo + hi);
    var probs = inv.map(function (x) { return Math.pow(x, k); });
    var sp = probs.reduce(function (a, b) { return a + b; }, 0) || 1.0;
    return probs.map(function (p) { return p / sp; });
  }

  function discountedHarville(probs, gamma2, gamma3) {
    var n = probs.length;
    var topK = n >= 7 ? 3 : 2;
    var p2w = probs.map(function (p) { return Math.pow(Math.max(1e-9, p), gamma2); });
    var p3w = probs.map(function (p) { return Math.pow(Math.max(1e-9, p), gamma3); });
    var placeP = new Array(n).fill(0.0);
    var qinP = {}, qplP = {};
    var sumW2 = p2w.reduce(function (a, b) { return a + b; }, 0);
    var sumW3 = p3w.reduce(function (a, b) { return a + b; }, 0);

    for (var i = 0; i < n; i++) {
      var pi = probs[i];
      placeP[i] += pi;
      var denom2 = sumW2 - p2w[i];
      if (denom2 <= 0) continue;
      for (var j = 0; j < n; j++) {
        if (j === i) continue;
        var pij = pi * (p2w[j] / denom2);
        placeP[j] += pij;
        var a = i < j ? i : j, b = i < j ? j : i;
        var k2 = a + "-" + b;
        qinP[k2] = (qinP[k2] || 0.0) + pij;
        if (topK === 2) {
          qplP[k2] = (qplP[k2] || 0.0) + pij;
        } else {
          var denom3 = sumW3 - p3w[i] - p3w[j];
          if (denom3 <= 0) continue;
          for (var m = 0; m < n; m++) {
            if (m === i || m === j) continue;
            var pijm = pij * (p3w[m] / denom3);
            placeP[m] += pijm;
            var pairs = [[i, j], [i, m], [j, m]];
            for (var pIdx = 0; pIdx < 3; pIdx++) {
              var u = pairs[pIdx][0], v = pairs[pIdx][1];
              var k3 = (u < v ? u : v) + "-" + (u < v ? v : u);
              qplP[k3] = (qplP[k3] || 0.0) + pijm;
            }
          }
        }
      }
    }
    return {
      placeP: placeP.map(function (x) { return Math.min(0.96, Math.max(0.005, x)); }),
      qinP: qinP,
      qplP: qplP
    };
  }

  function scoreRaceV10Js(race, venue, baselineSnap) {
    var runners = race.runners || [];
    if (runners.length < 2) return;
    var dist = race.distance, surf = race.surface, cnum = race.class_num;
    var rawV4 = [], rawV10 = [];

    runners.forEach(function (ru) {
      var fin = ru.finishes || [];
      var fSum = 0.0;
      fin.slice(0, 6).forEach(function (pos, idx) {
        fSum += Math.max(0.0, 14.0 - pos) * (1.0 / (1.0 + 0.35 * idx));
      });
      var formSc = 8.0 * Math.log(1.0 + fSum / 8.0);
      var top4Cnt = fin.slice(0, 6).filter(function (p) { return p <= 4; }).length;
      var top4Rate = fin.length ? (top4Cnt / Math.min(6, fin.length)) : 0.22;
      var distSc = (top4Rate - 0.25) * 1.4;
      var claimBonus = (ru.claim > 0) ? Math.min(0.28, 0.10 * (ru.claim / 2.0)) : 0.0;
      var bDelta = Math.abs(ru.body_delta || 0);
      var riskV4 = bDelta >= 20 ? 0.08 : 0.0;
      var riskV10 = bDelta >= 22 ? 0.10 : (bDelta >= 15 ? 0.05 : 0.0);

      rawV4.push(0.10 * formSc + (venue === "HV" ? 0.55 : 0.30) * hvDrawLogPrior(dist, ru.draw) + claimBonus + 0.15 * distSc - riskV4);
      var dp = v10DrawPrior(venue, surf, dist, ru.draw);
      ru.draw_tag = dp.tag;
      rawV10.push(0.10 * formSc + dp.w * dp.sc + claimBonus + 0.15 * distSc - riskV10);
    });

    var pV4 = softmaxWithCap(rawV4, 0.60, 0.28);
    var pBase10 = softmaxWithCap(rawV10, 0.60, 0.28);
    var logitV9 = [], logitV10 = [];

    runners.forEach(function (ru, i) {
      var fin = ru.finishes || [];
      var feats = [];
      if (!fin.length) feats.push("cd:na|na");
      else {
        var lastWin = fin[0] === 1;
        var promoted = ((ru.rating_delta || 0) >= 5) || (lastWin && ru.handicap_wt <= 121);
        if (promoted) feats.push(lastWin ? "cd:up_w|same" : "cd:up_nw|same");
      }
      var wtChg = ru.rating_delta || 0;
      if (wtChg >= 8) feats.push("wt:gain_big:" + venue);
      else if (wtChg >= 3) feats.push("wt:gain:" + venue);
      else if (wtChg <= -3) feats.push("wt:drop:" + venue);

      var dsl = ru.dsl || 28;
      if (dsl > 0 && dsl < 15) feats.push("dsl:<15");
      else if (dsl >= 60 && dsl < 180) feats.push("dsl:60-180");
      else if (dsl >= 180) feats.push("dsl:180+");

      if (dsl >= 15 && dsl < 60 && fin.length === 1) feats.push("camp:2nd_up");
      else if (dsl >= 15 && dsl < 60 && fin.length === 2) feats.push("camp:3rd_up");

      var stCnt = ru.est_starts || 0;
      if (stCnt >= 1 && stCnt <= 5) feats.push("starts:1-5");
      else if (stCnt >= 16 && stCnt <= 30) feats.push("starts:16-30");
      else if (stCnt >= 31) feats.push("starts:31+");

      var yrs = !fin.length ? 0 : (ru.yrs_in_hk || 0);
      if (yrs <= 1) feats.push("yrs:0-1");
      else if (yrs === 4) feats.push("yrs:4");
      else if (yrs >= 5) feats.push("yrs:5+");

      if (fin.length >= 3 && fin[0] >= 5 && fin[1] >= 5 && fin[2] >= 5) feats.push("form_cold3");

      var f9 = feats.slice(), f10 = feats.slice();
      if (ru.draw >= 10) {
        f9.push("draw10+:" + venue);
        if (wtChg >= 3) f9.push("draw10+xgain:" + venue);
        if (venue === "ST" && dist > 1600) f9.push("draw10+:ST:route");
        if (venue === "HV") {
          f10.push("draw10+:HV");
          if (wtChg >= 3) f10.push("draw10+xgain:HV");
        } else if ((surf === "TURF" && dist >= 1600) || (surf === "AWT" && dist <= 1300)) {
          f10.push("draw10+:ST"); f10.push("draw10+:ST:route");
        }
      }
      ru.v10_features = f10;
      logitV9.push(COEF_V10.log_p_base * Math.log(Math.max(1e-6, pV4[i])) + f9.reduce(function (s, k) { return s + (COEF_V10[k] || 0); }, 0));
      logitV10.push(COEF_V10.log_p_base * Math.log(Math.max(1e-6, pBase10[i])) + f10.reduce(function (s, k) { return s + (COEF_V10[k] || 0); }, 0));
    });

    var pMod9 = softmaxWithCap(logitV9, 1.0, null);
    var pMod10 = softmaxWithCap(logitV10, 1.0, null);
    var allOdds = runners.every(function (r) { return r.win_odds != null && r.win_odds > 1.01; });
    race.odds_complete = allOdds;

    var pMktPow, pFinal9, pFinal10;
    if (allOdds) {
      var oddsVec = runners.map(function (r) { return Number(r.win_odds); });
      var invLin = oddsVec.map(function (o) { return 1.0 / o; });
      var sLin = invLin.reduce(function (a, b) { return a + b; }, 0) || 1.0;
      var pMktLin = invLin.map(function (x) { return x / sLin; });
      pFinal9 = softmaxWithCap(runners.map(function (_, i) {
        return 0.1311 * Math.log(Math.max(1e-6, pMod9[i])) + 1.0406 * Math.log(Math.max(1e-6, pMktLin[i]));
      }), 1.0, 0.45);

      pMktPow = powerDevig(oddsVec);
      var wMod = 0.15, wMkt = 1.00;
      if (cnum <= 2) { wMod = 0.13; wMkt = 1.04; }
      else if (cnum === 3) { wMod = 0.18; wMkt = 0.99; }
      else if (cnum === 4) { wMod = 0.24; wMkt = 0.95; }

      var preCal = softmaxWithCap(runners.map(function (_, i) {
        return wMod * Math.log(Math.max(1e-6, pMod10[i])) + wMkt * Math.log(Math.max(1e-6, pMktPow[i]));
      }), 1.0, 0.45);
      var damped = preCal.map(function (pv, i) {
        return (pv >= 0.34 && pv <= 0.425 && pMod10[i] < 0.22) ? (0.82 * pv + 0.18 * pMod10[i]) : pv;
      });
      var totD = damped.reduce(function (a, b) { return a + b; }, 0) || 1.0;
      pFinal10 = softmaxWithCap(damped.map(function (x) { return Math.log(Math.max(1e-7, x / totD)); }), 1.0, 0.45);
    } else {
      pMktPow = runners.map(function () { return 1.0 / runners.length; });
      pFinal9 = softmaxWithCap(pMod9.map(function (x) { return Math.log(Math.max(1e-7, x)); }), 1.0, 0.45);
      pFinal10 = softmaxWithCap(pMod10.map(function (x) { return Math.log(Math.max(1e-7, x)); }), 1.0, 0.45);
    }

    var harv = discountedHarville(pFinal10, 0.93, 0.87);
    runners.forEach(function (ru, i) {
      ru.p_base_pct = Number((pBase10[i] * 100).toFixed(2));
      ru.p_model_pct = Number((pMod10[i] * 100).toFixed(2));
      ru.p_mkt_pct = allOdds ? Number((pMktPow[i] * 100).toFixed(2)) : null;
      ru.p_v9_pct = Number((pFinal9[i] * 100).toFixed(2));
      ru.p_v10_pct = Number((pFinal10[i] * 100).toFixed(2));
      ru.p_place_pct = Number((harv.placeP[i] * 100).toFixed(2));
      ru.fair_win_odds = Number((1.0 / Math.max(1e-4, pFinal10[i])).toFixed(2));
      ru.fair_place_odds = Number((1.0 / Math.max(1e-4, harv.placeP[i])).toFixed(2));

      var evW = ru.win_odds ? (ru.win_odds * pFinal10[i] - 1.0) * 100 : null;
      var evP = (ru.place_odds && ru.place_odds > 1.0) ? (ru.place_odds * harv.placeP[i] - 1.0) * 100 : null;
      ru.ev_win_pct = evW != null ? Number(evW.toFixed(1)) : null;
      ru.ev_place_pct = evP != null ? Number(evP.toFixed(1)) : null;

      var wDrift = 0.0, pChg = 0.0;
      if (baselineSnap && baselineSnap[String(ru.no)]) {
        var bw = baselineSnap[String(ru.no)].win_odds;
        var bp = baselineSnap[String(ru.no)].place_odds;
        if (bw && ru.win_odds && bw > 1.0) wDrift = (ru.win_odds / bw - 1.0) * 100.0;
        if (bp && ru.place_odds && bp > 1.0) pChg = (ru.place_odds / bp - 1.0) * 100.0;
      }
      ru.win_drift_pct = Number(wDrift.toFixed(1));
      ru.pla_change_pct = Number(pChg.toFixed(1));
      ru.is_drifter = wDrift > 15.0;

      // Strict intraday Whale Place plunge (eliminates static public 6x false positives)
      var intraWhale = (pChg <= -25.0 && wDrift > -12.0);
      var boxWhale = ((ru.pla_drop_pct || 0) >= 25.0 && ((ru.pla_drop_pct || 0) - (ru.win_drop_pct || 0)) >= 12.0);
      ru.is_whale_place = Boolean(intraWhale || boxWhale);
      ru.is_reverse_place_overlay = Boolean(ru.ev_place_pct != null && ru.ev_place_pct >= 20.0 && !ru.is_drifter && ru.p_v10_pct >= 7.5);
    });

    var idxByNo = {};
    runners.forEach(function (ru, i) { idxByNo[ru.no] = i; });
    var ranked10 = runners.slice().sort(function (a, b) { return b.p_v10_pct - a.p_v10_pct; });
    var ranked9 = runners.slice().sort(function (a, b) { return b.p_v9_pct - a.p_v9_pct; });

    var allPairLookup = {};
    for (var ai = 0; ai < ranked10.length; ai++) {
      for (var bi = ai + 1; bi < ranked10.length; bi++) {
        var na = ranked10[ai].no, nb = ranked10[bi].no;
        var ia = idxByNo[na], ib = idxByNo[nb];
        var kIdx = (ia < ib ? ia : ib) + "-" + (ia < ib ? ib : ia);
        var kStr = Math.min(na, nb) + "-" + Math.max(na, nb);
        var pq = harv.qinP[kIdx] || 0.0;
        var pqp = harv.qplP[kIdx] || 0.0;
        var mktQ = (race.qin_odds || {})[kStr];
        var mktQP = (race.qpl_odds || {})[kStr];
        allPairLookup[kStr] = {
          pair: kStr,
          horses: [na + " " + runners[ia].name, nb + " " + runners[ib].name],
          p_qin_pct: Number((pq * 100).toFixed(2)),
          fair_qin: Number((1.0 / Math.max(1e-4, pq)).toFixed(1)),
          mkt_qin: mktQ != null ? mktQ : null,
          ev_qin_pct: mktQ ? Number(((mktQ * pq - 1.0) * 100).toFixed(1)) : null,
          p_qpl_pct: Number((pqp * 100).toFixed(2)),
          fair_qpl: Number((1.0 / Math.max(1e-4, pqp)).toFixed(1)),
          mkt_qpl: mktQP != null ? mktQP : null,
          ev_qpl_pct: mktQP ? Number(((mktQP * pqp - 1.0) * 100).toFixed(1)) : null
        };
      }
    }

    var topNos = ranked10.slice(0, 6).map(function (r) { return r.no; });
    var pairAnalytics = [];
    for (var ti = 0; ti < topNos.length; ti++) {
      for (var tj = ti + 1; tj < topNos.length; tj++) {
        var ks = Math.min(topNos[ti], topNos[tj]) + "-" + Math.max(topNos[ti], topNos[tj]);
        if (allPairLookup[ks]) pairAnalytics.push(allPairLookup[ks]);
      }
    }

    function classify(sr, key) {
      var p1 = sr[0][key], p2 = sr[1] ? sr[1][key] : 0, p3 = sr[2] ? sr[2][key] : 0;
      var gap = Number((p1 - p2).toFixed(2));
      var top3 = Number((p1 + p2 + p3).toFixed(2));
      if (gap < 3.0 || (gap < 4.0 && top3 < 38.0)) return { shape: "flat", gap: gap, top3: top3 };
      if (gap >= 8.0) return { shape: "clear", gap: gap, top3: top3 };
      return { shape: "moderate", gap: gap, top3: top3 };
    }

    var s10 = classify(ranked10, "p_v10_pct");
    var s9 = classify(ranked9, "p_v9_pct");
    var baseEdge = s10.shape === "clear" ? (40.0 + Math.min(20.0, s10.gap)) : (s10.shape === "moderate" ? (25.0 + Math.min(15.0, s10.gap)) : 10.0);
    var notes = [];
    if (cnum === 5) { baseEdge -= 35.0; notes.push("五班高雜訊(-35)"); }
    else if (cnum <= 2 && s10.shape === "clear") { baseEdge += 12.0; notes.push("二班高勝率大熱(+12)"); }
    else if (cnum === 4 && (ranked10[0].v10_features || []).indexOf("starts:1-5") !== -1) { baseEdge += 8.0; notes.push("四班質新馬(+8)"); }

    if (venue === "ST" && surf === "AWT" && dist <= 1300 && ranked10[0].draw <= 4) { baseEdge += 14.0; notes.push("沙田泥1200黃金檔(+14)"); }
    else if ((ranked10[0].draw_tag || "").indexOf("🔥") === 0) { baseEdge += 6.0; notes.push("首選黃金檔(+6)"); }

    if (ranked10[0].is_drifter) { baseEdge -= 30.0; notes.push("🚨首選回飛(-30)"); }

    var isFalseFavRisk = false;
    if (ranked10.length >= 4) {
      var avgP = 100.0 / ranked10.length;
      var rf1 = ranked10[0], rf2 = ranked10[1];
      isFalseFavRisk = Boolean(
        rf1.p_model_pct < avgP * 1.15 &&
        ((rf1.v10_features || []).indexOf("form_cold3") !== -1 || rf2.p_model_pct < avgP * 1.10)
      );
      if (isFalseFavRisk) { baseEdge -= 18.0; notes.push("假大熱基本面弱(-18)"); }
    }
    race.is_false_fav_risk = isFalseFavRisk;

    var k12 = Math.min(ranked10[0].no, ranked10[1].no) + "-" + Math.max(ranked10[0].no, ranked10[1].no);
    var p12 = allPairLookup[k12];
    if (p12 && p12.ev_qin_pct != null) {
      if (p12.ev_qin_pct >= 15.0) { baseEdge += 8.0; notes.push("連贏正溢價+" + p12.ev_qin_pct + "%(+8)"); }
      else if (p12.ev_qin_pct <= -30.0) { baseEdge -= 10.0; notes.push("主連贏過熱" + p12.ev_qin_pct + "%(-10)"); }
    }

    race.ranked_v10 = ranked10;
    race.ranked_v9 = ranked9;
    race.pair_analytics = pairAnalytics;
    race.all_pair_lookup = allPairLookup;
    race.v10_metrics = { shape: s10.shape, gap12_pp: s10.gap, top3_pct: s10.top3, edge_score: Number(baseEdge.toFixed(2)), edge_notes: notes };
    race.v9_metrics = { shape: s9.shape, gap12_pp: s9.gap, top3_pct: s9.top3 };
  }

  function isRealShortPlace(pOdds, wOdds) {
    if (pOdds == null) return false;
    if (Math.abs(pOdds - 1.0) < 1e-6 && (wOdds == null || wOdds >= 2.2)) return false;
    return pOdds < 1.35;
  }

  function hasPlaceValueJs(cand, minOdds) {
    var mo = minOdds || 1.45;
    if (!cand || cand.place_odds == null || cand.place_odds < mo || cand.is_drifter) return false;
    if (isRealShortPlace(cand.place_odds, cand.win_odds)) return false;
    return Boolean(cand.is_reverse_place_overlay || (cand.ev_place_pct != null && cand.ev_place_pct >= 2.0));
  }

  /* ==================== <= $500 DYNAMIC MERIT STAKING + EXOTIC GATE ENGINE (v10.2) ==================== */

  function computeRaceMeritStakeV102Js(r) {
    var rk = r.ranked_v10 || [];
    if (rk.length < 2 || r.class_num === 5 || rk[0].is_drifter || r.is_false_fav_risk) return 0;
    var vm = r.v10_metrics || {};
    var sh = vm.shape, edge = Number(vm.edge_score || 0), cn = Number(r.class_num || 4);
    if (sh === "flat") return 0;
    if (cn <= 3) {
      if (sh === "clear") return edge >= 56 ? 150 : (edge >= 46 ? 120 : (edge >= 36 ? 90 : 0));
      return (edge >= 34 || r.has_whale_place) ? 80 : 0;
    }
    if (sh === "clear" && edge >= 48) {
      if (r.has_whale_place) return 70;
      var k12 = Math.min(rk[0].no, rk[1].no) + "-" + Math.max(rk[0].no, rk[1].no);
      var p12 = (r.all_pair_lookup || {})[k12] || {};
      var bestEv = Math.max(p12.ev_qin_pct != null ? p12.ev_qin_pct : -99, p12.ev_qpl_pct != null ? p12.ev_qpl_pct : -99);
      if (bestEv >= 4.0) return 70;
    }
    return 0;
  }

  function buildStakesPlan500Js(meeting, remainingOnly) {
    var totalBudget = TOTAL_BUDGET; // Daily hard ceiling HK$500 (can spend < $500 or $0)
    var races = meeting.races || [];
    var clk = getHktClock();
    var isToday = (meeting.racedate === clk.dateStr);
    var completedRaces = [];

    races.forEach(function (r) {
      var pts = (r.post_time || "00:00").split(":");
      var rMin = Number(pts[0]) * 60 + Number(pts[1]);
      var statusDone = r.gql_status === "RESULT" || r.gql_status === "CLOSED" || r.gql_status === "INTERIM" || r.gql_status === "OFFICIAL";
      var timeDone = isToday && (clk.minOfDay > rMin + 2);
      r.is_completed = Boolean(statusDone || timeDone);
      if (r.is_completed) completedRaces.push(r.race_no);
    });

    var lockKey = "gwm_locked_500_" + meeting.racedate;
    var lockedByRace = {};
    try {
      var lRaw = localStorage.getItem(lockKey);
      if (lRaw) lockedByRace = JSON.parse(lRaw) || {};
    } catch (e) {}

    var lockedTickets = [];
    var lockedBudgetUsed = 0;
    var lockedCompletedCount = 0;
    if (remainingOnly) {
      completedRaces.forEach(function (rno) {
        var lt = lockedByRace[String(rno)];
        if (lt && lt.length) {
          lockedTickets = lockedTickets.concat(lt);
          lockedBudgetUsed += lt.reduce(function (s, t) { return s + t.stake; }, 0);
          lockedCompletedCount += 1;
        }
      });
    }

    var remBudget = Math.max(0, totalBudget - lockedBudgetUsed);
    var maxSlots = remainingOnly ? Math.max(0, 4 - lockedCompletedCount) : 4;

    var meritCands = [];
    races.forEach(function (r) {
      if (remainingOnly && r.is_completed) return;
      var wb = computeRaceMeritStakeV102Js(r);
      if (wb > 0) meritCands.push({ wb: wb, edge: r.v10_metrics.edge_score, race: r });
    });
    meritCands.sort(function (a, b) { return (b.wb - a.wb) || (b.edge - a.edge); });

    var chosen = [];
    var raceBudgets = {};
    var usedDyn = 0;
    meritCands.slice(0, maxSlots).forEach(function (item) {
      var avail = remBudget - usedDyn;
      if (avail < 40) return;
      var alloc = Math.min(item.wb, Math.floor(avail / 10) * 10);
      if (alloc >= 40) {
        chosen.push(item.race);
        raceBudgets[String(item.race.race_no)] = alloc;
        usedDyn += alloc;
      }
    });

    if (remainingOnly) {
      races.forEach(function (r) {
        if (!r.is_completed && !raceBudgets[String(r.race_no)]) {
          delete lockedByRace[String(r.race_no)];
        }
      });
    }

    var allTickets = lockedTickets.slice();
    var counterLogs = [];

    chosen.slice().sort(function (a, b) { return a.race_no - b.race_no; }).forEach(function (r) {
      var rno = r.race_no;
      var bgt = raceBudgets[String(rno)];
      var rk = r.ranked_v10;
      var r1 = rk[0], r2 = rk[1], r3 = rk[2] || null, r4 = rk[3] || null, r5 = rk[4] || null;
      var cnum = r.class_num;
      var shape = r.v10_metrics.shape;
      var top4Sum = rk.slice(0, 4).reduce(function (s, x) { return s + x.p_v10_pct; }, 0);
      var pairMap = r.all_pair_lookup || {};
      var pair12Key = Math.min(r1.no, r2.no) + "-" + Math.max(r1.no, r2.no);
      var p12Obj = pairMap[pair12Key] || {};
      var q12Odds = (r.qin_odds || {})[pair12Key];
      var qp12Odds = (r.qpl_odds || {})[pair12Key];
      var rTickets = [];

      // v10.1 Exotic Gate: 三重彩 (TCE) & 四重彩/四連環 (QTT/FF) strictly unlocked ONLY when Jackpot seeds +EV
      var hasTceJp = Boolean(r.has_tce_jackpot);
      var hasQttJp = Boolean(r.has_qtt_jackpot);
      var hasFfJp = Boolean(r.has_ff_jackpot || r.has_qtt_jackpot);
      var qualQtt = Boolean(hasQttJp && bgt >= 130 && rk.length >= 5 && shape === "clear" && !r1.is_drifter && r1.p_v10_pct >= 28.0 && top4Sum >= 62.0);
      var qualTce = Boolean(hasTceJp && bgt >= 110 && rk.length >= 4 && shape === "clear" && !r1.is_drifter && r1.p_v10_pct >= 25.0 && top4Sum >= 58.0);
      var qualFf = Boolean(hasFfJp && bgt >= 110 && rk.length >= 4 && !qualQtt && shape === "clear" && !r1.is_drifter && top4Sum >= 60.0);

      var exoticReserve = 0;
      var exoticTickets = [];
      if (qualQtt && r3 && r4 && r5) {
        exoticReserve = 60;
        counterLogs.push("R" + rno + ": 多寶加持＋超強單膽 #" + r1.no + " " + r1.name + "（估勝 " + r1.p_v10_pct + "% · 四強佔 " + top4Sum.toFixed(1) + "%）→ 解鎖三重彩($36)＋四重彩$1靈活玩($24)！");
        exoticTickets.push({
          race_no: rno, post_time: r.post_time, bet_type: "三重彩",
          horses: [r1.no + " " + r1.name, r2.no + " " + r2.name, r3.no + " " + r3.name, r4.no + " " + r4.name],
          combo: "膽 " + r1.no + " " + r1.name + " 拖 " + r2.no + "," + r3.no + "," + r4.no + "（6注×$6）",
          stake: 36, unit_stake: 6, banker_no: r1.no, leg_nos: [r2.no, r3.no, r4.no],
          mkt_odds: null, fair_odds: null, ev_pct: null,
          reason: "🔥 多寶強膽 (" + r1.p_v10_pct + "%) 1膽拖3腳靈活玩"
        });
        exoticTickets.push({
          race_no: rno, post_time: r.post_time, bet_type: "四重彩",
          horses: [r1.no + " " + r1.name, r2.no + " " + r2.name, r3.no + " " + r3.name, r4.no + " " + r4.name, r5.no + " " + r5.name],
          combo: "膽 " + r1.no + " " + r1.name + " 拖 " + r2.no + "," + r3.no + "," + r4.no + "," + r5.no + "（24注×$1）",
          stake: 24, unit_stake: 1, banker_no: r1.no, leg_nos: [r2.no, r3.no, r4.no, r5.no],
          mkt_odds: null, fair_odds: null, ev_pct: null,
          reason: "🎰 多寶場啟用馬會 $1 四重彩刀仔鋸大樹"
        });
      } else if (qualTce && r3 && r4) {
        var ffAdd = qualFf ? 10 : 0;
        exoticReserve = 30 + ffAdd;
        counterLogs.push("R" + rno + ": 多寶強膽 #" + r1.no + " " + r1.name + "（" + r1.p_v10_pct + "%）達標 → 加入三重彩 $30" + (ffAdd ? "＋四連環 $10！" : "！"));
        exoticTickets.push({
          race_no: rno, post_time: r.post_time, bet_type: "三重彩",
          horses: [r1.no + " " + r1.name, r2.no + " " + r2.name, r3.no + " " + r3.name, r4.no + " " + r4.name],
          combo: "膽 " + r1.no + " " + r1.name + " 拖 " + r2.no + "," + r3.no + "," + r4.no + "（6注×$5）",
          stake: 30, unit_stake: 5, banker_no: r1.no, leg_nos: [r2.no, r3.no, r4.no],
          mkt_odds: null, fair_odds: null, ev_pct: null,
          reason: "🔥 多寶強膽 (" + r1.p_v10_pct + "%) 1膽拖3腳靈活玩"
        });
        if (ffAdd > 0) {
          exoticTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "四連環",
            horses: [r1.no + " " + r1.name, r2.no + " " + r2.name, r3.no + " " + r3.name, r4.no + " " + r4.name],
            combo: r1.no + "," + r2.no + "," + r3.no + "," + r4.no + " 四匹複式單注",
            stake: 10, unit_stake: 10, box_nos: [r1.no, r2.no, r3.no, r4.no].sort(function (a, b) { return a - b; }),
            mkt_odds: null, fair_odds: null, ev_pct: null,
            reason: "🎯 多寶四強佔 " + top4Sum.toFixed(1) + "% 勝率，$10 四連環"
          });
        }
      } else if (qualFf && r3 && r4) {
        exoticReserve = 10;
        exoticTickets.push({
          race_no: rno, post_time: r.post_time, bet_type: "四連環",
          horses: [r1.no + " " + r1.name, r2.no + " " + r2.name, r3.no + " " + r3.name, r4.no + " " + r4.name],
          combo: r1.no + "," + r2.no + "," + r3.no + "," + r4.no + " 四匹複式單注",
          stake: 10, unit_stake: 10, box_nos: [r1.no, r2.no, r3.no, r4.no].sort(function (a, b) { return a - b; }),
          mkt_odds: null, fair_odds: null, ev_pct: null,
          reason: "🎯 多寶四強佔 " + top4Sum.toFixed(1) + "% 勝率，$10 四連環"
        });
      }

      var coreBgt = bgt - exoticReserve;
      var altValLeg = null, altValPair = null;
      if ((p12Obj.ev_qin_pct || 0) <= -24.0) {
        var bestEvQ = -999;
        rk.slice(2, 5).forEach(function (cand) {
          if (cand.is_drifter || cand.p_v10_pct < 8.0) return;
          var kAlt = Math.min(r1.no, cand.no) + "-" + Math.max(r1.no, cand.no);
          var poAlt = pairMap[kAlt];
          if (poAlt && poAlt.ev_qin_pct != null && poAlt.ev_qin_pct >= 5.0 && poAlt.ev_qin_pct > bestEvQ) {
            bestEvQ = poAlt.ev_qin_pct; altValLeg = cand; altValPair = poAlt;
          }
        });
      }

      var whales = rk.slice(0, 4).filter(function (x) { return x.is_whale_place && !x.is_drifter; });
      var p1Short = isRealShortPlace(r1.place_odds, r1.win_odds);

      if (whales.length) {
        var wh = whales[0];
        var partner = wh.no !== r1.no ? r1 : r2;
        var kWp = Math.min(wh.no, partner.no) + "-" + Math.max(wh.no, partner.no);
        var pWp = pairMap[kWp] || {};
        counterLogs.push("R" + rno + ": 實時分時偵測到大戶急掃位置 #" + wh.no + " " + wh.name + " → 加配位置Q膽！");
        var qpWh = 20;
        var qCore = Math.max(20, Math.floor((coreBgt - qpWh) / 20) * 10);
        var qpCore = coreBgt - qpWh - qCore;
        rTickets.push({
          race_no: rno, post_time: r.post_time, bet_type: "連贏",
          horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
          combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qCore,
          mkt_odds: q12Odds, fair_odds: p12Obj.fair_qin, ev_pct: p12Obj.ev_qin_pct,
          reason: "雙強核心連贏主軸"
        });
        if (qpCore >= 10) {
          rTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "位置Q",
            horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
            combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qpCore,
            mkt_odds: qp12Odds, fair_odds: p12Obj.fair_qpl, ev_pct: p12Obj.ev_qpl_pct,
            reason: "雙強位置Q保險"
          });
        }
        rTickets.push({
          race_no: rno, post_time: r.post_time, bet_type: "位置Q",
          horses: [wh.no + " " + wh.name, partner.no + " " + partner.name],
          combo: wh.no + " " + wh.name + "＋" + partner.no + " " + partner.name, stake: qpWh,
          mkt_odds: (r.qpl_odds || {})[kWp], fair_odds: pWp.fair_qpl, ev_pct: pWp.ev_qpl_pct,
          reason: "🐋 大戶分時壓位置膽配首選"
        });
        rTickets = rTickets.concat(exoticTickets);
      } else if (p1Short) {
        counterLogs.push("R" + rno + ": 主推 #" + r1.no + " " + r1.name + " 位置 " + r1.place_odds + " < 1.35 → 取消低水單位置，轉配 Q + QP！");
        var p2Ok = hasPlaceValueJs(r2, 1.75);
        var p2Stk = p2Ok ? (coreBgt >= 90 ? 20 : (coreBgt >= 50 ? 10 : 0)) : 0;
        var remC = coreBgt - p2Stk;
        var qStkC = Math.floor(remC / 20) * 10;
        var qpStkC = remC - qStkC;
        rTickets.push({
          race_no: rno, post_time: r.post_time, bet_type: "連贏",
          horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
          combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qStkC,
          mkt_odds: q12Odds, fair_odds: p12Obj.fair_qin, ev_pct: p12Obj.ev_qin_pct,
          reason: "主推低水轉連贏核心 (" + r1.p_v10_pct + "%+" + r2.p_v10_pct + "%)"
        });
        rTickets.push({
          race_no: rno, post_time: r.post_time, bet_type: "位置Q",
          horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
          combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qpStkC,
          mkt_odds: qp12Odds, fair_odds: p12Obj.fair_qpl, ev_pct: p12Obj.ev_qpl_pct,
          reason: "位置Q雙重三甲保險"
        });
        if (p2Stk > 0) {
          rTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "位置",
            horses: [r2.no + " " + r2.name],
            combo: r2.no + " " + r2.name, stake: p2Stk,
            mkt_odds: r2.place_odds, fair_odds: r2.fair_place_odds, ev_pct: r2.ev_place_pct,
            reason: "次選正溢價位置封頂"
          });
        }
        rTickets = rTickets.concat(exoticTickets);
      } else {
        var avgP2 = 100.0 / rk.length;
        var weakFav = Boolean(r1.p_model_pct < avgP2 * 1.15 && (r1.v10_features || []).indexOf("form_cold3") !== -1);
        var allowWin = (
          shape === "clear" && !weakFav && (r1.win_odds == null || r1.win_odds >= 2.1) && !r1.is_drifter &&
          (cnum <= 2 || (r1.ev_win_pct != null && r1.ev_win_pct >= 3.0) || (meeting.venue === "ST" && r.surface === "AWT" && r.distance <= 1300 && r1.draw <= 4))
        );
        if (shape === "clear" && cnum === 3 && !(r1.ev_win_pct != null && r1.ev_win_pct >= 8.0)) {
          allowWin = false;
          counterLogs.push("R" + rno + ": 三班賽禁買無強溢價大熱單 W（歷史 ROI -28.4%），資金轉配 Q + QP！");
        }

        if (shape === "clear" && allowWin) {
          var wS = coreBgt >= 80 ? 20 : 10;
          var bestP = ((r2.ev_place_pct || -99) > (r1.ev_place_pct || -99) + 6 && (r2.place_odds || 0) >= 1.6) ? r2 : r1;
          var pS = (coreBgt >= 60 && hasPlaceValueJs(bestP, 1.45)) ? (coreBgt >= 100 ? 20 : 10) : 0;
          var remQQP = coreBgt - wS - pS;
          var qpS = Math.max(10, remQQP >= 30 ? Math.floor(remQQP / 30) * 10 : 10);
          var qS = Math.max(10, remQQP - qpS);
          if (wS + pS + qpS + qS > coreBgt) qpS = Math.max(10, coreBgt - wS - pS - qS);
          rTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "獨贏",
            horses: [r1.no + " " + r1.name], combo: r1.no + " " + r1.name, stake: wS,
            mkt_odds: r1.win_odds, fair_odds: r1.fair_win_odds, ev_pct: r1.ev_win_pct,
            reason: "強結構首選 (" + r1.p_v10_pct + "%)"
          });
          if (altValLeg && altValPair && qS >= 20) {
            var vQ = Math.max(10, Math.floor(qS / 20) * 10);
            var mQ = qS - vQ;
            counterLogs.push("R" + rno + ": 主連贏 " + pair12Key + " 過熱，連贏拆注配正 EV 冷腳 #" + altValLeg.no + " " + altValLeg.name + "（+" + altValPair.ev_qin_pct + "%）！");
            rTickets.push({
              race_no: rno, post_time: r.post_time, bet_type: "連贏",
              horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
              combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: mQ,
              mkt_odds: q12Odds, fair_odds: p12Obj.fair_qin, ev_pct: p12Obj.ev_qin_pct,
              reason: "雙強核心連贏"
            });
            rTickets.push({
              race_no: rno, post_time: r.post_time, bet_type: "連贏",
              horses: [r1.no + " " + r1.name, altValLeg.no + " " + altValLeg.name],
              combo: r1.no + " " + r1.name + "＋" + altValLeg.no + " " + altValLeg.name, stake: vQ,
              mkt_odds: altValPair.mkt_qin, fair_odds: altValPair.fair_qin, ev_pct: altValPair.ev_qin_pct,
              reason: "💎 跨池正溢價冷腳 (+" + altValPair.ev_qin_pct + "%)"
            });
          } else {
            rTickets.push({
              race_no: rno, post_time: r.post_time, bet_type: "連贏",
              horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
              combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qS,
              mkt_odds: q12Odds, fair_odds: p12Obj.fair_qin, ev_pct: p12Obj.ev_qin_pct,
              reason: "低磨損連贏主軸"
            });
          }
          rTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "位置Q",
            horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
            combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qpS,
            mkt_odds: qp12Odds, fair_odds: p12Obj.fair_qpl, ev_pct: p12Obj.ev_qpl_pct,
            reason: "位置Q三甲保護墊"
          });
          if (pS > 0) {
            rTickets.push({
              race_no: rno, post_time: r.post_time, bet_type: "位置",
              horses: [bestP.no + " " + bestP.name], combo: bestP.no + " " + bestP.name, stake: pS,
              mkt_odds: bestP.place_odds, fair_odds: bestP.fair_place_odds, ev_pct: bestP.ev_place_pct,
              reason: "正溢價單位置 (EV>=+2%)"
            });
          }
        } else if (shape === "clear") {
          var pCand = ((r2.ev_place_pct || -99) > (r1.ev_place_pct || -99) && (r2.place_odds || 0) >= 1.55) ? r2 : r1;
          var pSb = (coreBgt >= 60 && hasPlaceValueJs(pCand, 1.45)) ? (coreBgt >= 100 ? 20 : 10) : 0;
          var remB = coreBgt - pSb;
          var qSb = Math.floor(remB / 20) * 10;
          var qpSb = remB - qSb;
          rTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "連贏",
            horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
            combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qSb,
            mkt_odds: q12Odds, fair_odds: p12Obj.fair_qin, ev_pct: p12Obj.ev_qin_pct,
            reason: "clear 低磨損連贏主軸"
          });
          rTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "位置Q",
            horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
            combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qpSb,
            mkt_odds: qp12Odds, fair_odds: p12Obj.fair_qpl, ev_pct: p12Obj.ev_qpl_pct,
            reason: "clear 位置Q高命中鎖利"
          });
          if (pSb > 0) {
            rTickets.push({
              race_no: rno, post_time: r.post_time, bet_type: "位置",
              horses: [pCand.no + " " + pCand.name], combo: pCand.no + " " + pCand.name, stake: pSb,
              mkt_odds: pCand.place_odds, fair_odds: pCand.fair_place_odds, ev_pct: pCand.ev_place_pct,
              reason: "正溢價單位置 (EV>=+2%)"
            });
          }
        } else {
          var qp12M = Math.max(20, Math.round(coreBgt * 0.4 / 10) * 10);
          var q12M = Math.max(10, Math.round(coreBgt * 0.25 / 10) * 10);
          var qp13M = (r3 && !r3.is_drifter) ? (coreBgt >= 100 ? 20 : (coreBgt >= 60 ? 10 : 0)) : 0;
          var remM = coreBgt - qp12M - q12M - qp13M;
          if (remM < 0) { qp12M = Math.max(10, qp12M + remM); remM = 0; }
          rTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "位置Q",
            horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
            combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: qp12M,
            mkt_odds: qp12Odds, fair_odds: p12Obj.fair_qpl, ev_pct: p12Obj.ev_qpl_pct,
            reason: "雙強位置Q核心"
          });
          rTickets.push({
            race_no: rno, post_time: r.post_time, bet_type: "連贏",
            horses: [r1.no + " " + r1.name, r2.no + " " + r2.name],
            combo: r1.no + " " + r1.name + "＋" + r2.no + " " + r2.name, stake: q12M,
            mkt_odds: q12Odds, fair_odds: p12Obj.fair_qin, ev_pct: p12Obj.ev_qin_pct,
            reason: "連贏增值進攻"
          });
          if (r3 && qp13M > 0) {
            var k13 = Math.min(r1.no, r3.no) + "-" + Math.max(r1.no, r3.no);
            var p13 = pairMap[k13] || {};
            rTickets.push({
              race_no: rno, post_time: r.post_time, bet_type: "位置Q",
              horses: [r1.no + " " + r1.name, r3.no + " " + r3.name],
              combo: r1.no + " " + r1.name + "＋" + r3.no + " " + r3.name, stake: qp13M,
              mkt_odds: (r.qpl_odds || {})[k13], fair_odds: p13.fair_qpl, ev_pct: p13.ev_qpl_pct,
              reason: "主推拖第三強防冷腳"
            });
          }
          if (remM >= 10) {
            var ppM = !isRealShortPlace(r1.place_odds, r1.win_odds) ? r1 : r2;
            if (hasPlaceValueJs(ppM, 1.45)) {
              var pU = Math.min(20, remM);
              rTickets.push({
                race_no: rno, post_time: r.post_time, bet_type: "位置",
                horses: [ppM.no + " " + ppM.name], combo: ppM.no + " " + ppM.name, stake: pU,
                mkt_odds: ppM.place_odds, fair_odds: ppM.fair_place_odds, ev_pct: ppM.ev_place_pct,
                reason: "正溢價單位置護航"
              });
              if (remM - pU > 0) rTickets[0].stake += (remM - pU);
            } else {
              rTickets[0].stake += remM;
            }
          }
        }
        rTickets = rTickets.concat(exoticTickets);
      }

      if (remainingOnly && !r.is_completed) {
        lockedByRace[String(rno)] = rTickets;
      }
      allTickets = allTickets.concat(rTickets);
    });

    if (remainingOnly) {
      try { localStorage.setItem(lockKey, JSON.stringify(lockedByRace)); } catch (e2) {}
    }

    var qplTks = allTickets.filter(function (t) { return t.bet_type === "位置Q"; });
    var tceTks = allTickets.filter(function (t) { return t.bet_type === "三重彩"; });
    var qttTks = allTickets.filter(function (t) { return t.bet_type === "四重彩" || t.bet_type === "四連環"; });

    function uniqRaces(arr) {
      var u = [];
      arr.forEach(function (t) { if (u.indexOf(t.race_no) === -1) u.push(t.race_no); });
      return u.sort(function (a, b) { return a - b; });
    }
    var qplR = uniqRaces(qplTks), tceR = uniqRaces(tceTks), qttR = uniqRaces(qttTks);
    var qplSum = qplTks.reduce(function (s, t) { return s + t.stake; }, 0);
    var tceSum = tceTks.reduce(function (s, t) { return s + t.stake; }, 0);
    var qttSum = qttTks.reduce(function (s, t) { return s + t.stake; }, 0);

    var exoticStrategy = {
      qpl: {
        play_today: qplSum > 0,
        total_stake: qplSum,
        races: qplR,
        verdict: qplSum > 0 ? "✅ 今日做 位置Q！" : "⛔ 今日唔做 位置Q",
        summary: qplSum > 0
          ? ("出擊場次：" + qplR.map(function (x) { return "R" + x; }).join(" / ") + "（共 HK$" + qplSum + "）· 低磨損三甲回血核心底盤")
          : "今期缺乏達標三甲集中場次（留起彈藥免戰）"
      },
      tce: {
        play_today: tceSum > 0,
        total_stake: tceSum,
        races: tceR,
        verdict: tceSum > 0 ? "✅ 多寶場做 三重彩！" : "⛔ 無多寶跳過 三重彩",
        summary: tceSum > 0
          ? ("多寶強膽 " + tceR.map(function (x) { return "R" + x; }).join(" / ") + "（共 HK$" + tceSum + "，1膽拖3腳靈活玩）")
          : "雙季回測鐵律：無三重彩多寶時保留 100% 彈藥於連贏／位置Q"
      },
      qtt_ff: {
        play_today: qttSum > 0,
        total_stake: qttSum,
        races: qttR,
        verdict: qttSum > 0 ? "✅ 多寶場做 四重彩/四連環！" : "⛔ 無多寶跳過 四重彩",
        summary: qttSum > 0
          ? ("多寶精選 " + qttR.map(function (x) { return "R" + x; }).join(" / ") + "（共 HK$" + qttSum + "，$1 四重彩靈活玩／$10 四連環）")
          : "雙季回測鐵律：無四重彩／四連環多寶時嚴禁落注（避開 25% 高抽水陷阱）"
      }
    };

    var allStakeRaces = uniqRaces(allTickets);
    var watchRaces = races.filter(function (r) {
      return allStakeRaces.indexOf(r.race_no) === -1 && (!remainingOnly || !r.is_completed);
    }).map(function (r) { return r.race_no; });

    var fullBudgets = {};
    allTickets.forEach(function (t) {
      var k = String(t.race_no);
      fullBudgets[k] = (fullBudgets[k] || 0) + t.stake;
    });
    var stakesSum = allTickets.reduce(function (s, t) { return s + t.stake; }, 0);
    if (stakesSum === 0) {
      counterLogs.unshift("🛡️ 彈性預算上限閘 (≤$500)：今期無任何場次達到高班穩健或四班正 EV 門檻，全期 HK$0 免戰留彈藥！");
    } else if (stakesSum < totalBudget) {
      counterLogs.unshift("💰 彈性預算上限閘 (≤$500)：今期精選 " + allStakeRaces.length + " 場實投 HK$" + stakesSum + "，自動留起 HK$" + (totalBudget - stakesSum) + " 現金（唔硬湊四／五班低價值場）！");
    }

    return {
      algo: "gerri_win_money_v10.2",
      mode: "final",
      dynamic_cap: true,
      max_budget: totalBudget,
      remaining_only: remainingOnly,
      completed_races: completedRaces,
      budget: totalBudget,
      stakes_total: stakesSum,
      unspent_saved: Math.max(0, totalBudget - stakesSum),
      stake_races: allStakeRaces,
      watch_races: watchRaces,
      race_budgets: fullBudgets,
      exotic_strategy: exoticStrategy,
      stakes: allTickets,
      counter_logs: counterLogs
    };
  }

  /* ==================== LIVE DIVIDEND SETTLEMENT & P&L ENGINE ==================== */

  function evaluateTicketSettlement(t) {
    var rDivs = STATE.divsByRace[String(t.race_no)];
    if (!rDivs) return { settled: false, hit: false, payout: 0, div10: 0 };

    var btype = t.bet_type;
    var poolMap = rDivs[btype] || {};
    var payout = 0;
    var hitDiv10 = 0;

    if ((btype === "三重彩" || btype === "四重彩") && t.banker_no && t.leg_nos) {
      var needLen = btype === "三重彩" ? 3 : 4;
      var bNo = Number(t.banker_no);
      var legSet = {};
      t.leg_nos.forEach(function (n) { legSet[Number(n)] = true; });
      var unitS = Number(t.unit_stake || 1);
      Object.keys(poolMap).forEach(function (combKey) {
        var wn = combKey.split(",").map(Number).filter(Boolean);
        if (wn.length >= needLen && wn[0] === bNo) {
          var allIn = true;
          for (var k = 1; k < needLen; k++) {
            if (!legSet[wn[k]]) { allIn = false; break; }
          }
          if (allIn) {
            hitDiv10 = poolMap[combKey];
            payout += unitS * (hitDiv10 / 10.0);
          }
        }
      });
    } else if (btype === "四連環" && t.box_nos) {
      var kFf = t.box_nos.slice().map(Number).sort(function (a, b) { return a - b; }).join(",");
      if (poolMap[kFf]) {
        hitDiv10 = poolMap[kFf];
        payout = t.stake * (hitDiv10 / 10.0);
      }
    } else {
      var hArr = t.horses || [];
      var nums = hArr.map(function (h) { var m = String(h).match(/^(\d+)/); return m ? Number(m[1]) : 0; }).filter(Boolean);
      if (!nums.length && t.combo) {
        var mAll = String(t.combo).match(/\d+/g);
        if (mAll) nums = mAll.slice(0, 2).map(Number);
      }
      var key = nums.length === 1 ? String(nums[0]) : (Math.min(nums[0], nums[1]) + "-" + Math.max(nums[0], nums[1]));
      if (poolMap[key]) {
        hitDiv10 = poolMap[key];
        payout = t.stake * (hitDiv10 / 10.0);
      }
    }

    payout = Number(payout.toFixed(1));
    return { settled: true, hit: payout > 0, payout: payout, div10: hitDiv10 };
  }

  /* ==================== DIRECT 30-SECOND LIVE HKJC + DIVIDENDS + HKO FETCHER ==================== */

  function hkjcGraphqlFetch(opName, query, variables) {
    return fetch(HKJC_GQL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ operationName: opName, variables: variables || {}, query: query })
    }).then(function (r) {
      if (!r.ok) throw new Error("HKJC HTTP " + r.status);
      return r.json();
    });
  }

  function loadOrSaveBaselineSnap(racedate, races) {
    var lsKey = "gwm_base_snap_" + racedate;
    var snap = null;
    try {
      var raw = localStorage.getItem(lsKey);
      if (raw) snap = JSON.parse(raw);
    } catch (e) {}
    if (!snap) snap = {};
    var changed = false;
    races.forEach(function (r) {
      var rk = String(r.race_no);
      if (!snap[rk]) snap[rk] = {};
      (r.runners || []).forEach(function (ru) {
        var hk = String(ru.no);
        if (!snap[rk][hk] && ru.win_odds && ru.win_odds > 1.0) {
          snap[rk][hk] = { win_odds: ru.win_odds, place_odds: ru.place_odds };
          changed = true;
        }
      });
    });
    if (changed) {
      try { localStorage.setItem(lsKey, JSON.stringify(snap)); } catch (e2) {}
    }
    return snap;
  }

  function parseClassNum(clsCh) {
    if (!clsCh) return 4;
    if (clsCh.indexOf("第一班") !== -1 || clsCh.indexOf("級") !== -1) return 1;
    if (clsCh.indexOf("第二班") !== -1 || clsCh.indexOf("四歲") !== -1) return 2;
    if (clsCh.indexOf("第三班") !== -1) return 3;
    if (clsCh.indexOf("第五班") !== -1) return 5;
    return 4;
  }

  function refreshLiveEvery30s() {
    if (STATE.isFetching) return;
    STATE.isFetching = true;
    var dot = document.getElementById("liveDot");
    var stTxt = document.getElementById("liveStatusText");
    if (dot) { dot.classList.remove("offline"); dot.classList.add("fetching"); }
    if (stTxt) stTxt.textContent = "拉取馬會實時數據…";

    var pStaticJson = (window.location.protocol.indexOf("http") === 0)
      ? fetch("data/latest_card.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      : Promise.resolve(null);
    var pLedgerJson = (window.location.protocol.indexOf("http") === 0)
      ? fetch("data/ledger.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      : Promise.resolve(null);
    var pReviewJson = (window.location.protocol.indexOf("http") === 0)
      ? fetch("data/latest_review.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      : Promise.resolve(null);
    var pWeather = fetch(HKO_URL, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    var pMeeting = hkjcGraphqlFetch("raceMeetings", GQL_RACE_MEETINGS, {});

    Promise.all([pMeeting, pWeather, pStaticJson, pLedgerJson, pReviewJson]).then(function (results) {
      var gqlRes = results[0];
      var hkoData = results[1];
      var staticBundle = results[2] || STATE.bundle;
      var cloudLedger = results[3] || (staticBundle && staticBundle.ledger) || { cum_stake: 0, cum_return: 0, cum_pnl: 0, cum_roi_pct: 0, days: [] };
      var cloudReview = results[4] || (staticBundle && staticBundle.post_race_review) || (STATE.bundle && STATE.bundle.post_race_review) || null;

      var dataObj = (gqlRes && gqlRes.data) || {};
      var rms = dataObj.raceMeetings || [];
      var localRm = rms.filter(function (m) { return m.venueCode === "HV" || m.venueCode === "ST"; })[0];

      if (!localRm) {
        if (staticBundle) {
          staticBundle.ledger = cloudLedger;
          if (cloudReview) staticBundle.post_race_review = cloudReview;
          applyAndRenderBundle(staticBundle);
        }
        STATE.isFetching = false;
        STATE.syncRemainSec = REFRESH_SEC;
        if (dot) dot.classList.remove("fetching");
        return null;
      }

      var rDate = localRm.date;
      var vCode = localRm.venueCode;
      var vName = vCode === "HV" ? "跑馬地" : "沙田";
      var clk = getHktClock();

      // Detect active TCE / QTT / FF Jackpots per race from jpEsts!
      var jpMap = {};
      (localRm.jpEsts || []).forEach(function (jp) {
        var rArr = (jp.leg && jp.leg.races) || [];
        var jpVal = Number(jp.jackpot || 0);
        if (rArr[0] && jpVal > 0) {
          if (!jpMap[rArr[0]]) jpMap[rArr[0]] = {};
          jpMap[rArr[0]][jp.oddsType] = jpVal;
        }
      });

      var enrichMap = {};
      if (staticBundle && staticBundle.meeting && staticBundle.meeting.racedate === rDate) {
        (staticBundle.meeting.races || []).forEach(function (sr) {
          enrichMap[sr.race_no] = {};
          (sr.runners || []).forEach(function (sru) { enrichMap[sr.race_no][sru.no] = sru; });
        });
      }

      var parsedRaces = (localRm.races || []).map(function (gr) {
        var rno = Number(gr.no);
        var mPt = (gr.postTime || "").match(/T(\d{2}:\d{2})/);
        var postTime = mPt ? mPt[1] : (vCode === "HV" ? "18:40" : "12:45");
        var dist = Number(gr.distance || 1200);
        var trkEn = ((gr.raceTrack && gr.raceTrack.description_en) || "").toUpperCase();
        var crsCode = (gr.raceCourse && gr.raceCourse.displayCode) || (trkEn.indexOf("ALL WEATHER") !== -1 ? "AWT" : "A");
        var isAwt = trkEn.indexOf("ALL WEATHER") !== -1 || crsCode === "AWT";
        var surface = isAwt ? "AWT" : "TURF";
        var going = gr.go_ch || (isAwt ? "標準" : "好地");
        var clsCh = gr.raceClass_ch || "第四班";
        var clsNum = parseClassNum(clsCh);

        var runners = [], top3Finishers = [];
        (gr.runners || []).forEach(function (gru) {
          if (gru.standbyNo) return;
          var noInt = Number(gru.no);
          if (!noInt) return;
          var stUp = String(gru.status || "").toUpperCase();
          var fp = Number(gru.finalPosition || 0);
          if (fp >= 1 && fp <= 3) top3Finishers.push({ pos: fp, no: noInt, name: gru.name_ch });
          if (stUp.indexOf("SCRATCH") !== -1 || stUp === "SCR") return;

          var enr = (enrichMap[rno] && enrichMap[rno][noInt]) || {};
          var formStr = String(gru.last6run || enr.form_str || "").trim();
          var finishes = [];
          formStr.split(/[\/\-]/).forEach(function (part) {
            var mF = part.trim().match(/^(\d+)/);
            if (mF) finishes.push(Number(mF[1]));
          });

          var hCode = (gru.horse && gru.horse.code) || enr.brand || "";
          var hId = (gru.horse && gru.horse.id) || "";
          var mYr = hId.match(/HK_(\d{4})_/);
          var impYr = mYr ? Number(mYr[1]) : (BRAND_YEAR_MAP[(hCode[0] || "J").toUpperCase()] || (clk.year - 2));
          var yrsInHk = Math.max(0, clk.year - impYr);
          var estStarts = !finishes.length ? 0 : (yrsInHk <= 1 ? (finishes.length <= 5 ? finishes.length : 8) : (yrsInHk === 2 ? Math.max(finishes.length, 9) : (yrsInHk === 3 ? 16 : (yrsInHk === 4 ? 24 : 32))));
          var allowNum = Math.abs(Number(String(gru.allowance || "").trim()) || 0) || (enr.claim || 0);
          var jName = (gru.jockey && gru.jockey.name_ch) || enr.jockey || "";
          if (allowNum > 0 && jName.indexOf("(-") === -1) jName += " (-" + allowNum + ")";

          runners.push({
            no: noInt,
            name: gru.name_ch || enr.name || "",
            brand: hCode,
            jockey: jName,
            claim: allowNum,
            trainer: (gru.trainer && gru.trainer.name_ch) || enr.trainer || "",
            draw: Number(gru.barrierDrawNumber || enr.draw || 7),
            handicap_wt: Number(gru.handicapWeight || enr.handicap_wt || 126),
            rating: Number(gru.currentRating || enr.rating || 52),
            rating_delta: enr.rating_delta || 0,
            body_wt: Number(gru.currentWeight || enr.body_wt || 1100),
            body_delta: enr.body_delta || 0,
            dsl: enr.dsl != null ? enr.dsl : 28,
            form_str: formStr,
            finishes: finishes,
            yrs_in_hk: yrsInHk,
            est_starts: estStarts,
            final_pos: fp || null,
            win_odds: gru.winOdds ? Number(gru.winOdds) : (enr.win_odds || null),
            place_odds: enr.place_odds || null,
            win_drop_pct: 0,
            pla_drop_pct: 0
          });
        });

        top3Finishers.sort(function (a, b) { return a.pos - b.pos; });
        var rJp = jpMap[rno] || {};
        return {
          race_no: rno,
          gql_status: String(gr.status || "DECLARED").toUpperCase(),
          name: gr.raceName_ch || ("第 " + rno + " 場"),
          post_time: postTime,
          distance: dist,
          surface: surface,
          rail: crsCode,
          going: going,
          class_num: clsNum,
          class_ch: clsCh,
          has_tce_jackpot: Boolean(rJp.TCE),
          has_qtt_jackpot: Boolean(rJp.QTT),
          has_ff_jackpot: Boolean(rJp.FF),
          track_desc: (isAwt ? "全天候泥地" : ("草地 " + crsCode + " 賽道")) + " · " + dist + "米 · " + going,
          runners: runners,
          top3_finishers: top3Finishers,
          qin_odds: (staticBundle && staticBundle.meeting && staticBundle.meeting.racedate === rDate && staticBundle.meeting.races[rno - 1] && staticBundle.meeting.races[rno - 1].qin_odds) || {},
          qpl_odds: (staticBundle && staticBundle.meeting && staticBundle.meeting.racedate === rDate && staticBundle.meeting.races[rno - 1] && staticBundle.meeting.races[rno - 1].qpl_odds) || {}
        };
      });

      // Fetch live WIN/PLA/QIN/QPL pools + Official Dividends (rbcMeeting) in parallel!
      var poolPromises = parsedRaces.map(function (pr) {
        return hkjcGraphqlFetch("sp4e_racing_pmPool", GQL_PM_POOL, {
          date: rDate, venueCode: vCode, oddsTypes: ["WIN", "PLA", "QIN", "QPL"], raceNo: pr.race_no
        }).then(function (pRes) {
          var mtgs = (pRes && pRes.data && pRes.data.raceMeetings) || [];
          var pools = (mtgs[0] && mtgs[0].pmPools) || [];
          var byNo = {};
          pr.runners.forEach(function (ru) { byNo[ru.no] = ru; });
          pools.forEach(function (pl) {
            var otype = pl.oddsType;
            (pl.oddsNodes || []).forEach(function (nd) {
              var comb = String(nd.combString || "").trim();
              var vStr = String(nd.oddsValue || "").trim();
              if (!comb || !vStr || vStr === "---" || vStr === "SCR") return;
              var ov = Number(vStr);
              if (!ov || isNaN(ov)) return;
              var dropV = Number(nd.oddsDropValue || 0);
              if (otype === "WIN" && /^\d+$/.test(comb)) {
                if (byNo[Number(comb)]) { byNo[Number(comb)].win_odds = ov; byNo[Number(comb)].win_drop_pct = dropV; }
              } else if (otype === "PLA" && /^\d+$/.test(comb)) {
                if (byNo[Number(comb)]) { byNo[Number(comb)].place_odds = ov; byNo[Number(comb)].pla_drop_pct = dropV; }
              } else if ((otype === "QIN" || otype === "QPL") && comb.indexOf(",") !== -1) {
                var pts = comb.split(",");
                var a = Number(pts[0]), b = Number(pts[1]);
                if (a && b) {
                  var key = Math.min(a, b) + "-" + Math.max(a, b);
                  if (otype === "QIN") pr.qin_odds[key] = ov; else pr.qpl_odds[key] = ov;
                }
              }
            });
          });
        }).catch(function () {});
      });

      var pDivs = hkjcGraphqlFetch("rbcMeeting", GQL_DIVIDENDS, { date: rDate, venueCode: vCode })
        .then(function (dRes) {
          var dMtgs = (dRes && dRes.data && dRes.data.raceMeetings) || [];
          var pmArr = (dMtgs[0] && dMtgs[0].pmPools) || [];
          var dMap = {};
          pmArr.forEach(function (pm) {
            var chPool = POOL_CODE_TO_CH[pm.oddsType];
            if (!chPool) return;
            var rLeg = (pm.leg && pm.leg.races && pm.leg.races[0]) ? String(pm.leg.races[0]) : null;
            if (!rLeg || !(pm.dividends && pm.dividends.length)) return;
            if (!dMap[rLeg]) dMap[rLeg] = {};
            if (!dMap[rLeg][chPool]) dMap[rLeg][chPool] = {};
            pm.dividends.forEach(function (dv) {
              var dNum = Number(String(dv.div || "").replace(/,/g, ""));
              if (!dNum || isNaN(dNum)) return;
              var nums = (String(dv.winComb || "").match(/\d+/g) || []).map(Number);
              if (!nums.length) return;
              var k;
              if (chPool === "三重彩" || chPool === "四重彩") k = nums.join(",");
              else if (chPool === "四連環") k = nums.slice(0, 4).sort(function (a, b) { return a - b; }).join(",");
              else if (nums.length === 1) k = String(nums[0]);
              else k = Math.min(nums[0], nums[1]) + "-" + Math.max(nums[0], nums[1]);
              dMap[rLeg][chPool][k] = dNum;
            });
          });
          STATE.divsByRace = dMap;
        }).catch(function () {});

      return Promise.all(poolPromises.concat([pDivs])).then(function () {
        var weatherObj = (staticBundle && staticBundle.meeting && staticBundle.meeting.weather) || { summary: "天氣正常" };
        if (hkoData) {
          var stName = vCode === "HV" ? "跑馬地" : "沙田";
          var rainDist = vCode === "HV" ? "灣仔" : "沙田";
          var tVal = null, hkoT = null, rhVal = null, rainMm = 0;
          ((hkoData.temperature && hkoData.temperature.data) || []).forEach(function (it) {
            if ((it.place || "").indexOf(stName) !== -1) tVal = it.value;
            if ((it.place || "").indexOf("香港天文台") !== -1) hkoT = it.value;
          });
          var rhArr = (hkoData.humidity && hkoData.humidity.data) || [];
          if (rhArr[0]) rhVal = rhArr[0].value;
          ((hkoData.rainfall && hkoData.rainfall.data) || []).forEach(function (ri) {
            if ((ri.place || "").indexOf(rainDist) !== -1) rainMm = Number(ri.max || 0);
          });
          var dispT = tVal != null ? tVal : hkoT;
          if (dispT != null) weatherObj = { summary: stName + " " + dispT + "°C · 濕度 " + rhVal + "% · 雨量 " + rainMm + "mm" };
        }

        var baseSnap = loadOrSaveBaselineSnap(rDate, parsedRaces);
        parsedRaces.forEach(function (pr) { scoreRaceV10Js(pr, vCode, baseSnap[String(pr.race_no)]); });

        var r0 = parsedRaces[0] || {};
        var firstPost = r0.post_time || "18:40";
        var liveMeeting = {
          racedate: rDate,
          venue: vCode,
          venue_name: vName,
          is_night: Number(firstPost.split(":")[0]) >= 16,
          first_race: firstPost,
          total_races: parsedRaces.length,
          course_summary: r0.surface === "AWT" ? ("全天候泥地 · " + r0.going) : ('草地 "' + r0.rail + '" 賽道 · ' + r0.going),
          going_summary: r0.going || "好地",
          weather: weatherObj,
          races: parsedRaces
        };

        var planUpcoming = buildStakesPlan500Js(liveMeeting, true);
        var planFullday = buildStakesPlan500Js(liveMeeting, false);
        var nowClk = getHktClock();

        var liveBundle = {
          generated_at: nowClk.dateStr + " " + nowClk.timeStr + " HKT",
          algo: "gerri_win_money_v10.1",
          meeting: liveMeeting,
          plan: planUpcoming,
          plan_fullday: planFullday,
          ledger: cloudLedger,
          post_race_review: cloudReview
        };

        STATE.lastLiveTimeStr = nowClk.timeStr;
        applyAndRenderBundle(liveBundle);
        STATE.isFetching = false;
        STATE.syncRemainSec = REFRESH_SEC;
        if (dot) { dot.classList.remove("fetching"); dot.classList.remove("offline"); }
      });
    }).catch(function () {
      STATE.isFetching = false;
      STATE.syncRemainSec = REFRESH_SEC;
      if (dot) { dot.classList.remove("fetching"); dot.classList.add("offline"); }
      if (stTxt) stTxt.textContent = "暫用快照（30s 重試）";
    });
  }

  /* ==================== UI RENDERING ==================== */

  function findNextUpcomingRace(meeting) {
    if (!meeting || !meeting.races) return null;
    var clk = getHktClock();
    if (clk.dateStr !== meeting.racedate) return meeting.races[0] || null;
    for (var i = 0; i < meeting.races.length; i++) {
      var r = meeting.races[i];
      if (r.is_completed) continue;
      var pts = (r.post_time || "00:00").split(":");
      var rSec = Number(pts[0]) * 3600 + Number(pts[1]) * 60;
      if (rSec + 120 >= clk.secOfDay) return r;
    }
    return null;
  }

  function activePlan() {
    if (!STATE.bundle) return null;
    return (STATE.ticketFilter === "FULLDAY" && STATE.bundle.plan_fullday) ? STATE.bundle.plan_fullday : STATE.bundle.plan;
  }

  function computeLiveTodayPnl(plan) {
    var stakedSettled = 0;
    var returnSettled = 0;
    var winningRaces = [];
    (plan.stakes || []).forEach(function (t) {
      var ev = evaluateTicketSettlement(t);
      t._settlement = ev;
      if (ev.settled) {
        stakedSettled += t.stake;
        returnSettled += ev.payout;
        if (ev.hit && winningRaces.indexOf(t.race_no) === -1) winningRaces.push(t.race_no);
      }
    });
    return {
      settledStake: Number(stakedSettled.toFixed(1)),
      settledReturn: Number(returnSettled.toFixed(1)),
      netPnl: Number((returnSettled - stakedSettled).toFixed(1)),
      winningRaces: winningRaces
    };
  }

  function getLivePollingWindow(meeting) {
    var clk = getHktClock();
    if (!meeting || !meeting.races || !meeting.races.length || meeting.racedate !== clk.dateStr) {
      return {
        active: false,
        code: "OFFDAY",
        dotClass: "paused",
        label: "🌙 非賽馬日待機（首場前 15m 自動啟動）"
      };
    }

    var firstR = meeting.races[0];
    var lastR = meeting.races[meeting.races.length - 1];
    var fPts = (firstR.post_time || "18:40").split(":");
    var lPts = (lastR.post_time || "22:50").split(":");
    var firstSec = Number(fPts[0]) * 3600 + Number(fPts[1]) * 60;
    var lastSec = Number(lPts[0]) * 3600 + Number(lPts[1]) * 60;
    var startWindowSec = firstSec - 15 * 60; // 15 mins before first race!

    // Check if last race has ended (official RESULT + dividends landed, or 20m past last post_time)
    var lastNoStr = String(lastR.race_no);
    var lastStatusDone = (lastR.gql_status === "RESULT" || lastR.gql_status === "OFFICIAL");
    var lastDivsDone = Boolean(STATE.divsByRace[lastNoStr] && STATE.divsByRace[lastNoStr]["獨贏"]);
    var hardEndCutoff = clk.secOfDay >= (lastSec + 20 * 60);
    if ((lastStatusDone && lastDivsDone) || hardEndCutoff) {
      return {
        active: false,
        code: "ENDED",
        dotClass: "ended",
        label: "🏁 尾場已完賽 · 30s 自動更新已停止"
      };
    }

    if (clk.secOfDay < startWindowSec) {
      var stMinTot = Math.max(0, Math.floor(startWindowSec / 60));
      var stHH = String(Math.floor(stMinTot / 60)).padStart(2, "0");
      var stMM = String(stMinTot % 60).padStart(2, "0");
      return {
        active: false,
        code: "PRE15M",
        dotClass: "paused",
        label: "⏸️ 待命中 · " + stHH + ":" + stMM + "（首場前15m）自動啟動"
      };
    }

    return {
      active: true,
      code: "LIVE",
      dotClass: "",
      label: ""
    };
  }

  function tickClocksEverySecond() {
    var bundle = STATE.bundle;
    var meeting = bundle && bundle.meeting ? bundle.meeting : null;
    var winState = getLivePollingWindow(meeting);
    var dot = document.getElementById("liveDot");
    var stTxt = document.getElementById("liveStatusText");

    if (!STATE.isFetching) {
      if (winState.active) {
        // If we JUST entered the T-15m pre-first-race active window from standby, fire immediately!
        if (STATE.prevWindowCode === "PRE15M") {
          STATE.prevWindowCode = "LIVE";
          STATE.syncRemainSec = REFRESH_SEC;
          refreshLiveEvery30s();
        } else {
          STATE.prevWindowCode = "LIVE";
          STATE.syncRemainSec -= 1;
          if (STATE.syncRemainSec <= 0) {
            STATE.syncRemainSec = REFRESH_SEC;
            refreshLiveEvery30s();
          } else {
            if (dot) dot.className = "live-dot";
            if (stTxt) {
              var prefix = STATE.lastLiveTimeStr ? ("實時 " + STATE.lastLiveTimeStr + " · ") : "實時追蹤 · ";
              stTxt.textContent = prefix + STATE.syncRemainSec + "s 更新";
            }
          }
        }
      } else {
        STATE.prevWindowCode = winState.code;
        STATE.syncRemainSec = REFRESH_SEC;
        if (dot) dot.className = "live-dot " + winState.dotClass;
        if (stTxt) stTxt.textContent = winState.label;
      }
    }

    if (!meeting) return;
    var clk = getHktClock();
    var lblEl = document.getElementById("nextRaceLabel");
    var tmrEl = document.getElementById("nextRaceTimer");
    if (clk.dateStr !== meeting.racedate) {
      lblEl.textContent = meeting.racedate + " 首場";
      tmrEl.textContent = meeting.first_race || "--:--";
      return;
    }
    var nxt = findNextUpcomingRace(meeting);
    if (!nxt || winState.code === "ENDED") {
      lblEl.textContent = "今日賽事";
      tmrEl.textContent = "已完場";
      return;
    }
    var pts = nxt.post_time.split(":");
    var rSec = Number(pts[0]) * 3600 + Number(pts[1]) * 60;
    var diff = rSec - clk.secOfDay;
    lblEl.textContent = "距離 R" + nxt.race_no + " (" + nxt.post_time + ") 開跑";
    if (diff <= 0) {
      tmrEl.textContent = "即將開閘";
    } else {
      tmrEl.textContent = String(Math.floor(diff / 60)).padStart(2, "0") + ":" + String(diff % 60).padStart(2, "0");
    }
  }

  function renderTopKpisAndExotics() {
    var b = STATE.bundle;
    var m = b.meeting;
    var p = activePlan();
    var l = b.ledger || {};

    var todayStats = computeLiveTodayPnl(p);

    document.getElementById("meetingSubline").textContent =
      m.racedate + " · " + m.venue_name + (m.is_night ? "夜賽" : "日賽") +
      " · 共 " + m.total_races + " 場（每 30 秒直連 HKJC 自動重算）";

    var sr = (p.stake_races || []).map(function (r) { return "R" + r; }).join(" / ") || "全期免戰 ($0)";
    var savedCash = Math.max(0, 500 - Number(p.stakes_total || 0));
    document.getElementById("kpiBudget").textContent = "HK$" + p.stakes_total;
    document.getElementById("kpiStakeRaces").textContent =
      (savedCash > 0 ? ("留起 $" + savedCash + " 現金 ｜ ") : "滿額出擊 ｜ ") + "出擊：" + sr;

    var tPnlEl = document.getElementById("kpiTodayPnl");
    var tSubEl = document.getElementById("kpiTodaySub");
    if (todayStats.settledStake > 0) {
      var tSign = todayStats.netPnl >= 0 ? "+" : "-";
      tPnlEl.textContent = tSign + "HK$" + Math.abs(todayStats.netPnl).toFixed(1);
      tPnlEl.className = "kpi-value " + (todayStats.netPnl >= 0 ? "pnl-win" : "pnl-loss");
      tSubEl.textContent = "已結算投入 $" + todayStats.settledStake + " · 收回 $" + todayStats.settledReturn;

      // Trigger Three.js 3D Celebration once during LIVE racing whenever a new winning race is settled!
      if (getLivePollingWindow(m).active) {
        todayStats.winningRaces.forEach(function (wRno) {
          var cKey = m.racedate + "_" + STATE.ticketFilter + "_R" + wRno;
          if (!STATE.celebratedKeys[cKey]) {
            STATE.celebratedKeys[cKey] = true;
            launch3dCelebration(
              "🎉 R" + wRno + " 注單命中派彩！",
              "今期已收回 HK$" + todayStats.settledReturn.toFixed(1) + "（實時淨盈虧 " + (todayStats.netPnl >= 0 ? "+" : "-") + "HK$" + Math.abs(todayStats.netPnl).toFixed(1) + "）"
            );
          }
        });
      }
    } else if (p.stakes_total === 0) {
      tPnlEl.textContent = "HK$0 免戰";
      tPnlEl.className = "kpi-value";
      tSubEl.textContent = "今期無達標正價值場次 · 留起 $500 彈藥";
    } else {
      tPnlEl.textContent = "待開跑派彩";
      tPnlEl.className = "kpi-value";
      tSubEl.textContent = "出擊場次完賽後 30 秒內自動對數";
    }

    // Combined Total P&L (Historical Ledger excluding today + Today's Live Settled P&L)
    var histDays = (l.days || []).filter(function (d) { return d.racedate !== m.racedate; });
    var histStake = histDays.reduce(function (s, d) { return s + Number(d.stake || 0); }, 0);
    var histRet = histDays.reduce(function (s, d) { return s + Number(d.return || 0); }, 0);
    var totStake = histStake + todayStats.settledStake;
    var totRet = histRet + todayStats.settledReturn;
    var totPnl = Number((totRet - totStake).toFixed(1));
    var totRoi = totStake > 0 ? ((totPnl / totStake) * 100) : 0;

    var totEl = document.getElementById("kpiTotalPnl");
    totEl.textContent = (totPnl >= 0 ? "+" : "-") + "HK$" + Math.abs(totPnl).toFixed(1);
    totEl.className = "kpi-value " + (totPnl > 0 ? "pnl-win" : (totPnl < 0 ? "pnl-loss" : ""));
    document.getElementById("kpiTotalSub").textContent =
      "總投入 $" + totStake.toFixed(0) + " · 總收回 $" + totRet.toFixed(1) + " · ROI " + (totRoi >= 0 ? "+" : "") + totRoi.toFixed(1) + "%";

    document.getElementById("kpiTrack").textContent = m.course_summary || m.going_summary || "好地";
    document.getElementById("kpiWeather").textContent = (m.weather && m.weather.summary) ? m.weather.summary : "天氣正常";

    // Render 3 Exotic Strategy Cards (位置Q / 三重彩 / 四重彩・四連環)
    var ex = p.exotic_strategy || {};
    var exItems = [
      { key: "qpl", title: "🟣 位置Q (Quinella Place)", obj: ex.qpl || { play_today: true, verdict: "✅ 今日出擊", summary: "" } },
      { key: "tce", title: "🟠 三重彩 (Tierce)", obj: ex.tce || { play_today: false, verdict: "⛔ 今日唔買", summary: "" } },
      { key: "qtt_ff", title: "🔴 四重彩 / 四連環", obj: ex.qtt_ff || { play_today: false, verdict: "⛔ 今日唔買", summary: "" } }
    ];
    document.getElementById("exoticCardsGrid").innerHTML = exItems.map(function (it) {
      var yes = Boolean(it.obj.play_today);
      return '<div class="exotic-card ' + (yes ? "play-yes" : "play-no") + '">' +
        '<div class="exotic-card-top">' +
          '<span class="exotic-pool-name">' + esc(it.title) + "</span>" +
          '<span class="verdict-pill ' + (yes ? "verdict-yes" : "verdict-no") + '">' + esc(it.obj.verdict) + "</span>" +
        "</div>" +
        '<p class="exotic-desc">' + esc(it.obj.summary) + "</p>" +
      "</div>";
    }).join("");
  }

  function renderSpotlightAndRaceCards() {
    var b = STATE.bundle;
    var m = b.meeting;
    var p = activePlan();
    document.getElementById("ticketTimestamp").textContent = "最新實盤同步：" + (b.generated_at || "");

    var nxt = findNextUpcomingRace(m);
    var spot = document.getElementById("nextUpSpotlight");
    if (nxt) {
      var rk = nxt.ranked_v10 || [];
      var nxtTickets = (p.stakes || []).filter(function (t) { return Number(t.race_no) === Number(nxt.race_no); });
      var top1 = rk[0] || {}, top2 = rk[1] || {}, top3 = rk[2] || {};
      var tHtml = nxtTickets.length
        ? nxtTickets.map(function (t) {
            return '<div class="spot-item"><span class="bet-badge bet-' + esc(t.bet_type) + '">' + esc(t.bet_type) + "</span> " +
              "<strong>$" + esc(t.stake) + " · " + esc(t.combo) + '</strong><br><span class="section-sub">' +
              (t.mkt_odds != null ? ("實時賠率 " + esc(t.mkt_odds) + " ｜ ") : "") + esc(t.reason) + "</span></div>";
          }).join("")
        : '<div class="spot-item"><strong>🛑 本場建議：觀望 ($0 休息唔買)</strong><br><span class="section-sub">' +
          "格局 " + esc((nxt.v10_metrics || {}).shape) + " · 頭兩選 #" + esc(top1.no) + " " + esc(top1.name) +
          " (" + esc(top1.p_v10_pct) + "%) vs #" + esc(top2.no) + " " + esc(top2.name) + " (" + esc(top2.p_v10_pct) + "%)</span></div>";

      spot.hidden = false;
      spot.innerHTML =
        '<div class="spotlight-head">' +
          '<span class="spotlight-tag">⚡ 下一場開跑焦點 · R' + esc(nxt.race_no) + " (" + esc(nxt.post_time) + ") " +
          esc(nxt.name) + " · " + esc(nxt.class_ch) + " " + esc(nxt.distance) + "m</span>" +
          '<span class="section-sub">模型頭三強：#' + esc(top1.no) + " " + esc(top1.name) + " (獨" + esc(top1.win_odds) +
          ") · #" + esc(top2.no) + " " + esc(top2.name) + " (獨" + esc(top2.win_odds) +
          ") · #" + esc(top3.no) + " " + esc(top3.name) + " (獨" + esc(top3.win_odds) + ")</span>" +
        "</div>" +
        '<div class="spotlight-grid">' + tHtml + "</div>";
    } else {
      spot.hidden = true;
    }

    // Group tickets cleanly by race_no into easy-to-read Cartoon Race Action Cards!
    var byRace = {};
    (p.stakes || []).forEach(function (t) {
      if (!byRace[t.race_no]) byRace[t.race_no] = [];
      byRace[t.race_no].push(t);
    });
    var raceNos = Object.keys(byRace).map(Number).sort(function (a, b) { return a - b; });
    var container = document.getElementById("raceTicketCards");

    if (!raceNos.length) {
      if (STATE.ticketFilter === "UPCOMING" && (m.races || []).some(function (r) { return r.is_completed; })) {
        container.innerHTML = '<div class="race-action-card"><strong>今期餘下場次無需再落注（或所有場次已完賽）！</strong><span class="rac-meta">可切換右上角「📋 全日完整模擬 & 對數 (≤$500)」回顧全晚各場表現與官方派彩。</span></div>';
      } else {
        container.innerHTML = '<div class="race-action-card"><strong>🛡️ 今期全場未達高勝率／正溢價門檻（HK$0 免戰）</strong><span class="rac-meta">上限 $500 唔等於每期硬買 $500；今期自動留起 100% 彈藥等下期高班靚場！</span></div>';
      }
    } else {
      container.innerHTML = raceNos.map(function (rno) {
        var rObj = (m.races || []).filter(function (x) { return x.race_no === rno; })[0] || { post_time: "", name: "", class_ch: "", distance: "" };
        var tks = byRace[rno];
        var rStake = tks.reduce(function (s, t) { return s + t.stake; }, 0);
        var rRet = 0;
        var anySettled = false;
        tks.forEach(function (t) {
          var st = t._settlement || evaluateTicketSettlement(t);
          if (st.settled) { anySettled = true; rRet += st.payout; }
        });

        var resStrip = "";
        if (rObj.top3_finishers && rObj.top3_finishers.length) {
          var md = ["🥇", "🥈", "🥉"];
          var fTxt = rObj.top3_finishers.map(function (f, i) { return (md[i] || "") + "#" + f.no + f.name; }).join(" · ");
          var pnlTxt = anySettled ? (" ｜ 本場收回 $" + rRet.toFixed(1) + "（" + (rRet - rStake >= 0 ? "+" : "") + "$" + (rRet - rStake).toFixed(1) + "）") : "";
          resStrip = '<div class="rac-result-strip">🏁 賽果：' + esc(fTxt) + esc(pnlTxt) + "</div>";
        }

        var rowsHtml = tks.map(function (t) {
          var st = t._settlement || evaluateTicketSettlement(t);
          var rightSub = "";
          if (st.settled) {
            rightSub = st.hit
              ? ('<span class="ev-pos">✅ 派彩 +$' + st.payout.toFixed(1) + "</span>")
              : '<span class="ev-neg">未中 ($0)</span>';
          } else if (t.mkt_odds != null) {
            rightSub = "賠率 <strong>" + esc(t.mkt_odds) + "</strong> " + (t.ev_pct != null ? ("(" + fmtEv(t.ev_pct) + ")") : "");
          } else {
            rightSub = "靈活玩組合";
          }

          return '<div class="ticket-item' + (st.hit ? " ticket-hit" : "") + '">' +
            '<div class="ticket-left">' +
              '<div class="ticket-combo-line"><span class="bet-badge bet-' + esc(t.bet_type) + '">' + esc(t.bet_type) + "</span><span>" + esc(t.combo) + "</span></div>" +
              '<div class="ticket-reason">' + esc(t.reason) + "</div>" +
            "</div>" +
            '<div class="ticket-right">' +
              '<div class="ticket-stake">HK$' + esc(t.stake) + "</div>" +
              '<div class="ticket-odds">' + rightSub + "</div>" +
            "</div>" +
          "</div>";
        }).join("");

        return '<div class="race-action-card' + (rRet > rStake ? " race-won" : "") + '">' +
          '<div class="rac-header">' +
            "<div>" +
              '<div class="rac-title">R' + esc(rno) + " (" + esc(rObj.post_time) + ") " + esc(rObj.name) + "</div>" +
              '<div class="rac-meta">' + esc(rObj.class_ch) + " · " + esc(rObj.distance) + "m · " + esc((rObj.v10_metrics || {}).shape || "") + " 格局</div>" +
            "</div>" +
            '<span class="rac-budget-pill">本場共 $' + esc(rStake) + "</span>" +
          "</div>" +
          resStrip +
          '<div class="ticket-row-list">' + rowsHtml + "</div>" +
        "</div>";
      }).join("");
    }

    var cList = document.getElementById("counterAlertList");
    var logs = p.counter_logs || [];
    cList.innerHTML = logs.length
      ? logs.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("")
      : "<li>目前各主力注場實時賠率正常，未見危險回飛。</li>";

    var finishedHtml = (m.races || []).filter(function (r) { return r.top3_finishers && r.top3_finishers.length; }).map(function (r) {
      var medals = ["🥇", "🥈", "🥉"];
      var line = r.top3_finishers.map(function (f, idx) { return (medals[idx] || "") + "#" + f.no + f.name; }).join(" · ");
      var rd = STATE.divsByRace[String(r.race_no)] || {};
      var qStr = rd["連贏"] ? (" ｜ 連贏 $" + Object.values(rd["連贏"])[0]) : "";
      var tceStr = rd["三重彩"] ? (" ｜ 三重彩 $" + Object.values(rd["三重彩"])[0]) : "";
      return "<div><strong>R" + r.race_no + "：</strong>" + esc(line + qStr + tceStr) + "</div>";
    }).join("");

    document.getElementById("algoDiffBox").innerHTML = finishedHtml || "<div>賽事開跑完畢後，呢度會每 30 秒自動顯示官方三甲及連贏／三重彩派彩！</div>";
  }

  function renderRaceTab() {
    var b = STATE.bundle;
    var m = b.meeting;
    var p = activePlan();
    var races = m.races || [];
    if (!races.length) return;

    if (!STATE.selectedRaceNo) {
      var nxt = findNextUpcomingRace(m);
      STATE.selectedRaceNo = nxt ? nxt.race_no : races[0].race_no;
    }

    document.getElementById("raceSelector").innerHTML = races.map(function (r) {
      var isStaked = (p.stake_races || []).indexOf(r.race_no) !== -1;
      var cls = "race-pill" +
        (r.race_no === STATE.selectedRaceNo ? " active" : "") +
        (isStaked ? " staked" : "") +
        (r.is_completed ? " done" : "");
      var star = isStaked ? " ★" : (r.is_completed ? " ✓" : "");
      return '<button class="' + cls + '" data-rno="' + r.race_no + '">R' + r.race_no + star + " (" + esc(r.post_time) + ")</button>";
    }).join("");

    var race = races.filter(function (x) { return x.race_no === STATE.selectedRaceNo; })[0] || races[0];
    var vm = race.v10_metrics || {};
    var bgt = (p.race_budgets || {})[String(race.race_no)] || 0;
    var statusTag = race.is_completed ? "🏁 已完賽" : (bgt > 0 ? "★ 主力注場 ($" + bgt + ")" : "觀望 ($0)");
    var resBanner = "";
    if (race.top3_finishers && race.top3_finishers.length) {
      var md = ["🥇 冠軍 ", "🥈 亞軍 ", "🥉 季軍 "];
      resBanner = '<div style="margin-top:6px;color:#0b6e3f;font-size:13.5px;font-weight:900;">官方賽果：' +
        race.top3_finishers.map(function (f, i) { return (md[i] || "") + "#" + esc(f.no) + " " + esc(f.name); }).join(" ｜ ") + "</div>";
    }

    document.getElementById("raceDetailHeader").innerHTML =
      '<div class="section-head" style="margin-bottom:4px;">' +
        "<div><h2>R" + esc(race.race_no) + " (" + esc(race.post_time) + ") " + esc(race.name) + "｜" +
        esc(race.class_ch) + " · " + esc(race.distance) + "m</h2>" +
        '<p class="section-sub">' + esc(race.track_desc) + " ｜ 格局：" + esc(vm.shape) +
        "（首名領先 " + esc(vm.gap12_pp) + "pp · Top3 " + esc(vm.top3_pct) + "% · GWM 指數 " + esc(vm.edge_score) + "）</p>" +
        resBanner + "</div>" +
        '<span class="spotlight-tag">' + esc(statusTag) + "</span>" +
      "</div>";

    var rk = race.ranked_v10 || [];
    document.getElementById("runnersTbody").innerHTML = rk.map(function (ru) {
      var sigs = [];
      if (ru.final_pos === 1) sigs.push('<span class="sig-chip sig-draw">🥇 第1名</span>');
      else if (ru.final_pos === 2) sigs.push('<span class="sig-chip sig-whale">🥈 第2名</span>');
      else if (ru.final_pos === 3) sigs.push('<span class="sig-chip">🥉 第3名</span>');
      if (ru.draw_tag) sigs.push('<span class="sig-chip sig-draw">' + esc(ru.draw_tag) + "</span>");
      if (ru.is_whale_place) sigs.push('<span class="sig-chip sig-whale">🐋大戶壓位置</span>');
      if (ru.is_drifter) sigs.push('<span class="sig-chip sig-drift">🚨回飛+' + esc(ru.win_drift_pct) + "%</span>");
      if (ru.is_reverse_place_overlay) sigs.push('<span class="sig-chip sig-draw">💎位置+' + esc(ru.ev_place_pct) + "%</span>");
      var pctW = Math.min(100, Math.round((ru.p_v10_pct || 0) * 2.4));
      return "<tr>" +
        "<td><strong>#" + esc(ru.no) + " " + esc(ru.name) + "</strong></td>" +
        "<td>" + esc(ru.jockey) + " · " + esc(ru.draw) + "檔 · " + esc(ru.handicap_wt) + "磅</td>" +
        "<td>" + esc(ru.form_str || "初出") + "</td>" +
        '<td class="num"><div class="prob-bar-wrap"><div class="prob-bar"><div class="prob-fill" style="width:' + pctW + '%"></div></div><strong>' + esc(ru.p_v10_pct) + "%</strong></div></td>" +
        '<td class="num">' + esc(ru.p_place_pct) + "%</td>" +
        '<td class="num"><strong>' + esc(ru.win_odds != null ? ru.win_odds : "-") + '</strong> <span class="section-sub">(' + esc(ru.fair_win_odds) + ")</span></td>" +
        '<td class="num"><strong>' + esc(ru.place_odds != null ? ru.place_odds : "-") + '</strong> <span class="section-sub">(' + esc(ru.fair_place_odds) + ")</span></td>" +
        "<td>" + (sigs.join("") || "-") + "</td>" +
      "</tr>";
    }).join("");

    var pairs = (race.pair_analytics || []).slice(0, 10);
    document.getElementById("pairsTbody").innerHTML = pairs.map(function (pa) {
      return "<tr>" +
        "<td><strong>" + esc(pa.pair) + '</strong><br><span class="section-sub">' + esc((pa.horses || []).join(" + ")) + "</span></td>" +
        '<td class="num"><strong>' + esc(pa.mkt_qin != null ? pa.mkt_qin : "-") + "</strong> (" + fmtEv(pa.ev_qin_pct) + ')<br><span class="section-sub">公平 ' + esc(pa.fair_qin) + "</span></td>" +
        '<td class="num"><strong>' + esc(pa.mkt_qpl != null ? pa.mkt_qpl : "-") + "</strong> (" + fmtEv(pa.ev_qpl_pct) + ')<br><span class="section-sub">公平 ' + esc(pa.fair_qpl) + "</span></td>" +
      "</tr>";
    }).join("");
  }

  function initOrRefreshT10Checker(forceOverwrite) {
    var activeEl = document.activeElement;
    if (!forceOverwrite && activeEl && activeEl.classList && activeEl.classList.contains("t10-input")) return;
    var m = STATE.bundle.meeting;
    var sel = document.getElementById("t10RaceSelect");
    var prevVal = sel.value;
    var nxt = findNextUpcomingRace(m);
    sel.innerHTML = (m.races || []).map(function (r) {
      var isSel = prevVal ? (String(r.race_no) === String(prevVal)) : (nxt && r.race_no === nxt.race_no);
      return '<option value="' + r.race_no + '"' + (isSel ? " selected" : "") + ">R" + r.race_no + " (" + esc(r.post_time) + ") " + esc(r.name) + "</option>";
    }).join("");
    populateT10Inputs();
  }

  function populateT10Inputs() {
    var m = STATE.bundle.meeting;
    var rno = Number(document.getElementById("t10RaceSelect").value || 1);
    var race = (m.races || []).filter(function (x) { return x.race_no === rno; })[0];
    if (!race) return;
    var top4 = (race.ranked_v10 || []).slice(0, 4);
    var grid = document.getElementById("t10RunnersGrid");
    grid.innerHTML = top4.map(function (ru, idx) {
      var role = idx === 0 ? "首選" : (idx === 1 ? "次選" : "第" + (idx + 1) + "選");
      return '<div class="t10-card" data-hno="' + ru.no + '" data-basew="' + (ru.win_odds || 0) + '" data-basep="' + (ru.place_odds || 0) + '">' +
        "<div><strong>" + role + " #" + esc(ru.no) + " " + esc(ru.name) + '</strong> <span class="section-sub">(' + esc(ru.p_v10_pct) + "%)</span></div>" +
        '<div class="section-sub">最新實盤：獨 ' + esc(ru.win_odds) + " / 位 " + esc(ru.place_odds) + "</div>" +
        '<div class="t10-inputs-row">' +
          '<label class="field-group"><span>模擬獨贏</span><input class="t10-input inp-w" type="number" step="0.1" min="1.0" value="' + esc(ru.win_odds || 3.0) + '"></label>' +
          '<label class="field-group"><span>模擬位置</span><input class="t10-input inp-p" type="number" step="0.05" min="1.0" value="' + esc(ru.place_odds || 1.5) + '"></label>' +
        "</div>" +
      "</div>";
    }).join("");

    Array.prototype.forEach.call(grid.querySelectorAll(".t10-input"), function (inp) {
      inp.addEventListener("input", evaluateT10Rules);
    });
    evaluateT10Rules();
  }

  function evaluateT10Rules() {
    var m = STATE.bundle.meeting;
    var rno = Number(document.getElementById("t10RaceSelect").value || 1);
    var race = (m.races || []).filter(function (x) { return x.race_no === rno; })[0];
    if (!race) return;
    var cards = document.querySelectorAll("#t10RunnersGrid .t10-card");
    var msgs = [];
    Array.prototype.forEach.call(cards, function (card, idx) {
      var hno = card.getAttribute("data-hno");
      var baseW = Number(card.getAttribute("data-basew") || 0);
      var baseP = Number(card.getAttribute("data-basep") || 0);
      var curW = Number(card.querySelector(".inp-w").value || 0);
      var curP = Number(card.querySelector(".inp-p").value || 0);
      var ru = (race.ranked_v10 || [])[idx] || { name: "" };

      var driftW = baseW > 1 ? ((curW / baseW - 1) * 100) : 0;
      var chgP = baseP > 1 ? ((curP / baseP - 1) * 100) : 0;

      if (driftW > 15.0) {
        msgs.push("🚨 <strong>#" + esc(hno) + " " + esc(ru.name) + " 獨贏回飛 +" + driftW.toFixed(1) + "%</strong>（" + baseW + " → " + curW + "）：觸發回飛否決閘！立即取消該駒獨贏注。");
      }
      if (chgP <= -25.0 && driftW > -12.0) {
        msgs.push("🐋 <strong>#" + esc(hno) + " " + esc(ru.name) + " 位置急跌 " + chgP.toFixed(1) + "%</strong>（" + baseP + " → " + curP + "）：大戶分時掃位置信號，加配做 <strong>位置Q (QP) 膽</strong>！");
      }
      if (idx === 0) {
        if (Math.abs(curP - 1.0) < 0.001 && curW >= 2.2) {
          msgs.push("⚠️ <strong>首選 #" + esc(hno) + " " + esc(ru.name) + " 位置報 1.0 異常佔位值</strong>：請以馬會真實位置賠率為準。");
        } else if (curP > 0 && curP < 1.35) {
          msgs.push("🔄 <strong>首選 #" + esc(hno) + " " + esc(ru.name) + " 位置過短 (" + curP + " < 1.35)</strong>：取消首選單位置，拆入低磨損 <strong>連贏 Q + 位置Q</strong>！");
        }
      }
    });

    document.getElementById("t10VerdictBox").innerHTML = msgs.length
      ? msgs.map(function (s) { return '<div style="margin-bottom:6px;">' + s + "</div>"; }).join("")
      : "✅ <strong>R" + esc(rno) + " 開跑前賠率檢驗通過</strong>：未見 >+15% 危險回飛或異常短賠，可按 $500 注單卡執行。";
  }

  function renderReviewTab() {
    var bannerEl = document.getElementById("reviewVerdictBanner");
    var kpiEl = document.getElementById("reviewKpiGrid");
    var btBody = document.getElementById("backtestVariantsTbody");
    var rcBody = document.getElementById("reviewRacesTbody");
    var gtList = document.getElementById("reviewGateList");
    if (!bannerEl || !btBody) return;

    var rev = STATE.bundle && STATE.bundle.post_race_review;
    if (!rev || !rev.backtest_gate) {
      bannerEl.innerHTML =
        '<div class="section-head" style="margin-bottom:0;">' +
          '<div><h2>🔬 賽後復盤 &amp; 雙季滾動回測閘口</h2>' +
          '<p class="section-sub">每逢賽馬日尾場派彩結算後，系統會自動抓取官方賽果執行逐場復盤及雙季樣本外回測。</p></div>' +
        "</div>";
      kpiEl.innerHTML = "";
      btBody.innerHTML = '<tr><td colspan="9">等待賽馬日尾場完賽後自動生成回測報告…</td></tr>';
      rcBody.innerHTML = "";
      gtList.innerHTML = "<li>每個賽馬日尾場完賽約 22 分鐘後自動對數及回測。</li>";
      return;
    }

    var bg = rev.backtest_gate || {};
    var diag = rev.diagnostics || {};
    var act = rev.actual_settled || null;
    var prodDay = rev.v10_2_simulated_day || rev.v10_1_simulated_day || {};
    var v100Day = rev.v10_0_simulated_day || {};
    var prodVar = (bg.variants || [])[0] || {};
    var s26 = (prodVar.seasons || {})["2026/27"] || {};

    var isKeep = (bg.verdict_code === "KEEP_V10_2_PROD" || bg.verdict_code === "KEEP_V10_1_PROD");
    bannerEl.innerHTML =
      '<div class="spotlight-head" style="margin-bottom:8px;">' +
        '<span class="verdict-pill ' + (isKeep ? "verdict-yes" : "verdict-no") + '" style="font-size:13.5px;padding:5px 13px;">' +
          esc(bg.verdict_title || "賽後雙季回測已完成") +
        "</span>" +
        '<span class="section-sub">最近復盤賽日：' + esc(rev.racedate) + " · " + esc(rev.venue_name) +
          " (" + esc(rev.total_races) + " 場) ｜ 更新於 " + esc(rev.reviewed_at) + "</span>" +
      "</div>" +
      '<p style="margin:0;font-size:14px;font-weight:800;line-height:1.6;color:var(--ink-dark);">' +
        esc(bg.verdict_summary || "") +
      "</p>";

    var dayMainVal = act
      ? ((act.pnl >= 0 ? "+" : "-") + "HK$" + Math.abs(act.pnl).toFixed(1))
      : ((prodDay.pnl >= 0 ? "+" : "-") + "HK$" + Math.abs(prodDay.pnl || 0).toFixed(1));
    var dayMainCls = ((act ? act.pnl : (prodDay.pnl || 0)) >= 0) ? "pnl-win" : "pnl-loss";
    var daySubTxt = act
      ? ("實盤 $" + act.stake + " → $" + act.return + " ｜ v10.2 彈性僅投 $" + (prodDay.stake || 0) + " → 收 $" + (prodDay.return || 0) + " (" + ((prodDay.pnl || 0) >= 0 ? "+" : "") + (prodDay.pnl || 0) + ")")
      : ("v10.2 彈性投入 $" + (prodDay.stake || 0) + " → 收回 $" + (prodDay.return || 0));

    var prodRoiVal = Number(prodVar.total_roi_pct || 0);
    var avgDayStk = Math.round((prodVar.total_stake || 0) / Math.max(1, bg.oos_meetings || 1));
    kpiEl.innerHTML =
      '<div class="kpi-card cartoon-card card-mint">' +
        '<span class="kpi-title">🏁 ' + esc(rev.racedate) + ' 結算對照</span>' +
        '<strong class="kpi-value ' + dayMainCls + '">' + esc(dayMainVal) + "</strong>" +
        '<span class="kpi-sub">' + esc(daySubTxt) + "</span>" +
      "</div>" +
      '<div class="kpi-card cartoon-card card-gold">' +
        '<span class="kpi-title">🎯 當日模型命中準度</span>' +
        '<strong class="kpi-value">' + esc(diag.staked_top1_hits + " / " + diag.staked_races_count + " 出擊頭馬") + "</strong>" +
        '<span class="kpi-sub">全日首選 ' + esc(diag.all_races_top1_hits + "/" + rev.total_races) +
          " (" + esc(diag.all_races_top1_pct) + "%) · 三甲重疊 " + esc(diag.avg_top3_overlap) + " 匹/場</span>" +
      "</div>" +
      '<div class="kpi-card cartoon-card card-sky">' +
        '<span class="kpi-title">📊 兩季總回測 ROI (' + esc(bg.oos_meetings) + "期/" + esc(bg.oos_races) + "場)</span>" +
        '<strong class="kpi-value ' + (prodRoiVal >= 0 ? "pnl-win" : "pnl-loss") + '">' + (prodRoiVal >= 0 ? "+" : "") + esc(prodVar.total_roi_pct) + "%</strong>" +
        '<span class="kpi-sub">兩季淨利 ' + (prodVar.total_pnl >= 0 ? "+" : "-") + "HK$" + Math.abs(prodVar.total_pnl || 0).toFixed(1) +
          " · 日均實投 $" + avgDayStk + " (≤$500)</span>" +
      "</div>" +
      '<div class="kpi-card cartoon-card card-piggy">' +
        '<span class="kpi-title">🚀 2026/27 今季實證 (' + esc(s26.meetings || 0) + " 期)</span>" +
        '<strong class="kpi-value ' + ((s26.roi_pct || 0) >= 0 ? "pnl-win" : "pnl-loss") + '">' +
          ((s26.roi_pct || 0) >= 0 ? "+" : "") + esc(s26.roi_pct || 0) + "%</strong>" +
        '<span class="kpi-sub">今季淨盈虧 ' + ((s26.pnl || 0) >= 0 ? "+" : "-") + "HK$" + Math.abs(s26.pnl || 0).toFixed(1) +
          " · 贏錢賽日 " + esc(s26.win_day_pct || 0) + "%</span>" +
      "</div>";

    btBody.innerHTML = (bg.variants || []).map(function (vr, idx) {
      var s25v = (vr.seasons || {})["2025/26"] || {};
      var s26v = (vr.seasons || {})["2026/27"] || {};
      var rowCls = idx === 0 ? ' class="bt-row-prod"' : "";
      var totCls = vr.total_roi_pct >= 0 ? "ev-pos" : "ev-neg";
      var s25Cls = (s25v.roi_pct || 0) >= 0 ? "ev-pos" : "ev-neg";
      var s26Cls = (s26v.roi_pct || 0) >= 0 ? "ev-pos" : "ev-neg";
      var fmtRet = Number(vr.total_return || 0).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      var absPnl = Math.abs(Number(vr.total_pnl || 0)).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      var fmtPnl = (Number(vr.total_pnl || 0) >= 0 ? "+$" : "-$") + absPnl;
      return "<tr" + rowCls + ">" +
        "<td><strong>" + esc(vr.label) + "</strong></td>" +
        '<td class="num">$' + esc(Number(vr.total_stake || 0).toLocaleString("en-US")) + "</td>" +
        '<td class="num">$' + esc(fmtRet) + "</td>" +
        '<td class="num"><strong>' + esc(fmtPnl) + "</strong></td>" +
        '<td class="num"><span class="' + totCls + '">' + (vr.total_roi_pct >= 0 ? "+" : "") + esc(vr.total_roi_pct) + "%</span></td>" +
        '<td class="num"><span class="' + s25Cls + '">' + ((s25v.roi_pct || 0) >= 0 ? "+" : "") + esc(s25v.roi_pct || 0) + "%</span></td>" +
        '<td class="num"><span class="' + s26Cls + '">' + ((s26v.roi_pct || 0) >= 0 ? "+" : "") + esc(s26v.roi_pct || 0) + "%</span></td>" +
        '<td class="num">' + esc(vr.win_day_pct) + "%</td>" +
        '<td class="num">' + esc(vr.log_loss) + "</td>" +
      "</tr>";
    }).join("");

    rcBody.innerHTML = (rev.race_audits || []).map(function (ra) {
      var p1 = (ra.v10_top3 && ra.v10_top3[0]) || {};
      var isSt = Boolean(ra.is_staked_v10_2 != null ? ra.is_staked_v10_2 : ra.is_staked_v10_1);
      var stBadge = isSt ? '<span class="sig-chip sig-draw">★主力注場</span> ' : "";
      var p1Res = ra.top1_hit
        ? '<span class="sig-chip sig-draw">🥇 勝出</span>'
        : ('<span class="sig-chip">第 ' + esc(p1.actual_pos || "-") + " 名</span>");
      var top3Html = (ra.actual_top3 || []).map(function (a) {
        var pLbl = (a.pos === 1 && a.dead_heat) ? "平頭1st" : ("第" + a.pos);
        return pLbl + " <strong>#" + esc(a.no) + " " + esc(a.name) + "</strong> (" + esc(a.win_odds) + "倍 · 排#" + esc(a.v10_rank) + ")";
      }).join("<br>");
      return "<tr>" +
        "<td><strong>R" + esc(ra.race_no) + "</strong><br>" + stBadge + "</td>" +
        "<td>" + esc(ra.class_ch) + " · " + esc(ra.distance) + "m<br><span class=\"section-sub\">" +
          esc(ra.shape) + " · Edge " + esc(ra.edge_score) + "</span></td>" +
        "<td><strong>#" + esc(p1.no) + " " + esc(p1.name) + "</strong> (" + esc(p1.p_v10_pct) + "%)<br>" + p1Res + "</td>" +
        "<td>" + top3Html + "</td>" +
        '<td><span class="section-sub">連贏 ' + esc(ra.qin_div || "-") + "<br>位置Q " + esc(ra.qpl_div || "-") + "</span></td>" +
      "</tr>";
    }).join("");

    var gItems = (diag.gate_highlights || []).slice();
    if (prodDay.stake != null && v100Day.stake != null) {
      var diffDay = Number(((prodDay.pnl || 0) - (v100Day.pnl || 0)).toFixed(1));
      gItems.unshift(
        "同日版本對照 (" + rev.racedate + ")：v10.0 硬湊 $500 收回 $" + v100Day.return + " (" + v100Day.pnl + ") vs " +
        "v10.2 彈性上限僅投 $" + prodDay.stake + " → 收回 $" + prodDay.return + " (" + (prodDay.pnl >= 0 ? "+" : "") + prodDay.pnl + ")，單日改善 " + (diffDay >= 0 ? "+" : "") + "$" + diffDay + "！"
      );
    }
    gItems.push("自動排程已啟動：每逢賽馬日尾場完賽後，雲端及本地引擎會自動更新歷史賽果庫、結算官方派彩並重跑雙季滾動回測。");
    gtList.innerHTML = gItems.map(function (g) { return "<li>" + esc(g) + "</li>"; }).join("");
  }

  function applyAndRenderBundle(bundle) {
    if (!bundle || !bundle.meeting) return;
    if (bundle.settled_divs_by_race) {
      Object.keys(bundle.settled_divs_by_race).forEach(function (rk) {
        if (!STATE.divsByRace[rk] || !Object.keys(STATE.divsByRace[rk]).length) {
          STATE.divsByRace[rk] = bundle.settled_divs_by_race[rk];
        }
      });
    }
    if (!bundle.plan_fullday) {
      bundle.plan_fullday = buildStakesPlan500Js(bundle.meeting, false);
    }
    STATE.bundle = bundle;
    var allDone = (bundle.meeting.races || []).length > 0 && (bundle.meeting.races || []).every(function (r) { return Boolean(r.is_completed); });
    var wsNow = getLivePollingWindow(bundle.meeting);
    if ((wsNow.code === "ENDED" || allDone) && STATE.ticketFilter === "UPCOMING" && (!bundle.plan || !bundle.plan.stakes || !bundle.plan.stakes.length || bundle.plan.remaining_only)) {
      STATE.ticketFilter = "FULLDAY";
      Array.prototype.forEach.call(document.querySelectorAll("#ticketFilterPills .pill-btn"), function (b) {
        b.classList.toggle("active", b.getAttribute("data-rfilter") === "FULLDAY");
      });
    }
    renderTopKpisAndExotics();
    renderSpotlightAndRaceCards();
    renderRaceTab();
    renderReviewTab();
    initOrRefreshT10Checker(false);
  }

  function bindEvents() {
    Array.prototype.forEach.call(document.querySelectorAll(".tab-btn"), function (btn) {
      btn.addEventListener("click", function () {
        var target = btn.getAttribute("data-tab");
        Array.prototype.forEach.call(document.querySelectorAll(".tab-btn"), function (b) {
          b.classList.toggle("active", b === btn);
          b.setAttribute("aria-selected", b === btn ? "true" : "false");
        });
        Array.prototype.forEach.call(document.querySelectorAll(".tab-panel"), function (p) {
          p.classList.toggle("active", p.id === target);
        });
      });
    });

    document.getElementById("ticketFilterPills").addEventListener("click", function (e) {
      var btn = e.target.closest(".pill-btn");
      if (!btn) return;
      STATE.ticketFilter = btn.getAttribute("data-rfilter");
      Array.prototype.forEach.call(document.querySelectorAll("#ticketFilterPills .pill-btn"), function (b) {
        b.classList.toggle("active", b === btn);
      });
      renderTopKpisAndExotics();
      renderSpotlightAndRaceCards();
      renderRaceTab();
    });

    document.getElementById("raceSelector").addEventListener("click", function (e) {
      var btn = e.target.closest(".race-pill");
      if (!btn) return;
      STATE.selectedRaceNo = Number(btn.getAttribute("data-rno"));
      renderRaceTab();
    });

    document.getElementById("t10RaceSelect").addEventListener("change", populateT10Inputs);
    document.getElementById("t10ResetBtn").addEventListener("click", function () { initOrRefreshT10Checker(true); });
    document.getElementById("manualRefreshBtn").addEventListener("click", function () { refreshLiveEvery30s(); });
    document.getElementById("testCelebBtn").addEventListener("click", function () {
      launch3dCelebration("🎉 Gerri Win Money 3D 中獎煙花！", "每當出擊注單命中官方派彩，系統會自動放 3D 金幣馬蹄鐵慶祝並計入總盈虧！");
    });
    document.getElementById("celebCloseBtn").addEventListener("click", stop3dCelebration);

    if (document.addEventListener) {
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") {
          var m = STATE.bundle && STATE.bundle.meeting ? STATE.bundle.meeting : null;
          var ws = getLivePollingWindow(m);
          if (ws.active) refreshLiveEvery30s();
        }
      });
    }
  }

  bindEvents();

  if (window.GWM_LATEST_BUNDLE) {
    applyAndRenderBundle(window.GWM_LATEST_BUNDLE);
  }

  refreshLiveEvery30s();
  setInterval(tickClocksEverySecond, 1000);
})();
