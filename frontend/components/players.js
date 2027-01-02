import { fetchApi, showLoader, hideLoader, refreshIcons, escapeHtml } from '../app.js';
import { openPlayerProfileModal } from './playermodal.js';

// State management for players leaderboard view
const playerViewState = {
  activeTab: 'batting', // 'batting' or 'bowling'
  searchQuery: '',
  battingSort: 'runs',
  bowlingSort: 'wickets',
  page: 1,
  limit: 15,
  cachedData: []
};

let debounceTimer = null;

export async function renderPlayers(container) {
  // Render structure
  container.innerHTML = `
    <!-- Top Filter Bar & Search -->
    <div class="glassmorphic" style="margin-bottom: 24px;">
      <div class="search-container">
        <!-- Search bar -->
        <div class="search-input-wrapper">
          <i data-lucide="search"></i>
          <input type="text" id="player-search-input" placeholder="Search batsman or bowler by name..." value="${escapeHtml(playerViewState.searchQuery)}">
        </div>

        <!-- Sort selector -->
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-family: var(--font-display); font-size:12px; font-weight:600; color:var(--text-secondary);">Sort By:</span>
          <div class="select-wrapper" id="sort-selector-wrapper">
            <!-- Dynamic sorting options based on tab selection -->
          </div>
        </div>
      </div>

      <!-- Tab Buttons -->
      <div class="tab-buttons" style="margin-bottom: 0;">
        <button class="tab-btn ${playerViewState.activeTab === 'batting' ? 'active' : ''}" id="tab-batting-btn">Batting Leaderboard</button>
        <button class="tab-btn ${playerViewState.activeTab === 'bowling' ? 'active' : ''}" id="tab-bowling-btn">Bowling Leaderboard</button>
      </div>
    </div>

    <!-- Leaderboard Content -->
    <div class="glassmorphic" id="leaderboard-table-panel">
      <!-- Tables injected -->
    </div>
  `;

  // Attach search events
  const searchInput = document.getElementById('player-search-input');
  searchInput.addEventListener('input', (e) => {
    playerViewState.searchQuery = e.target.value;
    playerViewState.page = 1; // Reset to page 1 on search
    
    // Simple debounce to prevent thrashing API
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      loadLeaderboard();
    }, 300);
  });

  // Attach Tab switcher events
  const tabBattingBtn = document.getElementById('tab-batting-btn');
  const tabBowlingBtn = document.getElementById('tab-bowling-btn');

  tabBattingBtn.addEventListener('click', () => {
    if (playerViewState.activeTab !== 'batting') {
      playerViewState.activeTab = 'batting';
      tabBattingBtn.classList.add('active');
      tabBowlingBtn.classList.remove('active');
      playerViewState.page = 1;
      updateSortSelector();
      loadLeaderboard();
    }
  });

  tabBowlingBtn.addEventListener('click', () => {
    if (playerViewState.activeTab !== 'bowling') {
      playerViewState.activeTab = 'bowling';
      tabBowlingBtn.classList.add('active');
      tabBattingBtn.classList.remove('active');
      playerViewState.page = 1;
      updateSortSelector();
      loadLeaderboard();
    }
  });

  // Update sorting selector and run first load
  updateSortSelector();
  await loadLeaderboard();
}

