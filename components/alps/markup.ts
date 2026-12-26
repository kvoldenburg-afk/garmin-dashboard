/** The page itself. home.js fills it in and brings it to life. */
export const MARKUP = `
<canvas id="world" aria-hidden="true"></canvas>
<div class="shade" aria-hidden="true"></div>

<header class="top">
  <div class="brand"><svg viewBox="8 20 106 104" width="34" height="34" aria-hidden="true"><g fill="currentColor"><path d="M12 72 L36 32 Q40 25 49 25 H91 Q111 25 111 45 Q111 65 91 65 H58 L43 81 H21 L43 56 H88 Q94 56 94 46 Q94 36 88 36 H51 Q47 36 44 41 L27 72 Z"/><path d="M55 70 H88 Q108 70 108 88 Q108 106 88 106 H61 L47 120 H25 L52 93 H85 Q92 93 92 87 Q92 81 85 81 H45 Z"/></g></svg><b>PULSE</b></div>
  <nav class="tabs" id="tabs" data-glass="pill" aria-label="Pages">
    <a href="/" aria-current="page"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>Today</a>
    <a href="/details#journal"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>Journal</a>
    <a href="/details#body"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-9M15 6h6v6"/></svg>Body</a>
    <a href="/details#fuel"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 1-3 0-6 2-9z"/></svg>Fuel</a>
    <button data-open="pages"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z"/></svg>All pages</button>
  </nav>
  <div class="clockbox"><button class="g clockb" id="b-clock" data-glass="pill" data-open="sky" aria-label="Time of day in the valley"><svg id="clock-ic" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"></svg><b id="clock-t"></b><span id="clock-s"></span></button><button class="g" id="now" data-glass="pill" hidden>Back to now</button></div>
  <div class="acts"><button class="g ic" data-glass="round" data-open="log" aria-label="Log a session"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button><button class="g" data-glass="pill" data-open="data" id="src">Sample data</button></div>
</header>

<main id="home">
  <div class="say">
    <p id="when"></p>
    <h1 id="title"></h1>
    <p id="sub"></p>
    <div class="days"><div class="g step" data-glass="pill" role="group" aria-label="Day on show"><button id="prev" aria-label="Previous day"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span id="day" aria-live="polite"></span><button id="next" aria-label="Next day"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div><button id="back" class="plain" hidden>Back to today</button></div>
  </div>
  <div class="bubbles">
    <button class="orb" id="b-ready" data-glass="round" data-open="ready"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="3.4"/><circle id="ring" cx="50" cy="50" r="46" fill="none" stroke="var(--tone)" stroke-width="3.4" stroke-linecap="round" transform="rotate(-90 50 50)"/></svg><b class="v">–</b><span class="s"></span></button>
    <button class="b " id="b-hrv" data-glass="pill" data-open="trend" data-k="hrv"><span class="l">HRV</span><span class="r"><b class="v">–</b><small>ms</small></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
    <button class="b " id="b-rhr" data-glass="pill" data-open="trend" data-k="rhr"><span class="l">Resting HR</span><span class="r"><b class="v">–</b><small>bpm</small></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
    <button class="b " id="b-sleep" data-glass="pill" data-open="trend" data-k="sleep"><span class="l">Sleep</span><span class="r"><b class="v">–</b></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
    <button class="b " id="b-form" data-glass="pill" data-open="form"><span class="l">Form</span><span class="r"><b class="v">–</b></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
    <button class="b " id="b-week" data-glass="pill" data-open="week"><span class="l">This week</span><span class="r"><b class="v">–</b><small>km</small></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
    <button class="b " id="b-race" data-glass="pill" data-open="race"><span class="l">10K today</span><span class="r"><b class="v">–</b></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
    <button class="b " id="b-year" data-glass="pill" data-open="year"><span class="l">This year</span><span class="r"><b class="v">–</b></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
    <button class="b wide" id="b-last" data-glass="pill"><span class="l">Last session</span><span class="r"><b class="v">–</b></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
    <button class="b food" id="b-fuel" data-glass="pill" data-open="fuel"><span class="l">Eat</span><span class="r"><b class="v">–</b></span><span class="s"></span><span class="m" aria-hidden="true"></span></button>
  </div>
</main>

<div id="shell" hidden>
<button id="close" aria-label="Close panel"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
<div id="scroll">
<section class="sheet" data-s="pages" aria-labelledby="pg-h" hidden>
  <h2 tabindex="-1" id="pg-h">All pages</h2>
  <ul class="pages"><li><a href="/details#journal"><b>Journal</b><span>Every session, with filters and a sortable table</span></a></li><li><a href="/details#body"><b>Body</b><span>Load, recovery and the year at a glance</span></a></li><li><a href="/details#fuel"><b>Fuel</b><span>Recipes and places to eat</span></a></li><li><a href="/details#load"><b>Training load</b><span>Fitness, fatigue, pace and heart rate zones</span></a></li><li><a href="/details#recovery"><b>Recovery</b><span>HRV, sleep, stress and Body Battery</span></a></li><li><a href="/details#readiness"><b>Readiness</b><span>What’s behind today’s score</span></a></li><li><a href="/details#year"><b>Year</b><span>This year against the others</span></a></li><li><a href="/details#records"><b>Records</b><span>Your bests and when you broke them</span></a></li><li><a href="/details#allrecords"><b>All records</b><span>The full record history</span></a></li><li><a href="/details#gear"><b>Shoes</b><span>Distance on each pair</span></a></li><li><a href="/details#today"><b>Classic Today</b><span>The earlier start page</span></a></li><li><a href="/details#settings"><b>Settings</b><span>Body profile, backups and Garmin sync</span></a></li></ul></section>

<section class="sheet" data-s="ready" aria-labelledby="ready-h" hidden><h2 tabindex="-1" id="ready-h"></h2><p id="ready-p"></p><ul class="parts" id="parts"></ul><p class="small">An estimate from form, HRV, sleep and resting heart rate. It is not Garmin’s own score.</p></section>

<section class="sheet" data-s="trend" aria-labelledby="trend-h" hidden><h2 tabindex="-1" id="trend-h"></h2><p id="trend-p"></p><div class="row" id="trend-pick" role="group" aria-label="Measure"></div><div class="chart" id="trend-chart"></div><div class="row" id="ranges" role="group" aria-label="Range"></div><p class="more"><a href="/details#recovery">All recovery charts</a></p></section>

<section class="sheet" data-s="form" aria-labelledby="form-h" hidden><h2 tabindex="-1" id="form-h"></h2><p>Fitness is your last 42 days, fatigue your last 7. Form is the gap between them.</p><div class="chart" id="form-chart"></div>
  <h3>Plan your next 7 days</h3><p>Drag a day up or down. The strip above it shows the session Pulse would suggest that morning.</p><div class="plan">
      <div>
        <div class="pl" id="plan"></div>
        <div class="row presets" role="group" aria-label="Plan presets">
          <button class="chip" data-plan="repeat">Repeat last week</button>
          <button class="chip" data-plan="up">Add 10%</button>
          <button class="chip" data-plan="taper">Taper</button>
          <button class="chip" data-plan="rest">Rest all week</button>
        </div>
        <p class="key"><span><i style="background:#70D4B5"></i>Quality session</span><span><i style="background:#79C4E8"></i>Steady aerobic</span><span><i style="background:#F1B95F"></i>Easy and short</span><span><i style="background:#D98983"></i>Rest or recovery</span></p>
      </div>
      <div class="outcome" id="outcome" aria-live="polite">
        <p id="out-when"></p>
        <strong id="out-call"></strong>
        <dl><div><dt>Form</dt><dd id="out-form"></dd></div><div><dt>Fitness</dt><dd id="out-fit"></dd></div><div><dt>Week load</dt><dd id="out-load"></dd></div></dl>
        <p class="small" id="out-like"></p>
      </div>
    </div>
<p class="more"><a href="/details#load">Full training load</a></p></section>

<section class="sheet" data-s="week" aria-labelledby="week-h" hidden><h2 tabindex="-1" id="week-h">Weekly volume</h2><div class="row" id="week-metric" role="group" aria-label="Metric"></div><div class="weeks" id="weeks"></div><div class="legend" id="week-legend"></div>
  <h3 id="zone-h"></h3><div class="zones" id="zones"></div><p class="small">Each session counts towards the zone of its average heart rate.</p><h3 id="clock-h"></h3><div class="clock" id="clock"></div><p class="more"><a href="/details#load">Pace, zones and sport mix</a></p></section>

<section class="sheet" data-s="race" aria-labelledby="race-h" hidden><h2 tabindex="-1" id="race-h">If you raced now</h2><div class="row" id="race-pick" role="group" aria-label="Race distance"></div><div class="big" id="race-time"></div><p id="race-from"></p><div class="track" id="track"></div></section>

<section class="sheet" data-s="year" aria-labelledby="year-h" hidden><h2 tabindex="-1" id="year-h"></h2><p id="year-sub"></p><div class="ychart" id="ychart"></div><p class="more"><a href="/details#year">Compare all years</a></p></section>

<section class="sheet" data-s="journal" aria-labelledby="list-h" hidden><h2 tabindex="-1" id="list-h">Every session</h2><div class="row" id="sports" role="group" aria-label="Sport"></div><div class="cal" id="cal"></div><p class="small" id="cal-say"></p>
  <h3>Your records</h3><div class="records" id="records"></div>
  <div class="tools"><label for="q">Search<input id="q" type="search" autocomplete="off" placeholder="Long run"></label><label for="sort">Order<select id="sort"><option value="new">Newest first</option><option value="far">Longest distance</option><option value="hard">Highest load</option></select></label></div><ul class="list" id="list"></ul><button class="btn line" id="more">Show 30 more</button><p class="more"><a href="/details#journal">Sortable table</a><a href="/details#allrecords">All records</a><a href="/details#gear">Shoes</a></p></section>

<section class="sheet" data-s="fuel" aria-labelledby="fuel-h" hidden><p id="f-when"></p><h2 tabindex="-1" id="fuel-h"></h2><div class="plate" id="plate"><div class="dish" id="dish"></div></div><p id="f-sub"></p><div class="dishes" id="dishes"></div>
  <h3>What you need</h3><ul class="need" id="need"></ul><h3>How to make it</h3><ol class="steps" id="steps"></ol>
  <div class="timer"><b id="t-left" role="timer">20:00</b><div class="tbar"><i id="t-bar"></i></div><button class="btn" id="t-go">Start timer</button><button class="btn line" id="t-reset">Reset timer</button></div>
  <h3>Eating out</h3><div class="row" id="cities" role="group" aria-label="City"></div><ul class="spots" id="spots"></ul></section>

<section class="sheet" data-s="sky" aria-labelledby="sky-h" hidden><h2 tabindex="-1" id="sky-h"></h2><p>The valley keeps your clock. Move the sun to see another hour.</p><div class="arc" id="arc"></div><input id="hour" type="range" min="0" max="1439" aria-label="Time of day">
  <div class="row"><button class="chip" data-sky="now">Now</button><button class="chip" data-sky="rise">Morning</button><button class="chip" data-sky="noon">Noon</button><button class="chip" data-sky="set">Evening</button><button class="chip" data-sky="dusk">Dusk</button><button class="chip" data-sky="night">Night</button></div><dl class="facts" id="sky-d"></dl>
  <p class="small">Lauterbrunnen, Switzerland, looking south. Heights are raised by 14% and the sun’s path is narrowed to keep it in view. Terrain: Copernicus DEM GLO-30, © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under Copernicus by the European Union and ESA; all rights reserved. Colour: contains modified Copernicus Sentinel data 2022.</p></section>

<section class="sheet" data-s="act" aria-labelledby="da-h" hidden>
  <h2 tabindex="-1" id="da-h"></h2><p id="da-d"></p><p id="da-r" class="won"></p><p class="small" id="da-hr"></p><div class="stats" id="da-s"></div><div class="hrbar" id="da-z"></div>
  <div class="row"><button class="btn" id="da-go">Go to this day</button><button class="btn line" id="da-del" hidden>Delete session</button></div><p class="more"><a href="/details#journal">Edit a session or set its shoes in the full journal</a></p></section>
<section class="sheet" data-s="log" aria-labelledby="dl-h" hidden>
  <h2 tabindex="-1" id="dl-h">Log a gym session</h2>
  <p>Pick what you trained. It counts towards your load that day.</p>
  <div class="row" id="muscles" role="group" aria-label="Muscle groups"></div>
  <div class="tools"><label for="l-day">Day<input id="l-day" type="date"></label><label for="l-start">Start<input id="l-start" type="time" value="18:00"></label><label for="l-min">Minutes<input id="l-min" type="number" min="5" max="300" step="5" value="60" inputmode="numeric"></label></div>
  <p class="err" id="l-err" role="alert"></p>
  <div class="row"><button class="btn" id="l-save">Save session</button></div>
  <p class="small">Heart rate, calories and load are filled in from your Garmin at the next sync.</p></section>
<section class="sheet" data-s="data" aria-labelledby="dd-h" hidden>
  <h2 tabindex="-1" id="dd-h">Your data</h2>
  <p id="dd-src"></p>
  <form id="sync" hidden><h3>Garmin</h3><div class="tools"><label for="sync-pw">Sync password<input id="sync-pw" type="password" autocomplete="current-password"></label><button class="btn" id="sync-go">Sync now</button></div><p class="err" id="sync-err" role="alert"></p><p class="small">After the first sync, new data loads by itself when you open Pulse on this device.</p></form>
  <p class="small" id="sync-off" hidden>Garmin sync isn’t set up on this site yet. You can import a file instead.</p>
  <label class="drop" id="drop" for="file"><b>Import a file</b><span>A Garmin Connect export (.csv) adds sessions. A Pulse backup (.json) replaces everything. Both stay in this browser.</span><input id="file" type="file" accept=".json,.csv,application/json,text/csv"></label>
  <p class="err" id="dd-err" role="alert"></p>
  <div class="tools"><label for="u">Units<select id="u"><option value="km">Kilometres</option><option value="mi">Miles</option></select></label><label for="goal">Yearly goal in km<input id="goal" type="number" min="100" max="50000" step="100" inputmode="numeric"></label></div>
  <p class="more"><a href="/details#settings">Body profile, backups and other settings</a></p></section>
</div>
</div>

<div class="toast" id="toast" role="status"></div>
`;
