import { fetchApi, showLoader, hideLoader, refreshIcons, esc } from '../app.js';
import { openPlayerProfileModal } from './playermodal.js';

// Local storage helper for predictions
function getStoredPredictions() {
  const data = localStorage.getItem('ipl_predictions');
  return data ? JSON.parse(data) : [];
}

function saveStoredPredictions(predictions) {
  localStorage.setItem('ipl_predictions', JSON.stringify(predictions));
}

// Active tab state inside predictions view: 'vault' or 'simulator'
let activeTab = 'vault';
let batsmenList = [];
let selectedBatsmanForSim = '';

export async function renderPredictions(container) {
  showLoader();
  
  try {
    // Get batsmen list for dropdowns
    const batsmen = await fetchApi('/api/stats/batsmen');
    batsmenList = (batsmen || []).sort((a, b) => b.runs - a.runs); // Sort by runs descending
  } catch (error) {
    console.error('Failed to load batsmen list for predictions:', error);
  }

  hideLoader();

  // Render view template with Tab Navigation at top
  container.innerHTML = `
    <div class="glassmorphic animate-fade-in" style="margin-bottom: 24px; padding: 15px 28px;">
      <div class="tab-buttons" style="margin-bottom: 0;">
        <button class="tab-btn ${activeTab === 'vault' ? 'active' : ''}" id="pred-tab-vault-btn">
          <i data-lucide="folder-heart" style="width:16px; height:16px; display:inline-block; vertical-align:-2px; margin-right:6px;"></i>
          Predictions Vault
        </button>
        <button class="tab-btn ${activeTab === 'simulator' ? 'active' : ''}" id="pred-tab-sim-btn">
          <i data-lucide="cpu" style="width:16px; height:16px; display:inline-block; vertical-align:-2px; margin-right:6px;"></i>
          AI Run Predictor Simulator
        </button>
      </div>
    </div>

    <!-- Active Panel Container -->
    <div id="predictions-active-panel" class="animate-fade-in">
      <!-- Dynamic panel injected here -->
    </div>
  `;

  // Attach tab events
  const tabVaultBtn = document.getElementById('pred-tab-vault-btn');
  const tabSimBtn = document.getElementById('pred-tab-sim-btn');

  tabVaultBtn.addEventListener('click', () => {
    if (activeTab !== 'vault') {
      activeTab = 'vault';
      tabVaultBtn.classList.add('active');
      tabSimBtn.classList.remove('active');
      loadVaultPanel();
    }
  });

  tabSimBtn.addEventListener('click', () => {
    if (activeTab !== 'simulator') {
      activeTab = 'simulator';
      tabSimBtn.classList.add('active');
      tabVaultBtn.classList.remove('active');
      loadSimulatorPanel();
    }
  });

  // Load the initial active tab
  if (activeTab === 'vault') {
    loadVaultPanel();
  } else {
    loadSimulatorPanel();
  }
}

