import os
import json
import sqlite3
from analytics_queries import get_venues_analytics, get_phases_analytics, get_matchups_analytics

# Define paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, 'db', 'database.sqlite')
FRONTEND_DIR = os.path.join(os.path.dirname(BASE_DIR), 'frontend')
DATA_DIR = os.path.join(FRONTEND_DIR, 'data')

def query_db(conn, query, args=(), one=False):
    cur = conn.cursor()
    cur.execute(query, args)
    rv = cur.fetchall()
    result = [dict(ix) for ix in rv]
    return (result[0] if result else None) if one else result

def clean_filename(name):
    # Replace unsafe characters for filenames
    return name.replace('/', '_').replace(' ', '_').replace('(', '').replace(')', '').replace('.', '')

def dump_all_data():
    if not os.path.exists(DB_PATH):
        print("Database not found!")
        return

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row

    # Create directories
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(os.path.join(DATA_DIR, 'seasons'), exist_ok=True)
    os.makedirs(os.path.join(DATA_DIR, 'teams'), exist_ok=True)
    os.makedirs(os.path.join(DATA_DIR, 'players', 'batting'), exist_ok=True)
    os.makedirs(os.path.join(DATA_DIR, 'players', 'bowling'), exist_ok=True)
    os.makedirs(os.path.join(DATA_DIR, 'matches'), exist_ok=True)
    os.makedirs(os.path.join(DATA_DIR, 'h2h'), exist_ok=True)

    print("Dumping overview statistics...")
    # 1. Overview
    seasons = query_db(conn, "SELECT DISTINCT season FROM matches ORDER BY season DESC")
    seasons_list = [s['season'] for s in seasons]
    
    totals = query_db(conn, """
        SELECT 
            (SELECT COUNT(*) FROM matches) as matches_count,
            (SELECT SUM(runs_total) FROM deliveries) as total_runs,
            (SELECT COUNT(*) FROM deliveries WHERE wicket_kind IS NOT NULL) as total_wickets,
            (SELECT COUNT(*) FROM deliveries WHERE runs_batter = 6) as total_sixes,
            (SELECT COUNT(*) FROM deliveries WHERE runs_batter = 4) as total_fours
    """, one=True)
    
    runs_trend = query_db(conn, """
        SELECT season, SUM(runs_total) as runs, COUNT(DISTINCT m.id) as matches
        FROM matches m 
        JOIN deliveries d ON m.id = d.match_id
        GROUP BY season
        ORDER BY season ASC
    """)
    
    with open(os.path.join(DATA_DIR, 'overview.json'), 'w', encoding='utf-8') as f:
        json.dump({"seasons": seasons_list, "totals": totals, "trends": runs_trend}, f, indent=2)

    # 2. Seasons list
    with open(os.path.join(DATA_DIR, 'seasons.json'), 'w', encoding='utf-8') as f:
        json.dump(seasons_list, f, indent=2)

    # 3. Seasons details
    print("Dumping season-by-season standings, caps, and matches...")
    for season_val in seasons_list:
        season_clean = clean_filename(season_val)
        
        matches = query_db(conn, """
            SELECT id, team1, team2, winner, outcome_result, outcome_by_runs, outcome_by_wickets
            FROM matches WHERE season = ?
        """, (season_val,))
        
        # Standings
        team_stats = {}
        for m in matches:
            t1, t2 = m['team1'], m['team2']
            for t in (t1, t2):
                if t not in team_stats:
                    team_stats[t] = {"team": t, "played": 0, "won": 0, "lost": 0, "tied": 0, "nr": 0, "points": 0, "runs_scored": 0, "runs_conceded": 0, "balls_faced": 0, "balls_bowled": 0}
            
            ts1, ts2 = team_stats[t1], team_stats[t2]
            ts1['played'] += 1
            ts2['played'] += 1
            
            if m['outcome_result'] == 'no result':
                ts1['nr'] += 1; ts2['nr'] += 1
                ts1['points'] += 1; ts2['points'] += 1
            elif m['outcome_result'] == 'tie' or m['winner'] is None:
                ts1['tied'] += 1; ts2['tied'] += 1
                ts1['points'] += 1; ts2['points'] += 1
            else:
                winner = m['winner']
                loser = t2 if winner == t1 else t1
                team_stats[winner]['won'] += 1
                team_stats[winner]['points'] += 2
                team_stats[loser]['lost'] += 1
        
        # NRR details
        batting_records = query_db(conn, """
            SELECT d.match_id, d.innings, mp.team as batting_team,
                   SUM(d.runs_total) as runs,
                   SUM(CASE WHEN d.extra_type NOT IN ('wides', 'noballs') OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                   SUM(CASE WHEN d.wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as wickets
            FROM deliveries d
            JOIN match_players mp ON d.match_id = mp.match_id AND d.batter = mp.player
            JOIN matches m ON d.match_id = m.id
            WHERE m.season = ?
            GROUP BY d.match_id, d.innings, mp.team
        """, (season_val,))
        
        match_innings_teams = {}
        for r in batting_records:
            mid = r['match_id']
            inn = r['innings']
            team = r['batting_team']
            if mid not in match_innings_teams:
                match_innings_teams[mid] = {}
            match_innings_teams[mid][inn] = {"team": team, "runs": r['runs'], "balls": r['balls'], "wickets": r['wickets']}
            
        for mid, innings in match_innings_teams.items():
            if 1 in innings and 2 in innings:
                t1 = innings[1]['team']
                t2 = innings[2]['team']
                r1, b1, w1 = innings[1]['runs'], innings[1]['balls'], innings[1]['wickets']
                r2, b2, w2 = innings[2]['runs'], innings[2]['balls'], innings[2]['wickets']
                
                balls_faced_1 = 120 if w1 >= 10 else b1
                balls_faced_2 = 120 if w2 >= 10 else b2
                
                if t1 in team_stats:
                    team_stats[t1]['runs_scored'] += r1
                    team_stats[t1]['balls_faced'] += balls_faced_1
                    team_stats[t1]['runs_conceded'] += r2
                    team_stats[t1]['balls_bowled'] += balls_faced_2
                if t2 in team_stats:
                    team_stats[t2]['runs_scored'] += r2
                    team_stats[t2]['balls_faced'] += balls_faced_2
                    team_stats[t2]['runs_conceded'] += r1
                    team_stats[t2]['balls_bowled'] += balls_faced_1
                    
        standings = []
        for t, s in team_stats.items():
            overs_faced = s['balls_faced'] / 6.0
            overs_bowled = s['balls_bowled'] / 6.0
            bat_rate = s['runs_scored'] / overs_faced if overs_faced > 0 else 0
            bowl_rate = s['runs_conceded'] / overs_bowled if overs_bowled > 0 else 0
            nrr = bat_rate - bowl_rate
            standings.append({
                "team": t, "played": s['played'], "won": s['won'], "lost": s['lost'],
                "tied": s['tied'], "nr": s['nr'], "points": s['points'], "nrr": round(nrr, 3)
            })
        standings.sort(key=lambda x: (x['points'], x['nrr']), reverse=True)
        
        # Orange Cap
        orange_cap = query_db(conn, """
            SELECT batter as name, SUM(runs_batter) as runs, COUNT(DISTINCT d.match_id) as matches,
                   ROUND(SUM(runs_batter) * 1.0 / SUM(CASE WHEN wicket_kind IS NOT NULL AND player_out = batter THEN 1 ELSE 0 END), 2) as average,
                   ROUND(SUM(runs_batter) * 100.0 / SUM(CASE WHEN extra_type != 'wides' OR extra_type IS NULL THEN 1 ELSE 0 END), 2) as strike_rate
            FROM deliveries d
            JOIN matches m ON d.match_id = m.id
            WHERE m.season = ?
            GROUP BY name
            ORDER BY runs DESC
            LIMIT 5
        """, (season_val,))
        
        # Purple Cap
        purple_cap = query_db(conn, """
            SELECT bowler as name, 
                   COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                   ROUND(SUM(runs_total - CASE WHEN extra_type IN ('legbyes', 'byes') THEN runs_extras ELSE 0 END) * 6.0 / SUM(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 ELSE 0 END), 2) as economy
            FROM deliveries d
            JOIN matches m ON d.match_id = m.id
            WHERE m.season = ?
            GROUP BY name
            ORDER BY wickets DESC, economy ASC
            LIMIT 5
        """, (season_val,))
        
        # Matches
        season_matches = query_db(conn, """
            SELECT id, date, team1, team2, venue, winner, outcome_result, outcome_by_runs, outcome_by_wickets, player_of_match
            FROM matches WHERE season = ? ORDER BY date DESC
        """, (season_val,))
        
        with open(os.path.join(DATA_DIR, 'seasons', f'{season_clean}.json'), 'w', encoding='utf-8') as f:
            json.dump({"standings": standings, "orange_cap": orange_cap, "purple_cap": purple_cap, "matches": season_matches}, f, indent=2)

    # 4. Teams List
    print("Dumping team franchise data...")
    teams_data = query_db(conn, """
        SELECT team, 
               COUNT(DISTINCT match_id) as matches,
               SUM(CASE WHEN winner = team THEN 1 ELSE 0 END) as wins,
               SUM(CASE WHEN winner != team AND winner IS NOT NULL THEN 1 ELSE 0 END) as losses,
               SUM(CASE WHEN winner IS NULL THEN 1 ELSE 0 END) as draws
        FROM (
            SELECT id as match_id, team1 as team, winner FROM matches
            UNION ALL
            SELECT id as match_id, team2 as team, winner FROM matches
        ) GROUP BY team
    """)
    with open(os.path.join(DATA_DIR, 'teams.json'), 'w', encoding='utf-8') as f:
        json.dump(teams_data, f, indent=2)

    # 5. Team Details
    for t in teams_data:
        team_name = t['team']
        team_clean = clean_filename(team_name)
        
        season_records = query_db(conn, """
            SELECT season,
                   COUNT(DISTINCT match_id) as matches,
                   SUM(CASE WHEN winner = ? THEN 1 ELSE 0 END) as wins,
                   SUM(CASE WHEN winner != ? AND winner IS NOT NULL THEN 1 ELSE 0 END) as losses,
                   SUM(CASE WHEN winner IS NULL THEN 1 ELSE 0 END) as tied_nr
            FROM (
                SELECT id as match_id, season, team1 as team, winner FROM matches WHERE team1 = ? OR team2 = ?
                UNION ALL
                SELECT id as match_id, season, team2 as team, winner FROM matches WHERE team1 = ? OR team2 = ?
            ) GROUP BY season
            ORDER BY season ASC
        """, (team_name, team_name, team_name, team_name, team_name, team_name))
        
        opponents = query_db(conn, """
            SELECT opponent, 
                   COUNT(*) as matches,
                   SUM(CASE WHEN winner = ? THEN 1 ELSE 0 END) as wins,
                   SUM(CASE WHEN winner = opponent THEN 1 ELSE 0 END) as losses,
                   SUM(CASE WHEN winner IS NULL THEN 1 ELSE 0 END) as tied_nr
            FROM (
                SELECT (CASE WHEN team1 = ? THEN team2 ELSE team1 END) as opponent, winner 
                FROM matches 
                WHERE team1 = ? OR team2 = ?
            ) GROUP BY opponent
        """, (team_name, team_name, team_name, team_name))
        
        roster = query_db(conn, "SELECT DISTINCT player FROM match_players WHERE team = ? ORDER BY player ASC", (team_name,))
        roster_list = [p['player'] for p in roster]
        
        with open(os.path.join(DATA_DIR, 'teams', f'{team_clean}.json'), 'w', encoding='utf-8') as f:
            json.dump({"team": team_name, "seasons": season_records, "opponents": opponents, "roster": roster_list}, f, indent=2)

    # 6. Leaderboards (Full lists, so client can search and sort dynamically!)
    print("Dumping leaderboards...")
    all_batsmen = query_db(conn, """
        SELECT 
            b.batter as name, b.total_runs as runs, b.matches, b.fifties, b.hundreds,
            d.balls, d.dismissals, d.fours, d.sixes,
            ROUND(b.total_runs * 1.0 / CASE WHEN d.dismissals = 0 THEN 1 ELSE d.dismissals END, 2) as average,
            ROUND(b.total_runs * 100.0 / CASE WHEN d.balls = 0 THEN 1 ELSE d.balls END, 2) as strike_rate
        FROM (
            SELECT batter, SUM(match_runs) as total_runs, COUNT(DISTINCT match_id) as matches,
                   SUM(CASE WHEN match_runs >= 50 AND match_runs < 100 THEN 1 ELSE 0 END) as fifties,
                   SUM(CASE WHEN match_runs >= 100 THEN 1 ELSE 0 END) as hundreds
            FROM (
                SELECT match_id, batter, SUM(runs_batter) as match_runs
                FROM deliveries
                GROUP BY match_id, batter
            ) GROUP BY batter
        ) b
        JOIN (
            SELECT batter,
                   SUM(CASE WHEN extra_type != 'wides' OR extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                   SUM(CASE WHEN player_out = batter AND wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as dismissals,
                   SUM(CASE WHEN runs_batter = 4 THEN 1 ELSE 0 END) as fours,
                   SUM(CASE WHEN runs_batter = 6 THEN 1 ELSE 0 END) as sixes
            FROM deliveries
            GROUP BY batter
        ) d ON b.batter = d.batter
        ORDER BY runs DESC
    """)
    with open(os.path.join(DATA_DIR, 'batsmen.json'), 'w', encoding='utf-8') as f:
        json.dump(all_batsmen, f, indent=2)

    all_bowlers = query_db(conn, """
        SELECT 
            bow.bowler as name, bow.wickets, bow.matches, hw.four_w, hw.five_w, d.runs_conceded, d.balls,
            ROUND(d.runs_conceded * 6.0 / CASE WHEN d.balls = 0 THEN 1 ELSE d.balls END, 2) as economy,
            ROUND(d.runs_conceded * 1.0 / CASE WHEN bow.wickets = 0 THEN 1 ELSE bow.wickets END, 2) as average,
            ROUND(d.balls * 1.0 / CASE WHEN bow.wickets = 0 THEN 1 ELSE bow.wickets END, 2) as strike_rate
        FROM (
            SELECT bowler, COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                   COUNT(DISTINCT match_id) as matches
            FROM deliveries
            GROUP BY bowler
        ) bow
        JOIN (
            SELECT bowler,
                   SUM(runs_total - CASE WHEN extra_type IN ('legbyes', 'byes') THEN runs_extras ELSE 0 END) as runs_conceded,
                   SUM(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 ELSE 0 END) as balls
            FROM deliveries
            GROUP BY bowler
        ) d ON bow.bowler = d.bowler
        JOIN (
            SELECT bowler, SUM(CASE WHEN match_wickets = 4 THEN 1 ELSE 0 END) as four_w,
                   SUM(CASE WHEN match_wickets >= 5 THEN 1 ELSE 0 END) as five_w
            FROM (
                SELECT match_id, bowler, 
                       COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as match_wickets
                FROM deliveries
                GROUP BY match_id, bowler
            ) GROUP BY bowler
        ) hw ON bow.bowler = hw.bowler
        ORDER BY wickets DESC
    """)
    with open(os.path.join(DATA_DIR, 'bowlers.json'), 'w', encoding='utf-8') as f:
        json.dump(all_bowlers, f, indent=2)

    # 7. Player profiles
    print("Dumping individual player profiles (batting & bowling)...")
    # Batsmen profiles
    for p in all_batsmen:
        name_val = p['name']
        name_clean = clean_filename(name_val)
        
        overall = query_db(conn, """
            SELECT SUM(runs_batter) as runs, COUNT(DISTINCT match_id) as matches,
                   SUM(CASE WHEN runs_batter = 4 THEN 1 ELSE 0 END) as fours,
                   SUM(CASE WHEN runs_batter = 6 THEN 1 ELSE 0 END) as sixes,
                   SUM(CASE WHEN extra_type != 'wides' OR extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                   SUM(CASE WHEN player_out = batter AND wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as dismissals
            FROM deliveries WHERE batter = ?
        """, (name_val,), one=True)
        
        milestones = query_db(conn, """
            SELECT SUM(CASE WHEN match_runs >= 50 AND match_runs < 100 THEN 1 ELSE 0 END) as fifties,
                   SUM(CASE WHEN match_runs >= 100 THEN 1 ELSE 0 END) as hundreds
            FROM (
                SELECT match_id, SUM(runs_batter) as match_runs FROM deliveries WHERE batter = ? GROUP BY match_id
            )
        """, (name_val,), one=True)
        overall.update(milestones or {"fifties": 0, "hundreds": 0})
        
        seasons_stats = query_db(conn, """
            SELECT m.season, SUM(d.runs_batter) as runs, COUNT(DISTINCT d.match_id) as matches,
                   SUM(CASE WHEN d.runs_batter = 4 THEN 1 ELSE 0 END) as fours,
                   SUM(CASE WHEN d.runs_batter = 6 THEN 1 ELSE 0 END) as sixes,
                   SUM(CASE WHEN d.extra_type != 'wides' OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                   SUM(CASE WHEN d.player_out = d.batter AND d.wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as dismissals,
                   (SELECT COUNT(*) FROM (SELECT match_id, SUM(runs_batter) as r FROM deliveries WHERE batter = ? GROUP BY match_id) sub JOIN matches ms ON sub.match_id = ms.id WHERE ms.season = m.season AND sub.r >= 50 AND sub.r < 100) as fifties,
                   (SELECT COUNT(*) FROM (SELECT match_id, SUM(runs_batter) as r FROM deliveries WHERE batter = ? GROUP BY match_id) sub JOIN matches ms ON sub.match_id = ms.id WHERE ms.season = m.season AND sub.r >= 100) as hundreds
            FROM deliveries d JOIN matches m ON d.match_id = m.id WHERE d.batter = ? GROUP BY m.season ORDER BY m.season ASC
        """, (name_val, name_val, name_val))
        
        opponents = query_db(conn, """
            SELECT (CASE WHEN m.team1 = mp.team THEN m.team2 ELSE m.team1 END) as opponent,
                   SUM(d.runs_batter) as runs, COUNT(DISTINCT d.match_id) as matches,
                   SUM(CASE WHEN d.extra_type != 'wides' OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                   SUM(CASE WHEN d.player_out = d.batter AND d.wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as dismissals
            FROM deliveries d JOIN matches m ON d.match_id = m.id JOIN match_players mp ON d.match_id = mp.match_id AND d.batter = mp.player
            WHERE d.batter = ? GROUP BY opponent ORDER BY runs DESC
        """, (name_val,))
        
        dismissals = query_db(conn, "SELECT wicket_kind, COUNT(*) as count, bowler FROM deliveries WHERE player_out = ? AND wicket_kind IS NOT NULL GROUP BY wicket_kind ORDER BY count DESC", (name_val,))
        
        with open(os.path.join(DATA_DIR, 'players', 'batting', f'{name_clean}.json'), 'w', encoding='utf-8') as f:
            json.dump({"name": name_val, "overall": overall, "seasons": seasons_stats, "opponents": opponents, "dismissals": dismissals}, f, indent=2)

    # Bowlers profiles
    for p in all_bowlers:
        name_val = p['name']
        name_clean = clean_filename(name_val)
        
        overall = query_db(conn, """
            SELECT COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                   COUNT(DISTINCT match_id) as matches,
                   SUM(runs_total - CASE WHEN extra_type IN ('legbyes', 'byes') THEN runs_extras ELSE 0 END) as runs_conceded,
                   SUM(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 ELSE 0 END) as balls
            FROM deliveries WHERE bowler = ?
        """, (name_val,), one=True)
        
        hauls = query_db(conn, """
            SELECT SUM(CASE WHEN wickets = 4 THEN 1 ELSE 0 END) as four_w,
                   SUM(CASE WHEN wickets >= 5 THEN 1 ELSE 0 END) as five_w
            FROM (
                SELECT match_id, COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets
                FROM deliveries WHERE bowler = ? GROUP BY match_id
            )
        """, (name_val,), one=True)
        overall.update(hauls or {"four_w": 0, "five_w": 0})
        
        seasons_stats = query_db(conn, """
            SELECT m.season, COUNT(DISTINCT d.match_id) as matches,
                   COUNT(CASE WHEN d.wicket_kind IS NOT NULL AND d.wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                   SUM(d.runs_total - CASE WHEN d.extra_type IN ('legbyes', 'byes') THEN d.runs_extras ELSE 0 END) as runs_conceded,
                   SUM(CASE WHEN d.extra_type NOT IN ('wides', 'noballs') OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls
            FROM deliveries d JOIN matches m ON d.match_id = m.id WHERE d.bowler = ? GROUP BY m.season ORDER BY m.season ASC
        """, (name_val,))
        
        opponents = query_db(conn, """
            SELECT (CASE WHEN m.team1 = mp.team THEN m.team2 ELSE m.team1 END) as opponent,
                   COUNT(DISTINCT d.match_id) as matches,
                   COUNT(CASE WHEN d.wicket_kind IS NOT NULL AND d.wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                   SUM(d.runs_total - CASE WHEN d.extra_type IN ('legbyes', 'byes') THEN d.runs_extras ELSE 0 END) as runs_conceded,
                   SUM(CASE WHEN d.extra_type NOT IN ('wides', 'noballs') OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls
            FROM deliveries d JOIN matches m ON d.match_id = m.id JOIN match_players mp ON d.match_id = mp.match_id AND d.bowler = mp.player
            WHERE d.bowler = ? GROUP BY opponent ORDER BY wickets DESC
        """, (name_val,))
        
        dismissals = query_db(conn, "SELECT wicket_kind, COUNT(*) as count FROM deliveries WHERE bowler = ? AND wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt') GROUP BY wicket_kind ORDER BY count DESC", (name_val,))
        
        with open(os.path.join(DATA_DIR, 'players', 'bowling', f'{name_clean}.json'), 'w', encoding='utf-8') as f:
            json.dump({"name": name_val, "overall": overall, "seasons": seasons_stats, "opponents": opponents, "dismissals": dismissals}, f, indent=2)

    # 8. Matches Scorecards
    print("Dumping match scorecards...")
    matches_list = query_db(conn, "SELECT id, team1, team2 FROM matches")
    for m in matches_list:
        match_id = m['id']
        match_info = query_db(conn, "SELECT * FROM matches WHERE id = ?", (match_id,), one=True)
        
        players = query_db(conn, "SELECT team, player FROM match_players WHERE match_id = ? ORDER BY team, player", (match_id,))
        squads = {}
        for p in players:
            team = p['team']
            if team not in squads: squads[team] = []
            squads[team].append(p['player'])
            
        batting_stats = query_db(conn, """
            SELECT d.innings, mp.team as batting_team, d.batter, SUM(d.runs_batter) as runs,
                   SUM(CASE WHEN d.extra_type != 'wides' OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                   SUM(CASE WHEN d.runs_batter = 4 THEN 1 ELSE 0 END) as fours,
                   SUM(CASE WHEN d.runs_batter = 6 THEN 1 ELSE 0 END) as sixes
            FROM deliveries d JOIN match_players mp ON d.match_id = mp.match_id AND d.batter = mp.player
            WHERE d.match_id = ? GROUP BY d.innings, mp.team, d.batter ORDER BY d.innings, min(d.id)
        """, (match_id,))
        
        wickets_list = query_db(conn, "SELECT innings, player_out, wicket_kind, bowler, fielder FROM deliveries WHERE match_id = ? AND wicket_kind IS NOT NULL", (match_id,))
        dismissals_map = {w['player_out']: w for w in wickets_list}
        
        scorecard_batting = {}
        for b in batting_stats:
            inn = b['innings']
            if inn not in scorecard_batting: scorecard_batting[inn] = []
            
            desc = "not out"
            player = b['batter']
            if player in dismissals_map:
                w = dismissals_map[player]
                k = w['wicket_kind']
                bow = w['bowler']
                f = w['fielder']
                if k == 'caught': desc = f"c {f} b {bow}"
                elif k == 'bowled': desc = f"b {bow}"
                elif k == 'lbw': desc = f"lbw b {bow}"
                elif k == 'stumped': desc = f"stumped {f} b {bow}"
                elif k == 'run out': desc = f"run out ({f})"
                elif k == 'caught and bowled': desc = f"c & b {bow}"
                else: desc = f"{k} b {bow}" if bow else f"{k}"
                
            scorecard_batting[inn].append({
                "batter": player, "runs": b['runs'], "balls": b['balls'], "fours": b['fours'], "sixes": b['sixes'],
                "dismissal": desc, "strike_rate": round(b['runs'] * 100.0 / b['balls'], 2) if b['balls'] > 0 else 0
            })
            
        bowling_stats = query_db(conn, """
            SELECT d.innings, mp.team as bowler_team, d.bowler,
                   SUM(d.runs_total - CASE WHEN d.extra_type IN ('legbyes', 'byes') THEN d.runs_extras ELSE 0 END) as runs,
                   SUM(CASE WHEN d.extra_type NOT IN ('wides', 'noballs') OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                   COUNT(CASE WHEN d.wicket_kind IS NOT NULL AND d.wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                   (SELECT COUNT(*) FROM (SELECT over, SUM(runs_total - CASE WHEN extra_type IN ('legbyes', 'byes') THEN runs_extras ELSE 0 END) as r, SUM(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 ELSE 0 END) as legal FROM deliveries WHERE match_id = ? AND bowler = d.bowler AND innings = d.innings GROUP BY over) WHERE r = 0 AND legal = 6) as maidens
            FROM deliveries d JOIN match_players mp ON d.match_id = mp.match_id AND d.bowler = mp.player
            WHERE d.match_id = ? GROUP BY d.innings, mp.team, d.bowler ORDER BY d.innings, min(d.id)
        """, (match_id, match_id))
        
        scorecard_bowling = {}
        for b in bowling_stats:
            inn = b['innings']
            if inn not in scorecard_bowling: scorecard_bowling[inn] = []
            scorecard_bowling[inn].append({
                "bowler": b['bowler'], "overs": f"{b['balls'] // 6}.{b['balls'] % 6}", "maidens": b['maidens'],
                "runs": b['runs'], "wickets": b['wickets'], "economy": round(b['runs'] * 6.0 / b['balls'], 2) if b['balls'] > 0 else 0
            })
            
        extras = query_db(conn, "SELECT innings, extra_type, SUM(runs_extras) as runs FROM deliveries WHERE match_id = ? AND extra_type IS NOT NULL GROUP BY innings, extra_type", (match_id,))
        scorecard_extras = {}
        for e in extras:
            inn = e['innings']
            if inn not in scorecard_extras: scorecard_extras[inn] = {"wides": 0, "noballs": 0, "byes": 0, "legbyes": 0, "penalty": 0, "total": 0}
            scorecard_extras[inn][e['extra_type']] = e['runs']
            scorecard_extras[inn]['total'] += e['runs']
            
        totals = query_db(conn, "SELECT innings, SUM(runs_total) as runs, COUNT(CASE WHEN wicket_kind IS NOT NULL THEN 1 END) as wickets, COUNT(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 END) as balls FROM deliveries WHERE match_id = ? GROUP BY innings", (match_id,))
        scorecard_totals = {}
        for t in totals:
            inn = t['innings']
            scorecard_totals[inn] = {"runs": t['runs'], "wickets": t['wickets'], "overs": f"{t['balls'] // 6}.{t['balls'] % 6}"}
            
        match_flow = query_db(conn, "SELECT innings, over, SUM(runs_total) as runs_in_over, COUNT(CASE WHEN wicket_kind IS NOT NULL THEN 1 END) as wickets_in_over FROM deliveries WHERE match_id = ? GROUP BY innings, over ORDER BY innings, over", (match_id,))
        flow_data = {1: [], 2: []}
        for f in match_flow:
            inn = f['innings']
            if inn in (1, 2):
                prev_cum = flow_data[inn][-1]['runs'] if flow_data[inn] else 0
                prev_wkts = flow_data[inn][-1]['wickets'] if flow_data[inn] else 0
                flow_data[inn].append({"over": f['over'] + 1, "runs": prev_cum + f['runs_in_over'], "wickets": prev_wkts + f['wickets_in_over']})
                
        with open(os.path.join(DATA_DIR, 'matches', f'{match_id}.json'), 'w', encoding='utf-8') as f:
            json.dump({"info": match_info, "squads": squads, "scorecard": {"batting": scorecard_batting, "bowling": scorecard_bowling, "extras": scorecard_extras, "totals": scorecard_totals}, "flow": flow_data}, f, indent=2)

    # 9. Head to Head matchups
    print("Dumping Head-to-Head matchups...")
    num_teams = len(teams_data)
    for i in range(num_teams):
        for j in range(i+1, num_teams):
            t1 = teams_data[i]['team']
            t2 = teams_data[j]['team']
            t1_clean = clean_filename(t1)
            t2_clean = clean_filename(t2)
            
            matches = query_db(conn, """
                SELECT id, season, date, venue, winner, outcome_result, outcome_by_runs, outcome_by_wickets
                FROM matches WHERE (team1 = ? AND team2 = ?) OR (team1 = ? AND team2 = ?) ORDER BY date DESC
            """, (t1, t2, t2, t1))
            
            t1_wins = sum(1 for m in matches if m['winner'] == t1)
            t2_wins = sum(1 for m in matches if m['winner'] == t2)
            draws = sum(1 for m in matches if m['winner'] is None)
            
            scores = query_db(conn, """
                SELECT mp.team, m.id, SUM(d.runs_total) as score
                FROM deliveries d
                JOIN matches m ON d.match_id = m.id
                JOIN match_players mp ON d.match_id = mp.match_id AND d.batter = mp.player
                WHERE ((m.team1 = ? AND m.team2 = ?) OR (m.team1 = ? AND m.team2 = ?))
                GROUP BY mp.team, m.id
            """, (t1, t2, t2, t1))
            
            t1_scores = [s['score'] for s in scores if s['team'] == t1]
            t2_scores = [s['score'] for s in scores if s['team'] == t2]
            
            h2h_data = {
                "team1": t1, "team2": t2, "total_matches": len(matches),
                "t1_wins": t1_wins, "t2_wins": t2_wins, "draws": draws,
                "t1_avg": round(sum(t1_scores) / len(t1_scores), 1) if t1_scores else 0,
                "t2_avg": round(sum(t2_scores) / len(t2_scores), 1) if t2_scores else 0,
                "t1_max": max(t1_scores) if t1_scores else 0,
                "t2_max": max(t2_scores) if t2_scores else 0,
                "matches_list": matches
            }
            # Write two files so order doesn't matter when fetching
            with open(os.path.join(DATA_DIR, 'h2h', f'{t1_clean}_vs_{t2_clean}.json'), 'w', encoding='utf-8') as f:
                json.dump(h2h_data, f, indent=2)
            with open(os.path.join(DATA_DIR, 'h2h', f'{t2_clean}_vs_{t1_clean}.json'), 'w', encoding='utf-8') as f:
                json.dump(h2h_data, f, indent=2)

    print("Dumping Venue & Toss Intelligence...")
    with open(os.path.join(DATA_DIR, 'venues.json'), 'w', encoding='utf-8') as f:
        json.dump(get_venues_analytics(conn), f, indent=2)

    print("Dumping T20 Phase Analytics (Powerplay / Middle / Death)...")
    with open(os.path.join(DATA_DIR, 'phases.json'), 'w', encoding='utf-8') as f:
        json.dump(get_phases_analytics(conn), f, indent=2)

    print("Dumping Batter vs Bowler Micro-Matchups...")
    with open(os.path.join(DATA_DIR, 'matchups.json'), 'w', encoding='utf-8') as f:
        json.dump(get_matchups_analytics(conn), f, indent=2)

    conn.close()
    print("Static database dump finished successfully!")

if __name__ == '__main__':
    dump_all_data()
