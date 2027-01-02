import { fetchApi, refreshIcons, showLoader, hideLoader } from '../app.js';

export async function renderHeadToHead(container) {
  // 1. Fetch franchises list
  const teams = await fetchApi('/api/stats/teams');
  if (!teams || teams.length === 0) return;

  // Render initial frame
  container.innerHTML = `
    <!-- Selectors Card -->
    <div class="glassmorphic h2h-selection">
      <div class="h2h-team-selector">
        <label for="h2h-t1">Franchise A</label>
        <select id="h2h-t1" class="custom-select" style="max-width: 100%; width: 100%;">
          ${teams.map((t, idx) => `<option value="${t.team}" ${idx === 0 ? 'selected' : ''}>${t.team}</option>`).join('')}
        </select>
      </div>

      <div class="h2h-versus-circle">VS</div>

      <div class="h2h-team-selector">
        <label for="h2h-t2">Franchise B</label>
        <select id="h2h-t2" class="custom-select" style="max-width: 100%; width: 100%;">
          ${teams.map((t, idx) => `<option value="${t.team}" ${idx === 1 ? 'selected' : ''}>${t.team}</option>`).join('')}
        </select>
      </div>
    </div>

    <!-- Matchup Comparison Panel -->
    <div id="h2h-results-wrapper">
      <!-- Comparative stats injected -->
    </div>
  `;

  // Attach change listeners
  const t1Select = document.getElementById('h2h-t1');
  const t2Select = document.getElementById('h2h-t2');

  const onSelectionChange = () => {
    const t1 = t1Select.value;
    const t2 = t2Select.value;
    if (t1 === t2) {
      document.getElementById('h2h-results-wrapper').innerHTML = `
        <div class="glassmorphic" style="text-align: center; padding: 50px 20px; border-style: dashed; border-color: rgba(255, 255, 255, 0.08);">
          <i data-lucide="shield-alert" style="width: 58px; height: 58px; color: var(--ipl-purple); margin-bottom: 20px; stroke-width: 1.5;"></i>
          <h4 style="font-family: var(--font-display); font-size: 17px; color: #fff; font-weight: 600;">Identical Franchises Selected</h4>
          <p style="color: var(--txt-body); font-size: 13.5px; margin-top: 6px; max-width: 320px; margin-left: auto; margin-right: auto; line-height: 1.5;">Please select two different teams from the selectors above to run a side-by-side head-to-head comparison.</p>
        </div>
      `;
      refreshIcons();
    } else {
      loadMatchupComparison(t1, t2);
    }
  };

  t1Select.addEventListener('change', onSelectionChange);
  t2Select.addEventListener('change', onSelectionChange);

  // Initial load
  onSelectionChange();
}