// ==========================================
// 1. PREDICTIONS VAULT TAB
// ==========================================
function loadVaultPanel() {
  const panel = document.getElementById('predictions-active-panel');
  if (!panel) return;

  const uniquePlayers = Array.from(new Set(batsmenList.map(b => b.name))).sort();

  panel.innerHTML = `
    <div class="grid-container grid-cols-2">
      <!-- Cast Prediction Form -->
      <div class="glassmorphic" style="align-self: start;">
        <div class="chart-header" style="margin-bottom: 20px; display: flex; align-items: center; gap: 10px;">
          <i data-lucide="plus-circle" style="color: var(--ipl-gold); width: 22px; height: 22px;"></i>
          <h3 style="font-family: var(--font-display); font-size: 19px; font-weight: 800; color: #fff;">Cast New Prediction</h3>
        </div>
        
        <form id="prediction-form" style="display: flex; flex-direction: column; gap: 18px;">
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label for="pred-player-select" style="font-size: 12px; font-weight: 700; color: var(--ipl-gold); text-transform: uppercase; letter-spacing: 0.8px;">Select Player</label>
            <div class="select-wrapper" style="width: 100%;">
              <select id="pred-player-select" class="custom-select" style="width: 100%;" required>
                <option value="" disabled selected>-- Choose a Player --</option>
                ${uniquePlayers.map(name => `<option value="${name}">${name}</option>`).join('')}
              </select>
            </div>
          </div>
          
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label for="pred-text" style="font-size: 12px; font-weight: 700; color: var(--ipl-gold); text-transform: uppercase; letter-spacing: 0.8px;">Your Prediction</label>
            <textarea id="pred-text" placeholder="e.g. Will hit 500+ runs in 2027 or win the Orange Cap..." 
              style="width: 100%; height: 120px; background: rgba(6,7,10,0.6); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 15px; color: #fff; font-family: var(--font-body); font-size: 14px; outline: none; resize: none; transition: var(--transition-fast);" required></textarea>
          </div>
          
          <button type="submit" class="custom-select" style="align-self: flex-start; background: linear-gradient(135deg, var(--ipl-gold) 0%, var(--ipl-purple) 100%); color: #000; font-weight: 800; padding: 12px 28px; border: none; border-radius: 10px; display: flex; align-items: center; gap: 8px; box-shadow: 0 5px 15px rgba(var(--ipl-gold-rgb), 0.25);">
            <i data-lucide="check-circle" style="width: 18px; height: 18px; color: #000;"></i>
            Save Prediction
          </button>
        </form>
      </div>

      <!-- Active Predictions Vault -->
      <div>
        <div class="chart-header" style="margin-bottom: 20px; display: flex; align-items: center; justify-content: space-between;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <i data-lucide="folder-heart" style="color: var(--ipl-purple); width: 22px; height: 22px;"></i>
            <h3 style="font-family: var(--font-display); font-size: 19px; font-weight: 800; color: #fff;">Predictions Vault</h3>
          </div>
          <span class="badge badge-purple" id="predictions-count-badge">0 Active</span>
        </div>
        
        <div id="predictions-list" style="display: flex; flex-direction: column; gap: 16px;">
          <!-- Injected predictions list -->
        </div>
      </div>
    </div>
  `;

  // Focus styles
  const textarea = document.getElementById('pred-text');
  textarea.addEventListener('focus', () => {
    textarea.style.borderColor = 'var(--ipl-gold)';
    textarea.style.boxShadow = '0 0 15px rgba(var(--ipl-gold-rgb), 0.15)';
  });
  textarea.addEventListener('blur', () => {
    textarea.style.borderColor = 'rgba(255,255,255,0.06)';
    textarea.style.boxShadow = 'none';
  });

  // Submit
  const form = document.getElementById('prediction-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const playerSelect = document.getElementById('pred-player-select');
    const predText = document.getElementById('pred-text');
    
    const playerName = playerSelect.value;
    const text = predText.value.trim();
    
    if (!playerName || !text) return;
    
    const newPrediction = {
      id: 'pred_' + Date.now(),
      playerName,
      text,
      createdAt: Date.now()
    };
    
    const predictions = getStoredPredictions();
    predictions.unshift(newPrediction);
    saveStoredPredictions(predictions);
    
    playerSelect.selectedIndex = 0;
    predText.value = '';
    
    renderVaultList();
  });

  renderVaultList();
}