function updateSortSelector() {
  const wrapper = document.getElementById('sort-selector-wrapper');
  if (!wrapper) return;

  if (playerViewState.activeTab === 'batting') {
    wrapper.innerHTML = `
      <select id="leaderboard-sort-select" class="custom-select">
        <option value="runs" ${playerViewState.battingSort === 'runs' ? 'selected' : ''}>Total Runs</option>
        <option value="average" ${playerViewState.battingSort === 'average' ? 'selected' : ''}>Batting Average</option>
        <option value="strike_rate" ${playerViewState.battingSort === 'strike_rate' ? 'selected' : ''}>Strike Rate</option>
        <option value="matches" ${playerViewState.battingSort === 'matches' ? 'selected' : ''}>Matches Played</option>
        <option value="fifties" ${playerViewState.battingSort === 'fifties' ? 'selected' : ''}>Fifties (50s)</option>
        <option value="hundreds" ${playerViewState.battingSort === 'hundreds' ? 'selected' : ''}>Hundreds (100s)</option>
        <option value="sixes" ${playerViewState.battingSort === 'sixes' ? 'selected' : ''}>Total Sixes</option>
      </select>
    `;
  } else {
    wrapper.innerHTML = `
      <select id="leaderboard-sort-select" class="custom-select">
        <option value="wickets" ${playerViewState.bowlingSort === 'wickets' ? 'selected' : ''}>Total Wickets</option>
        <option value="economy" ${playerViewState.bowlingSort === 'economy' ? 'selected' : ''}>Economy Rate</option>
        <option value="average" ${playerViewState.bowlingSort === 'average' ? 'selected' : ''}>Bowling Average</option>
        <option value="strike_rate" ${playerViewState.bowlingSort === 'strike_rate' ? 'selected' : ''}>Strike Rate</option>
        <option value="matches" ${playerViewState.bowlingSort === 'matches' ? 'selected' : ''}>Matches Played</option>
        <option value="four_w" ${playerViewState.bowlingSort === 'four_w' ? 'selected' : ''}>4-Wicket Hauls</option>
        <option value="five_w" ${playerViewState.bowlingSort === 'five_w' ? 'selected' : ''}>5-Wicket Hauls</option>
      </select>
    `;
  }

  // Attach change event
  const select = document.getElementById('leaderboard-sort-select');
  select.addEventListener('change', (e) => {
    if (playerViewState.activeTab === 'batting') {
      playerViewState.battingSort = e.target.value;
    } else {
      playerViewState.bowlingSort = e.target.value;
    }
    playerViewState.page = 1;
    loadLeaderboard();
  });
}

// We cache the raw full leaderboards after the first fetch to avoid refetching static files on every search/sort keypress
let rawBattingData = null;
let rawBowlingData = null;

async function loadLeaderboard() {
  const panel = document.getElementById('leaderboard-table-panel');
  if (!panel) return;

  showLoader();

  try {
    const isBatting = playerViewState.activeTab === 'batting';
    
    // Fetch raw list once
    let rawList = [];
    if (isBatting) {
      if (!rawBattingData) {
        rawBattingData = await fetchApi('/api/stats/batsmen');
      }
      rawList = rawBattingData || [];
    } else {
      if (!rawBowlingData) {
        rawBowlingData = await fetchApi('/api/stats/bowlers');
      }
      rawList = rawBowlingData || [];
    }

    // Perform client-side filter
    let filtered = [...rawList];
    if (playerViewState.searchQuery) {
      const q = playerViewState.searchQuery.toLowerCase();
      filtered = filtered.filter(p => p.name.toLowerCase().includes(q));
    }

    // Perform client-side sort
    const sortCol = isBatting ? playerViewState.battingSort : playerViewState.bowlingSort;
    filtered.sort((a, b) => {
      // In cricket, lower is better for bowler economy, average, strike_rate
      let isAscending = false;
      if (!isBatting && (sortCol === 'economy' || sortCol === 'average' || sortCol === 'strike_rate')) {
        isAscending = true;
      }
      
      const valA = parseFloat(a[sortCol]) || 0;
      const valB = parseFloat(b[sortCol]) || 0;
      
      return isAscending ? valA - valB : valB - valA;
    });

    playerViewState.cachedData = filtered;
    renderTable();
  } catch (error) {
    console.error('Error loading leaderboard:', error);
    panel.innerHTML = `<p style="text-align:center; padding: 20px; color: var(--accent-red);">Error loading leaderboard data.</p>`;
  } finally {
    hideLoader();
  }
}