async function loadMatchupComparison(t1, t2) {
  const wrapper = document.getElementById('h2h-results-wrapper');
  if (!wrapper) return;

  showLoader();

  try {
    const data = await fetchApi(`/api/stats/head-to-head?t1=${encodeURIComponent(t1)}&t2=${encodeURIComponent(t2)}`);
    
    // Win splits calculations for fill bars
    const total = data.total_matches;
    const t1WinPct = total > 0 ? (data.t1_wins / total * 100) : 0;
    const t2WinPct = total > 0 ? (data.t2_wins / total * 100) : 0;
    const drawPct = total > 0 ? (data.draws / total * 100) : 0;

    // Average score bar splits
    const sumAvg = data.t1_avg + data.t2_avg;
    const t1AvgPct = sumAvg > 0 ? (data.t1_avg / sumAvg * 100) : 50;
    const t2AvgPct = sumAvg > 0 ? (data.t2_avg / sumAvg * 100) : 50;

    // Highest score splits
    const sumMax = data.t1_max + data.t2_max;
    const t1MaxPct = sumMax > 0 ? (data.t1_max / sumMax * 100) : 50;
    const t2MaxPct = sumMax > 0 ? (data.t2_max / sumMax * 100) : 50;

    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const safeT1 = esc(t1);
    const safeT2 = esc(t2);
    if (total === 0) {
      wrapper.innerHTML = `
        <div class="glassmorphic animate-fade-in" style="text-align: center; padding: 60px 40px; border-style: dashed; border-color: rgba(255, 255, 255, 0.08);">
          <i data-lucide="shield-alert" style="width: 58px; height: 58px; color: var(--ipl-gold); margin-bottom: 20px; opacity: 0.85;"></i>
          <h4 style="font-family: var(--font-display); font-size: 18px; color: #fff; font-weight: 600;">No Historical Matchups Found</h4>
          <p style="color: var(--txt-body); font-size: 14px; margin-top: 8px; max-width: 400px; margin-left: auto; margin-right: auto; line-height: 1.5;">
            <strong>${safeT1}</strong> and <strong>${safeT2}</strong> have never faced each other in the history of the IPL (2008 - 2026). This occurs if they played in different eras (e.g. Pune Warriors, Kochi Tuskers, or Gujarat Titans).
          </p>
        </div>
      `;
      refreshIcons();
      return;
    }

    let resultsHtml = `
      <!-- Hero Comparison stats -->
      <div class="glassmorphic h2h-results-panel" style="margin-bottom: 24px;">
        <div class="h2h-hero-stats">
          <div class="h2h-hero-team t1">
            <h3>${safeT1}</h3>
            <div class="h2h-hero-wins"><span>${data.t1_wins}</span> wins</div>
          </div>
          
          <div class="h2h-versus-details">
            <div class="h2h-vs-title">Head to Head Matches</div>
            <div class="h2h-vs-value">${total}</div>
            <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">(${data.draws} Tied/NR)</div>
          </div>
          
          <div class="h2h-hero-team t2">
            <h3>${safeT2}</h3>
            <div class="h2h-hero-wins"><span>${data.t2_wins}</span> wins</div>
          </div>
        </div>

        <!-- Comparative bars -->
        <div class="h2h-comparison-bar-container" style="border-top: 1px solid var(--border-color);">
          <!-- Win split bar -->
          <div class="h2h-comp-row">
            <div class="h2h-comp-labels">
              <span>${t1WinPct.toFixed(0)}% wins</span>
              <span class="h2h-comp-title">Match wins split</span>
              <span>${t2WinPct.toFixed(0)}% wins</span>
            </div>
            <div class="h2h-bar-bg">
              <div class="h2h-bar-fill t1" style="width: ${t1WinPct}%"></div>
              <div class="h2h-bar-fill" style="width: ${drawPct}%; background-color: var(--text-muted);"></div>
              <div class="h2h-bar-fill t2" style="width: ${t2WinPct}%"></div>
            </div>
          </div>

          <!-- Average runs scored -->
          <div class="h2h-comp-row">
            <div class="h2h-comp-labels">
              <span>${data.t1_avg} runs</span>
              <span class="h2h-comp-title">Average Runs Scored</span>
              <span>${data.t2_avg} runs</span>
            </div>
            <div class="h2h-bar-bg">
              <div class="h2h-bar-fill t1" style="width: ${t1AvgPct}%"></div>
              <div class="h2h-bar-fill t2" style="width: ${t2AvgPct}%"></div>
            </div>
          </div>

          <!-- Highest score -->
          <div class="h2h-comp-row">
            <div class="h2h-comp-labels">
              <span>${data.t1_max} runs</span>
              <span class="h2h-comp-title">Highest Score Registered</span>
              <span>${data.t2_max} runs</span>
            </div>
            <div class="h2h-bar-bg">
              <div class="h2h-bar-fill t1" style="width: ${t1MaxPct}%"></div>
              <div class="h2h-bar-fill t2" style="width: ${t2MaxPct}%"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- History of matches list -->
      <div class="glassmorphic">
        <div class="chart-header" style="margin-bottom: 16px;">
          <h3>Match Encounter History</h3>
          <span class="badge badge-gold">${data.matches_list.length} Encounters</span>
        </div>
        <div class="table-container" style="max-height: 400px; overflow-y: auto;">
          <table class="custom-table">
            <thead>
              <tr>
                <th>Season</th>
                <th>Date</th>
                <th>Venue Location</th>
                <th>Winner</th>
                <th>Result Description</th>
              </tr>
            </thead>
            <tbody>
              ${data.matches_list.map(m => {
                let resultDesc = "";
                if (m.outcome_result === 'no result') {
                  resultDesc = "No Result";
                } else if (m.outcome_result === 'tie') {
                  resultDesc = "Match Tied (Super Over)";
                } else if (m.winner) {
                  if (m.outcome_by_runs) {
                    resultDesc = `Won by ${m.outcome_by_runs} runs`;
                  } else if (m.outcome_by_wickets) {
                    resultDesc = `Won by ${m.outcome_by_wickets} wickets`;
                  } else {
                    resultDesc = `Won match`;
                  }
                }

                return `
                  <tr class="h2h-match-row" data-id="${m.id}" style="cursor: pointer; transition: var(--transition-fast);">
                    <td style="font-weight: 600; color: #fff;">${m.season}</td>
                    <td>${m.date}</td>
                    <td style="color: var(--text-secondary);">${esc(m.venue.split(',')[0])}</td>
                    <td style="font-weight: 600; color: ${m.winner === t1 ? 'var(--primary-blue)' : 'var(--primary-gold)'}">${esc(m.winner || 'Tied/NR')}</td>
                    <td style="font-weight: 600; color: var(--primary-gold);">${esc(resultDesc)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    wrapper.innerHTML = resultsHtml;
    refreshIcons();

    // Attach click listeners to match rows to view scoreboard
    const matchRows = wrapper.querySelectorAll('.h2h-match-row');
    matchRows.forEach(r => {
      r.addEventListener('click', () => {
        const id = r.getAttribute('data-id');
        window.location.hash = `#match/${id}`;
      });
      r.addEventListener('mouseenter', () => {
        r.style.background = 'rgba(255, 255, 255, 0.03)';
      });
      r.addEventListener('mouseleave', () => {
        r.style.background = 'transparent';
      });
    });

  } catch (error) {
    console.error('Error loading H2H comparison:', error);
    wrapper.innerHTML = `<p style="text-align:center; padding: 20px; color: var(--accent-red);">Error loading matchup results.</p>`;
  } finally {
    hideLoader();
  }
}
