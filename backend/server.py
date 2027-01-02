import os
import sys
import json
import hmac
import time
import secrets
import sqlite3
import urllib.parse
import mimetypes
from collections import defaultdict, deque
from http.server import HTTPServer, BaseHTTPRequestHandler
from analytics_queries import get_venues_analytics, get_phases_analytics, get_matchups_analytics

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, 'db', 'database.sqlite')
FRONTEND_DIR = os.path.join(os.path.dirname(BASE_DIR), 'frontend')
FRONTEND_REAL_DIR = os.path.realpath(FRONTEND_DIR)


def load_dotenv():
    """Load key=value pairs from backend/.env or project root .env without external deps."""
    candidates = [
        os.path.join(BASE_DIR, '.env'),
        os.path.join(os.path.dirname(BASE_DIR), '.env'),
    ]
    for env_path in candidates:
        if os.path.exists(env_path):
            with open(env_path, 'r', encoding='utf-8') as f:
                for raw_line in f:
                    line = raw_line.strip()
                    if not line or line.startswith('#') or '=' not in line:
                        continue
                    key, val = line.split('=', 1)
                    key = key.strip()
                    val = val.strip().strip('"').strip("'")
                    if key and key not in os.environ:
                        os.environ[key] = val


load_dotenv()

PORT = int(os.environ.get('PORT', 8000))
ALLOWED_ORIGIN = os.environ.get('ALLOWED_ORIGIN', '*')
RATE_LIMIT_MAX = int(os.environ.get('RATE_LIMIT_MAX', 120))
RATE_LIMIT_WINDOW = int(os.environ.get('RATE_LIMIT_WINDOW', 60))

# API Key Security: read from IPL_API_KEY env var, or generate a secure ephemeral key on startup
API_KEY = os.environ.get('IPL_API_KEY', '').strip()
API_KEY_EPHEMERAL = False
if not API_KEY or API_KEY == 'change-me-to-a-strong-random-api-key':
    API_KEY = secrets.token_urlsafe(32)
    API_KEY_EPHEMERAL = True

# In-memory sliding-window rate limiter per client IP
_RATE_BUCKETS = defaultdict(deque)


def check_rate_limit(client_ip):
    now = time.time()
    bucket = _RATE_BUCKETS[client_ip]
    cutoff = now - RATE_LIMIT_WINDOW
    while bucket and bucket[0] < cutoff:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_MAX:
        retry_after = int(max(1, RATE_LIMIT_WINDOW - (now - bucket[0])))
        return False, retry_after
    bucket.append(now)
    return True, 0

# Helper to run database queries
def query_db(query, args=(), one=False):
    if not os.path.exists(DB_PATH):
        return None
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute(query, args)
    rv = cur.fetchall()
    conn.close()
    
    # Convert sqlite3.Row objects to standard dictionaries
    result = [dict(ix) for ix in rv]
    return (result[0] if result else None) if one else result

