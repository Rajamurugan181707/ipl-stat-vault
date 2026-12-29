import os
import sys
import json
import shutil
import zipfile
import urllib.request
import sqlite3
import time

# Define paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_DIR = os.path.join(BASE_DIR, 'db')
ZIP_PATH = os.path.join(DB_DIR, 'ipl_json.zip')
EXTRACT_DIR = os.path.join(DB_DIR, 'temp_json')
DB_PATH = os.path.join(DB_DIR, 'database.sqlite')
SCHEMA_PATH = os.path.join(DB_DIR, 'schema.sql')
DATA_URL = 'https://cricsheet.org/downloads/ipl_json.zip'

# Ensure DB directory exists
os.makedirs(DB_DIR, exist_ok=True)

def download_progress(count, block_size, total_size):
    if total_size and total_size > 0:
        percent = min(100, int(count * block_size * 100 / total_size))
        sys.stdout.write(f"\rDownloading dataset: {percent}% completed")
        sys.stdout.flush()

def download_dataset(force=False):
    if force and os.path.exists(ZIP_PATH):
        os.remove(ZIP_PATH)
    if os.path.exists(ZIP_PATH):
        print("Dataset ZIP already exists. Skipping download.")
        return
    print(f"Downloading dataset from {DATA_URL}...")
    urllib.request.urlretrieve(DATA_URL, ZIP_PATH, reporthook=download_progress)
    print("\nDownload finished.")

def extract_dataset(force=False):
    if force and os.path.exists(EXTRACT_DIR):
        shutil.rmtree(EXTRACT_DIR, ignore_errors=True)
    if os.path.exists(EXTRACT_DIR) and len(os.listdir(EXTRACT_DIR)) > 10:
        print("Dataset already extracted. Skipping extraction.")
        return
    print(f"Extracting ZIP to {EXTRACT_DIR}...")
    os.makedirs(EXTRACT_DIR, exist_ok=True)
    with zipfile.ZipFile(ZIP_PATH, 'r') as zip_ref:
        zip_ref.extractall(EXTRACT_DIR)
    print("Extraction finished.")

def initialize_database():
    print("Initializing database schema...")
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    with open(SCHEMA_PATH, 'r') as f:
        schema_sql = f.read()
    cursor.executescript(schema_sql)
    conn.commit()
    conn.close()
    print("Database schema initialized.")

