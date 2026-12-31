import { fetchApi, refreshIcons } from '../app.js';

export async function renderDashboard(container) {
  const data = await fetchApi('/api/stats/overview');
  const totals = data.totals;
  const trends = data.trends;

  // Format numbers
  const formatNum = (num) => new Intl.NumberFormat('en-IN').format(num);

  container.innerHTML = `
    <div class="stat-row">
      <div class="glassmorphic stat-card">
        <span>Matches</span>
        <h3>${formatNum(totals.matches_count)}</h3>
      </div>
      <div class="glassmorphic stat-card">
        <span>Runs</span>
        <h3>${formatNum(totals.total_runs)}</h3>
      </div>
      <div class="glassmorphic stat-card">
        <span>Wickets</span>
        <h3>${formatNum(totals.total_wickets)}</h3>
      </div>
      <div class="glassmorphic stat-card">
        <span>Sixes</span>
        <h3>${formatNum(totals.total_sixes)}</h3>
      </div>
    </div>

    <div class="glassmorphic chart-card">
      <div class="chart-header">
        <h3>Runs by season</h3>
        <span class="note">${trends[trends.length - 1].season} in gold</span>
      </div>
      <div id="runs-chart"></div>
    </div>

    <div class="glassmorphic chart-card">
      <div class="chart-header">
        <h3>Average runs per match</h3>
      </div>
      <div id="avg-runs-chart"></div>
    </div>

    <div class="glassmorphic">
      <div class="chart-header">
        <h3>Explore</h3>
      </div>
      <a class="explore" href="#seasons"><strong>Seasons</strong><span>League tables, cap winners and match results for each year</span></a>
      <a class="explore" href="#players"><strong>Players</strong><span>Batting and bowling records, season splits and dismissals</span></a>
      <a class="explore" href="#headtohead"><strong>Head to head</strong><span>Compare two franchises and their past matches</span></a>
    </div>
  `;

  refreshIcons();

  // Draw Charts
  renderCharts(trends);
}

function renderCharts(trends) {
  // Short year labels so 19 seasons fit without slanting.
  const split = { '2007/08': '08', '2009/10': '10', '2020/21': '20' };
  const categories = trends.map(t => split[t.season] ?? String(t.season).slice(-2));
  const runs = trends.map(t => t.runs);
  const avgRuns = trends.map(t => Math.round(t.runs / t.matches));
  const base = {
    xaxis: { categories, axisBorder: { show: false }, axisTicks: { show: false }, labels: { rotate: 0, hideOverlappingLabels: true } },
    grid: { borderColor: 'rgba(255,255,255,0.08)' },
    dataLabels: { enabled: false },
    legend: { show: false },
    tooltip: { theme: 'dark', x: { formatter: (_, o) => 'Season ' + trends[o.dataPointIndex].season } }
  };
  const chart = (type, height) => ({ type, height, toolbar: { show: false }, zoom: { enabled: false }, background: 'transparent', foreColor: '#a1a1aa' });

  const runsOptions = {
    ...base,
    chart: chart('bar', 340),
    colors: runs.map((_, i) => (i === runs.length - 1 ? '#f2b632' : '#52525b')),
    plotOptions: { bar: { distributed: true, borderRadius: 2, columnWidth: '60%' } },
    series: [{ name: 'Runs', data: runs }],
    yaxis: { min: 0, labels: { formatter: (v) => new Intl.NumberFormat('en-IN').format(Math.round(v)) } }
  };

  const chart1 = new ApexCharts(document.querySelector("#runs-chart"), runsOptions);
  chart1.render();

  const avgRunsOptions = {
    ...base,
    chart: chart('line', 180),
    colors: ['#d4d4d8'],
    stroke: { width: 2 },
    series: [{ name: 'Average runs per match', data: avgRuns }],
    yaxis: { tickAmount: 3, labels: { formatter: (v) => String(Math.round(v)) } }
  };

  const chart2 = new ApexCharts(document.querySelector("#avg-runs-chart"), avgRunsOptions);
  chart2.render();
}
