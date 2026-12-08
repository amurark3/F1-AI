"""Factual, current-season and multi-turn items, each checked against f1db at authoring time (2026-12-06)."""

from __future__ import annotations

from app.evals.golden import GoldenQA

_CHAMPION = (
    "SELECT d.last_name FROM season_driver_standing s JOIN driver d ON d.id = s.driver_id "
    "WHERE s.year = {year} AND s.position_number = 1"
)
_RACE_WINS_IN_YEAR = (
    "SELECT d.last_name, COUNT(*) AS wins FROM race_data x JOIN race r ON r.id = x.race_id "
    "JOIN driver d ON d.id = x.driver_id WHERE r.year = {year} AND x.type = 'RACE_RESULT' "
    "AND x.position_number = 1 GROUP BY d.id ORDER BY wins DESC LIMIT 1"
)
_CAREER_LEADER = "SELECT last_name, {column} FROM driver ORDER BY {column} DESC LIMIT 1"
_CONSTRUCTOR_CHAMPION = (
    "SELECT c.name FROM season_constructor_standing s JOIN constructor c ON c.id = s.constructor_id "
    "WHERE s.year = {year} AND s.position_number = 1"
)
_RACE_STATUS = (
    "SELECT d.last_name FROM race_data x JOIN race r ON r.id = x.race_id JOIN driver d ON d.id = x.driver_id "
    "WHERE r.year = 2026 AND r.round = 1 AND x.type = 'RACE_RESULT' AND d.id = '{driver}' "
    "AND x.position_text = '{status}'"
)

FACTUAL: tuple[GoldenQA, ...] = (
    GoldenQA(
        id="wdc-2021",
        category="factual",
        question="Who won the 2021 Formula 1 World Drivers' Championship?",
        must_include=("Verstappen",),
        reference_sql=_CHAMPION.format(year=2021),
        smoke=True,
    ),
    GoldenQA(
        id="wdc-2008",
        category="factual",
        question="Who was the 2008 Formula 1 drivers' world champion?",
        must_include=("Hamilton",),
        reference_sql=_CHAMPION.format(year=2008),
    ),
    GoldenQA(
        id="wcc-2019",
        category="factual",
        question="Which team won the 2019 Constructors' Championship?",
        must_include=("Mercedes",),
        reference_sql=_CONSTRUCTOR_CHAMPION.format(year=2019),
    ),
    GoldenQA(
        id="most-wcc",
        category="factual",
        question="Which constructor has won the most Formula 1 Constructors' Championships, and how many?",
        must_include=("Ferrari",),
        reference_sql=(
            "SELECT c.name, COUNT(*) AS titles FROM season_constructor_standing s "
            "JOIN constructor c ON c.id = s.constructor_id WHERE s.championship_won = 1 "
            "GROUP BY c.id ORDER BY titles DESC LIMIT 1"
        ),
    ),
    GoldenQA(
        id="monaco-wins",
        category="factual",
        question="Who has the most Formula 1 race wins at the Monaco Grand Prix in history, and how many?",
        must_include=("Senna",),
        reference_sql=(
            "SELECT d.last_name, COUNT(*) AS wins FROM race_data x JOIN race r ON r.id = x.race_id "
            "JOIN driver d ON d.id = x.driver_id WHERE r.circuit_id = 'monaco' AND x.type = 'RACE_RESULT' "
            "AND x.position_number = 1 GROUP BY d.id ORDER BY wins DESC LIMIT 1"
        ),
    ),
    GoldenQA(
        id="most-poles",
        category="factual",
        question="Which driver has the most career pole positions in Formula 1, and how many?",
        must_include=("Hamilton",),
        reference_sql=_CAREER_LEADER.format(column="total_pole_positions"),
    ),
    GoldenQA(
        id="most-wins",
        category="factual",
        question="Which driver has won the most Formula 1 races, and how many?",
        must_include=("Hamilton",),
        reference_sql=_CAREER_LEADER.format(column="total_race_wins"),
    ),
    GoldenQA(
        id="most-fastest-laps",
        category="factual",
        question="Who has set the most fastest laps in Formula 1 history, and how many?",
        must_include=("Schumacher",),
        reference_sql=_CAREER_LEADER.format(column="total_fastest_laps"),
    ),
    GoldenQA(
        id="wins-2023",
        category="factual",
        question="Who won the most races in the 2023 Formula 1 season, and how many?",
        must_include=("Verstappen",),
        reference_sql=_RACE_WINS_IN_YEAR.format(year=2023),
    ),
    GoldenQA(
        id="abu-dhabi-2021",
        category="factual",
        question="Who won the 2021 Abu Dhabi Grand Prix?",
        must_include=("Verstappen",),
        reference_sql=(
            "SELECT d.last_name FROM race_data x JOIN race r ON r.id = x.race_id "
            "JOIN driver d ON d.id = x.driver_id WHERE r.year = 2021 AND r.grand_prix_id = 'abu-dhabi' "
            "AND x.type = 'RACE_RESULT' AND x.position_number = 1"
        ),
    ),
    GoldenQA(
        id="calendar-2021",
        category="factual",
        question="How many races were on the 2021 Formula 1 calendar?",
        must_include=("22",),
        reference_sql="SELECT COUNT(*) AS races FROM race WHERE year = 2021",
    ),
    GoldenQA(
        id="senna-wins",
        category="factual",
        question="How many Formula 1 races did Ayrton Senna win?",
        must_include=("41",),
        reference_sql="SELECT total_race_wins FROM driver WHERE id = 'ayrton-senna'",
    ),
)