def ingest_data():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # Disable foreign keys temporarily and clear tables to avoid duplicates
    cursor.execute("PRAGMA foreign_keys = OFF;")
    cursor.execute("DELETE FROM deliveries;")
    cursor.execute("DELETE FROM match_players;")
    cursor.execute("DELETE FROM matches;")
    cursor.execute("PRAGMA foreign_keys = ON;")
    conn.commit()

    files = [f for f in os.listdir(EXTRACT_DIR) if f.endswith('.json') and f != 'README.json']
    total_files = len(files)
    print(f"Found {total_files} match JSON files to ingest.")
    
    start_time = time.time()
    
    insert_match_query = """
        INSERT INTO matches (
            id, season, date, team1, team2, venue, city, 
            toss_winner, toss_decision, winner, outcome_by_runs, 
            outcome_by_wickets, outcome_result, player_of_match
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """
    
    insert_delivery_query = """
        INSERT INTO deliveries (
            match_id, innings, over, ball, batter, bowler, non_striker,
            runs_batter, runs_extras, runs_total, extra_type,
            wicket_kind, player_out, fielder
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """
    
    insert_player_query = """
        INSERT OR IGNORE INTO match_players (match_id, team, player) VALUES (?, ?, ?)
    """

    processed_count = 0
    
    for filename in files:
        match_id_str = filename.replace('.json', '')
        try:
            match_id = int(match_id_str)
        except ValueError:
            continue
            
        file_path = os.path.join(EXTRACT_DIR, filename)
        with open(file_path, 'r', encoding='utf-8') as f:
            match_data = json.load(f)
            
        info = match_data.get('info', {})
        if not info:
            continue
            
        # Extract metadata
        season = str(info.get('season', info.get('dates', ['Unknown'])[0][:4]))
        date = info.get('dates', ['Unknown'])[0]
        teams = info.get('teams', ['Unknown', 'Unknown'])
        team1, team2 = teams[0], teams[1]
        venue = info.get('venue', 'Unknown')
        city = info.get('city', None)
        
        toss = info.get('toss', {})
        toss_winner = toss.get('winner', 'Unknown')
        toss_decision = toss.get('decision', 'Unknown')
        
        outcome = info.get('outcome', {})
        winner = outcome.get('winner', None)
        
        outcome_by = outcome.get('by', {})
        outcome_by_runs = outcome_by.get('runs', None)
        outcome_by_wickets = outcome_by.get('wickets', None)
        outcome_result = outcome.get('result', None) # 'tie' or 'no result'
        
        pom = info.get('player_of_match', [None])
        player_of_match = pom[0] if pom else None
        
        # Save Match
        cursor.execute(insert_match_query, (
            match_id, season, date, team1, team2, venue, city,
            toss_winner, toss_decision, winner, outcome_by_runs,
            outcome_by_wickets, outcome_result, player_of_match
        ))
        
        # Save squads
        players = info.get('players', {})
        if players:
            for team_name, player_list in players.items():
                for player in player_list:
                    cursor.execute(insert_player_query, (match_id, team_name, player))
                    
        # Loop innings and deliveries
        innings_list = match_data.get('innings', [])
        for innings_idx, inning in enumerate(innings_list, start=1):
            batting_team = inning.get('team')
            bowling_team = team2 if batting_team == team1 else team1
            
            overs_list = inning.get('overs', [])
            for over_data in overs_list:
                over_val = over_data.get('over', 0)
                deliveries_list = over_data.get('deliveries', [])
                
                for ball_idx, delivery in enumerate(deliveries_list, start=1):
                    batter = delivery.get('batter')
                    bowler = delivery.get('bowler')
                    non_striker = delivery.get('non_striker')
                    
                    runs = delivery.get('runs', {})
                    runs_batter = runs.get('batter', 0)
                    runs_extras = runs.get('extras', 0)
                    runs_total = runs.get('total', 0)
                    
                    extras = delivery.get('extras', {})
                    extra_type = list(extras.keys())[0] if extras else None
                    
                    # Wickets details
                    wickets = delivery.get('wickets', [])
                    wicket_kind = None
                    player_out = None
                    fielder_names = None
                    
                    if wickets:
                        wicket = wickets[0]
                        wicket_kind = wicket.get('kind')
                        player_out = wicket.get('player_out')
                        
                        fielders = wicket.get('fielders', [])
                        if fielders:
                            fielder_names = ", ".join([f.get('name') for f in fielders if f.get('name')])
                    
                    # Dynamic player registration if squads not provided in info
                    if not players:
                        cursor.execute(insert_player_query, (match_id, batting_team, batter))
                        cursor.execute(insert_player_query, (match_id, batting_team, non_striker))
                        cursor.execute(insert_player_query, (match_id, bowling_team, bowler))
                        if player_out:
                            out_team = batting_team if player_out in (batter, non_striker) else bowling_team
                            cursor.execute(insert_player_query, (match_id, out_team, player_out))
                            
                    cursor.execute(insert_delivery_query, (
                        match_id, innings_idx, over_val, ball_idx, batter, bowler, non_striker,
                        runs_batter, runs_extras, runs_total, extra_type,
                        wicket_kind, player_out, fielder_names
                    ))
                    
        processed_count += 1
        if processed_count % 100 == 0:
            print(f"Processed {processed_count}/{total_files} matches...")
            
    conn.commit()
    conn.close()
    
    duration = time.time() - start_time
    print(f"Ingestion complete. Processed {processed_count} matches in {duration:.2f} seconds.")

if __name__ == '__main__':
    try:
        force_refresh = '--force' in sys.argv
        download_dataset(force=force_refresh)
        extract_dataset(force=force_refresh)
        initialize_database()
        ingest_data()
        print("Data ingestion pipeline completed successfully.")
    except Exception as e:
        print(f"Error occurred: {e}")
        sys.exit(1)
