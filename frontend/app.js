import { renderDashboard } from './components/dashboard.js';
import { renderSeasons } from './components/seasons.js';
import { renderTeams } from './components/teams.js';
import { renderPlayers } from './components/players.js';
import { renderHeadToHead } from './components/headtohead.js';
import { renderMatchDetail } from './components/matchdetail.js';
import { renderPredictions } from './components/predictions.js';
import { renderInsights } from './components/insights.js';
import { resetScroll } from './components/fx.js';

// Configuration
export const API_BASE = ''; // Relative path because frontend is served on the same host

// DOM Elements
const viewport = document.getElementById('view-viewport');
const loader = document.getElementById('global-loader');
const viewTitle = document.getElementById('view-title');
const viewSubtitle = document.getElementById('view-subtitle');
const menuItems = document.querySelectorAll('.menu-item');
const playerModal = document.getElementById('player-modal');
const playerModalClose = document.getElementById('player-modal-close');

// Global state
const appState = {
  currentView: 'dashboard',
  currentParams: null
};

// Loader Management
export function showLoader() {
  loader.style.display = 'flex';
  loader.style.opacity = '1';
}

export function hideLoader() {
  loader.style.opacity = '0';
  setTimeout(() => {
    loader.style.display = 'none';
  }, 200);
}

