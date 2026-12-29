import { fetchApi, refreshIcons, showLoader, hideLoader } from '../app.js';

export async function renderMatchDetail(container, matchId) {
  const data = await fetchApi(`/api/stats/match/${matchId}`);
  const info = data.info;
  const squads = data.squads;
  const scorecard = data.scorecard;
  const flow = data.flow;

  // Format outcome text
  let outcomeText = "";
  if (info.outcome_result === 'no result') {
    outcomeText = "Match abandoned - No Result";
  } else if (info.outcome_result === 'tie') {
    outcomeText = "Match Tied (Super Over)";
  } else if (info.winner) {
    if (info.outcome_by_runs) {
      outcomeText = `${info.winner} won by ${info.outcome_by_runs} runs`;
    } else if (info.outcome_by_wickets) {
      outcomeText = `${info.winner} won by ${info.outcome_by_wickets} wickets`;
    } else {
      outcomeText = `${info.winner} won the match`;
    }
  }

  // Determine team batting in Innings 1 and 2
  // We can look at batting keys in scorecard
  const innings1 = 1;
  const innings2 = 2;

  // Get team names from batting stats
  const inn1BattingTeam = scorecard.batting[1] && scorecard.batting[1][0] ? scorecard.batting[1][0].batting_team : info.team1;
  const inn2BattingTeam = scorecard.batting[2] && scorecard.batting[2][0] ? scorecard.batting[2][0].batting_team : info.team2;

  container.innerHTML = `
    <!-- Back to previous navigation -->
    <div style="margin-bottom: 20px;">
      <a href="#seasons" class="custom-select" style="text-decoration: none; padding: 10px 18px; display: inline-flex; align-items: center; gap: 8px;">
        <i data-lucide="arrow-left" style="width: 14px; height: 14px;"></i> Back to Seasons
      </a>
    </div>

    <!-- Match Header Score -->
    <div class="glassmorphic match-header-card">
      <div class="match-header-teams">
        <div class="match-team-name left">${info.team1}</div>
        <div class="match-versus-mid">VS</div>
        <div class="match-team-name right">${info.team2}</div>
      </div>
      <div class="match-result-text">${outcomeText}</div>
      
      <div class="match-meta-info">
        <div class="match-meta-item">
          <i data-lucide="calendar"></i>
          <span>${info.date}</span>
        </div>
        <div class="match-meta-item">
          <i data-lucide="map-pin"></i>
          <span>${info.venue}, ${info.city || ''}</span>
        </div>
        ${info.player_of_match ? `
          <div class="match-meta-item" style="color: var(--primary-gold);">
            <i data-lucide="award"></i>
            <span>Player of Match: <strong>${info.player_of_match}</strong></span>
          </div>
        ` : ''}
      </div>
    </div>

    <!-- Match Center Tabs -->
    <div class="tab-buttons" style="margin-bottom: 24px;">
      <button class="tab-btn active" id="match-tab-inn1-btn">${inn1BattingTeam} Scorecard</button>
      <button class="tab-btn" id="match-tab-inn2-btn">${inn2BattingTeam} Scorecard</button>
      <button class="tab-btn" id="match-tab-flow-btn">Match Progression</button>
    </div>

    <!-- Tab View Content Panels -->
    <div id="match-panels-container">
      <!-- Dynamic panels injected here -->
    </div>
  `;

  // Attach tab events
  const tabInn1 = document.getElementById('match-tab-inn1-btn');
  const tabInn2 = document.getElementById('match-tab-inn2-btn');
  const tabFlow = document.getElementById('match-tab-flow-btn');

  const showInnPanel = (innNum) => {
    tabInn1.classList.toggle('active', innNum === 1);
    tabInn2.classList.toggle('active', innNum === 2);
    tabFlow.classList.remove('active');
    renderInningsScorecard(innNum, scorecard, innNum === 1 ? inn1BattingTeam : inn2BattingTeam);
  };

  tabInn1.addEventListener('click', () => showInnPanel(1));
  tabInn2.addEventListener('click', () => showInnPanel(2));
  tabFlow.addEventListener('click', () => {
    tabInn1.classList.remove('active');
    tabInn2.classList.remove('active');
    tabFlow.classList.add('active');
    renderMatchFlow(flow, inn1BattingTeam, inn2BattingTeam);
  });

  // Render first innings on load
  showInnPanel(1);
  refreshIcons();
}

