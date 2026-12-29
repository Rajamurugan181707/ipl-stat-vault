import { fetchApi, refreshIcons } from '../app.js';

export async function renderDashboard(container) {
  const data = await fetchApi('/api/stats/overview');
  const totals = data.totals;
  const trends = data.trends;

  // Format numbers
  const formatNum = (num) => new Intl.NumberFormat('en-IN').format(num);

  container.innerHTML = `
    <!-- Top Stats Ribbon -->
    <div class="grid-container grid-cols-4" style="margin-bottom: 24px;">
      <!-- Total Matches -->
      <div class="glassmorphic stat-card">
        <div class="stat-info">
          <span>Total Matches</span>
          <h3>${formatNum(totals.matches_count)}</h3>
        </div>
        <div class="stat-icon">
          <i data-lucide="play"></i>
        </div>
      </div>
      
      <!-- Total Runs -->
      <div class="glassmorphic stat-card accent-blue">
        <div class="stat-info">
          <span>All-Time Runs</span>
          <h3>${formatNum(totals.total_runs)}</h3>
        </div>
        <div class="stat-icon">
          <i data-lucide="activity"></i>
        </div>
      </div>
      
      <!-- Total Wickets -->
      <div class="glassmorphic stat-card accent-purple">
        <div class="stat-info">
          <span>Total Wickets</span>
          <h3>${formatNum(totals.total_wickets)}</h3>
        </div>
        <div class="stat-icon">
          <i data-lucide="target"></i>
        </div>
      </div>

      <!-- Boundaries -->
      <div class="glassmorphic stat-card">
        <div class="stat-info">
          <span>Total Sixes</span>
          <h3>${formatNum(totals.total_sixes)}</h3>
        </div>
        <div class="stat-icon" style="color: var(--primary-gold)">
          <i data-lucide="zap"></i>
        </div>
      </div>
    </div>

    <!-- Main Dashboard Charts Grid -->
    <div class="grid-container grid-cols-2" style="margin-bottom: 24px;">
      <!-- Runs Trend Chart -->
      <div class="glassmorphic chart-card">
        <div class="chart-header">
          <h3>IPL Scoring Trends (Year-on-Year)</h3>
          <span style="font-size: 11px; color: var(--text-secondary);">Total runs scored per season</span>
        </div>
        <div id="runs-chart"></div>
      </div>

      <!-- Matches and boundaries comparison -->
      <div class="glassmorphic chart-card">
        <div class="chart-header">
          <h3>Average Runs Per Match by Season</h3>
          <span style="font-size: 11px; color: var(--text-secondary);">Indicates batting dominance trends</span>
        </div>
        <div id="avg-runs-chart"></div>
      </div>
    </div>

    <!-- Overview details and tournament timeline -->
    <div class="glassmorphic">
      <div class="chart-header">
        <h3>IPL Hall of Records & Highlights</h3>
      </div>
      <div style="color: var(--text-secondary); font-size: 14px; line-height: 1.6;">
        <p style="margin-bottom: 12px;">
          Welcome to the **IPL Stat Vault**, an advanced data analytics dashboard capturing every delivery bowled in the Indian Premier League since its inaugural season in **2008**.
        </p>
        <p style="margin-bottom: 12px;">
          Our database indexes <strong>${formatNum(totals.matches_count)} matches</strong>, <strong>${formatNum(totals.total_wickets)} wickets</strong>, and over <strong>${formatNum(totals.total_sixes)} sixes</strong>. Through this dashboard, you can browse tournament stands by season, dive deep into player statistics, compare franchises, or view detailed scorecards and partnership metrics.
        </p>
        <div class="grid-container grid-cols-3" style="margin-top: 20px; gap: 16px;">
          <div style="background: rgba(255,255,255,0.02); padding: 16px; border-radius: 8px; border: 1px solid var(--border-color);">
            <h4 style="color: var(--primary-gold); font-family: var(--font-display); font-weight:600; margin-bottom: 6px;">Season Summaries</h4>
            <p style="font-size: 12px;">Browse detailed league tables, orange/purple cap winners, and match histories for any specific year.</p>
          </div>
          <div style="background: rgba(255,255,255,0.02); padding: 16px; border-radius: 8px; border: 1px solid var(--border-color);">
            <h4 style="color: var(--primary-purple); font-family: var(--font-display); font-weight:600; margin-bottom: 6px;">Player Analytics</h4>
            <p style="font-size: 12px;">Search batting and bowling profiles, view seasonal scoring splits, dismissal charts, and favorite opponents.</p>
          </div>
          <div style="background: rgba(255,255,255,0.02); padding: 16px; border-radius: 8px; border: 1px solid var(--border-color);">
            <h4 style="color: var(--primary-blue); font-family: var(--font-display); font-weight:600; margin-bottom: 6px;">Franchise Matchups</h4>
            <p style="font-size: 12px;">Select any two teams to compare head-to-head records, win rates, and review their history of encounters.</p>
          </div>
        </div>
      </div>
    </div>
  `;

  refreshIcons();

  // Draw Charts
  renderCharts(trends);
}

function renderCharts(trends) {
  const categories = trends.map(t => t.season);
  const runs = trends.map(t => t.runs);
  const avgRuns = trends.map(t => Math.round(t.runs / t.matches));

  // Chart 1: Total Runs per Season (Area Chart)
  const runsOptions = {
    chart: {
      type: 'area',
      height: 300,
      toolbar: { show: false },
      background: 'transparent',
      foreColor: '#8a9ba8'
    },
    colors: ['#00d2ff'],
    fill: {
      type: 'gradient',
      gradient: {
        shadeIntensity: 1,
        opacityFrom: 0.45,
        opacityTo: 0.05,
        stops: [0, 95, 100]
      }
    },
    dataLabels: { enabled: false },
    stroke: { curve: 'smooth', width: 3 },
    series: [{
      name: 'Total Runs',
      data: runs
    }],
    xaxis: {
      categories: categories,
      axisBorder: { show: false },
      axisTicks: { show: false }
    },
    yaxis: {
      labels: {
        formatter: (val) => new Intl.NumberFormat('en-IN').format(val)
      }
    },
    grid: {
      borderColor: 'rgba(255,255,255,0.05)',
      strokeDashArray: 4
    },
    tooltip: { theme: 'dark' }
  };

  const chart1 = new ApexCharts(document.querySelector("#runs-chart"), runsOptions);
  chart1.render();

  // Chart 2: Average Runs per Match (Bar Chart)
  const avgRunsOptions = {
    chart: {
      type: 'bar',
      height: 300,
      toolbar: { show: false },
      background: 'transparent',
      foreColor: '#8a9ba8'
    },
    colors: ['#f4be41'],
    plotOptions: {
      bar: {
        borderRadius: 4,
        columnWidth: '55%',
        distributed: false
      }
    },
    dataLabels: { enabled: false },
    series: [{
      name: 'Average Runs/Match',
      data: avgRuns
    }],
    xaxis: {
      categories: categories,
      axisBorder: { show: false },
      axisTicks: { show: false }
    },
    grid: {
      borderColor: 'rgba(255,255,255,0.05)',
      strokeDashArray: 4
    },
    tooltip: { theme: 'dark' }
  };

  const chart2 = new ApexCharts(document.querySelector("#avg-runs-chart"), avgRunsOptions);
  chart2.render();
}
