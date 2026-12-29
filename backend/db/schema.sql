-- Schema for IPL Statistics SQLite Database

-- Enable foreign keys
PRAGMA foreign_keys = ON;

-- Matches metadata table
CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY,
    season TEXT NOT NULL,
    date TEXT NOT NULL,
    team1 TEXT NOT NULL,
    team2 TEXT NOT NULL,
    venue TEXT NOT NULL,
    city TEXT,
    toss_winner TEXT NOT NULL,
    toss_decision TEXT NOT NULL,
    winner TEXT,
    outcome_by_runs INTEGER,
    outcome_by_wickets INTEGER,
    outcome_result TEXT, -- 'tie', 'no result', or null (normal win)
    player_of_match TEXT
);

-- Ball-by-ball deliveries table
CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    match_id INTEGER NOT NULL,
    innings INTEGER NOT NULL, -- 1 or 2
    over INTEGER NOT NULL, -- 0 to 19 (or more in case of super overs)
    ball INTEGER NOT NULL, -- 1 to 6+ (within the over)
    batter TEXT NOT NULL,
    bowler TEXT NOT NULL,
    non_striker TEXT NOT NULL,
    runs_batter INTEGER NOT NULL,
    runs_extras INTEGER NOT NULL,
    runs_total INTEGER NOT NULL,
    extra_type TEXT, -- 'wides', 'noballs', 'byes', 'legbyes', 'penalty'
    wicket_kind TEXT, -- 'bowled', 'caught', 'lbw', 'run out', 'stumped', 'caught and bowled', etc.
    player_out TEXT,
    fielder TEXT, -- Comma-separated if multiple fielders are involved
    FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
);

-- Match squads and rosters
CREATE TABLE IF NOT EXISTS match_players (
    match_id INTEGER NOT NULL,
    team TEXT NOT NULL,
    player TEXT NOT NULL,
    PRIMARY KEY (match_id, team, player),
    FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
);

-- Indexes for rapid query execution
CREATE INDEX IF NOT EXISTS idx_matches_season ON matches(season);
CREATE INDEX IF NOT EXISTS idx_matches_team1_team2 ON matches(team1, team2);
CREATE INDEX IF NOT EXISTS idx_deliveries_match_id ON deliveries(match_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_batter ON deliveries(batter);
CREATE INDEX IF NOT EXISTS idx_deliveries_bowler ON deliveries(bowler);
CREATE INDEX IF NOT EXISTS idx_match_players_player ON match_players(player);
CREATE INDEX IF NOT EXISTS idx_match_players_match_id ON match_players(match_id);