function renderInningsScorecard(innNum, scorecard, battingTeam) {
  const panel = document.getElementById('match-panels-container');
  if (!panel) return;

  const batList = scorecard.batting[innNum] || [];
  const bowlList = scorecard.bowling[innNum] || [];
  const extObj = scorecard.extras[innNum] || { wides: 0, noballs: 0, byes: 0, legbyes: 0, penalty: 0, total: 0 };
  const totObj = scorecard.totals[innNum] || { runs: 0, wickets: 0, overs: '0.0' };

  let html = `
    <div class="scorecard-panel animate-fade-in">
      <!-- Batting Table -->
      <div class="glassmorphic">
        <div class="innings-title">
          <span>Batting: ${battingTeam}</span>
          <span>Score: ${totObj.runs}/${totObj.wickets} (${totObj.overs} Overs)</span>
        </div>
        
        <div class="table-container">
          <table class="custom-table" style="font-size:12px;">
            <thead>
              <tr>
                <th>Batter</th>
                <th>Dismissal Description</th>
                <th class="text-right">Runs</th>
                <th class="text-right">Balls</th>
                <th class="text-right">4s</th>
                <th class="text-right">6s</th>
                <th class="text-right" style="width: 80px;">Strike Rate</th>
              </tr>
            </thead>
            <tbody>
              ${batList.map(b => `
                <tr>
                  <td style="font-weight: 600; color: #fff;">${b.batter}</td>
                  <td style="color: var(--text-secondary); font-style: italic;">${b.dismissal}</td>
                  <td class="text-right" style="font-weight: 700; color: var(--primary-gold);">${b.runs}</td>
                  <td class="text-right">${b.balls}</td>
                  <td class="text-right">${b.fours}</td>
                  <td class="text-right">${b.sixes}</td>
                  <td class="text-right" style="font-weight: 600;">${b.strike_rate}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="extras-row">
          <span><strong>Extras:</strong> W: ${extObj.wides}, NB: ${extObj.noballs}, B: ${extObj.byes}, LB: ${extObj.legbyes}, P: ${extObj.penalty}</span>
          <span><strong>Total: ${extObj.total} runs</strong></span>
        </div>
      </div>

      <!-- Bowling Table -->
      <div class="glassmorphic">
        <div class="innings-title">
          <span>Bowling Performance</span>
        </div>
        
        <div class="table-container">
          <table class="custom-table" style="font-size:12px;">
            <thead>
              <tr>
                <th>Bowler</th>
                <th class="text-right">Overs</th>
                <th class="text-right">Maidens</th>
                <th class="text-right">Runs Conceded</th>
                <th class="text-right">Wickets</th>
                <th class="text-right" style="width: 80px;">Economy</th>
              </tr>
            </thead>
            <tbody>
              ${bowlList.map(b => `
                <tr>
                  <td style="font-weight: 600; color: #fff;">${b.bowler}</td>
                  <td class="text-right">${b.overs}</td>
                  <td class="text-right">${b.maidens}</td>
                  <td class="text-right">${b.runs}</td>
                  <td class="text-right" style="font-weight: 700; color: var(--primary-purple);">${b.wickets}</td>
                  <td class="text-right" style="font-weight: 600;">${b.economy}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  panel.innerHTML = html;
  refreshIcons();
}

function renderMatchFlow(flow, team1, team2) {
  const panel = document.getElementById('match-panels-container');
  if (!panel) return;

  panel.innerHTML = `
    <div class="glassmorphic chart-card animate-fade-in">
      <div class="chart-header">
        <h3>Innings Progression (Over by Over)</h3>
        <span style="font-size:11px; color:var(--text-secondary);">Comparing cumulative runs scored</span>
      </div>
      <div id="progression-chart"></div>
    </div>
  `;

  // Draw Line Chart
  const flow1 = flow[1] || [];
  const flow2 = flow[2] || [];

  // Generate categories from 1 to max overs
  const maxOvers = Math.max(flow1.length, flow2.length, 20);
  const categories = Array.from({ length: maxOvers }, (_, i) => `Over ${i + 1}`);

  // Map values
  const series1 = flow1.map(f => f.runs);
  const series2 = flow2.map(f => f.runs);

  // Wickets data points for annotations
  const wickets1 = flow1.map(f => f.wickets);
  const wickets2 = flow2.map(f => f.wickets);

  const options = {
    chart: {
      type: 'line',
      height: 350,
      toolbar: { show: false },
      background: 'transparent',
      foreColor: '#8a9ba8'
    },
    colors: ['#00d2ff', '#f4be41'],
    stroke: {
      curve: 'straight',
      width: 3
    },
    series: [
      { name: team1, data: series1 },
      { name: team2, data: series2 }
    ],
    xaxis: {
      categories: categories,
      axisBorder: { show: false },
      axisTicks: { show: false }
    },
    yaxis: {
      title: { text: 'Cumulative Runs' }
    },
    grid: {
      borderColor: 'rgba(255,255,255,0.05)',
      strokeDashArray: 4
    },
    markers: {
      size: 4,
      hover: { size: 6 }
    },
    tooltip: {
      theme: 'dark',
      y: {
        formatter: function(val, { seriesIndex, dataPointIndex }) {
          // Add wicket count to tooltip
          const wicketsList = seriesIndex === 0 ? wickets1 : wickets2;
          const w = wicketsList[dataPointIndex] || 0;
          return `${val} runs (for ${w} wickets)`;
        }
      }
    },
    legend: {
      position: 'top',
      horizontalAlign: 'center'
    }
  };

  const chart = new ApexCharts(document.querySelector("#progression-chart"), options);
  chart.render();
  refreshIcons();
}