// Text typed by a visitor must be escaped before it goes into innerHTML.
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function cleanFilename(name) {
  return name.replace(/\//g, '_').replace(/ /g, '_').replace(/\(/g, '').replace(/\)/g, '').replace(/\./g, '');
}

// Fetch helper mapping to static pre-generated JSON files
export async function fetchApi(endpoint) {
  let fileUrl = '';
  
  // Clean query strings if any
  const [urlPath, queryString] = endpoint.split('?');
  const params = new URLSearchParams(queryString || '');
  
  if (urlPath === '/api/stats/overview') {
    fileUrl = '/data/overview.json';
  } else if (urlPath === '/api/stats/seasons') {
    fileUrl = '/data/seasons.json';
  } else if (urlPath.startsWith('/api/stats/season/')) {
    const season = decodeURIComponent(urlPath.split('/')[4]);
    fileUrl = `/data/seasons/${cleanFilename(season)}.json`;
  } else if (urlPath === '/api/stats/teams') {
    fileUrl = '/data/teams.json';
  } else if (urlPath.startsWith('/api/stats/team/')) {
    const team = decodeURIComponent(urlPath.split('/')[4]);
    fileUrl = `/data/teams/${cleanFilename(team)}.json`;
  } else if (urlPath === '/api/stats/batsmen') {
    fileUrl = '/data/batsmen.json';
  } else if (urlPath === '/api/stats/bowlers') {
    fileUrl = '/data/bowlers.json';
  } else if (urlPath.startsWith('/api/stats/batsman/')) {
    const name = decodeURIComponent(urlPath.split('/')[4]);
    fileUrl = `/data/players/batting/${cleanFilename(name)}.json`;
  } else if (urlPath.startsWith('/api/stats/bowler/')) {
    const name = decodeURIComponent(urlPath.split('/')[4]);
    fileUrl = `/data/players/bowling/${cleanFilename(name)}.json`;
  } else if (urlPath.startsWith('/api/stats/match/')) {
    const id = urlPath.split('/')[4];
    fileUrl = `/data/matches/${id}.json`;
  } else if (urlPath.startsWith('/api/stats/head-to-head')) {
    const t1 = params.get('t1');
    const t2 = params.get('t2');
    fileUrl = `/data/h2h/${cleanFilename(t1)}_vs_${cleanFilename(t2)}.json`;
  } else if (urlPath === '/api/stats/venues') {
    fileUrl = '/data/venues.json';
  } else if (urlPath === '/api/stats/phases') {
    fileUrl = '/data/phases.json';
  } else if (urlPath === '/api/stats/matchups') {
    fileUrl = '/data/matchups.json';
  } else {
    fileUrl = '/' + endpoint.replace(/^\//, ''); // Fallback to absolute root
  }

  try {
    const response = await fetch(fileUrl);
    if (!response.ok) {
      throw new Error(`Failed to load data for: ${fileUrl}`);
    }
    return await response.json();
  } catch (error) {
    console.error('Fetch static data failed for:', endpoint, 'mapped to:', fileUrl, error);
    alert(`Failed to load data file. Ensure the database was dumped successfully.`);
    throw error;
  }
}

// Render dynamic icons
export function refreshIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// Router function
async function handleRouting() {
  const hash = window.location.hash || '#dashboard';
  let view = hash.substring(1);
  let params = null;

  // Check for parameterized routes (e.g. #match/123456)
  if (view.includes('/')) {
    const parts = view.split('/');
    view = parts[0];
    params = parts[1];
  }

  appState.currentView = view;
  appState.currentParams = params;

  // Update active state in sidebar
  menuItems.forEach(item => {
    const dataView = item.getAttribute('data-view');
    if (dataView === view) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Clear viewport and reset Lenis scroll position
  viewport.innerHTML = '';
  resetScroll();
  showLoader();

  try {
    switch (view) {
      case 'dashboard':
        viewTitle.innerText = 'Dashboard';
        viewSubtitle.innerText = 'Every Indian Premier League season in numbers';
        await renderDashboard(viewport);
        break;
      case 'seasons':
        viewTitle.innerText = 'IPL Seasons';
        viewSubtitle.innerText = 'Points standings, tournament caps, and match fixtures season by season.';
        await renderSeasons(viewport, params);
        break;
      case 'teams':
        viewTitle.innerText = 'Franchise Hub';
        viewSubtitle.innerText = 'Explore team rosters, win/loss stats, and historical season performance.';
        await renderTeams(viewport, params);
        break;
      case 'players':
        viewTitle.innerText = 'Player Leaderboards';
        viewSubtitle.innerText = 'All-time statistics of batting and bowling rosters.';
        await renderPlayers(viewport);
        break;
      case 'headtohead':
        viewTitle.innerText = 'Head to Head Analyzer';
        viewSubtitle.innerText = 'Compare any two franchises side-by-side to view historical matchups.';
        await renderHeadToHead(viewport);
        break;
      case 'insights':
        viewTitle.innerText = 'Analytics Lab';
        viewSubtitle.innerText = 'Venue & toss intelligence, T20 phase mastery (Powerplay/Middle/Death), and Batter vs Bowler duels.';
        await renderInsights(viewport);
        break;
      case 'match':
        viewTitle.innerText = 'Match Center';
        viewSubtitle.innerText = `Detailed scorecards and ball-by-ball analysis for Match #${params}`;
        await renderMatchDetail(viewport, params);
        break;
      case 'predictions':
        viewTitle.innerText = 'Predictions Vault';
        viewSubtitle.innerText = 'Cast and review predictions for your favorite IPL players.';
        await renderPredictions(viewport);
        break;
      default:
        // Fallback
        window.location.hash = '#dashboard';
        break;
    }
  } catch (error) {
    viewport.innerHTML = `
      <div class="glassmorphic" style="text-align: center; padding: 40px;">
        <i data-lucide="alert-triangle" style="width: 48px; height: 48px; color: var(--accent-red); margin-bottom: 16px;"></i>
        <h3 style="font-family: var(--font-display); font-size: 20px; color: #fff;">Navigation Failed</h3>
        <p id="nav-error-msg" style="color: var(--text-secondary); margin-top: 8px;"></p>
        <button onclick="window.location.reload()" class="custom-select" style="margin-top: 20px;">Retry Load</button>
      </div>
    `;
    const errEl = document.getElementById('nav-error-msg');
    if (errEl) errEl.textContent = `Error loading view: ${error?.message || 'Unknown error'}`;
    refreshIcons();
  } finally {
    hideLoader();
  }
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

// Global modal helpers
export function openPlayerModal(contentHtml) {
  const contentContainer = document.getElementById('player-modal-content');
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(contentHtml ?? ''), 'text/html');
  doc.querySelectorAll('script, iframe, object, embed').forEach((el) => el.remove());
  contentContainer.replaceChildren(...doc.body.childNodes);
  playerModal.style.display = 'flex';
  refreshIcons();
}

function closePlayerModal() {
  playerModal.style.display = 'none';
}

// Event Listeners
window.addEventListener('hashchange', handleRouting);
window.addEventListener('DOMContentLoaded', () => {
  handleRouting();
  refreshIcons();
});

playerModalClose.addEventListener('click', closePlayerModal);
playerModal.addEventListener('click', (e) => {
  if (e.target === playerModal) {
    closePlayerModal();
  }
});