class IPLStatsHandler(BaseHTTPRequestHandler):
    # Setup CORS & security headers
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', ALLOWED_ORIGIN)
        self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'X-Requested-With, Content-Type, X-API-Key, Authorization')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        super().end_headers()

    def _extract_api_key(self, query):
        # 1. Preferred: X-API-Key header
        header_key = self.headers.get('X-API-Key')
        if header_key:
            return header_key.strip()
        # 2. Authorization: Bearer <key>
        auth_header = self.headers.get('Authorization', '')
        if auth_header.lower().startswith('bearer '):
            return auth_header[7:].strip()
        # 3. Fallback: ?api_key=<key>
        if 'api_key' in query and query['api_key']:
            return query['api_key'][0].strip()
        return ''

    def _authenticate_request(self, query):
        provided = self._extract_api_key(query)
        if not provided:
            return False
        return hmac.compare_digest(provided.encode('utf-8'), API_KEY.encode('utf-8'))

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path
        query = urllib.parse.parse_qs(parsed_url.query)

        # Router
        if path == '/api/health':
            self.send_json({
                "status": "ok",
                "auth_required": True,
                "db_ready": os.path.exists(DB_PATH)
            })
            return

        if path.startswith('/api/'):
            client_ip = self.client_address[0] if self.client_address else 'unknown'
            allowed, retry_after = check_rate_limit(client_ip)
            if not allowed:
                self.send_response(429)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Retry-After', str(retry_after))
                body = json.dumps({"error": "Rate limit exceeded. Try again later.", "retry_after": retry_after}).encode('utf-8')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

            if not self._authenticate_request(query):
                self.send_json({
                    "error": "Unauthorized. Provide a valid API key via the 'X-API-Key' header or 'Authorization: Bearer <key>'."
                }, 401)
                return

            self.handle_api(path, query)
        else:
            self.handle_static(path)

    def handle_static(self, path):
        # Default to index.html
        if path == '/' or path == '':
            path = '/index.html'

        # Build absolute path to frontend file with path traversal protection
        rel = path.lstrip('/')
        local_path = os.path.realpath(os.path.join(FRONTEND_REAL_DIR, rel))
        if not local_path.startswith(FRONTEND_REAL_DIR + os.sep):
            self.send_response(403)
            self.end_headers()
            self.wfile.write(b"403 Forbidden")
            return

        # If static file doesn't exist, fall back to index.html (supports SPA routing)
        if not os.path.isfile(local_path):
            local_path = os.path.realpath(os.path.join(FRONTEND_REAL_DIR, 'index.html'))

        if not local_path.startswith(FRONTEND_REAL_DIR + os.sep) or not os.path.isfile(local_path):
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b"404 Not Found")
            return

        # Safe static MIME allowlist (prevents header injection from path)
        ext = os.path.splitext(local_path)[1].lower()
        mime_type = {
            '.html': 'text/html; charset=utf-8',
            '.js': 'application/javascript; charset=utf-8',
            '.mjs': 'application/javascript; charset=utf-8',
            '.css': 'text/css; charset=utf-8',
            '.json': 'application/json; charset=utf-8',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp',
            '.ico': 'image/x-icon',
            '.woff2': 'font/woff2',
        }.get(ext, 'application/octet-stream')

        try:
            with open(local_path, 'rb') as f:
                content = f.read()
            self.send_response(200)
            self.send_header('Content-Type', mime_type)
            self.send_header('Content-Length', str(len(content)))
            self.end_headers()
            self.wfile.write(content)
        except Exception:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(b"Server Error")

    def send_json(self, data, status=200):
        try:
            response_body = json.dumps(data).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(response_body)))
            self.end_headers()
            self.wfile.write(response_body)
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(f"JSON Encoding Error: {e}".encode())

    def handle_api(self, path, query):
        if not os.path.exists(DB_PATH):
            self.send_json({"error": "Database not initialized. Please run ingest.py first."}, 503)
            return

        try:
            # Overview statistics
            if path == '/api/stats/overview':
                seasons = query_db("SELECT DISTINCT season FROM matches ORDER BY season DESC")
                seasons_list = [s['season'] for s in seasons]
                
                totals = query_db("""
                    SELECT 
                        (SELECT COUNT(*) FROM matches) as matches_count,
                        (SELECT SUM(runs_total) FROM deliveries) as total_runs,
                        (SELECT COUNT(*) FROM deliveries WHERE wicket_kind IS NOT NULL) as total_wickets,
                        (SELECT COUNT(*) FROM deliveries WHERE runs_batter = 6) as total_sixes,
                        (SELECT COUNT(*) FROM deliveries WHERE runs_batter = 4) as total_fours
                """, one=True)
                
                # Fetch runs by season for a trend chart
                runs_trend = query_db("""
                    SELECT season, SUM(runs_total) as runs, COUNT(DISTINCT m.id) as matches
                    FROM matches m 
                    JOIN deliveries d ON m.id = d.match_id
                    GROUP BY season
                    ORDER BY season ASC
                """)
                
                self.send_json({
                    "seasons": seasons_list,
                    "totals": totals,
                    "trends": runs_trend
                })
                
            # Distinct seasons list
            elif path == '/api/stats/seasons':
                seasons = query_db("SELECT DISTINCT season FROM matches ORDER BY season DESC")
                self.send_json([s['season'] for s in seasons])
                
            # Season breakdown
            elif path.startswith('/api/stats/season/'):
                season_val = urllib.parse.unquote(path.split('/')[-1])
                
                # Points table computation
                matches = query_db("""
                    SELECT id, team1, team2, winner, outcome_result, outcome_by_runs, outcome_by_wickets
                    FROM matches WHERE season = ?
                """, (season_val,))
                
                # Dynamic Points Table Calculation
                # We can calculate NRR by also fetching runs scored/overs faced from deliveries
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
                        ts1['nr'] += 1
                        ts2['nr'] += 1
                        ts1['points'] += 1
                        ts2['points'] += 1
                    elif m['outcome_result'] == 'tie' or m['winner'] is None:
                        ts1['tied'] += 1
                        ts2['tied'] += 1
                        ts1['points'] += 1
                        ts2['points'] += 1
                    else:
                        winner = m['winner']
                        loser = t2 if winner == t1 else t1
                        team_stats[winner]['won'] += 1
                        team_stats[winner]['points'] += 2
                        team_stats[loser]['lost'] += 1
                
                # Calculate Runs & Overs (for Net Run Rate)
                deliveries = query_db("""
                    SELECT m.team1, m.team2, d.innings, d.runs_total, d.extra_type, d.over, d.wicket_kind
                    FROM deliveries d 
                    JOIN matches m ON d.match_id = m.id 
                    WHERE m.season = ?
                """, (season_val,))
                
                # Summarize innings totals for NRR
                # In each match, we need to know who batted in innings 1 and 2
                # Normally, team1/team2. We can check the batting team.
                # Since team details are needed, let's query deliveries with batting team info
                deliveries_teams = query_db("""
                    SELECT d.runs_total, d.extra_type, d.wicket_kind, d.over,
                           (CASE WHEN d.innings = 1 THEN m.toss_winner ELSE m.toss_winner END) as dummy,
                           d.match_id, d.innings
                    FROM deliveries d
                    JOIN matches m ON d.match_id = m.id
                    WHERE m.season = ?
                """, (season_val,))
                
                # To keep backend fast and simple, we calculate points table.
                # NRR can be approximated or computed perfectly.
                # Let's write a perfect NRR calculator by getting batting team details from deliveries:
                # We need batting team. Let's query:
                batting_records = query_db("""
                    SELECT d.match_id, d.innings, 
                           -- Batting team is the team that bats in this innings
                           -- We can get it by finding a player in match_players for this innings,
                           -- or simple query from deliveries which has no direct batting team in deliveries schema,
                           -- wait, in the ingest script, we stored batting team and players in match_players,
                           -- but we can identify batting team by selecting the team of any batter in match_players.
                           -- Let's query with a JOIN to match_players to identify batting team:
                           mp.team as batting_team,
                           SUM(d.runs_total) as runs,
                           SUM(CASE WHEN d.extra_type NOT IN ('wides', 'noballs') OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                           SUM(CASE WHEN d.wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as wickets
                    FROM deliveries d
                    JOIN match_players mp ON d.match_id = mp.match_id AND d.batter = mp.player
                    JOIN matches m ON d.match_id = m.id
                    WHERE m.season = ?
                    GROUP BY d.match_id, d.innings, mp.team
                """, (season_val,))
                
                # Process batting records for NRR
                # We must be careful: match_players connects players to team.
                # Sometimes a team might have a player with same name in a different team, 
                # but match_id + player is unique.
                match_innings_teams = {}
                for r in batting_records:
                    mid = r['match_id']
                    inn = r['innings']
                    team = r['batting_team']
                    runs = r['runs']
                    balls = r['balls']
                    wickets = r['wickets']
                    
                    if mid not in match_innings_teams:
                        match_innings_teams[mid] = {}
                    match_innings_teams[mid][inn] = {"team": team, "runs": runs, "balls": balls, "wickets": wickets}
                
                for mid, innings in match_innings_teams.items():
                    if 1 in innings and 2 in innings:
                        t1 = innings[1]['team']
                        t2 = innings[2]['team']
                        
                        r1, b1, w1 = innings[1]['runs'], innings[1]['balls'], innings[1]['wickets']
                        r2, b2, w2 = innings[2]['runs'], innings[2]['balls'], innings[2]['wickets']
                        
                        # In T20, if a team is bowled out, overs faced is 20 (120 balls)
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
                
                # Compute NRR
                standings = []
                for t, s in team_stats.items():
                    overs_faced = s['balls_faced'] / 6.0
                    overs_bowled = s['balls_bowled'] / 6.0
                    
                    bat_rate = s['runs_scored'] / overs_faced if overs_faced > 0 else 0
                    bowl_rate = s['runs_conceded'] / overs_bowled if overs_bowled > 0 else 0
                    nrr = bat_rate - bowl_rate
                    
                    standings.append({
                        "team": t,
                        "played": s['played'],
                        "won": s['won'],
                        "lost": s['lost'],
                        "tied": s['tied'],
                        "nr": s['nr'],
                        "points": s['points'],
                        "nrr": round(nrr, 3)
                    })
                
                # Sort standings by Points DESC, then NRR DESC
                standings.sort(key=lambda x: (x['points'], x['nrr']), reverse=True)
                
                # Season Orange Cap (Top 5 scorers)
                orange_cap = query_db("""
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
                
                # Season Purple Cap (Top 5 wicket-takers)
                purple_cap = query_db("""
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
                
                # Matches list of that season
                season_matches = query_db("""
                    SELECT id, date, team1, team2, venue, winner, outcome_result, outcome_by_runs, outcome_by_wickets, player_of_match
                    FROM matches WHERE season = ? ORDER BY date DESC
                """, (season_val,))
                
                self.send_json({
                    "standings": standings,
                    "orange_cap": orange_cap,
                    "purple_cap": purple_cap,
                    "matches": season_matches
                })
                
            # Teams comparison / list
            elif path == '/api/stats/teams':
                teams_data = query_db("""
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
                
                # Map names to handle team franchises renaming (e.g. Delhi Daredevils -> Delhi Capitals)
                self.send_json(teams_data)
                
            # Team Details
            elif path.startswith('/api/stats/team/'):
                team_name = urllib.parse.unquote(path.split('/')[-1])
                
                # Records by Season
                season_records = query_db("""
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
                
                # Head-to-Head overall
                opponents = query_db("""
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
                
                # All-Time Roster
                roster = query_db("""
                    SELECT DISTINCT player 
                    FROM match_players 
                    WHERE team = ? 
                    ORDER BY player ASC
                """, (team_name,))
                roster_list = [p['player'] for p in roster]
                
                self.send_json({
                    "team": team_name,
                    "seasons": season_records,
                    "opponents": opponents,
                    "roster": roster_list
                })
                
            # Batsmen Leaderboard
            elif path == '/api/stats/batsmen':
                # Query parameters: sort (runs, avg, sr, etc.), search (name)
                sort_by = query.get('sort', ['runs'])[0]
                search_query = query.get('search', [''])[0]
                
                # Allowed sorting columns
                sort_map = {
                    "runs": "runs DESC",
                    "average": "average DESC",
                    "strike_rate": "strike_rate DESC",
                    "matches": "matches DESC",
                    "fifties": "fifties DESC",
                    "hundreds": "hundreds DESC",
                    "sixes": "sixes DESC",
                    "fours": "fours DESC"
                }
                order_sql = sort_map.get(sort_by, "runs DESC")
                
                sql = """
                    SELECT 
                        b.batter as name,
                        b.total_runs as runs,
                        b.matches,
                        b.fifties,
                        b.hundreds,
                        d.balls,
                        d.dismissals,
                        d.fours,
                        d.sixes,
                        ROUND(b.total_runs * 1.0 / CASE WHEN d.dismissals = 0 THEN 1 ELSE d.dismissals END, 2) as average,
                        ROUND(b.total_runs * 100.0 / CASE WHEN d.balls = 0 THEN 1 ELSE d.balls END, 2) as strike_rate
                    FROM (
                        SELECT batter, 
                               SUM(match_runs) as total_runs,
                               COUNT(DISTINCT match_id) as matches,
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
                """
                
                params = []
                if search_query:
                    sql += " WHERE b.batter LIKE ?"
                    params.append(f"%{search_query}%")
                
                sql += f" ORDER BY {order_sql} LIMIT 100"
                
                batsmen = query_db(sql, params)
                self.send_json(batsmen)
                
            # Bowlers Leaderboard
            elif path == '/api/stats/bowlers':
                sort_by = query.get('sort', ['wickets'])[0]
                search_query = query.get('search', [''])[0]
                
                sort_map = {
                    "wickets": "wickets DESC",
                    "economy": "economy ASC",
                    "average": "average ASC",
                    "strike_rate": "strike_rate ASC",
                    "matches": "matches DESC",
                    "four_w": "four_w DESC",
                    "five_w": "five_w DESC"
                }
                order_sql = sort_map.get(sort_by, "wickets DESC")
                
                sql = """
                    SELECT 
                        bow.bowler as name,
                        bow.wickets,
                        bow.matches,
                        hw.four_w,
                        hw.five_w,
                        d.runs_conceded,
                        d.balls,
                        ROUND(d.runs_conceded * 6.0 / CASE WHEN d.balls = 0 THEN 1 ELSE d.balls END, 2) as economy,
                        ROUND(d.runs_conceded * 1.0 / CASE WHEN bow.wickets = 0 THEN 1 ELSE bow.wickets END, 2) as average,
                        ROUND(d.balls * 1.0 / CASE WHEN bow.wickets = 0 THEN 1 ELSE bow.wickets END, 2) as strike_rate
                    FROM (
                        SELECT bowler,
                               COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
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
                        SELECT bowler,
                               SUM(CASE WHEN match_wickets = 4 THEN 1 ELSE 0 END) as four_w,
                               SUM(CASE WHEN match_wickets >= 5 THEN 1 ELSE 0 END) as five_w
                        FROM (
                            SELECT match_id, bowler, 
                                   COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as match_wickets
                            FROM deliveries
                            GROUP BY match_id, bowler
                        ) GROUP BY bowler
                    ) hw ON bow.bowler = hw.bowler
                """
                
                params = []
                if search_query:
                    sql += " WHERE bow.bowler LIKE ?"
                    params.append(f"%{search_query}%")
                
                sql += f" ORDER BY {order_sql} LIMIT 100"
                
                bowlers = query_db(sql, params)
                self.send_json(bowlers)
                
            # Individual Batsman Profile
            elif path.startswith('/api/stats/batsman/'):
                name_val = urllib.parse.unquote(path.split('/')[-1])
                
                # All-Time Stats
                overall = query_db("""
                    SELECT 
                        SUM(runs_batter) as runs,
                        COUNT(DISTINCT match_id) as matches,
                        SUM(CASE WHEN runs_batter = 4 THEN 1 ELSE 0 END) as fours,
                        SUM(CASE WHEN runs_batter = 6 THEN 1 ELSE 0 END) as sixes,
                        SUM(CASE WHEN extra_type != 'wides' OR extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                        SUM(CASE WHEN player_out = batter AND wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as dismissals
                    FROM deliveries
                    WHERE batter = ?
                """, (name_val,), one=True)
                
                if not overall or overall['matches'] == 0:
                    self.send_json({"error": "Player not found"}, 404)
                    return
                
                # Fifties & Hundreds
                milestones = query_db("""
                    SELECT 
                        SUM(CASE WHEN match_runs >= 50 AND match_runs < 100 THEN 1 ELSE 0 END) as fifties,
                        SUM(CASE WHEN match_runs >= 100 THEN 1 ELSE 0 END) as hundreds
                    FROM (
                        SELECT match_id, SUM(runs_batter) as match_runs
                        FROM deliveries
                        WHERE batter = ?
                        GROUP BY match_id
                    )
                """, (name_val,), one=True)
                overall.update(milestones or {"fifties": 0, "hundreds": 0})
                
                # Season-by-Season Stats
                seasons = query_db("""
                    SELECT m.season,
                           SUM(d.runs_batter) as runs,
                           COUNT(DISTINCT d.match_id) as matches,
                           SUM(CASE WHEN d.runs_batter = 4 THEN 1 ELSE 0 END) as fours,
                           SUM(CASE WHEN d.runs_batter = 6 THEN 1 ELSE 0 END) as sixes,
                           SUM(CASE WHEN d.extra_type != 'wides' OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                           SUM(CASE WHEN d.player_out = d.batter AND d.wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as dismissals,
                           -- 50s and 100s per season
                           (SELECT COUNT(*) FROM (
                                SELECT match_id, SUM(runs_batter) as r 
                                FROM deliveries 
                                WHERE batter = ? 
                                GROUP BY match_id
                           ) sub JOIN matches ms ON sub.match_id = ms.id WHERE ms.season = m.season AND sub.r >= 50 AND sub.r < 100) as fifties,
                           (SELECT COUNT(*) FROM (
                                SELECT match_id, SUM(runs_batter) as r 
                                FROM deliveries 
                                WHERE batter = ? 
                                GROUP BY match_id
                           ) sub JOIN matches ms ON sub.match_id = ms.id WHERE ms.season = m.season AND sub.r >= 100) as hundreds
                    FROM deliveries d
                    JOIN matches m ON d.match_id = m.id
                    WHERE d.batter = ?
                    GROUP BY m.season
                    ORDER BY m.season ASC
                """, (name_val, name_val, name_val))
                
                # Record by opposing teams
                opponents = query_db("""
                    SELECT 
                        (CASE WHEN m.team1 = mp.team THEN m.team2 ELSE m.team1 END) as opponent,
                        SUM(d.runs_batter) as runs,
                        COUNT(DISTINCT d.match_id) as matches,
                        SUM(CASE WHEN d.extra_type != 'wides' OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                        SUM(CASE WHEN d.player_out = d.batter AND d.wicket_kind IS NOT NULL THEN 1 ELSE 0 END) as dismissals
                    FROM deliveries d
                    JOIN matches m ON d.match_id = m.id
                    JOIN match_players mp ON d.match_id = mp.match_id AND d.batter = mp.player
                    WHERE d.batter = ?
                    GROUP BY opponent
                    ORDER BY runs DESC
                """, (name_val,))
                
                # Wickets distribution (how they got out)
                dismissals = query_db("""
                    SELECT wicket_kind, COUNT(*) as count, bowler
                    FROM deliveries
                    WHERE player_out = ? AND wicket_kind IS NOT NULL
                    GROUP BY wicket_kind
                    ORDER BY count DESC
                """, (name_val,))
                
                self.send_json({
                    "name": name_val,
                    "overall": overall,
                    "seasons": seasons,
                    "opponents": opponents,
                    "dismissals": dismissals
                })
                
            # Individual Bowler Profile
            elif path.startswith('/api/stats/bowler/'):
                name_val = urllib.parse.unquote(path.split('/')[-1])
                
                # All-Time Stats
                overall = query_db("""
                    SELECT 
                        COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                        COUNT(DISTINCT match_id) as matches,
                        SUM(runs_total - CASE WHEN extra_type IN ('legbyes', 'byes') THEN runs_extras ELSE 0 END) as runs_conceded,
                        SUM(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 ELSE 0 END) as balls
                    FROM deliveries
                    WHERE bowler = ?
                """, (name_val,), one=True)
                
                if not overall or overall['matches'] == 0:
                    self.send_json({"error": "Player not found"}, 404)
                    return
                
                # 4w and 5w hauls
                hauls = query_db("""
                    SELECT 
                        SUM(CASE WHEN wickets = 4 THEN 1 ELSE 0 END) as four_w,
                        SUM(CASE WHEN wickets >= 5 THEN 1 ELSE 0 END) as five_w
                    FROM (
                        SELECT match_id, COUNT(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets
                        FROM deliveries
                        WHERE bowler = ?
                        GROUP BY match_id
                    )
                """, (name_val,), one=True)
                overall.update(hauls or {"four_w": 0, "five_w": 0})
                
                # Season-by-Season Stats
                seasons = query_db("""
                    SELECT m.season,
                           COUNT(DISTINCT d.match_id) as matches,
                           COUNT(CASE WHEN d.wicket_kind IS NOT NULL AND d.wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                           SUM(d.runs_total - CASE WHEN d.extra_type IN ('legbyes', 'byes') THEN d.runs_extras ELSE 0 END) as runs_conceded,
                           SUM(CASE WHEN d.extra_type NOT IN ('wides', 'noballs') OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls
                    FROM deliveries d
                    JOIN matches m ON d.match_id = m.id
                    WHERE d.bowler = ?
                    GROUP BY m.season
                    ORDER BY m.season ASC
                """, (name_val,))
                
                # Record by Opponents
                opponents = query_db("""
                    SELECT 
                        (CASE WHEN m.team1 = mp.team THEN m.team2 ELSE m.team1 END) as opponent,
                        COUNT(DISTINCT d.match_id) as matches,
                        COUNT(CASE WHEN d.wicket_kind IS NOT NULL AND d.wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                        SUM(d.runs_total - CASE WHEN d.extra_type IN ('legbyes', 'byes') THEN d.runs_extras ELSE 0 END) as runs_conceded,
                        SUM(CASE WHEN d.extra_type NOT IN ('wides', 'noballs') OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls
                    FROM deliveries d
                    JOIN matches m ON d.match_id = m.id
                    JOIN match_players mp ON d.match_id = mp.match_id AND d.bowler = mp.player
                    WHERE d.bowler = ?
                    GROUP BY opponent
                    ORDER BY wickets DESC
                """, (name_val,))
                
                # Wickets by dismissal types
                dismissals = query_db("""
                    SELECT wicket_kind, COUNT(*) as count
                    FROM deliveries
                    WHERE bowler = ? AND wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt')
                    GROUP BY wicket_kind
                    ORDER BY count DESC
                """, (name_val,))
                
                self.send_json({
                    "name": name_val,
                    "overall": overall,
                    "seasons": seasons,
                    "opponents": opponents,
                    "dismissals": dismissals
                })
                
            # Match detail center
            elif path.startswith('/api/stats/match/'):
                match_id = int(path.split('/')[-1])
                
                # Match info
                match_info = query_db("SELECT * FROM matches WHERE id = ?", (match_id,), one=True)
                if not match_info:
                    self.send_json({"error": "Match not found"}, 404)
                    return
                
                # Squad lists
                players = query_db("SELECT team, player FROM match_players WHERE match_id = ? ORDER BY team, player", (match_id,))
                squads = {}
                for p in players:
                    team = p['team']
                    if team not in squads:
                        squads[team] = []
                    squads[team].append(p['player'])
                
                # Deliveries (for Scorecard, flow, etc.)
                # Fetch batting cards
                # In T20, there are 2 innings. Let's parse batting stats
                batting_stats = query_db("""
                    SELECT d.innings, mp.team as batting_team, d.batter, 
                           SUM(d.runs_batter) as runs,
                           SUM(CASE WHEN d.extra_type != 'wides' OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                           SUM(CASE WHEN d.runs_batter = 4 THEN 1 ELSE 0 END) as fours,
                           SUM(CASE WHEN d.runs_batter = 6 THEN 1 ELSE 0 END) as sixes
                    FROM deliveries d
                    JOIN match_players mp ON d.match_id = mp.match_id AND d.batter = mp.player
                    WHERE d.match_id = ?
                    GROUP BY d.innings, mp.team, d.batter
                    ORDER BY d.innings, min(d.id) -- Ordering by when they came to bat
                """, (match_id,))
                
                # Wickets details to show dismissal description on scorecard
                wickets_list = query_db("""
                    SELECT innings, player_out, wicket_kind, bowler, fielder
                    FROM deliveries
                    WHERE match_id = ? AND wicket_kind IS NOT NULL
                """, (match_id,))
                
                dismissals_map = {w['player_out']: w for w in wickets_list}
                
                # Add dismissal description to batting scorecard
                scorecard_batting = {}
                for b in batting_stats:
                    inn = b['innings']
                    if inn not in scorecard_batting:
                        scorecard_batting[inn] = []
                        
                    desc = "not out"
                    player = b['batter']
                    if player in dismissals_map:
                        w = dismissals_map[player]
                        k = w['wicket_kind']
                        bow = w['bowler']
                        f = w['fielder']
                        
                        if k == 'caught':
                            desc = f"c {f} b {bow}"
                        elif k == 'bowled':
                            desc = f"b {bow}"
                        elif k == 'lbw':
                            desc = f"lbw b {bow}"
                        elif k == 'stumped':
                            desc = f"stumped {f} b {bow}"
                        elif k == 'run out':
                            desc = f"run out ({f})"
                        elif k == 'caught and bowled':
                            desc = f"c & b {bow}"
                        else:
                            desc = f"{k} b {bow}" if bow else f"{k}"
                            
                    scorecard_batting[inn].append({
                        "batter": player,
                        "runs": b['runs'],
                        "balls": b['balls'],
                        "fours": b['fours'],
                        "sixes": b['sixes'],
                        "dismissal": desc,
                        "strike_rate": round(b['runs'] * 100.0 / b['balls'], 2) if b['balls'] > 0 else 0
                    })
                    
                # Fetch bowling stats
                bowling_stats = query_db("""
                    SELECT d.innings, 
                           -- Bowling team is opponent of batting team
                           -- We can identify bowler team by looking at match_players
                           mp.team as bowler_team, d.bowler,
                           SUM(d.runs_total - CASE WHEN d.extra_type IN ('legbyes', 'byes') THEN d.runs_extras ELSE 0 END) as runs,
                           SUM(CASE WHEN d.extra_type NOT IN ('wides', 'noballs') OR d.extra_type IS NULL THEN 1 ELSE 0 END) as balls,
                           COUNT(CASE WHEN d.wicket_kind IS NOT NULL AND d.wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') THEN 1 END) as wickets,
                           -- Maidens (requires counting over-by-over per bowler)
                           (
                                SELECT COUNT(*) FROM (
                                    SELECT over, SUM(runs_total - CASE WHEN extra_type IN ('legbyes', 'byes') THEN runs_extras ELSE 0 END) as r,
                                           SUM(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 ELSE 0 END) as legal
                                    FROM deliveries 
                                    WHERE match_id = ? AND bowler = d.bowler AND innings = d.innings
                                    GROUP BY over
                                ) WHERE r = 0 AND legal = 6
                           ) as maidens
                    FROM deliveries d
                    JOIN match_players mp ON d.match_id = mp.match_id AND d.bowler = mp.player
                    WHERE d.match_id = ?
                    GROUP BY d.innings, mp.team, d.bowler
                    ORDER BY d.innings, min(d.id)
                """, (match_id, match_id))
                
                scorecard_bowling = {}
                for b in bowling_stats:
                    inn = b['innings']
                    if inn not in scorecard_bowling:
                        scorecard_bowling[inn] = []
                        
                    overs_val = f"{b['balls'] // 6}.{b['balls'] % 6}"
                    scorecard_bowling[inn].append({
                        "bowler": b['bowler'],
                        "overs": overs_val,
                        "maidens": b['maidens'],
                        "runs": b['runs'],
                        "wickets": b['wickets'],
                        "economy": round(b['runs'] * 6.0 / b['balls'], 2) if b['balls'] > 0 else 0
                    })
                    
                # Fetch extras
                extras = query_db("""
                    SELECT innings, extra_type, SUM(runs_extras) as runs
                    FROM deliveries
                    WHERE match_id = ? AND extra_type IS NOT NULL
                    GROUP BY innings, extra_type
                """, (match_id,))
                
                scorecard_extras = {}
                for e in extras:
                    inn = e['innings']
                    if inn not in scorecard_extras:
                        scorecard_extras[inn] = {"wides": 0, "noballs": 0, "byes": 0, "legbyes": 0, "penalty": 0, "total": 0}
                    scorecard_extras[inn][e['extra_type']] = e['runs']
                    scorecard_extras[inn]['total'] += e['runs']
                    
                # Fetch inning totals (runs/wickets/overs)
                totals = query_db("""
                    SELECT innings, SUM(runs_total) as runs,
                           COUNT(CASE WHEN wicket_kind IS NOT NULL THEN 1 END) as wickets,
                           COUNT(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 END) as balls
                    FROM deliveries
                    WHERE match_id = ?
                    GROUP BY innings
                """, (match_id,))
                
                scorecard_totals = {}
                for t in totals:
                    inn = t['innings']
                    scorecard_totals[inn] = {
                        "runs": t['runs'],
                        "wickets": t['wickets'],
                        "overs": f"{t['balls'] // 6}.{t['balls'] % 6}"
                    }
                    
                # Match Flow (cumulative runs per over)
                match_flow = query_db("""
                    SELECT innings, over, SUM(runs_total) as runs_in_over,
                           COUNT(CASE WHEN wicket_kind IS NOT NULL THEN 1 END) as wickets_in_over
                    FROM deliveries
                    WHERE match_id = ?
                    GROUP BY innings, over
                    ORDER BY innings, over
                """, (match_id,))
                
                flow_data = {1: [], 2: []}
                for f in match_flow:
                    inn = f['innings']
                    if inn in (1, 2):
                        prev_cum = flow_data[inn][-1]['runs'] if flow_data[inn] else 0
                        prev_wkts = flow_data[inn][-1]['wickets'] if flow_data[inn] else 0
                        
                        flow_data[inn].append({
                            "over": f['over'] + 1,
                            "runs": prev_cum + f['runs_in_over'],
                            "wickets": prev_wkts + f['wickets_in_over']
                        })
                
                self.send_json({
                    "info": match_info,
                    "squads": squads,
                    "scorecard": {
                        "batting": scorecard_batting,
                        "bowling": scorecard_bowling,
                        "extras": scorecard_extras,
                        "totals": scorecard_totals
                    },
                    "flow": flow_data
                })
                
            # Head-to-Head matchup between 2 teams
            elif path.startswith('/api/stats/head-to-head'):
                t1 = query.get('t1', [None])[0]
                t2 = query.get('t2', [None])[0]
                
                if not t1 or not t2:
                    self.send_json({"error": "Missing team parameters t1 and t2"}, 400)
                    return
                
                matches = query_db("""
                    SELECT id, season, date, venue, winner, outcome_result, outcome_by_runs, outcome_by_wickets
                    FROM matches 
                    WHERE (team1 = ? AND team2 = ?) OR (team1 = ? AND team2 = ?)
                    ORDER BY date DESC
                """, (t1, t2, t2, t1))
                
                t1_wins = sum(1 for m in matches if m['winner'] == t1)
                t2_wins = sum(1 for m in matches if m['winner'] == t2)
                tied_nr = sum(1 for m in matches if m['winner'] is None)
                
                # Fetch average score, highest score for each team against each other
                # Team 1 scores vs Team 2
                scores = query_db("""
                    SELECT mp.team, m.id, SUM(d.runs_total) as score
                    FROM deliveries d
                    JOIN matches m ON d.match_id = m.id
                    JOIN match_players mp ON d.match_id = mp.match_id AND d.batter = mp.player
                    WHERE ((m.team1 = ? AND m.team2 = ?) OR (m.team1 = ? AND m.team2 = ?))
                    GROUP BY mp.team, m.id
                """, (t1, t2, t2, t1))
                
                t1_scores = [s['score'] for s in scores if s['team'] == t1]
                t2_scores = [s['score'] for s in scores if s['team'] == t2]
                
                stats = {
                    "team1": t1,
                    "team2": t2,
                    "total_matches": len(matches),
                    "t1_wins": t1_wins,
                    "t2_wins": t2_wins,
                    "draws": tied_nr,
                    "t1_avg": round(sum(t1_scores) / len(t1_scores), 1) if t1_scores else 0,
                    "t2_avg": round(sum(t2_scores) / len(t2_scores), 1) if t2_scores else 0,
                    "t1_max": max(t1_scores) if t1_scores else 0,
                    "t2_max": max(t2_scores) if t2_scores else 0,
                    "matches_list": matches
                }
                self.send_json(stats)

            # Venue & Toss Intelligence
            elif path == '/api/stats/venues':
                conn = sqlite3.connect(DB_PATH)
                conn.row_factory = sqlite3.Row
                try:
                    self.send_json(get_venues_analytics(conn))
                finally:
                    conn.close()

            # T20 Phase Analytics (Powerplay / Middle / Death)
            elif path == '/api/stats/phases':
                conn = sqlite3.connect(DB_PATH)
                conn.row_factory = sqlite3.Row
                try:
                    self.send_json(get_phases_analytics(conn))
                finally:
                    conn.close()

            # Batter vs Bowler Micro-Matchups
            elif path == '/api/stats/matchups':
                conn = sqlite3.connect(DB_PATH)
                conn.row_factory = sqlite3.Row
                try:
                    self.send_json(get_matchups_analytics(conn))
                finally:
                    conn.close()
                
            else:
                self.send_json({"error": "Endpoint not found"}, 404)
                
        except Exception as e:
            # Print traceback to console for server debugging
            import traceback
            traceback.print_exc()
            self.send_json({"error": f"Internal Server Error: {e}"}, 500)

def run():
    print(f"Starting secured IPL Stats server on http://localhost:{PORT}...")
    if API_KEY_EPHEMERAL:
        key_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".ephemeral-api-key")
        with open(key_file, "w", encoding="utf-8") as kf:
            kf.write(API_KEY)
        try:
            os.chmod(key_file, 0o600)
        except OSError:
            pass
        print(f"[SECURITY] No IPL_API_KEY found in .env. Generated ephemeral API key saved to {key_file}")
        print(f"[SECURITY] Tip: Copy backend/.env.example to backend/.env to set a persistent key.")
    else:
        print(f"[SECURITY] API key protection enabled (loaded from IPL_API_KEY).")
    server = HTTPServer(('0.0.0.0', PORT), IPLStatsHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
        server.server_close()

if __name__ == '__main__':
    run()