function renderTable() {
  const panel = document.getElementById('leaderboard-table-panel');
  if (!panel) return;

  const isBatting = playerViewState.activeTab === 'batting';
  const data = playerViewState.cachedData;

  // Pagination calculation
  const totalItems = data.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / playerViewState.limit));
  const startIdx = (playerViewState.page - 1) * playerViewState.limit;
  const pageData = data.slice(startIdx, startIdx + playerViewState.limit);

  let tableHtml = '';

  if (pageData.length === 0) {
    tableHtml = `
      <div style="text-align: center; padding: 40px; color: var(--text-secondary);">
        <i data-lucide="users" style="width: 48px; height: 48px; margin-bottom: 12px; opacity: 0.3;"></i>
        <p>No players matched your search criteria.</p>
      </div>
    `;
    panel.innerHTML = tableHtml;
    refreshIcons();
    return;
  }

  if (isBatting) {
    // Batting Table
    tableHtml = `
      <div class="table-container">
        <table class="custom-table">
          <thead>
            <tr>
              <th style="width: 60px;">Rank</th>
              <th>Player Batter</th>
              <th class="text-right">Matches</th>
              <th class="text-right">Runs</th>
              <th class="text-right">Average</th>
              <th class="text-right">Strike Rate</th>
              <th class="text-right">100s / 50s</th>
              <th class="text-right">Fours</th>
              <th class="text-right">Sixes</th>
            </tr>
          </thead>
          <tbody>
            ${pageData.map((p, idx) => `
              <tr class="player-row" data-name="${p.name}" style="cursor: pointer;">
                <td style="font-weight: 600; color: var(--text-muted);">${startIdx + idx + 1}</td>
                <td style="font-weight: 600; color: #fff;">${p.name}</td>
                <td class="text-right">${p.matches}</td>
                <td class="text-right" style="color: var(--primary-gold); font-weight: 600;">${p.runs}</td>
                <td class="text-right">${p.average || '0.00'}</td>
                <td class="text-right">${p.strike_rate || '0.00'}</td>
                <td class="text-right">${p.hundreds} / ${p.fifties}</td>
                <td class="text-right">${p.fours}</td>
                <td class="text-right">${p.sixes}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else {
    // Bowling Table
    tableHtml = `
      <div class="table-container">
        <table class="custom-table">
          <thead>
            <tr>
              <th style="width: 60px;">Rank</th>
              <th>Player Bowler</th>
              <th class="text-right">Matches</th>
              <th class="text-right">Wickets</th>
              <th class="text-right">Economy</th>
              <th class="text-right">Average</th>
              <th class="text-right">Strike Rate</th>
              <th class="text-right">4w / 5w</th>
              <th class="text-right">Runs Conc</th>
            </tr>
          </thead>
          <tbody>
            ${pageData.map((p, idx) => `
              <tr class="player-row" data-name="${p.name}" style="cursor: pointer;">
                <td style="font-weight: 600; color: var(--text-muted);">${startIdx + idx + 1}</td>
                <td style="font-weight: 600; color: #fff;">${p.name}</td>
                <td class="text-right">${p.matches}</td>
                <td class="text-right" style="color: var(--primary-purple); font-weight: 600;">${p.wickets}</td>
                <td class="text-right">${p.economy || '0.00'}</td>
                <td class="text-right">${p.average || '0.00'}</td>
                <td class="text-right">${p.strike_rate || '0.00'}</td>
                <td class="text-right">${p.four_w} / ${p.five_w}</td>
                <td class="text-right">${p.runs_conceded}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // Pagination controls
  tableHtml += `
    <div class="pagination">
      <button class="pagination-btn" id="prev-page-btn" ${playerViewState.page === 1 ? 'disabled' : ''}>
        <i data-lucide="chevron-left"></i>
      </button>
      <span class="pagination-info">Page ${playerViewState.page} of ${totalPages} (Total: ${totalItems})</span>
      <button class="pagination-btn" id="next-page-btn" ${playerViewState.page === totalPages ? 'disabled' : ''}>
        <i data-lucide="chevron-right"></i>
      </button>
    </div>
  `;

  panel.innerHTML = tableHtml;
  refreshIcons();

  // Attach pagination events
  const prevBtn = document.getElementById('prev-page-btn');
  const nextBtn = document.getElementById('next-page-btn');

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (playerViewState.page > 1) {
        playerViewState.page--;
        renderTable();
      }
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (playerViewState.page < totalPages) {
        playerViewState.page++;
        renderTable();
      }
    });
  }

  // Attach player row click handlers to open profile modals
  const rows = panel.querySelectorAll('.player-row');
  rows.forEach(r => {
    r.addEventListener('click', () => {
      const name = r.getAttribute('data-name');
      openPlayerProfileModal(name);
    });
  });
}
