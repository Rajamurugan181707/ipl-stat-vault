import { fetchApi, refreshIcons, showLoader, hideLoader, escapeHtml } from '../app.js';

export async function renderSeasons(container, activeSeason = null) {
  // 1. Fetch seasons list
  const seasons = await fetchApi('/api/stats/seasons');
  if (!seasons || seasons.length === 0) return;

  // Set default season if none active
  const selectedSeason = seasons.includes(activeSeason) ? activeSeason : seasons[0];
  const safeSelected = escapeHtml(selectedSeason);

  container.innerHTML = `
    <!-- Season Selection Bar -->
    <div class="glassmorphic" style="margin-bottom: 24px; display: flex; align-items: center; justify-content: space-between; padding: 16px 24px;">
      <div style="display: flex; align-items: center; gap: 14px;">
        <span style="font-family: var(--font-display); font-weight: 600; font-size: 14px; color: var(--text-secondary);">Select Tournament Season:</span>
        <div class="select-wrapper">
          <select id="season-selector" class="custom-select">
            ${seasons.map(s => `<option value="${escapeHtml(s)}" ${s === selectedSeason ? 'selected' : ''}>Season ${escapeHtml(s)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="badge badge-gold" style="font-size: 12px; padding: 6px 12px;">
        Active Season: ${safeSelected}
      </div>
    </div>

    <!-- Main Season Grid -->
    <div id="season-data-container">
      <!-- Dynamic data will be injected here -->
    </div>
  `;

  // Add event listener to season selector
  const selector = document.getElementById('season-selector');
  selector.addEventListener('change', (e) => {
    renderSeasonDetails(e.target.value);
  });

  // Render initial season details
  await renderSeasonDetails(selectedSeason);
}

async function renderSeasonDetails(season) {
  const container = document.getElementById('season-data-container');
  if (!container) return;

  showLoader();

  try {
    const data = await fetchApi(`/api/stats/season/${encodeURIComponent(season)}`);
    const standings = data.standings;
    const orangeCap = data.orange_cap;
    const purpleCap = data.purple_cap;
    const matches = data.matches;

    // Build Standings HTML
    const standingsHtml = standings.map((s, idx) => `
      <tr>
        <td style="font-weight: 600; color: ${idx < 4 ? 'var(--primary-gold)' : 'var(--text-muted)'}">${idx + 1}</td>
        <td style="font-weight: 600; color: #fff;">${s.team}</td>
        <td class="text-right">${s.played}</td>
        <td class="text-right" style="color: var(--accent-green)">${s.won}</td>
        <td class="text-right" style="color: var(--accent-red)">${s.lost}</td>
        <td class="text-right">${s.tied + s.nr}</td>
        <td class="text-right" style="font-weight: 600; color: var(--primary-gold)">${s.points}</td>
        <td class="text-right" style="font-weight: 600; color: ${s.nrr >= 0 ? 'var(--accent-green)' : 'var(--accent-red)'}">
          ${s.nrr >= 0 ? '+' : ''}${s.nrr.toFixed(3)}
        </td>
      </tr>
    `).join('');

    // Cap cards
    const orangeLeader = orangeCap[0] || { name: 'N/A', runs: 0, average: 0, strike_rate: 0 };
    const purpleLeader = purpleCap[0] || { name: 'N/A', wickets: 0, economy: 0 };

    container.innerHTML = `
      <!-- Caps section (Orange & Purple Caps) -->
      <div class="cap-cards-container">
        <!-- Orange Cap -->
        <div class="glassmorphic cap-card orange">
          <div class="cap-image-container">
            <i data-lucide="award"></i>
          </div>
          <div class="cap-info">
            <span>Orange Cap (Leading Batter)</span>
            <h4>${orangeLeader.name}</h4>
            <div class="cap-stat">
              <span class="cap-stat-value">${orangeLeader.runs}</span>
              <span style="font-size: 12px; text-transform:none; letter-spacing:0; color: var(--text-secondary);">
                runs (Avg: ${orangeLeader.average || '0.00'}, SR: ${orangeLeader.strike_rate || '0.00'})
              </span>
            </div>
          </div>
        </div>

        <!-- Purple Cap -->
        <div class="glassmorphic cap-card purple">
          <div class="cap-image-container">
            <i data-lucide="target"></i>
          </div>
          <div class="cap-info">
            <span>Purple Cap (Leading Bowler)</span>
            <h4>${purpleLeader.name}</h4>
            <div class="cap-stat">
              <span class="cap-stat-value">${purpleLeader.wickets}</span>
              <span style="font-size: 12px; text-transform:none; letter-spacing:0; color: var(--text-secondary);">
                wickets (Econ: ${purpleLeader.economy || '0.00'})
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Standing & Matches Split View -->
      <div class="grid-container grid-cols-2" style="align-items: start;">
        <!-- Standings -->
        <div class="glassmorphic">
          <div class="chart-header">
            <h3>League Standings</h3>
            <span class="badge badge-purple">Point Standings</span>
          </div>
          <div class="table-container">
            <table class="custom-table">
              <thead>
                <tr>
                  <th style="width: 50px;">Pos</th>
                  <th>Franchise Team</th>
                  <th class="text-right" style="width: 50px;">Pld</th>
                  <th class="text-right" style="width: 50px;">Won</th>
                  <th class="text-right" style="width: 50px;">Lst</th>
                  <th class="text-right" style="width: 50px;">N/R</th>
                  <th class="text-right" style="width: 50px;">Pts</th>
                  <th class="text-right" style="width: 80px;">NRR</th>
                </tr>
              </thead>
              <tbody>
                ${standingsHtml || '<tr><td colspan="8" style="text-align:center;">No data available</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Matches -->
        <div class="glassmorphic" style="max-height: 520px; display: flex; flex-direction: column; overflow: hidden;">
          <div class="chart-header" style="margin-bottom: 12px;">
            <h3>Match Fixtures & Results</h3>
            <span class="badge badge-gold">${matches.length} Matches</span>
          </div>
          <div style="flex: 1; overflow-y: auto; padding-right: 6px; display: flex; flex-direction: column; gap: 12px;">
            ${matches.map(m => {
              let resultDesc = "";
              if (m.outcome_result === 'no result') {
                resultDesc = "No Result";
              } else if (m.outcome_result === 'tie') {
                resultDesc = "Match Tied (Super Over)";
              } else if (m.winner) {
                if (m.outcome_by_runs) {
                  resultDesc = `${m.winner} won by ${m.outcome_by_runs} runs`;
                } else if (m.outcome_by_wickets) {
                  resultDesc = `${m.winner} won by ${m.outcome_by_wickets} wickets`;
                } else {
                  resultDesc = `${m.winner} won the match`;
                }
              }

              return `
                <div class="match-fixture-item" data-id="${m.id}" style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-color); padding: 14px 18px; border-radius: 10px; cursor: pointer; transition: var(--transition-fast);">
                  <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-secondary); margin-bottom: 6px;">
                    <span>${m.date}</span>
                    <span>${m.venue.split(',')[0]}</span>
                  </div>
                  <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
                    <div style="font-weight: 600; font-size: 13px; display: flex; flex-direction: column; gap: 2px;">
                      <span style="color: ${m.winner === m.team1 ? 'var(--primary-gold)' : '#fff'}">${m.team1}</span>
                      <span style="color: ${m.winner === m.team2 ? 'var(--primary-gold)' : '#fff'}">${m.team2}</span>
                    </div>
                    <div class="badge badge-purple" style="font-size: 9px; padding: 4px 6px;">
                      Match Center <i data-lucide="chevron-right" style="width: 10px; height: 10px; display: inline-block; vertical-align: middle;"></i>
                    </div>
                  </div>
                  <div style="font-size: 11px; font-weight: 600; color: var(--primary-gold); border-top: 1px solid rgba(255,255,255,0.03); padding-top: 6px; display: flex; justify-content: space-between; align-items: center;">
                    <span>${resultDesc}</span>
                    ${m.player_of_match ? `<span style="color: var(--text-secondary); font-size: 10px;">POM: ${m.player_of_match}</span>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    // Add match fixture click listener
    const fixtures = container.querySelectorAll('.match-fixture-item');
    fixtures.forEach(f => {
      f.addEventListener('click', () => {
        const id = f.getAttribute('data-id');
        window.location.hash = `#match/${id}`;
      });
      // hover states styling
      f.addEventListener('mouseenter', () => {
        f.style.borderColor = 'var(--primary-purple)';
        f.style.background = 'rgba(255,255,255,0.04)';
      });
      f.addEventListener('mouseleave', () => {
        f.style.borderColor = 'var(--border-color)';
        f.style.background = 'rgba(255,255,255,0.02)';
      });
    });

    refreshIcons();
  } catch (error) {
    console.error('Error rendering season details:', error);
  } finally {
    hideLoader();
  }
}