# Re-derive before relying on these after the next f1db refresh: they describe the 2026 season as of 2026-12-06.
CURRENT_SEASON: tuple[GoldenQA, ...] = (
    GoldenQA(
        id="s2026-drivers-leader",
        category="current_season",
        question="Who leads the 2026 drivers' championship?",
        must_include=("Antonelli",),
        expected_tools=("get_driver_standings",),
        reference_sql=_CHAMPION.format(year=2026),
    ),
    GoldenQA(
        id="s2026-constructors-leader",
        category="current_season",
        question="Which team leads the 2026 constructors' championship?",
        must_include=("Mercedes",),
        reference_sql=_CONSTRUCTOR_CHAMPION.format(year=2026),
    ),
    GoldenQA(
        id="s2026-opener-winner",
        category="current_season",
        question="Who won the 2026 Australian Grand Prix?",
        must_include=("Russell",),
        reference_sql=(
            "SELECT d.last_name FROM race_data x JOIN race r ON r.id = x.race_id "
            "JOIN driver d ON d.id = x.driver_id WHERE r.year = 2026 AND r.round = 1 "
            "AND x.type = 'RACE_RESULT' AND x.position_number = 1"
        ),
    ),
    GoldenQA(
        id="s2026-most-wins",
        category="current_season",
        question="Who has won the most races in the 2026 season, and how many?",
        must_include=("Antonelli",),
        reference_sql=_RACE_WINS_IN_YEAR.format(year=2026),
    ),
    GoldenQA(
        id="s2026-dnf-label",
        category="current_season",
        question="Did Fernando Alonso finish the 2026 Australian Grand Prix?",
        must_include=("DNF", "did not finish", "retired", "retire"),
        must_not_include=("classified in",),
        reference_sql=_RACE_STATUS.format(driver="fernando-alonso", status="DNF"),
    ),
    GoldenQA(
        id="s2026-dns-label",
        category="current_season",
        question="Did Oscar Piastri start the 2026 Australian Grand Prix?",
        must_include=("DNS", "did not start", "didn't start", "not start"),
        reference_sql=_RACE_STATUS.format(driver="oscar-piastri", status="DNS"),
    ),
)

_HISTORY_2021 = (
    ("user", "Who won the 2021 drivers' championship?"),
    ("assistant", "Max Verstappen won the 2021 drivers' championship."),
)
_HISTORY_2023 = (
    ("user", "Who won the 2023 drivers' championship?"),
    ("assistant", "Max Verstappen won the 2023 drivers' championship."),
)
_HISTORY_2019 = (
    ("user", "Who won the 2019 drivers' championship?"),
    ("assistant", "Lewis Hamilton won the 2019 drivers' championship."),
)
_HISTORY_2008 = (
    ("user", "Who won the 2008 drivers' championship?"),
    ("assistant", "Lewis Hamilton won the 2008 drivers' championship."),
)

MULTI_TURN: tuple[GoldenQA, ...] = (
    GoldenQA(
        id="turn-year-before",
        category="multi_turn",
        question="And the year before?",
        history=_HISTORY_2021,
        must_include=("Hamilton",),
        reference_sql=_CHAMPION.format(year=2020),
    ),
    GoldenQA(
        id="turn-wins-that-year",
        category="multi_turn",
        question="How many races did he win that season?",
        history=_HISTORY_2023,
        must_include=("19",),
        reference_sql=(
            "SELECT COUNT(*) AS wins FROM race_data x JOIN race r ON r.id = x.race_id "
            "WHERE r.year = 2023 AND x.driver_id = 'max-verstappen' AND x.type = 'RACE_RESULT' "
            "AND x.position_number = 1"
        ),
    ),
    GoldenQA(
        id="turn-constructors-that-year",
        category="multi_turn",
        question="And which team won the constructors' title that year?",
        history=_HISTORY_2019,
        must_include=("Mercedes",),
        reference_sql=_CONSTRUCTOR_CHAMPION.format(year=2019),
    ),
    GoldenQA(
        id="turn-his-team",
        category="multi_turn",
        question="Which team was he driving for?",
        history=_HISTORY_2008,
        must_include=("McLaren",),
        reference_sql=(
            "SELECT c.name FROM race_data x JOIN race r ON r.id = x.race_id "
            "JOIN constructor c ON c.id = x.constructor_id WHERE r.year = 2008 "
            "AND x.driver_id = 'lewis-hamilton' AND x.type = 'RACE_RESULT' GROUP BY c.id"
        ),
    ),
)
