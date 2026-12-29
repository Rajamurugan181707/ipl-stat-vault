import sqlite3


def _query(conn, sql, args=(), one=False):
    cur = conn.cursor()
    cur.execute(sql, args)
    rows = [dict(r) for r in cur.fetchall()]
    return (rows[0] if rows else None) if one else rows


def get_venues_analytics(conn):
    """Venue & Toss Intelligence across all IPL stadiums."""
    venues_raw = _query(conn, """
        SELECT
            venue,
            MAX(city) AS city,
            COUNT(*) AS matches,
            SUM(CASE WHEN outcome_by_runs IS NOT NULL AND outcome_by_runs > 0 THEN 1 ELSE 0 END) AS bat_first_wins,
            SUM(CASE WHEN outcome_by_wickets IS NOT NULL AND outcome_by_wickets > 0 THEN 1 ELSE 0 END) AS chase_wins,
            SUM(CASE WHEN winner IS NOT NULL AND winner = toss_winner THEN 1 ELSE 0 END) AS toss_winner_wins,
            SUM(CASE WHEN toss_decision = 'field' THEN 1 ELSE 0 END) AS toss_field_count,
            SUM(CASE WHEN toss_decision = 'bat' THEN 1 ELSE 0 END) AS toss_bat_count
        FROM matches
        WHERE venue IS NOT NULL AND venue != 'Unknown'
        GROUP BY venue
        HAVING COUNT(*) >= 3
        ORDER BY matches DESC
    """)

    # Average 1st & 2nd innings scores and highest team score per venue
    innings_scores = _query(conn, """
        SELECT
            m.venue,
            d.innings,
            AVG(inn_runs) AS avg_score,
            MAX(inn_runs) AS max_score
        FROM (
            SELECT match_id, innings, SUM(runs_total) AS inn_runs
            FROM deliveries
            WHERE innings IN (1, 2)
            GROUP BY match_id, innings
        ) d
        JOIN matches m ON d.match_id = m.id
        GROUP BY m.venue, d.innings
    """)

    inn_map = {}
    for row in innings_scores:
        v = row['venue']
        inn_map.setdefault(v, {})[row['innings']] = {
            'avg': round(row['avg_score'] or 0, 1),
            'max': int(row['max_score'] or 0),
        }

    # Boundaries per match at each venue
    boundaries_raw = _query(conn, """
        SELECT
            m.venue,
            COUNT(DISTINCT m.id) AS m_cnt,
            SUM(CASE WHEN d.runs_batter = 6 THEN 1 ELSE 0 END) AS sixes,
            SUM(CASE WHEN d.runs_batter = 4 THEN 1 ELSE 0 END) AS fours
        FROM deliveries d
        JOIN matches m ON d.match_id = m.id
        WHERE d.innings IN (1, 2)
        GROUP BY m.venue
    """)
    bnd_map = {
        r['venue']: {
            'sixes_per_match': round((r['sixes'] or 0) / max(r['m_cnt'], 1), 1),
            'fours_per_match': round((r['fours'] or 0) / max(r['m_cnt'], 1), 1),
        }
        for r in boundaries_raw
    }

    # Top batter per venue
    top_batters = _query(conn, """
        SELECT venue, batter, runs FROM (
            SELECT
                m.venue,
                d.batter,
                SUM(d.runs_batter) AS runs,
                ROW_NUMBER() OVER (PARTITION BY m.venue ORDER BY SUM(d.runs_batter) DESC) AS rn
            FROM deliveries d
            JOIN matches m ON d.match_id = m.id
            GROUP BY m.venue, d.batter
        ) WHERE rn = 1
    """)
    top_bat_map = {r['venue']: {'name': r['batter'], 'runs': int(r['runs'])} for r in top_batters}

    # Top bowler per venue
    top_bowlers = _query(conn, """
        SELECT venue, bowler, wickets FROM (
            SELECT
                m.venue,
                d.bowler,
                COUNT(*) AS wickets,
                ROW_NUMBER() OVER (PARTITION BY m.venue ORDER BY COUNT(*) DESC) AS rn
            FROM deliveries d
            JOIN matches m ON d.match_id = m.id
            WHERE d.wicket_kind IS NOT NULL
              AND d.wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field', 'retired out')
            GROUP BY m.venue, d.bowler
        ) WHERE rn = 1
    """)
    top_bowl_map = {r['venue']: {'name': r['bowler'], 'wickets': int(r['wickets'])} for r in top_bowlers}

    venues = []
    total_matches = 0
    total_bat_first = 0
    total_chase = 0
    total_toss_wins = 0
    total_field_decisions = 0

    for v in venues_raw:
        name = v['venue']
        m_cnt = int(v['matches'])
        decided = int(v['bat_first_wins']) + int(v['chase_wins'])
        inn1 = inn_map.get(name, {}).get(1, {'avg': 0, 'max': 0})
        inn2 = inn_map.get(name, {}).get(2, {'avg': 0, 'max': 0})
        bnd = bnd_map.get(name, {'sixes_per_match': 0, 'fours_per_match': 0})

        bat_first_pct = round((v['bat_first_wins'] / decided * 100), 1) if decided > 0 else 50.0
        chase_pct = round((v['chase_wins'] / decided * 100), 1) if decided > 0 else 50.0
        toss_win_pct = round((v['toss_winner_wins'] / m_cnt * 100), 1) if m_cnt > 0 else 50.0
        field_decision_pct = round((v['toss_field_count'] / m_cnt * 100), 1) if m_cnt > 0 else 50.0

        bias = "Chasing Fortress" if chase_pct >= 56 else ("Defending Track" if bat_first_pct >= 56 else "Balanced Pitch")

        total_matches += m_cnt
        total_bat_first += int(v['bat_first_wins'])
        total_chase += int(v['chase_wins'])
        total_toss_wins += int(v['toss_winner_wins'])
        total_field_decisions += int(v['toss_field_count'])

        venues.append({
            "venue": name,
            "city": v['city'] or "",
            "matches": m_cnt,
            "avg_1st_innings": inn1['avg'],
            "avg_2nd_innings": inn2['avg'],
            "highest_total": max(inn1['max'], inn2['max']),
            "bat_first_wins": int(v['bat_first_wins']),
            "chase_wins": int(v['chase_wins']),
            "bat_first_pct": bat_first_pct,
            "chase_pct": chase_pct,
            "toss_win_pct": toss_win_pct,
            "field_decision_pct": field_decision_pct,
            "sixes_per_match": bnd['sixes_per_match'],
            "fours_per_match": bnd['fours_per_match'],
            "pitch_profile": bias,
            "top_batter": top_bat_map.get(name, {"name": "N/A", "runs": 0}),
            "top_bowler": top_bowl_map.get(name, {"name": "N/A", "wickets": 0}),
        })

    decided_all = total_bat_first + total_chase
    summary = {
        "total_venues": len(venues),
        "total_matches": total_matches,
        "chase_win_pct": round(total_chase / decided_all * 100, 1) if decided_all else 50.0,
        "bat_first_win_pct": round(total_bat_first / decided_all * 100, 1) if decided_all else 50.0,
        "toss_win_pct": round(total_toss_wins / total_matches * 100, 1) if total_matches else 50.0,
        "field_first_pct": round(total_field_decisions / total_matches * 100, 1) if total_matches else 50.0,
    }

    return {"summary": summary, "venues": venues}