function renderVaultList() {
  const container = document.getElementById('predictions-list');
  const countBadge = document.getElementById('predictions-count-badge');
  if (!container) return;
  
  const predictions = getStoredPredictions();
  countBadge.innerText = `${predictions.length} Active`;
  
  if (predictions.length === 0) {
    container.innerHTML = `
      <div class="glassmorphic" style="text-align: center; padding: 50px 20px; border-style: dashed; border-color: rgba(255, 255, 255, 0.08);">
        <i data-lucide="message-square" style="width: 48px; height: 48px; color: var(--txt-muted); margin-bottom: 16px;"></i>
        <h4 style="font-family: var(--font-display); font-size: 16px; color: #fff;">No predictions cast yet</h4>
        <p style="color: var(--txt-body); font-size: 13.5px; margin-top: 6px;">Choose a player on the left and write your first performance prediction!</p>
      </div>
    `;
    refreshIcons();
    return;
  }
  
  container.innerHTML = predictions.map(pred => {
    const dateStr = new Date(pred.createdAt).toLocaleString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
    
    return `
      <div class="glassmorphic animate-fade-in" style="padding: 20px; display: flex; flex-direction: column; gap: 12px; border-left: 3px solid var(--ipl-purple);">
        <div style="display: flex; align-items: flex-start; justify-content: space-between;">
          <div>
            <span class="badge badge-gold player-link" data-player="${esc(pred.playerName)}" style="cursor: pointer;">
              ${esc(pred.playerName)}
            </span>
            <span style="font-size: 11px; color: var(--txt-muted); display: block; margin-top: 6px;">
              Cast on ${dateStr}
            </span>
          </div>
          <button class="delete-pred-btn" data-id="${esc(pred.id)}" style="background: none; border: none; cursor: pointer; color: var(--txt-muted); padding: 5px; border-radius: 6px; transition: var(--transition-fast);">
            <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
          </button>
        </div>
        <p style="font-size: 14.5px; line-height: 1.5; color: #fff; font-weight: 500;">
          "${esc(pred.text)}"
        </p>
      </div>
    `;
  }).join('');

  // Delete event binding
  container.querySelectorAll('.delete-pred-btn').forEach(btn => {
    btn.addEventListener('mouseenter', () => {
      btn.style.color = 'var(--neon-red)';
      btn.style.background = 'rgba(255, 56, 96, 0.08)';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.color = 'var(--txt-muted)';
      btn.style.background = 'none';
    });
    btn.addEventListener('click', () => {
      const predId = btn.getAttribute('data-id');
      let predictions = getStoredPredictions();
      predictions = predictions.filter(p => p.id !== predId);
      saveStoredPredictions(predictions);
      renderVaultList();
    });
  });

  // Modal linking
  container.querySelectorAll('.player-link').forEach(link => {
    link.addEventListener('click', () => {
      openPlayerProfileModal(link.getAttribute('data-player'));
    });
  });

  refreshIcons();
}

