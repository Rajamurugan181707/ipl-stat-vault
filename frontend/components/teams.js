import { fetchApi, refreshIcons, showLoader, hideLoader, escapeHtml } from '../app.js';
import { openPlayerProfileModal } from './playermodal.js';

export async function renderTeams(container, activeTeam = null) {
  // 1. Fetch teams list
  const teams = await fetchApi('/api/stats/teams');
  if (!teams || teams.length === 0) return;

  // Set default team
  const selectedTeam = activeTeam || teams[0].team;

  container.innerHTML = `
    <!-- Team Selection Bar -->
    <div class="glassmorphic" style="margin-bottom: 24px; display: flex; align-items: center; justify-content: space-between; padding: 16px 24px;">
      <div style="display: flex; align-items: center; gap: 14px;">
        <span style="font-family: var(--font-display); font-weight: 600; font-size: 14px; color: var(--text-secondary);">Select Franchise Team:</span>
        <div class="select-wrapper">
          <select id="team-selector" class="custom-select">
            ${teams.map(t => `<option value="${t.team}" ${t.team === selectedTeam ? 'selected' : ''}>${t.team}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="badge badge-purple" style="font-size: 12px; padding: 6px 12px;">
        IPL Franchise
      </div>
    </div>

    <!-- Main Team Workspace -->
    <div id="team-details-container">
      <!-- Injected dynamics -->
    </div>
  `;

  const selector = document.getElementById('team-selector');
  selector.addEventListener('change', (e) => {
    renderTeamDetails(e.target.value);
  });

  await renderTeamDetails(selectedTeam);
}

async function renderTeamDetails(teamName) {
  const container = document.getElementById('team-details-container');
  if (!container) return;

  showLoader();

  try {
    const data = await fetchApi(`/api/stats/team/${encodeURIComponent(teamName)}`);
    const seasons = data.seasons;
    const opponents = data.opponents;
    const roster = data.roster;

    // Calculate overall stats
    let totalMatches = 0;
    let totalWins = 0;
    let totalLosses = 0;
    let totalTies = 0;

    seasons.forEach(s => {
      totalMatches += s.matches;
      totalWins += s.wins;
      totalLosses += s.losses;
      totalTies += s.tied_nr;
    });

    const winRatio = totalMatches > 0 ? ((totalWins / totalMatches) * 100).toFixed(1) : '0.0';

    container.innerHTML = `
      <!-- Overall Record Ribbon -->
      <div class="grid-container grid-cols-4" style="margin-bottom: 24px;">
        <div class="glassmorphic stat-card">
          <div class="stat-info">
            <span>Matches Played</span>
            <h3>${totalMatches}</h3>
          </div>
          <div class="stat-icon"><i data-lucide="play"></i></div>
        </div>

        <div class="glassmorphic stat-card accent-blue">
          <div class="stat-info">
            <span>Matches Won</span>
            <h3>${totalWins}</h3>
          </div>
          <div class="stat-icon" style="color: var(--accent-green);"><i data-lucide="check-circle"></i></div>
        </div>

        <div class="glassmorphic stat-card accent-purple">
          <div class="stat-info">
            <span>Matches Lost</span>
            <h3>${totalLosses}</h3>
          </div>
          <div class="stat-icon" style="color: var(--accent-red);"><i data-lucide="x-circle"></i></div>
        </div>

        <div class="glassmorphic stat-card">
          <div class="stat-info">
            <span>Win Percentage</span>
            <h3>${winRatio}%</h3>
          </div>
          <div class="stat-icon" style="color: var(--primary-gold);"><i data-lucide="percent"></i></div>
        </div>
      </div>

      <!-- Season trend charts and H2H split -->
      <div class="grid-container grid-cols-2" style="margin-bottom: 24px; align-items: start;">
        <!-- Season wins chart -->
        <div class="glassmorphic chart-card">
          <div class="chart-header">
            <h3>Seasonal Performance (Wins vs Matches)</h3>
            <span style="font-size: 11px; color: var(--text-secondary);">Year-on-year wins record</span>
          </div>
          <div id="team-season-chart"></div>
        </div>

        <!-- Head-to-Head breakdowns -->
        <div class="glassmorphic">
          <div class="chart-header">
            <h3>Record Against Opponents</h3>
            <span class="badge badge-purple">All-Time Splits</span>
          </div>
          <div class="table-container" style="max-height: 300px; overflow-y: auto;">
            <table class="custom-table">
              <thead>
                <tr>
                  <th>Opposing Franchise</th>
                  <th class="text-right">Mat</th>
                  <th class="text-right">Won</th>
                  <th class="text-right">Lost</th>
                  <th class="text-right">Win %</th>
                </tr>
              </thead>
              <tbody>
                ${opponents.map(o => {
                  const m = o.matches;
                  const w = o.wins;
                  const ratio = m > 0 ? ((w / m) * 100).toFixed(0) : '0';
                  return `
                    <tr>
                      <td style="font-weight: 600; color: #fff;">${escapeHtml(o.opponent)}</td>
                      <td class="text-right">${m}</td>
                      <td class="text-right" style="color: var(--accent-green)">${w}</td>
                      <td class="text-right" style="color: var(--accent-red)">${o.losses}</td>
                      <td class="text-right" style="font-weight: 600; color: var(--primary-gold)">${ratio}%</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Roster View -->
      <div class="glassmorphic">
        <div class="chart-header" style="margin-bottom: 16px;">
          <h3>All-Time Franchise Squad Roster</h3>
          <span class="badge badge-gold">${roster.length} Players</span>
        </div>
        <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 16px;">
          Below are all players who have played at least one match representing <strong>${escapeHtml(teamName)}</strong> in the IPL since 2008.
        </p>
        <div class="roster-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; max-height: 250px; overflow-y: auto; padding-right: 6px;">
          ${roster.map(p => `
            <div class="roster-player-badge" style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-color); padding: 10px 14px; border-radius: 8px; font-size: 12px; font-weight: 500; text-align: center; color: #fff; cursor: pointer; transition: var(--transition-fast);" data-name="${escapeHtml(p)}">
              ${escapeHtml(p)}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    // Add click listeners to squad members to load player modal
    const rosterBadges = container.querySelectorAll('.roster-player-badge');
    rosterBadges.forEach(b => {
      // hover effects
      b.addEventListener('mouseenter', () => {
        b.style.borderColor = 'var(--primary-gold)';
        b.style.background = 'rgba(255, 255, 255, 0.05)';
      });
      b.addEventListener('mouseleave', () => {
        b.style.borderColor = 'var(--border-color)';
        b.style.background = 'rgba(255, 255, 255, 0.02)';
      });
      // Click event
      b.addEventListener('click', () => {
        const name = b.getAttribute('data-name');
        openPlayerProfileModal(name);
      });
    });

    refreshIcons();

    // Render seasons chart
    renderSeasonCharts(seasons);

  } catch (error) {
    console.error('Error rendering team details:', error);
  } finally {
    hideLoader();
  }
}

function renderSeasonCharts(seasons) {
  const categories = seasons.map(s => s.season);
  const matches = seasons.map(s => s.matches);
  const wins = seasons.map(s => s.wins);

  const options = {
    chart: {
      type: 'bar',
      height: 300,
      toolbar: { show: false },
      background: 'transparent',
      foreColor: '#a1a1aa',
      stacked: false
    },
    colors: ['#8b8b93', '#d4d4d8'],
    plotOptions: {
      bar: {
        borderRadius: 4,
        columnWidth: '60%',
        dataLabels: { position: 'top' }
      }
    },
    dataLabels: {
      enabled: false
    },
    stroke: {
      show: true,
      width: 2,
      colors: ['transparent']
    },
    series: [
      { name: 'Matches Played', data: matches },
      { name: 'Matches Won', data: wins }
    ],
    xaxis: {
      categories: categories,
      axisBorder: { show: false },
      axisTicks: { show: false }
    },
    yaxis: {
      title: { text: 'Count' }
    },
    grid: {
      borderColor: 'rgba(255,255,255,0.05)',
      strokeDashArray: 4
    },
    tooltip: { theme: 'dark' },
    legend: {
      position: 'top',
      horizontalAlign: 'center'
    }
  };

  const chart = new ApexCharts(document.querySelector("#team-season-chart"), options);
  chart.render();
}
