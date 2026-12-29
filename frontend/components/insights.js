import { fetchApi, refreshIcons } from '../app.js';
import { openPlayerProfileModal } from './playermodal.js';

let cachedVenues = null;
let cachedPhases = null;
let cachedMatchups = null;

export async function renderInsights(container) {
  container.innerHTML = `
    <div class="tab-buttons" style="margin-bottom: 24px;">
      <button class="tab-btn active" id="ins-tab-venues">
        <i data-lucide="map-pin" style="width: 15px; height: 15px; vertical-align: -2px; margin-right: 6px;"></i>
        Venue &amp; Toss Intelligence
      </button>
      <button class="tab-btn" id="ins-tab-phases">
        <i data-lucide="flame" style="width: 15px; height: 15px; vertical-align: -2px; margin-right: 6px;"></i>
        T20 Phase Mastery
      </button>
      <button class="tab-btn" id="ins-tab-matchups">
        <i data-lucide="crosshair" style="width: 15px; height: 15px; vertical-align: -2px; margin-right: 6px;"></i>
        Batter vs Bowler Duel
      </button>
    </div>

    <div id="insights-panel-root"></div>
  `;

  refreshIcons();

  const tabVenues = document.getElementById('ins-tab-venues');
  const tabPhases = document.getElementById('ins-tab-phases');
  const tabMatchups = document.getElementById('ins-tab-matchups');
  const panelRoot = document.getElementById('insights-panel-root');

  const setActive = (activeBtn) => {
    [tabVenues, tabPhases, tabMatchups].forEach(b => b.classList.remove('active'));
    activeBtn.classList.add('active');
  };

  tabVenues.addEventListener('click', async () => {
    setActive(tabVenues);
    await renderVenuesTab(panelRoot);
  });

  tabPhases.addEventListener('click', async () => {
    setActive(tabPhases);
    await renderPhasesTab(panelRoot);
  });

  tabMatchups.addEventListener('click', async () => {
    setActive(tabMatchups);
    await renderMatchupsTab(panelRoot);
  });

  await renderVenuesTab(panelRoot);
}

/* ============================================================================
   TAB 1: VENUE & TOSS INTELLIGENCE
   ============================================================================ */
