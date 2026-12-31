import { fetchApi, showLoader, hideLoader, openPlayerModal, esc } from '../app.js';
import { selectBatsmanForSimulator, renderPredictions } from './predictions.js';

export async function openPlayerProfileModal(playerName) {
  showLoader();

  try {
    let batData = null;
    let bowlData = null;

    try {
      batData = await fetchApi(`/api/stats/batsman/${encodeURIComponent(playerName)}`);
    } catch(e) {
      // Ignore
    }

    try {
      bowlData = await fetchApi(`/api/stats/bowler/${encodeURIComponent(playerName)}`);
    } catch(e) {
      // Ignore
    }

    if (!batData && !bowlData) {
      alert("No statistics found for player: " + playerName);
      return;
    }

    let modalHtml = `
      <div class="player-profile-header">
        <div class="player-profile-icon">
          <i data-lucide="user"></i>
        </div>
        <div class="player-profile-title">
          <h3>${playerName}</h3>
          <span style="display:block; margin-bottom: 6px;">
            ${batData ? 'Batter' : ''} 
            ${batData && bowlData ? '•' : ''} 
            ${bowlData ? 'Bowler' : ''}
          </span>
          ${batData ? `
            <button id="modal-trigger-ai-sim" class="custom-select" style="font-size: 11px; padding: 6px 12px; background: linear-gradient(135deg, var(--ipl-purple) 0%, var(--ipl-blue) 100%); color: #fff; font-weight: 800; border: none; border-radius: 8px; cursor: pointer; display: flex; align-items: center; gap: 5px; box-shadow: 0 4px 10px rgba(var(--ipl-purple-rgb), 0.2);">
              <i data-lucide="cpu" style="width: 12px; height: 12px; color: #fff;"></i>
              Run AI Predictor
            </button>
          ` : ''}
        </div>
      </div>
    `;

    // Tab splits or side-by-side splits
    modalHtml += `<div class="player-grid-splits">`;

    // COLUMN 1: Detailed tables
    modalHtml += `<div style="display: flex; flex-direction: column; gap: 20px;">`;

    if (batData) {
      const ov = batData.overall;
      const batAvg = ov.dismissals > 0 ? (ov.runs / ov.dismissals).toFixed(2) : ov.runs.toFixed(2);
      const batSr = ov.balls > 0 ? (ov.runs * 100 / ov.balls).toFixed(2) : '0.00';

      modalHtml += `
        <div>
          <h4 class="modal-section-title" style="margin-top:0;">Batting Statistics</h4>
          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 15px;">
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Matches</span>
              <div style="font-size: 16px; font-weight: 700; color: #fff; margin-top: 2px;">${ov.matches}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Runs</span>
              <div style="font-size: 16px; font-weight: 700; color: var(--primary-gold); margin-top: 2px;">${ov.runs}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Average</span>
              <div style="font-size: 16px; font-weight: 700; color: #fff; margin-top: 2px;">${batAvg}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">SR</span>
              <div style="font-size: 16px; font-weight: 700; color: #fff; margin-top: 2px;">${batSr}</div>
            </div>
          </div>
          
          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px;">
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">100s / 50s</span>
              <div style="font-size: 14px; font-weight: 600; color: #fff; margin-top: 2px;">${ov.hundreds} / ${ov.fifties}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">4s / 6s</span>
              <div style="font-size: 14px; font-weight: 600; color: #fff; margin-top: 2px;">${ov.fours} / ${ov.sixes}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Balls</span>
              <div style="font-size: 14px; font-weight: 600; color: #fff; margin-top: 2px;">${ov.balls}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Outs</span>
              <div style="font-size: 14px; font-weight: 600; color: #fff; margin-top: 2px;">${ov.dismissals}</div>
            </div>
          </div>

          <!-- Season Wise Batting Table -->
          <span style="font-size: 11px; font-weight:700; color: var(--text-secondary); margin-bottom: 6px; display:block;">Season Breakdown</span>
          <div class="table-container" style="max-height: 200px; overflow-y: auto; margin-top: 0;">
            <table class="custom-table" style="font-size: 12px;">
              <thead>
                <tr>
                  <th>Season</th>
                  <th class="text-right">Mat</th>
                  <th class="text-right">Runs</th>
                  <th class="text-right">Avg</th>
                  <th class="text-right">SR</th>
                  <th class="text-right">50/100</th>
                </tr>
              </thead>
              <tbody>
                ${batData.seasons.map(s => {
                  const avg = s.dismissals > 0 ? (s.runs / s.dismissals).toFixed(1) : s.runs.toFixed(1);
                  const sr = s.balls > 0 ? (s.runs * 100 / s.balls).toFixed(1) : '0.0';
                  return `
                    <tr>
                      <td style="font-weight: 600; color: #fff;">${s.season}</td>
                      <td class="text-right">${s.matches}</td>
                      <td class="text-right" style="color: var(--primary-gold); font-weight:700;">${s.runs}</td>
                      <td class="text-right">${avg}</td>
                      <td class="text-right">${sr}</td>
                      <td class="text-right">${s.fifties}/${s.hundreds}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    if (bowlData) {
      const ov = bowlData.overall;
      const overs = `${Math.floor(ov.balls / 6)}.${ov.balls % 6}`;
      const economy = ov.balls > 0 ? (ov.runs_conceded * 6 / ov.balls).toFixed(2) : '0.00';
      const bowlAvg = ov.wickets > 0 ? (ov.runs_conceded / ov.wickets).toFixed(2) : '0.00';
      const bowlSr = ov.wickets > 0 ? (ov.balls / ov.wickets).toFixed(2) : '0.00';

      modalHtml += `
        <div style="margin-top: 15px;">
          <h4 class="modal-section-title" style="margin-top:0;">Bowling Statistics</h4>
          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 15px;">
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Matches</span>
              <div style="font-size: 16px; font-weight: 700; color: #fff; margin-top: 2px;">${ov.matches}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Wickets</span>
              <div style="font-size: 16px; font-weight: 700; color: var(--primary-purple); margin-top: 2px;">${ov.wickets}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Economy</span>
              <div style="font-size: 16px; font-weight: 700; color: #fff; margin-top: 2px;">${economy}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Average</span>
              <div style="font-size: 16px; font-weight: 700; color: #fff; margin-top: 2px;">${bowlAvg}</div>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px;">
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Overs</span>
              <div style="font-size: 14px; font-weight: 600; color: #fff; margin-top: 2px;">${overs}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">Runs Conc</span>
              <div style="font-size: 14px; font-weight: 600; color: #fff; margin-top: 2px;">${ov.runs_conceded}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">4w / 5w</span>
              <div style="font-size: 14px; font-weight: 600; color: #fff; margin-top: 2px;">${ov.four_w} / ${ov.five_w}</div>
            </div>
            <div style="background: rgba(255,255,255,0.02); padding: 8px; border-radius: 6px; text-align: center; border: 1px solid var(--border-color);">
              <span style="font-size: 10px; color: var(--text-secondary); text-transform: uppercase;">SR</span>
              <div style="font-size: 14px; font-weight: 600; color: #fff; margin-top: 2px;">${bowlSr}</div>
            </div>
          </div>

          <!-- Season Wise Bowling Table -->
          <span style="font-size: 11px; font-weight:700; color: var(--text-secondary); margin-bottom: 6px; display:block;">Season Breakdown</span>
          <div class="table-container" style="max-height: 200px; overflow-y: auto; margin-top: 0;">
            <table class="custom-table" style="font-size: 12px;">
              <thead>
                <tr>
                  <th>Season</th>
                  <th class="text-right">Mat</th>
                  <th class="text-right">Wkts</th>
                  <th class="text-right">Econ</th>
                  <th class="text-right">Avg</th>
                  <th class="text-right">Overs</th>
                </tr>
              </thead>
              <tbody>
                ${bowlData.seasons.map(s => {
                  const econ = s.balls > 0 ? (s.runs_conceded * 6 / s.balls).toFixed(1) : '0.0';
                  const avg = s.wickets > 0 ? (s.runs_conceded / s.wickets).toFixed(1) : '0.0';
                  const o = `${Math.floor(s.balls / 6)}.${s.balls % 6}`;
                  return `
                    <tr>
                      <td style="font-weight: 600; color: #fff;">${s.season}</td>
                      <td class="text-right">${s.matches}</td>
                      <td class="text-right" style="color: var(--primary-purple); font-weight:700;">${s.wickets}</td>
                      <td class="text-right">${econ}</td>
                      <td class="text-right">${avg}</td>
                      <td class="text-right">${o}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    modalHtml += `</div>`; // Close column 1

    // COLUMN 2: Favorite opponents / Dismissals charts
    modalHtml += `<div style="display: flex; flex-direction: column; gap: 20px;">`;

    if (batData && batData.opponents.length > 0) {
      modalHtml += `
        <div>
          <h4 class="modal-section-title" style="margin-top:0;">Performance vs Franchises</h4>
          <div class="table-container" style="max-height: 230px; overflow-y: auto; margin-top: 0;">
            <table class="custom-table" style="font-size: 12px;">
              <thead>
                <tr>
                  <th>Opponent</th>
                  <th class="text-right">Runs</th>
                  <th class="text-right">Avg</th>
                  <th class="text-right">SR</th>
                </tr>
              </thead>
              <tbody>
                ${batData.opponents.slice(0, 8).map(o => {
                  const avg = o.dismissals > 0 ? (o.runs / o.dismissals).toFixed(1) : o.runs.toFixed(1);
                  const sr = o.balls > 0 ? (o.runs * 100 / o.balls).toFixed(1) : '0.0';
                  return `
                    <tr>
                      <td style="font-weight: 600; color: #fff;">${o.opponent.split(' ').map(w => w[0]).join('') || o.opponent} <span style="font-size:10px; color:var(--text-secondary)">(${o.matches}m)</span></td>
                      <td class="text-right" style="color: var(--primary-gold);">${o.runs}</td>
                      <td class="text-right">${avg}</td>
                      <td class="text-right">${sr}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    if (bowlData && bowlData.opponents.length > 0) {
      modalHtml += `
        <div style="margin-top: 10px;">
          <h4 class="modal-section-title" style="margin-top:0;">Bowling vs Franchises</h4>
          <div class="table-container" style="max-height: 230px; overflow-y: auto; margin-top: 0;">
            <table class="custom-table" style="font-size: 12px;">
              <thead>
                <tr>
                  <th>Opponent</th>
                  <th class="text-right">Wkts</th>
                  <th class="text-right">Econ</th>
                  <th class="text-right">Avg</th>
                </tr>
              </thead>
              <tbody>
                ${bowlData.opponents.slice(0, 8).map(o => {
                  const econ = o.balls > 0 ? (o.runs_conceded * 6 / o.balls).toFixed(1) : '0.0';
                  const avg = o.wickets > 0 ? (o.runs_conceded / o.wickets).toFixed(1) : '0.0';
                  return `
                    <tr>
                      <td style="font-weight: 600; color: #fff;">${o.opponent.split(' ').map(w => w[0]).join('') || o.opponent} <span style="font-size:10px; color:var(--text-secondary)">(${o.matches}m)</span></td>
                      <td class="text-right" style="color: var(--primary-purple);">${o.wickets}</td>
                      <td class="text-right">${econ}</td>
                      <td class="text-right">${avg}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    modalHtml += `</div>`; // Close column 2
    modalHtml += `</div>`; // Close player-grid-splits

    // Predictions Section (Full Width, below the stats)
    modalHtml += `
      <div style="margin-top: 30px; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 25px;">
        <h4 style="font-family: var(--font-display); font-size: 16px; font-weight: 800; color: #fff; margin-top: 0; display: flex; align-items: center; gap: 8px;">
          <i data-lucide="message-square" style="color: var(--ipl-gold); width: 18px; height: 18px;"></i>
          My Predictions for ${playerName}
        </h4>
        
        <!-- List of predictions for this specific player -->
        <div id="modal-player-predictions-list" style="display: flex; flex-direction: column; gap: 10px; margin-top: 15px; margin-bottom: 20px;">
          <!-- Injected dynamically -->
        </div>

        <!-- Cast prediction inline form -->
        <div style="display: flex; gap: 12px; align-items: stretch;">
          <input type="text" id="modal-pred-input" placeholder="Type a prediction (e.g. Will hit the fastest fifty in 2027)..." 
            style="flex: 1; background: rgba(6,7,10,0.6); border: 1px solid rgba(255,255,255,0.06); border-radius: 10px; padding: 12px 18px; color: #fff; font-family: var(--font-body); font-size: 13.5px; outline: none; transition: var(--transition-fast);">
          <button id="modal-pred-save-btn" class="custom-select" style="background: linear-gradient(135deg, var(--ipl-gold) 0%, var(--ipl-purple) 100%); color: #000; font-weight: 800; border: none; border-radius: 10px; padding: 0 24px; cursor: pointer; display: flex; align-items: center; gap: 6px;">
            <i data-lucide="plus" style="width: 16px; height: 16px; color: #000;"></i>
            Save
          </button>
        </div>
      </div>
    `;

    openPlayerModal(modalHtml);

    // Dynamic rendering of specific player predictions
    const loadModalPredictions = () => {
      const listContainer = document.getElementById('modal-player-predictions-list');
      if (!listContainer) return;
      
      const allPreds = localStorage.getItem('ipl_predictions') ? JSON.parse(localStorage.getItem('ipl_predictions')) : [];
      const playerPreds = allPreds.filter(p => p.playerName === playerName);
      
      if (playerPreds.length === 0) {
        listContainer.innerHTML = `
          <div style="font-size: 13px; color: var(--txt-body); font-style: italic; padding: 5px 0;">
            No predictions saved for ${playerName} yet. Cast your first prediction below!
          </div>
        `;
        return;
      }
      
      listContainer.innerHTML = playerPreds.map(pred => `
        <div style="background: rgba(255,255,255,0.015); border: 1px solid rgba(255,255,255,0.03); border-radius: 8px; padding: 12px 16px; display: flex; align-items: center; justify-content: space-between; gap: 15px;">
          <p style="font-size: 13.5px; color: #fff; margin: 0; line-height: 1.4; font-weight: 500;">"${esc(pred.text)}"</p>
          <button class="delete-modal-pred-btn" data-id="${esc(pred.id)}" style="background: none; border: none; cursor: pointer; color: var(--txt-muted); display: flex; align-items: center; justify-content: center; padding: 4px; border-radius: 4px; transition: var(--transition-fast);">
            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
          </button>
        </div>
      `).join('');
      
      // Bind delete events
      listContainer.querySelectorAll('.delete-modal-pred-btn').forEach(btn => {
        btn.addEventListener('mouseenter', () => { 
          btn.style.color = 'var(--neon-red)'; 
          btn.style.background = 'rgba(255, 56, 96, 0.08)';
        });
        btn.addEventListener('mouseleave', () => { 
          btn.style.color = 'var(--txt-muted)'; 
          btn.style.background = 'none';
        });
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-id');
          let all = localStorage.getItem('ipl_predictions') ? JSON.parse(localStorage.getItem('ipl_predictions')) : [];
          all = all.filter(p => p.id !== id);
          localStorage.setItem('ipl_predictions', JSON.stringify(all));
          loadModalPredictions();
        });
      });
      
      if (window.lucide) {
        window.lucide.createIcons();
      }
    };

    // Bind event handlers
    loadModalPredictions();

    const saveBtn = document.getElementById('modal-pred-save-btn');
    const inputField = document.getElementById('modal-pred-input');
    
    if (saveBtn && inputField) {
      // Input focus styling
      inputField.addEventListener('focus', () => {
        inputField.style.borderColor = 'var(--ipl-gold)';
        inputField.style.boxShadow = '0 0 10px rgba(var(--ipl-gold-rgb), 0.15)';
      });
      inputField.addEventListener('blur', () => {
        inputField.style.borderColor = 'rgba(255,255,255,0.06)';
        inputField.style.boxShadow = 'none';
      });

      saveBtn.addEventListener('click', () => {
        const text = inputField.value.trim();
        if (!text) return;
        
        const newPred = {
          id: 'pred_' + Date.now(),
          playerName,
          text,
          createdAt: Date.now()
        };
        
        let all = localStorage.getItem('ipl_predictions') ? JSON.parse(localStorage.getItem('ipl_predictions')) : [];
        all.unshift(newPred);
        localStorage.setItem('ipl_predictions', JSON.stringify(all));
        
        inputField.value = '';
        loadModalPredictions();
      });

      // Press Enter to save
      inputField.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          saveBtn.click();
        }
      });
    }

    // Bind AI Predictor trigger
    const aiSimBtn = document.getElementById('modal-trigger-ai-sim');
    if (aiSimBtn) {
      aiSimBtn.addEventListener('click', () => {
        // Close modal
        const modal = document.getElementById('player-modal');
        if (modal) modal.style.display = 'none';
        
        // Setup prediction simulator state
        selectBatsmanForSimulator(playerName);
        
        // Go to predictions view
        if (window.location.hash === '#predictions') {
          const viewport = document.getElementById('view-viewport');
          if (viewport) {
            // Update title and subtitle manually since handleRouting won't run
            const viewTitle = document.getElementById('view-title');
            const viewSubtitle = document.getElementById('view-subtitle');
            if (viewTitle) viewTitle.innerText = 'Predictions Vault';
            if (viewSubtitle) viewSubtitle.innerText = 'Cast and review predictions for your favorite IPL players.';
            renderPredictions(viewport);
          }
        } else {
          window.location.hash = '#predictions';
        }
      });
    }
  } catch (error) {
    console.error('Error rendering player modal:', error);
    alert('Failed to retrieve player analytics.');
  } finally {
    hideLoader();
  }
}
