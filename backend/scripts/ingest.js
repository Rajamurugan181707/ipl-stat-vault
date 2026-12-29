import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import axios from 'axios';
import AdmZip from 'adm-zip';
import sqlite3 from 'sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_URL = 'https://cricsheet.org/downloads/ipl_json.zip';
const BACKEND_DIR = path.resolve(__dirname, '..');
const DB_DIR = path.join(BACKEND_DIR, 'db');
const ZIP_PATH = path.join(DB_DIR, 'ipl_json.zip');
const EXTRACT_DIR = path.join(DB_DIR, 'temp_json');
const DB_PATH = path.join(DB_DIR, 'database.sqlite');
const SCHEMA_PATH = path.join(DB_DIR, 'schema.sql');

// Ensure directories exist
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

// Promisify SQLite methods
const db = new sqlite3.Database(DB_PATH);
const dbRun = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function (err) {
    if (err) reject(err);
    else resolve(this);
  });
});
const dbExec = (sql) => new Promise((resolve, reject) => {
  db.exec(sql, (err) => {
    if (err) reject(err);
    else resolve();
  });
});

async function downloadFile(url, dest) {
  console.log(`Downloading dataset from ${url}...`);
  const response = await axios({
    method: 'GET',
    url: url,
    responseType: 'stream',
  });

  const writer = fs.createWriteStream(dest);
  response.data.pipe(writer);

  return new Promise((resolve, reject) => {
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

function extractZip(zipPath, destDir) {
  console.log(`Extracting ZIP file to ${destDir}...`);
  const zip = new AdmZip(zipPath);
  zip.extractAllTo(destDir, true);
}

async function initializeDatabase() {
  console.log('Initializing database schema...');
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  await dbExec(schema);
}

async function ingestData() {
  const files = fs.readdirSync(EXTRACT_DIR).filter(file => file.endsWith('.json') && file !== 'README.json');
  console.log(`Found ${files.length} match JSON files to ingest.`);

  // Clean existing tables to avoid duplicate entries
  console.log('Cleaning existing database tables...');
  await dbExec('PRAGMA foreign_keys = OFF;');
  await dbExec('DELETE FROM deliveries;');
  await dbExec('DELETE FROM match_players;');
  await dbExec('DELETE FROM matches;');
  await dbExec('PRAGMA foreign_keys = ON;');

  console.log('Starting ingestion... This may take a minute.');
  const startTime = Date.now();

  // Prepare insert statements
  const insertMatchStmt = `
    INSERT INTO matches (
      id, season, date, team1, team2, venue, city, 
      toss_winner, toss_decision, winner, outcome_by_runs, 
      outcome_by_wickets, outcome_result, player_of_match
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const insertDeliveryStmt = `
    INSERT INTO deliveries (
      match_id, innings, over, ball, batter, bowler, non_striker,
      runs_batter, runs_extras, runs_total, extra_type,
      wicket_kind, player_out, fielder
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const insertPlayerStmt = `
    INSERT OR IGNORE INTO match_players (match_id, team, player) VALUES (?, ?, ?)
  `;

  // Start transaction
  await dbExec('BEGIN TRANSACTION;');

  try {
    let processedCount = 0;
    for (const file of files) {
      const matchIdStr = file.replace('.json', '');
      const matchId = parseInt(matchIdStr, 10);
      if (isNaN(matchId)) continue;

      const filePath = path.join(EXTRACT_DIR, file);
      const fileData = fs.readFileSync(filePath, 'utf8');
      const match = JSON.parse(fileData);

      const info = match.info;
      if (!info) continue;

      // Extract match level info
      const season = info.season ? String(info.season) : info.dates[0].substring(0, 4);
      const date = info.dates ? info.dates[0] : 'Unknown';
      const team1 = info.teams[0];
      const team2 = info.teams[1];
      const venue = info.venue || 'Unknown';
      const city = info.city || null;
      const tossWinner = info.toss?.winner || 'Unknown';
      const tossDecision = info.toss?.decision || 'Unknown';
      
      const winner = info.outcome?.winner || null;
      const outcomeByRuns = info.outcome?.by?.runs || null;
      const outcomeByWickets = info.outcome?.by?.wickets || null;
      const outcomeResult = info.outcome?.result || null;
      const playerOfMatch = info.player_of_match ? info.player_of_match[0] : null;

      // Insert Match
      await dbRun(insertMatchStmt, [
        matchId, season, date, team1, team2, venue, city,
        tossWinner, tossDecision, winner, outcomeByRuns,
        outcomeByWickets, outcomeResult, playerOfMatch
      ]);

      // Insert Players (Squad list if available)
      if (info.players) {
        for (const [teamName, playerList] of Object.entries(info.players)) {
          for (const player of playerList) {
            await dbRun(insertPlayerStmt, [matchId, teamName, player]);
          }
        }
      }

      // Loop Innings
      if (match.innings) {
        let inningsIndex = 1;
        for (const inning of match.innings) {
          const battingTeam = inning.team;
          
          // Parse players from innings if squads are not in info.players
          if (!info.players) {
            // We will dynamically add them to match_players
            // Keep track of players we see in deliveries to populate squad afterwards
          }

          if (inning.overs) {
            for (const overObj of inning.overs) {
              const overVal = overObj.over; // 0-indexed
              let ballVal = 1;

              for (const delivery of overObj.deliveries) {
                const batter = delivery.batter;
                const bowler = delivery.bowler;
                const nonStriker = delivery.non_striker;
                
                const runsBatter = delivery.runs?.batter || 0;
                const runsExtras = delivery.runs?.extras || 0;
                const runsTotal = delivery.runs?.total || 0;

                // Extra type
                let extraType = null;
                if (delivery.extras) {
                  extraType = Object.keys(delivery.extras)[0]; // wides, noballs, legbyes, byes, penalty
                }

                // Wickets
                let wicketKind = null;
                let playerOut = null;
                let fielderListStr = null;

                if (delivery.wickets && delivery.wickets.length > 0) {
                  const wicket = delivery.wickets[0];
                  wicketKind = wicket.kind;
                  playerOut = wicket.player_out;

                  if (wicket.fielders) {
                    fielderListStr = wicket.fielders.map(f => f.name).join(', ');
                  }
                }

                // Insert player into match_players if squads were missing from info.players
                if (!info.players) {
                  const bowlingTeam = battingTeam === team1 ? team2 : team1;
                  await dbRun(insertPlayerStmt, [matchId, battingTeam, batter]);
                  await dbRun(insertPlayerStmt, [matchId, battingTeam, nonStriker]);
                  await dbRun(insertPlayerStmt, [matchId, bowlingTeam, bowler]);
                  if (playerOut) {
                    const outPlayerTeam = playerOut === batter || playerOut === nonStriker ? battingTeam : bowlingTeam;
                    await dbRun(insertPlayerStmt, [matchId, outPlayerTeam, playerOut]);
                  }
                }

                // Insert Delivery
                await dbRun(insertDeliveryStmt, [
                  matchId,
                  inningsIndex,
                  overVal,
                  ballVal++,
                  batter,
                  bowler,
                  nonStriker,
                  runsBatter,
                  runsExtras,
                  runsTotal,
                  extraType,
                  wicketKind,
                  playerOut,
                  fielderListStr
                ]);
              }
            }
          }
          inningsIndex++;
        }
      }

      processedCount++;
      if (processedCount % 100 === 0) {
        console.log(`Ingested ${processedCount}/${files.length} matches...`);
      }
    }

    await dbExec('COMMIT;');
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`Successfully completed ingestion of ${processedCount} matches in ${duration} seconds.`);
  } catch (error) {
    console.error('Error during data ingestion, rolling back transaction...', error);
    await dbExec('ROLLBACK;');
    throw error;
  }
}

async function run() {
  try {
    // Download ZIP if it doesn't exist
    if (!fs.existsSync(ZIP_PATH)) {
      await downloadFile(DATA_URL, ZIP_PATH);
    } else {
      console.log('Dataset ZIP already exists, skipping download.');
    }

    // Extract ZIP if extracted files don't exist
    if (!fs.existsSync(EXTRACT_DIR) || fs.readdirSync(EXTRACT_DIR).length < 10) {
      if (fs.existsSync(EXTRACT_DIR)) {
        fs.rmSync(EXTRACT_DIR, { recursive: true, force: true });
      }
      fs.mkdirSync(EXTRACT_DIR, { recursive: true });
      extractZip(ZIP_PATH, EXTRACT_DIR);
    } else {
      console.log('Dataset already extracted, skipping unzip.');
    }

    await initializeDatabase();
    await ingestData();

    // Close DB connection
    db.close();
    console.log('Database ingestion script completed successfully.');
  } catch (error) {
    console.error('Ingestion failed:', error);
    db.close();
    process.exit(1);
  }
}

run();