// ==========================================
// 2. AI RUN PREDICTOR SIMULATOR TAB
// ==========================================
function loadSimulatorPanel() {
  const panel = document.getElementById('predictions-active-panel');
  if (!panel) return;

  const franchises = [
    'Chennai Super Kings', 'Mumbai Indians', 'Royal Challengers Bengaluru', 
    'Kolkata Knight Riders', 'Rajasthan Royals', 'Delhi Capitals', 
    'Punjab Kings', 'Sunrisers Hyderabad', 'Gujarat Titans', 'Lucknow Super Giants'
  ];

  panel.innerHTML = `
    <div class="grid-container grid-cols-2">
      <!-- Input Panel -->
      <div class="glassmorphic" style="align-self: start;">
        <div class="chart-header" style="margin-bottom: 20px; display: flex; align-items: center; gap: 10px;">
          <i data-lucide="sliders" style="color: var(--ipl-gold); width: 22px; height: 22px;"></i>
          <h3 style="font-family: var(--font-display); font-size: 19px; font-weight: 800; color: #fff;">Simulator Parameters</h3>
        </div>

        <div style="display: flex; flex-direction: column; gap: 18px;">
          <!-- Batsman -->
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label for="sim-batsman-select" style="font-size: 12px; font-weight: 700; color: var(--ipl-gold); text-transform: uppercase; letter-spacing: 0.8px;">Select Batsman</label>
            <div class="select-wrapper" style="width: 100%;">
              <select id="sim-batsman-select" class="custom-select" style="width: 100%;">
                <option value="" disabled selected>-- Select a Batsman --</option>
                ${batsmenList.map(b => `<option value="${b.name}" ${selectedBatsmanForSim === b.name ? 'selected' : ''}>${b.name} (${b.runs} career runs)</option>`).join('')}
              </select>
            </div>
          </div>

          <!-- Opponent -->
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label for="sim-opponent-select" style="font-size: 12px; font-weight: 700; color: var(--ipl-gold); text-transform: uppercase; letter-spacing: 0.8px;">Opponent Team</label>
            <div class="select-wrapper" style="width: 100%;">
              <select id="sim-opponent-select" class="custom-select" style="width: 100%;">
                ${franchises.map(team => `<option value="${team}">${team}</option>`).join('')}
              </select>
            </div>
          </div>

          <!-- Pitch Conditions -->
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label style="font-size: 12px; font-weight: 700; color: var(--ipl-gold); text-transform: uppercase; letter-spacing: 0.8px;">Pitch / Venue Type</label>
            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;" id="pitch-selectors">
              <button class="custom-select pitch-btn active" data-pitch="flat" style="padding: 10px; text-align: center; justify-content: center;">Flat Track 🏏</button>
              <button class="custom-select pitch-btn" data-pitch="slow" style="padding: 10px; text-align: center; justify-content: center;">Slow / Spin-Friendly 🌀</button>
              <button class="custom-select pitch-btn" data-pitch="green" style="padding: 10px; text-align: center; justify-content: center;">Green Top / Seam 🟢</button>
              <button class="custom-select pitch-btn" data-pitch="balanced" style="padding: 10px; text-align: center; justify-content: center;">Balanced ⚖️</button>
            </div>
          </div>

          <!-- Form Slider -->
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <label style="font-size: 12px; font-weight: 700; color: var(--ipl-gold); text-transform: uppercase; letter-spacing: 0.8px;">Recent Form Index</label>
              <span id="form-display-label" style="font-size: 12px; font-weight: 800; color: var(--ipl-purple);">Good Form (1.1x)</span>
            </div>
            <input type="range" id="form-slider" min="1" max="5" value="4" 
              style="width: 100%; height: 6px; background: rgba(255,255,255,0.08); border-radius: 4px; outline: none; appearance: none; cursor: pointer; transition: background 0.3s;">
            <div style="display: flex; justify-content: space-between; font-size: 10px; color: var(--txt-muted); font-weight: 700;">
              <span>Slumping ❄️</span>
              <span>Cold</span>
              <span>Normal</span>
              <span>Hot</span>
              <span>In The Zone 🔥</span>
            </div>
          </div>

          <button id="run-simulation-btn" class="custom-select" style="margin-top: 10px; background: linear-gradient(135deg, var(--ipl-gold) 0%, var(--ipl-purple) 100%); color: #000; font-weight: 800; padding: 14px; border: none; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 5px 20px rgba(var(--ipl-gold-rgb), 0.35);">
            <i data-lucide="play" style="width: 18px; height: 18px; fill: #000; color: #000;"></i>
            Run AI Match Projection
          </button>
        </div>
      </div>

      <!-- Projection Results Panel -->
      <div id="projection-results-container">
        <div class="glassmorphic" style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; border-style: dashed; border-color: rgba(255, 255, 255, 0.08); min-height: 450px;">
          <i data-lucide="bot" style="width: 58px; height: 58px; color: var(--txt-muted); margin-bottom: 20px; stroke-width: 1.5;"></i>
          <h4 style="font-family: var(--font-display); font-size: 18px; color: #fff; font-weight: 700;">AI Run Predictor</h4>
          <p style="color: var(--txt-body); font-size: 14px; margin-top: 8px; max-width: 310px; line-height: 1.5;">Select a batsman, choose the matchup parameters, and click "Run AI Match Projection" to simulate his runs score, strike rate, milestone probabilities, and impact score!</p>
        </div>
      </div>
    </div>
  `;

  // Bind Pitch selector button behaviors
  const pitchButtons = document.querySelectorAll('.pitch-btn');
  pitchButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      pitchButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Bind Form slider labeling
  const formSlider = document.getElementById('form-slider');
  const formLabel = document.getElementById('form-display-label');
  const formStates = {
    1: { label: 'Slumping ❄️ (0.65x)', color: 'var(--neon-red)' },
    2: { label: 'Cold (0.85x)', color: '#ff8c00' },
    3: { label: 'Average Form (1.00x)', color: 'var(--txt-body)' },
    4: { label: 'Good Form 🔥 (1.12x)', color: 'var(--ipl-purple)' },
    5: { label: 'In The Zone ⚡ (1.30x)', color: 'var(--ipl-gold)' }
  };

  formSlider.addEventListener('input', (e) => {
    const val = e.target.value;
    formLabel.innerText = formStates[val].label;
    formLabel.style.color = formStates[val].color;
  });

  // Run Simulation Button click
  const runBtn = document.getElementById('run-simulation-btn');
  runBtn.addEventListener('click', async () => {
    const batsmanName = document.getElementById('sim-batsman-select').value;
    if (!batsmanName) {
      alert('Please select a batsman first!');
      return;
    }
    
    // Save selected batsman globally for persistence on view re-entry
    selectedBatsmanForSim = batsmanName;

    const opponent = document.getElementById('sim-opponent-select').value;
    const pitch = document.querySelector('.pitch-btn.active').getAttribute('data-pitch');
    const formIndex = parseInt(formSlider.value);

    // Call projection calculator
    await calculateProjection(batsmanName, opponent, pitch, formIndex);
  });

  refreshIcons();
}