async function renderVenuesTab(root) {
  if (!cachedVenues) {
    cachedVenues = await fetchApi('/api/stats/venues');
  }
  const { summary, venues } = cachedVenues;

  root.innerHTML = `
    <div class="animate-fade-in">
      <!-- Global Toss & Venue KPI Ribbon -->
      <div class="grid-container grid-cols-4" style="margin-bottom: 24px;">
        <div class="glassmorphic stat-card">
          <div class="stat-info">
            <span>IPL Stadiums Analyzed</span>
            <h3>${summary.total_venues}</h3>
          </div>
          <div class="stat-icon"><i data-lucide="map-pin"></i></div>
        </div>

        <div class="glassmorphic stat-card accent-blue">
          <div class="stat-info">
            <span>Chasing Win Rate</span>
            <h3>${summary.chase_win_pct}%</h3>
          </div>
          <div class="stat-icon"><i data-lucide="trending-up"></i></div>
        </div>

        <div class="glassmorphic stat-card accent-purple">
          <div class="stat-info">
            <span>Captains Electing to Field</span>
            <h3>${summary.field_first_pct}%</h3>
          </div>
          <div class="stat-icon"><i data-lucide="compass"></i></div>
        </div>

        <div class="glassmorphic stat-card">
          <div class="stat-info">
            <span>Toss Winner Match Win %</span>
            <h3>${summary.toss_win_pct}%</h3>
          </div>
          <div class="stat-icon" style="color: var(--ipl-gold);"><i data-lucide="coins"></i></div>
        </div>
      </div>

      <!-- Stadium Spotlight Selector -->
      <div class="glassmorphic" style="margin-bottom: 24px; padding: 20px 24px;">
        <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px;">
          <div>
            <h3 style="font-family: var(--font-display); font-size: 18px; color: #fff;">Stadium Factor &amp; Pitch Profile</h3>
            <span style="font-size: 12px; color: var(--txt-body);">Inspect batting-first vs chasing bias, average par totals, and ground legends.</span>
          </div>
          <select id="venue-spotlight-select" class="custom-select" style="min-width: 280px;">
            ${venues.map((v, i) => `<option value="${i}">${v.venue} (${v.matches} matches)</option>`).join('')}
          </select>
        </div>
        <div id="venue-spotlight-card"></div>
      </div>

      <!-- Top 10 Venues Scoring Chart + Full Stadium Table -->
      <div class="grid-container grid-cols-2" style="margin-bottom: 24px; align-items: start;">
        <div class="glassmorphic chart-card">
          <div class="chart-header">
            <h3>1st vs 2nd Innings Par Score (Top 10 Venues)</h3>
            <span style="font-size: 11px; color: var(--txt-body);">Average innings totals</span>
          </div>
          <div id="venue-scores-chart"></div>
        </div>

        <div class="glassmorphic">
          <div class="chart-header">
            <h3>All IPL Venues Matrix</h3>
            <span class="badge badge-gold">${venues.length} Grounds</span>
          </div>
          <div class="table-container" style="max-height: 360px; overflow-y: auto;">
            <table class="custom-table" style="font-size: 12px;">
              <thead>
                <tr>
                  <th>Stadium</th>
                  <th class="text-right">Mat</th>
                  <th class="text-right">Avg 1st</th>
                  <th class="text-right">Chase %</th>
                  <th class="text-right">6s/Mat</th>
                  <th>Profile</th>
                </tr>
              </thead>
              <tbody>
                ${venues.map((v, idx) => `
                  <tr class="venue-row-click" data-idx="${idx}" style="cursor: pointer;">
                    <td style="font-weight: 600; color: #fff;">${v.venue.split(',')[0]}</td>
                    <td class="text-right">${v.matches}</td>
                    <td class="text-right" style="color: var(--ipl-gold); font-weight: 700;">${v.avg_1st_innings}</td>
                    <td class="text-right" style="color: ${v.chase_pct >= 55 ? 'var(--neon-green)' : 'var(--txt-body)'}; font-weight: 600;">${v.chase_pct}%</td>
                    <td class="text-right">${v.sixes_per_match}</td>
                    <td>
                      <span class="badge ${v.pitch_profile === 'Chasing Fortress' ? 'badge-purple' : 'badge-gold'}" style="font-size: 10px;">
                        ${v.pitch_profile}
                      </span>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;

  const selectEl = document.getElementById('venue-spotlight-select');
  const renderSpotlight = (idx) => {
    const v = venues[idx];
    if (!v) return;
    const spotEl = document.getElementById('venue-spotlight-card');
    spotEl.innerHTML = `
      <div class="grid-container grid-cols-4" style="gap: 14px; margin-bottom: 18px;">
        <div style="background: rgba(255,255,255,0.025); border: 1px solid var(--border-color); border-radius: 10px; padding: 14px;">
          <div style="font-size: 11px; color: var(--txt-body); text-transform: uppercase;">Avg 1st / 2nd Inn</div>
          <div style="font-size: 20px; font-weight: 700; color: var(--ipl-gold); margin-top: 4px;">${v.avg_1st_innings} / ${v.avg_2nd_innings}</div>
          <div style="font-size: 11px; color: var(--txt-body); margin-top: 2px;">Highest Total: <strong style="color:#fff;">${v.highest_total}</strong></div>
        </div>
        <div style="background: rgba(255,255,255,0.025); border: 1px solid var(--border-color); border-radius: 10px; padding: 14px;">
          <div style="font-size: 11px; color: var(--txt-body); text-transform: uppercase;">Pitch Bias</div>
          <div style="font-size: 18px; font-weight: 700; color: var(--ipl-blue); margin-top: 4px;">${v.pitch_profile}</div>
          <div style="font-size: 11px; color: var(--txt-body); margin-top: 2px;">Bat 1st: ${v.bat_first_pct}% • Chase: ${v.chase_pct}%</div>
        </div>
        <div style="background: rgba(255,255,255,0.025); border: 1px solid var(--border-color); border-radius: 10px; padding: 14px;">
          <div style="font-size: 11px; color: var(--txt-body); text-transform: uppercase;">Venue Top Scorer</div>
          <div class="insight-player-link" data-player="${v.top_batter.name}" style="font-size: 16px; font-weight: 700; color: #fff; margin-top: 4px; cursor: pointer; text-decoration: underline dotted var(--ipl-gold);">${v.top_batter.name}</div>
          <div style="font-size: 11px; color: var(--ipl-gold); margin-top: 2px;">${v.top_batter.runs} runs at this venue</div>
        </div>
        <div style="background: rgba(255,255,255,0.025); border: 1px solid var(--border-color); border-radius: 10px; padding: 14px;">
          <div style="font-size: 11px; color: var(--txt-body); text-transform: uppercase;">Venue Top Bowler</div>
          <div class="insight-player-link" data-player="${v.top_bowler.name}" style="font-size: 16px; font-weight: 700; color: #fff; margin-top: 4px; cursor: pointer; text-decoration: underline dotted var(--ipl-purple);">${v.top_bowler.name}</div>
          <div style="font-size: 11px; color: var(--ipl-purple); margin-top: 2px;">${v.top_bowler.wickets} wickets at this venue</div>
        </div>
      </div>

      <!-- Bat First vs Chase Progress Bar -->
      <div style="margin-top: 8px;">
        <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 6px;">
          <span style="color: var(--ipl-gold); font-weight: 600;">Defending / Bat First (${v.bat_first_wins} wins • ${v.bat_first_pct}%)</span>
          <span style="color: var(--ipl-blue); font-weight: 600;">Chasing (${v.chase_wins} wins • ${v.chase_pct}%)</span>
        </div>
        <div style="height: 10px; border-radius: 999px; overflow: hidden; display: flex; background: rgba(255,255,255,0.06);">
          <div style="width: ${v.bat_first_pct}%; background: linear-gradient(90deg, #f6c042, #ff9f1c);"></div>
          <div style="width: ${v.chase_pct}%; background: linear-gradient(90deg, #00b4d8, #9d4edd);"></div>
        </div>
      </div>
    `;

    spotEl.querySelectorAll('.insight-player-link').forEach(el => {
      el.addEventListener('click', () => {
        const name = el.getAttribute('data-player');
        if (name && name !== 'N/A') openPlayerProfileModal(name);
      });
    });
  };

  selectEl.addEventListener('change', (e) => renderSpotlight(Number(e.target.value)));
  root.querySelectorAll('.venue-row-click').forEach(row => {
    row.addEventListener('click', () => {
      const idx = Number(row.getAttribute('data-idx'));
      selectEl.value = idx;
      renderSpotlight(idx);
    });
  });

  renderSpotlight(0);
  refreshIcons();

  // Render Top 10 Venues Chart
  const top10 = venues.slice(0, 10);
  const chart = new ApexCharts(document.querySelector('#venue-scores-chart'), {
    chart: { type: 'bar', height: 340, toolbar: { show: false }, background: 'transparent', foreColor: '#8a9ba8' },
    colors: ['#f6c042', '#00b4d8'],
    plotOptions: { bar: { borderRadius: 4, columnWidth: '62%' } },
    dataLabels: { enabled: false },
    series: [
      { name: 'Avg 1st Innings', data: top10.map(v => v.avg_1st_innings) },
      { name: 'Avg 2nd Innings', data: top10.map(v => v.avg_2nd_innings) },
    ],
    xaxis: {
      categories: top10.map(v => v.venue.split(',')[0].slice(0, 18)),
      labels: { rotate: -25, style: { fontSize: '10px' } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    grid: { borderColor: 'rgba(255,255,255,0.05)', strokeDashArray: 4 },
    tooltip: { theme: 'dark' },
    legend: { position: 'top' },
  });
  chart.render();
}

/* ============================================================================
   TAB 2: T20 PHASE MASTERY (POWERPLAY / MIDDLE / DEATH)
   ============================================================================ */
async function renderPhasesTab(root) {
  if (!cachedPhases) {
    cachedPhases = await fetchApi('/api/stats/phases');
  }
  const { phase_summary, over_by_over, powerplay_batters, middle_batters, death_batters, powerplay_bowlers, death_bowlers } = cachedPhases;

  root.innerHTML = `
    <div class="animate-fade-in">
      <!-- 3 Phase Summary Cards -->
      <div class="grid-container grid-cols-3" style="margin-bottom: 24px;">
        ${phase_summary.map((p, idx) => {
          const accent = idx === 0 ? 'var(--ipl-blue)' : (idx === 1 ? 'var(--ipl-purple)' : 'var(--ipl-gold)');
          return `
            <div class="glassmorphic" style="padding: 20px 22px; border-top: 3px solid ${accent};">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                <h4 style="font-family: var(--font-display); font-size: 16px; color: #fff;">${p.phase}</h4>
                <span style="font-size: 20px; font-weight: 800; color: ${accent};">${p.run_rate} <span style="font-size: 11px; font-weight: 500; color: var(--txt-body);">RPO</span></span>
              </div>
              <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; text-align: center;">
                <div style="background: rgba(255,255,255,0.025); padding: 8px; border-radius: 8px;">
                  <div style="font-size: 10px; color: var(--txt-body);">Boundary %</div>
                  <div style="font-size: 14px; font-weight: 700; color: #fff; margin-top: 2px;">${p.boundary_pct}%</div>
                </div>
                <div style="background: rgba(255,255,255,0.025); padding: 8px; border-radius: 8px;">
                  <div style="font-size: 10px; color: var(--txt-body);">Dot Ball %</div>
                  <div style="font-size: 14px; font-weight: 700; color: #fff; margin-top: 2px;">${p.dot_pct}%</div>
                </div>
                <div style="background: rgba(255,255,255,0.025); padding: 8px; border-radius: 8px;">
                  <div style="font-size: 10px; color: var(--txt-body);">Balls/Wkt</div>
                  <div style="font-size: 14px; font-weight: 700; color: #fff; margin-top: 2px;">${p.balls_per_wicket}</div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Over-by-Over Run Rate & Wickets Curve -->
      <div class="glassmorphic chart-card" style="margin-bottom: 24px;">
        <div class="chart-header">
          <h3>Over-by-Over Scoring Tempo &amp; Wicket Clustering (Overs 1–20)</h3>
          <span style="font-size: 11px; color: var(--txt-body);">All-time IPL innings average per over</span>
        </div>
        <div id="over-by-over-chart"></div>
      </div>

      <!-- Phase Specialists Explorer -->
      <div class="glassmorphic">
        <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 18px;">
          <div>
            <h3 style="font-family: var(--font-display); font-size: 18px; color: #fff;">Phase Specialist Leaderboards</h3>
            <span style="font-size: 12px; color: var(--txt-body);">Role archetypes ranked by strike rate (batters) or economy (bowlers). Click any player for full profile.</span>
          </div>
          <select id="phase-role-select" class="custom-select">
            <option value="death_batters">Death Overs Finishers (Overs 16–20)</option>
            <option value="powerplay_batters">Powerplay Enforcers (Overs 1–6)</option>
            <option value="middle_batters">Middle-Over Dominators (Overs 7–15)</option>
            <option value="death_bowlers">Death-Over Bowling Specialists (Overs 16–20)</option>
            <option value="powerplay_bowlers">New-Ball Powerplay Strikers (Overs 1–6)</option>
          </select>
        </div>
        <div id="phase-leaderboard-table"></div>
      </div>
    </div>
  `;

  const roleMap = { powerplay_batters, middle_batters, death_batters, powerplay_bowlers, death_bowlers };
  const roleSelect = document.getElementById('phase-role-select');

  const renderRoleTable = (key) => {
    const list = roleMap[key] || [];
    const isBowler = key.includes('bowlers');
    const holder = document.getElementById('phase-leaderboard-table');

    if (isBowler) {
      holder.innerHTML = `
        <div class="table-container" style="max-height: 420px; overflow-y: auto;">
          <table class="custom-table" style="font-size: 13px;">
            <thead>
              <tr>
                <th style="width: 48px;">#</th>
                <th>Bowler</th>
                <th>Archetype</th>
                <th class="text-right">Overs</th>
                <th class="text-right">Wickets</th>
                <th class="text-right">Economy</th>
                <th class="text-right">Dot %</th>
                <th class="text-right">Bowl SR</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((p, i) => `
                <tr class="phase-player-row" data-player="${p.name}" style="cursor: pointer;">
                  <td style="font-weight: 700; color: ${i < 3 ? 'var(--ipl-purple)' : 'var(--txt-body)'};">${i + 1}</td>
                  <td style="font-weight: 600; color: #fff;">${p.name}</td>
                  <td><span class="badge badge-purple" style="font-size: 10px;">${p.archetype}</span></td>
                  <td class="text-right">${p.overs}</td>
                  <td class="text-right" style="color: var(--ipl-purple); font-weight: 700;">${p.wickets}</td>
                  <td class="text-right" style="color: var(--neon-green); font-weight: 700;">${p.economy}</td>
                  <td class="text-right">${p.dot_pct}%</td>
                  <td class="text-right">${p.strike_rate || '-'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      holder.innerHTML = `
        <div class="table-container" style="max-height: 420px; overflow-y: auto;">
          <table class="custom-table" style="font-size: 13px;">
            <thead>
              <tr>
                <th style="width: 48px;">#</th>
                <th>Batter</th>
                <th>Archetype</th>
                <th class="text-right">Inns</th>
                <th class="text-right">Runs</th>
                <th class="text-right">Strike Rate</th>
                <th class="text-right">Boundary %</th>
                <th class="text-right">6s</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((p, i) => `
                <tr class="phase-player-row" data-player="${p.name}" style="cursor: pointer;">
                  <td style="font-weight: 700; color: ${i < 3 ? 'var(--ipl-gold)' : 'var(--txt-body)'};">${i + 1}</td>
                  <td style="font-weight: 600; color: #fff;">${p.name}</td>
                  <td><span class="badge badge-gold" style="font-size: 10px;">${p.archetype}</span></td>
                  <td class="text-right">${p.innings}</td>
                  <td class="text-right" style="font-weight: 700; color: #fff;">${p.runs}</td>
                  <td class="text-right" style="color: var(--ipl-gold); font-weight: 700;">${p.strike_rate}</td>
                  <td class="text-right" style="color: var(--ipl-blue);">${p.boundary_pct}%</td>
                  <td class="text-right">${p.sixes}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    holder.querySelectorAll('.phase-player-row').forEach(tr => {
      tr.addEventListener('click', () => openPlayerProfileModal(tr.getAttribute('data-player')));
    });
  };

  roleSelect.addEventListener('change', (e) => renderRoleTable(e.target.value));
  renderRoleTable('death_batters');
  refreshIcons();

  // Over-by-over dual chart
  const chart = new ApexCharts(document.querySelector('#over-by-over-chart'), {
    chart: { type: 'line', height: 320, toolbar: { show: false }, background: 'transparent', foreColor: '#8a9ba8' },
    colors: ['#f6c042', '#ff3860'],
    stroke: { width: [3, 2], curve: 'smooth' },
    series: [
      { name: 'Avg Run Rate (RPO)', type: 'area', data: over_by_over.map(o => o.run_rate) },
      { name: 'Avg Wickets / Over', type: 'line', data: over_by_over.map(o => o.wickets_per_over) },
    ],
    fill: {
      type: ['gradient', 'solid'],
      gradient: { shadeIntensity: 1, opacityFrom: 0.35, opacityTo: 0.03, stops: [0, 95, 100] },
    },
    xaxis: {
      categories: over_by_over.map(o => `Ov ${o.over}`),
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: [
      { title: { text: 'Run Rate (RPO)' }, min: 5 },
      { opposite: true, title: { text: 'Wickets / Over' }, min: 0 },
    ],
    grid: { borderColor: 'rgba(255,255,255,0.05)', strokeDashArray: 4 },
    tooltip: { theme: 'dark' },
    legend: { position: 'top' },
  });
  chart.render();
}

/* ============================================================================
   TAB 3: BATTER VS BOWLER MICRO-MATCHUP DUEL
   ============================================================================ */
async function renderMatchupsTab(root) {
  if (!cachedMatchups) {
    cachedMatchups = await fetchApi('/api/stats/matchups');
  }
  const { batters, bowlers, iconic_rivalries, matchups } = cachedMatchups;

  // Build quick lookup map
  const lookup = new Map();
  matchups.forEach(m => lookup.set(`${m.batter}|||${m.bowler}`, m));

  const defaultRivalry = iconic_rivalries[0] || matchups[0];

  root.innerHTML = `
    <div class="animate-fade-in">
      <!-- Duel Selector -->
      <div class="glassmorphic" style="padding: 22px 24px; margin-bottom: 24px;">
        <div style="margin-bottom: 16px;">
          <h3 style="font-family: var(--font-display); font-size: 18px; color: #fff;">Player-vs-Player Micro-Matchup Explorer</h3>
          <span style="font-size: 12px; color: var(--txt-body);">Compare any top IPL batter against any top bowler across every ball faced since 2008.</span>
        </div>

        <div style="display: grid; grid-template-columns: 1fr auto 1fr; gap: 16px; align-items: center;">
          <div>
            <label style="display: block; font-size: 11px; color: var(--ipl-gold); text-transform: uppercase; margin-bottom: 6px; font-weight: 600;">Select Batter</label>
            <select id="duel-batter-select" class="custom-select" style="width: 100%;">
              ${batters.map(b => `<option value="${b}" ${defaultRivalry && b === defaultRivalry.batter ? 'selected' : ''}>${b}</option>`).join('')}
            </select>
          </div>
          <div style="font-family: var(--font-display); font-weight: 800; color: var(--ipl-purple); font-size: 18px; padding-top: 18px;">VS</div>
          <div>
            <label style="display: block; font-size: 11px; color: var(--ipl-purple); text-transform: uppercase; margin-bottom: 6px; font-weight: 600;">Select Bowler</label>
            <select id="duel-bowler-select" class="custom-select" style="width: 100%;">
              ${bowlers.map(b => `<option value="${b}" ${defaultRivalry && b === defaultRivalry.bowler ? 'selected' : ''}>${b}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      <!-- Duel Result Card -->
      <div id="duel-result-card" style="margin-bottom: 24px;"></div>

      <!-- Iconic IPL Rivalries Grid -->
      <div class="glassmorphic">
        <div class="chart-header">
          <h3>Iconic IPL Batter vs Bowler Rivalries</h3>
          <span class="badge badge-purple">Click any battle to inspect</span>
        </div>
        <div class="grid-container grid-cols-3" style="gap: 14px;">
          ${iconic_rivalries.map(r => `
            <div class="rivalry-quick-card" data-batter="${r.batter}" data-bowler="${r.bowler}" style="background: rgba(255,255,255,0.025); border: 1px solid var(--border-color); border-radius: 10px; padding: 14px; cursor: pointer; transition: 0.2s;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <span style="font-weight: 700; color: var(--ipl-gold); font-size: 13px;">${r.batter}</span>
                <span style="font-size: 10px; color: var(--txt-body);">vs</span>
                <span style="font-weight: 700; color: var(--ipl-purple); font-size: 13px;">${r.bowler}</span>
              </div>
              <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--txt-body);">
                <span><strong style="color:#fff;">${r.runs}</strong> runs (${r.balls}b)</span>
                <span>SR <strong style="color: var(--ipl-blue);">${r.strike_rate}</strong></span>
                <span>Outs <strong style="color: var(--neon-red);">${r.dismissals}</strong></span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  const batterSel = document.getElementById('duel-batter-select');
  const bowlerSel = document.getElementById('duel-bowler-select');
  const resultEl = document.getElementById('duel-result-card');

  const renderDuel = () => {
    const bat = batterSel.value;
    const bowl = bowlerSel.value;
    const rec = lookup.get(`${bat}|||${bowl}`);

    if (!rec) {
      resultEl.innerHTML = `
        <div class="glassmorphic" style="text-align: center; padding: 40px 20px; border-style: dashed;">
          <i data-lucide="shield-alert" style="width: 44px; height: 44px; color: var(--ipl-gold); margin-bottom: 12px;"></i>
          <h4 style="color: #fff; font-family: var(--font-display);">Insufficient Head-to-Head Sample</h4>
          <p style="color: var(--txt-body); font-size: 13px; margin-top: 6px;">
            <strong>${bat}</strong> and <strong>${bowl}</strong> have faced fewer than 10 deliveries against each other in the IPL. Try one of the iconic rivalries below!
          </p>
        </div>
      `;
      refreshIcons();
      return;
    }

    // Dominance Verdict
    let verdict = 'Evenly Contested Battle';
    let verdictColor = 'var(--ipl-blue)';
    if (rec.dismissals >= 4 && rec.strike_rate < 125) {
      verdict = `${bowl} Dominates (${rec.dismissals} Dismissals)`;
      verdictColor = 'var(--ipl-purple)';
    } else if (rec.strike_rate >= 145 && rec.dismissals <= 2) {
      verdict = `${bat} Dominates (SR ${rec.strike_rate})`;
      verdictColor = 'var(--ipl-gold)';
    } else if (rec.dismissals >= 3 && (rec.average !== null && rec.average < 22)) {
      verdict = `Edge to ${bowl} (Avg ${rec.average})`;
      verdictColor = 'var(--ipl-purple)';
    } else if (rec.strike_rate >= 135) {
      verdict = `Edge to ${bat} (SR ${rec.strike_rate})`;
      verdictColor = 'var(--ipl-gold)';
    }

    resultEl.innerHTML = `
      <div class="glassmorphic" style="padding: 24px; border-left: 4px solid ${verdictColor};">
        <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 20px;">
          <div>
            <div style="font-size: 12px; color: var(--txt-body); text-transform: uppercase;">Head-to-Head Micro-Matchup (${rec.innings} Innings)</div>
            <h3 style="font-family: var(--font-display); font-size: 22px; color: #fff; margin-top: 4px;">
              <span class="duel-open-player" data-player="${bat}" style="color: var(--ipl-gold); cursor: pointer; text-decoration: underline dotted;">${bat}</span>
              <span style="color: var(--txt-body); font-size: 15px; margin: 0 8px;">vs</span>
              <span class="duel-open-player" data-player="${bowl}" style="color: var(--ipl-purple); cursor: pointer; text-decoration: underline dotted;">${bowl}</span>
            </h3>
          </div>
          <span class="badge" style="background: rgba(255,255,255,0.06); color: ${verdictColor}; border: 1px solid ${verdictColor}; padding: 8px 14px; font-size: 12px;">
            ${verdict}
          </span>
        </div>

        <div class="grid-container grid-cols-4" style="gap: 14px;">
          <div style="background: rgba(255,255,255,0.025); padding: 14px; border-radius: 10px; text-align: center; border: 1px solid var(--border-color);">
            <div style="font-size: 11px; color: var(--txt-body); text-transform: uppercase;">Runs / Balls</div>
            <div style="font-size: 22px; font-weight: 800; color: var(--ipl-gold); margin-top: 4px;">${rec.runs} <span style="font-size: 13px; color: var(--txt-body);">(${rec.balls}b)</span></div>
          </div>
          <div style="background: rgba(255,255,255,0.025); padding: 14px; border-radius: 10px; text-align: center; border: 1px solid var(--border-color);">
            <div style="font-size: 11px; color: var(--txt-body); text-transform: uppercase;">Strike Rate</div>
            <div style="font-size: 22px; font-weight: 800; color: var(--ipl-blue); margin-top: 4px;">${rec.strike_rate}</div>
          </div>
          <div style="background: rgba(255,255,255,0.025); padding: 14px; border-radius: 10px; text-align: center; border: 1px solid var(--border-color);">
            <div style="font-size: 11px; color: var(--txt-body); text-transform: uppercase;">Dismissals / Avg</div>
            <div style="font-size: 22px; font-weight: 800; color: var(--neon-red); margin-top: 4px;">${rec.dismissals} <span style="font-size: 13px; color: var(--txt-body);">(${rec.average !== null ? rec.average : '∞'})</span></div>
          </div>
          <div style="background: rgba(255,255,255,0.025); padding: 14px; border-radius: 10px; text-align: center; border: 1px solid var(--border-color);">
            <div style="font-size: 11px; color: var(--txt-body); text-transform: uppercase;">4s / 6s • Dot %</div>
            <div style="font-size: 20px; font-weight: 800; color: #fff; margin-top: 4px;">${rec.fours}/${rec.sixes} <span style="font-size: 13px; color: var(--txt-body);">• ${rec.dot_pct}%</span></div>
          </div>
        </div>
      </div>
    `;

    resultEl.querySelectorAll('.duel-open-player').forEach(el => {
      el.addEventListener('click', () => openPlayerProfileModal(el.getAttribute('data-player')));
    });
  };

  batterSel.addEventListener('change', renderDuel);
  bowlerSel.addEventListener('change', renderDuel);

  root.querySelectorAll('.rivalry-quick-card').forEach(card => {
    card.addEventListener('click', () => {
      batterSel.value = card.getAttribute('data-batter');
      bowlerSel.value = card.getAttribute('data-bowler');
      renderDuel();
      resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });

  renderDuel();
  refreshIcons();
}