def get_phases_analytics(conn):
    """T20 Match Phase Analytics: Powerplay (1-6), Middle (7-15), Death (16-20)."""
    # 1. Over-by-over league averages (overs 0..19 -> display 1..20)
    over_rows = _query(conn, """
        SELECT
            over,
            SUM(runs_total) AS total_runs,
            SUM(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 ELSE 0 END) AS legal_balls,
            SUM(CASE WHEN wicket_kind IS NOT NULL THEN 1 ELSE 0 END) AS wickets,
            SUM(CASE WHEN runs_batter IN (4, 6) THEN 1 ELSE 0 END) AS boundaries,
            SUM(CASE WHEN runs_total = 0 AND (extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL) THEN 1 ELSE 0 END) AS dots,
            COUNT(DISTINCT match_id || '_' || innings) AS innings_count
        FROM deliveries
        WHERE innings IN (1, 2) AND over BETWEEN 0 AND 19
        GROUP BY over
        ORDER BY over ASC
    """)

    over_by_over = []
    phase_buckets = {
        "Powerplay (1-6)": {"runs": 0, "balls": 0, "wickets": 0, "boundaries": 0, "dots": 0},
        "Middle Overs (7-15)": {"runs": 0, "balls": 0, "wickets": 0, "boundaries": 0, "dots": 0},
        "Death Overs (16-20)": {"runs": 0, "balls": 0, "wickets": 0, "boundaries": 0, "dots": 0},
    }

    for r in over_rows:
        ov_num = int(r['over']) + 1
        balls = max(int(r['legal_balls'] or 0), 1)
        inns = max(int(r['innings_count'] or 0), 1)
        run_rate = round(r['total_runs'] * 6.0 / balls, 2)
        boundary_pct = round(r['boundaries'] * 100.0 / balls, 1)
        dot_pct = round(r['dots'] * 100.0 / balls, 1)
        wkts_per_over = round(r['wickets'] / inns, 2)

        phase_name = "Powerplay (1-6)" if ov_num <= 6 else ("Middle Overs (7-15)" if ov_num <= 15 else "Death Overs (16-20)")
        b = phase_buckets[phase_name]
        b['runs'] += int(r['total_runs'] or 0)
        b['balls'] += int(r['legal_balls'] or 0)
        b['wickets'] += int(r['wickets'] or 0)
        b['boundaries'] += int(r['boundaries'] or 0)
        b['dots'] += int(r['dots'] or 0)

        over_by_over.append({
            "over": ov_num,
            "phase": phase_name,
            "run_rate": run_rate,
            "boundary_pct": boundary_pct,
            "dot_pct": dot_pct,
            "wickets_per_over": wkts_per_over,
        })

    phase_summary = []
    for pname, b in phase_buckets.items():
        balls = max(b['balls'], 1)
        phase_summary.append({
            "phase": pname,
            "run_rate": round(b['runs'] * 6.0 / balls, 2),
            "boundary_pct": round(b['boundaries'] * 100.0 / balls, 1),
            "dot_pct": round(b['dots'] * 100.0 / balls, 1),
            "balls_per_wicket": round(balls / max(b['wickets'], 1), 1),
        })

    def _top_phase_batters(min_over, max_over, min_balls, role_label):
        rows = _query(conn, """
            SELECT
                batter AS name,
                COUNT(DISTINCT match_id) AS innings,
                SUM(runs_batter) AS runs,
                SUM(CASE WHEN extra_type != 'wides' OR extra_type IS NULL THEN 1 ELSE 0 END) AS balls,
                SUM(CASE WHEN runs_batter = 4 THEN 1 ELSE 0 END) AS fours,
                SUM(CASE WHEN runs_batter = 6 THEN 1 ELSE 0 END) AS sixes,
                SUM(CASE WHEN player_out = batter THEN 1 ELSE 0 END) AS dismissals,
                SUM(CASE WHEN runs_batter = 0 AND (extra_type != 'wides' OR extra_type IS NULL) THEN 1 ELSE 0 END) AS dots
            FROM deliveries
            WHERE innings IN (1, 2) AND over BETWEEN ? AND ?
            GROUP BY batter
            HAVING balls >= ?
            ORDER BY (SUM(runs_batter) * 100.0 / balls) DESC
            LIMIT 25
        """, (min_over, max_over, min_balls))

        out = []
        for r in rows:
            balls = max(int(r['balls']), 1)
            sr = round(r['runs'] * 100.0 / balls, 2)
            avg = round(r['runs'] / r['dismissals'], 2) if r['dismissals'] > 0 else float(r['runs'])
            bnd_pct = round((r['fours'] + r['sixes']) * 100.0 / balls, 1)
            dot_pct = round(r['dots'] * 100.0 / balls, 1)
            out.append({
                "name": r['name'],
                "innings": int(r['innings']),
                "runs": int(r['runs']),
                "balls": int(r['balls']),
                "strike_rate": sr,
                "average": avg,
                "fours": int(r['fours']),
                "sixes": int(r['sixes']),
                "boundary_pct": bnd_pct,
                "dot_pct": dot_pct,
                "archetype": role_label,
            })
        return out

    def _top_phase_bowlers(min_over, max_over, min_balls, role_label):
        rows = _query(conn, """
            SELECT
                bowler AS name,
                COUNT(DISTINCT match_id) AS innings,
                SUM(CASE WHEN extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL THEN 1 ELSE 0 END) AS balls,
                SUM(CASE WHEN extra_type NOT IN ('byes', 'legbyes', 'penalty') OR extra_type IS NULL THEN runs_total ELSE 0 END) AS runs_conceded,
                SUM(CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field', 'retired out') THEN 1 ELSE 0 END) AS wickets,
                SUM(CASE WHEN runs_total = 0 AND (extra_type NOT IN ('wides', 'noballs') OR extra_type IS NULL) THEN 1 ELSE 0 END) AS dots
            FROM deliveries
            WHERE innings IN (1, 2) AND over BETWEEN ? AND ?
            GROUP BY bowler
            HAVING balls >= ?
            ORDER BY (SUM(CASE WHEN extra_type NOT IN ('byes', 'legbyes', 'penalty') OR extra_type IS NULL THEN runs_total ELSE 0 END) * 6.0 / balls) ASC
            LIMIT 25
        """, (min_over, max_over, min_balls))

        out = []
        for r in rows:
            balls = max(int(r['balls']), 1)
            econ = round(r['runs_conceded'] * 6.0 / balls, 2)
            dot_pct = round(r['dots'] * 100.0 / balls, 1)
            sr = round(balls / r['wickets'], 1) if r['wickets'] > 0 else 0.0
            out.append({
                "name": r['name'],
                "innings": int(r['innings']),
                "overs": f"{balls // 6}.{balls % 6}",
                "wickets": int(r['wickets']),
                "runs_conceded": int(r['runs_conceded']),
                "economy": econ,
                "dot_pct": dot_pct,
                "strike_rate": sr,
                "archetype": role_label,
            })
        return out

    return {
        "phase_summary": phase_summary,
        "over_by_over": over_by_over,
        "powerplay_batters": _top_phase_batters(0, 5, 200, "Powerplay Enforcer"),
        "middle_batters": _top_phase_batters(6, 14, 250, "Middle-Over Dominator"),
        "death_batters": _top_phase_batters(15, 19, 150, "Death Finisher"),
        "powerplay_bowlers": _top_phase_bowlers(0, 5, 180, "New-Ball Striker"),
        "death_bowlers": _top_phase_bowlers(15, 19, 150, "Death Specialist"),
    }