async function calculateProjection(batsmanName, opponent, pitch, formIndex) {
  const container = document.getElementById('projection-results-container');
  if (!container) return;

  // Show a glowing loader inside the results box
  container.innerHTML = `
    <div class="glassmorphic" style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 450px;">
      <div class="cricket-ball-spinner" style="margin-bottom: 20px;">
        <div class="seam"></div>
      </div>
      <h4 style="font-family: var(--font-display); font-size: 15px; color: #fff; font-weight:700;">Simulating Innings Projection...</h4>
      <p style="color: var(--txt-body); font-size: 12px; margin-top: 6px;">Querying historical matchups & head-to-head records</p>
    </div>
  `;
  refreshIcons();

  try {
    // Fetch detailed statistics of batsman
    const batData = await fetchApi(`/api/stats/batsman/${encodeURIComponent(batsmanName)}`);
    if (!batData) {
      throw new Error('Stat profiles empty');
    }

    const career = batData.overall;
    const careerAvg = career.dismissals > 0 ? (career.runs / career.dismissals) : career.runs;
    const careerSR = career.balls > 0 ? (career.runs * 100 / career.balls) : 120;

    // Check performance vs selected Opponent
    const oppRecord = batData.opponents.find(o => o.opponent.toLowerCase().includes(opponent.toLowerCase()) || opponent.toLowerCase().includes(o.opponent.toLowerCase()));
    
    let vsOppAvg = careerAvg;
    let vsOppSR = careerSR;
    let hasPlayedOpp = false;

    if (oppRecord) {
      hasPlayedOpp = true;
      vsOppAvg = oppRecord.dismissals > 0 ? (oppRecord.runs / oppRecord.dismissals) : oppRecord.runs;
      vsOppSR = oppRecord.balls > 0 ? (oppRecord.runs * 100 / oppRecord.balls) : careerSR;
    }

    // Mathematical formula weights: 40% career average, 60% head-to-head opponent record
    let baseAvg = hasPlayedOpp ? (careerAvg * 0.4 + vsOppAvg * 0.6) : careerAvg;
    let baseSR = hasPlayedOpp ? (careerSR * 0.4 + vsOppSR * 0.6) : careerSR;

    // Form Multiplier mapping
    const formMultipliers = { 1: 0.65, 2: 0.85, 3: 1.00, 4: 1.12, 5: 1.30 };
    const formMult = formMultipliers[formIndex];

    // Pitch Multipliers
    const pitchMultipliers = {
      flat: { runs: 1.18, sr: 1.15, text: 'Flat pitch boosting run rate and average.' },
      slow: { runs: 0.90, sr: 0.82, text: 'Slow spinning deck decreasing hitting efficiency.' },
      green: { runs: 0.82, sr: 0.90, text: 'Green top offering seam movement, causing early risks.' },
      balanced: { runs: 1.00, sr: 1.00, text: 'Balanced pitch conditions with fair contest.' }
    };
    const pMult = pitchMultipliers[pitch];

    // Calculate simulated results
    let projectedRuns = Math.round(baseAvg * formMult * pMult.runs);
    let projectedSR = Math.round(baseSR * formMult * pMult.sr);
    
    // Safety clamps
    projectedRuns = Math.max(8, Math.min(projectedRuns, 160));
    projectedSR = Math.max(65, Math.min(projectedSR, 260));
    
    const projectedBalls = Math.round((projectedRuns * 100) / projectedSR);

    // Milestone Probabilities calculation
    let fiftiesAndHundreds = (career.fifties || 0) + (career.hundreds || 0);
    let conversionRate = career.matches > 0 ? (fiftiesAndHundreds / career.matches) : 0.20;

    let prob30 = Math.round((conversionRate * 1.5 + 0.2) * formMult * pMult.runs * 100);
    let prob50 = Math.round(conversionRate * formMult * pMult.runs * 100);
    let prob100 = Math.round((career.hundreds / (career.matches || 1)) * 2 * formMult * pMult.runs * 100);

    // Clamps
    prob30 = Math.max(10, Math.min(prob30, 95));
    prob50 = Math.max(5, Math.min(prob50, 85));
    prob100 = Math.max(1, Math.min(prob100, 35));

    // Calculate Innings Impact Rating out of 100
    // Runs weight 60%, Strike Rate weight 40%
    const runScore = (projectedRuns / 120) * 100;
    const srScore = ((projectedSR - 80) / 140) * 100;
    let impactRating = Math.round(runScore * 0.6 + srScore * 0.4);
    impactRating = Math.max(20, Math.min(impactRating, 99));

    // Pitch icon tag helper
    const pitchLabels = { flat: 'Flat Track 🏏', slow: 'Slow Deck 🌀', green: 'Green Top 🟢', balanced: 'Balanced ⚖️' };

    // Format output HTML with animations & custom gauges
    container.innerHTML = `
      <div class="glassmorphic animate-fade-in" style="display: flex; flex-direction: column; gap: 24px;">
        <!-- Simulated Scoreboard Card (Futuristic Neon scoreboard) -->
        <div class="glassmorphic" style="background: linear-gradient(135deg, rgba(16, 22, 33, 0.9) 0%, rgba(6, 7, 10, 0.98) 100%); border: 1px solid rgba(var(--ipl-gold-rgb), 0.35); padding: 22px; position: relative;">
          <!-- Glowing Tag -->
          <div style="position: absolute; top: 12px; right: 12px;">
            <span class="badge badge-gold" style="box-shadow: 0 0 15px rgba(var(--ipl-gold-rgb), 0.35);">AI PROJECTION</span>
          </div>

          <span style="font-size: 11px; color: var(--txt-muted); text-transform: uppercase; font-weight: 700; letter-spacing: 1.5px;">PROJECTED SCORECARD</span>
          <h3 style="font-family: var(--font-display); font-size: 26px; font-weight: 900; color: #fff; margin-top: 8px;">
            ${batsmanName}
          </h3>
          <span style="font-size: 12px; color: var(--ipl-purple); font-weight: 700;">vs ${opponent}</span>
          
          <div style="display: flex; align-items: baseline; gap: 15px; margin-top: 15px; border-top: 1px dashed rgba(255,255,255,0.06); padding-top: 15px;">
            <div style="font-size: 58px; font-family: var(--font-display); font-weight: 900; color: var(--ipl-gold); line-height: 1; text-shadow: 0 0 25px rgba(var(--ipl-gold-rgb), 0.45);">
              ${projectedRuns}
            </div>
            <div style="font-size: 18px; color: var(--txt-body); font-weight: 700;">
              runs off ${projectedBalls} balls
            </div>
          </div>

          <div style="display: flex; justify-content: space-between; margin-top: 15px; font-size: 12px; background: rgba(255,255,255,0.02); padding: 10px 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.03);">
            <div>
              <span style="color: var(--txt-muted); font-weight: 600;">Projected Strike Rate:</span>
              <strong style="color: #fff; font-weight: 700; margin-left: 4px;">${projectedSR}</strong>
            </div>
            <div>
              <span style="color: var(--txt-muted); font-weight: 600;">Innings Impact:</span>
              <strong style="color: var(--ipl-purple); font-weight: 700; margin-left: 4px;">${impactRating}/100</strong>
            </div>
          </div>
        </div>

        <!-- Milestone Probabilities (Glowing Progress bars) -->
        <div>
          <h4 style="font-family: var(--font-display); font-size: 14.5px; font-weight: 800; color: #fff; margin-bottom: 15px;">Performance Probability Breakdown</h4>
          <div style="display: flex; flex-direction: column; gap: 14px;">
            
            <!-- 30+ Score -->
            <div>
              <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 5px; font-weight: 700;">
                <span style="color: var(--txt-body);">Probability of scoring 30+ Runs</span>
                <span style="color: var(--ipl-blue);">${prob30}%</span>
              </div>
              <div class="h2h-bar-bg">
                <div style="height: 100%; width: ${prob30}%; background: linear-gradient(90deg, var(--ipl-blue) 0%, var(--ipl-purple) 100%); border-radius: 6px; box-shadow: 0 0 10px rgba(var(--ipl-blue-rgb), 0.45); transition: width 1.2s ease-out;"></div>
              </div>
            </div>

            <!-- 50+ Score -->
            <div>
              <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 5px; font-weight: 700;">
                <span style="color: var(--txt-body);">Probability of scoring 50+ (Half Century)</span>
                <span style="color: var(--ipl-gold);">${prob50}%</span>
              </div>
              <div class="h2h-bar-bg">
                <div style="height: 100%; width: ${prob50}%; background: linear-gradient(90deg, var(--ipl-purple) 0%, var(--ipl-gold) 100%); border-radius: 6px; box-shadow: 0 0 10px rgba(var(--ipl-purple-rgb), 0.45); transition: width 1.2s ease-out;"></div>
              </div>
            </div>

            <!-- 100+ Score -->
            <div>
              <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 5px; font-weight: 700;">
                <span style="color: var(--txt-body);">Probability of scoring 100+ (Century)</span>
                <span style="color: var(--neon-green);">${prob100}%</span>
              </div>
              <div class="h2h-bar-bg">
                <div style="height: 100%; width: ${prob100}%; background: linear-gradient(90deg, var(--ipl-purple) 0%, var(--neon-green) 100%); border-radius: 6px; box-shadow: 0 0 10px rgba(57, 255, 20, 0.45); transition: width 1.2s ease-out;"></div>
              </div>
            </div>
            
          </div>
        </div>

        <!-- Matchup Notes (AI rationale) -->
        <div style="background: rgba(255,255,255,0.01); border: 1px solid rgba(255,255,255,0.03); border-radius: 12px; padding: 15px 18px;">
          <h5 style="font-family: var(--font-display); font-size: 13px; font-weight: 800; color: var(--ipl-gold); text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px;">AI Simulation Rationale</h5>
          <ul style="font-size: 13px; line-height: 1.5; color: var(--txt-body); padding-left: 15px; display: flex; flex-direction: column; gap: 8px;">
            <li>Batsman career stats: average of <strong>${careerAvg.toFixed(1)}</strong>, strike rate of <strong>${careerSR.toFixed(1)}</strong>.</li>
            ${hasPlayedOpp ? 
              `<li>Head-to-Head record vs <strong>${opponent}</strong>: averages <strong>${vsOppAvg.toFixed(1)}</strong> runs in matches against them. This record forms 60% of the prediction base.</li>` :
              `<li>No previous career outings recorded vs <strong>${opponent}</strong>. Calculation defaulted to overall career indexes.</li>`
            }
            <li>Pitch type adjustment: <strong>${pMult.text}</strong></li>
            <li>Recent form index: <strong>${formStates[formIndex].label}</strong> is applied as a performance weight scale.</li>
          </ul>
        </div>
      </div>
    `;

    refreshIcons();

    // Trigger width transitions after injecting HTML (to make progress bars load nicely)
    setTimeout(() => {
      // Handled automatically via CSS transition
    }, 50);

  } catch (error) {
    console.error('Error generating AI run prediction:', error);
    container.innerHTML = `
      <div class="glassmorphic" style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; border-color: var(--neon-red); min-height: 450px;">
        <i data-lucide="alert-triangle" style="width: 48px; height: 48px; color: var(--neon-red); margin-bottom: 16px;"></i>
        <h4 style="font-family: var(--font-display); font-size: 18px; color: #fff;">Projection Simulation Failed</h4>
        <p style="color: var(--txt-body); font-size: 13.5px; margin-top: 6px;">Ensure that database values are loaded correctly for this batsman.</p>
      </div>
    `;
    refreshIcons();
  }
}

export function selectBatsmanForSimulator(name) {
  selectedBatsmanForSim = name;
  activeTab = 'simulator';
}