def get_matchups_analytics(conn):
    """Batter vs Bowler Micro-Matchups for top IPL players."""
    # Top 65 batters by runs
    top_batters = [
        r['batter'] for r in _query(conn, """
            SELECT batter FROM deliveries
            GROUP BY batter ORDER BY SUM(runs_batter) DESC LIMIT 65
        """)
    ]
    # Top 65 bowlers by wickets
    top_bowlers = [
        r['bowler'] for r in _query(conn, """
            SELECT bowler FROM deliveries
            WHERE wicket_kind IS NOT NULL AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field', 'retired out')
            GROUP BY bowler ORDER BY COUNT(*) DESC LIMIT 65
        """)
    ]

    bat_placeholders = ",".join(["?"] * len(top_batters))
    bowl_placeholders = ",".join(["?"] * len(top_bowlers))

    rows = _query(conn, f"""
        SELECT
            batter,
            bowler,
            COUNT(DISTINCT match_id) AS innings,
            SUM(runs_batter) AS runs,
            SUM(CASE WHEN extra_type != 'wides' OR extra_type IS NULL THEN 1 ELSE 0 END) AS balls,
            SUM(CASE WHEN player_out = batter AND wicket_kind NOT IN ('run out', 'retired hurt', 'obstructing the field', 'retired out') THEN 1 ELSE 0 END) AS dismissals,
            SUM(CASE WHEN runs_batter = 4 THEN 1 ELSE 0 END) AS fours,
            SUM(CASE WHEN runs_batter = 6 THEN 1 ELSE 0 END) AS sixes,
            SUM(CASE WHEN runs_batter = 0 AND (extra_type != 'wides' OR extra_type IS NULL) THEN 1 ELSE 0 END) AS dots
        FROM deliveries
        WHERE batter IN ({bat_placeholders}) AND bowler IN ({bowl_placeholders})
        GROUP BY batter, bowler
        HAVING balls >= 10
        ORDER BY balls DESC
    """, tuple(top_batters) + tuple(top_bowlers))

    matchups = []
    for r in rows:
        balls = max(int(r['balls']), 1)
        sr = round(r['runs'] * 100.0 / balls, 1)
        avg = round(r['runs'] / r['dismissals'], 1) if r['dismissals'] > 0 else None
        dot_pct = round(r['dots'] * 100.0 / balls, 1)
        matchups.append({
            "batter": r['batter'],
            "bowler": r['bowler'],
            "innings": int(r['innings']),
            "runs": int(r['runs']),
            "balls": int(r['balls']),
            "dismissals": int(r['dismissals']),
            "strike_rate": sr,
            "average": avg,
            "fours": int(r['fours']),
            "sixes": int(r['sixes']),
            "dot_pct": dot_pct,
        })

    # Iconic rivalries: top 12 by balls + high dismissals
    iconic = sorted(matchups, key=lambda x: (x['dismissals'] * 15 + x['balls']), reverse=True)[:12]

    return {
        "batters": sorted(top_batters),
        "bowlers": sorted(top_bowlers),
        "iconic_rivalries": iconic,
        "matchups": matchups,
    }
